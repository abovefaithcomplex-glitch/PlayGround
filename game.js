(()=>{
  const canvas=document.getElementById('game'),ctx=canvas.getContext('2d'),cameraVideo=document.getElementById('camera'),$=id=>document.getElementById(id);
  const ui={you:$('youScore'),rival:$('rivalScore'),round:$('roundNum'),health:$('healthFill'),healthNum:$('healthNum'),ammo:$('ammoNum'),reticle:$('reticle'),hit:$('hitFeedback'),hitValue:$('hitValue'),banner:$('eliminatedBanner'),damage:$('damageFlash'),start:$('startOverlay'),roundOverlay:$('roundOverlay'),roundMessage:$('roundMessage'),roundSub:$('roundSub'),next:$('nextBtn'),toast:$('toast'),reload:$('reloadMark'),cameraStatus:$('cameraStatus'),roomCode:$('roomCode'),tip:$('combatTipText')};
  const W={width:0,height:0,dpr:1};
  const player={x:0,z:0,health:100,ammo:12,moving:0,bob:0,recoil:0,dodge:0,reload:0,score:0};
  const bot={x:1.4,z:14,health:100,bob:0,fireTimer:1.7,flash:0,state:'alive'};
  let running=false,over=false,last=0,time=0,shots=[],sparks=[],mouse={x:innerWidth*.5,y:innerHeight*.42},soundOn=true,audio,touchMove={x:0,y:0};
  let ws=null,room='',playerId=crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2),remoteId=null,cameraReady=false,lastNet=0,hostId=null,roundStarted=false;

  function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
  function resize(){W.width=innerWidth;W.height=innerHeight;W.dpr=Math.min(devicePixelRatio||1,2);canvas.width=Math.round(W.width*W.dpr);canvas.height=Math.round(W.height*W.dpr);canvas.style.width=W.width+'px';canvas.style.height=W.height+'px';ctx.setTransform(W.dpr,0,0,W.dpr,0,0);mouse.x=W.width*.5;mouse.y=W.height*.42}
  function project(x,z,y=0){const d=z+5.2-Math.max(-1.5,player.z);if(d<.3)return null;const scale=W.height*.78/d;return{x:W.width*.5+(x-player.x)*scale,y:W.height*.42+(2-y)*scale,scale,depth:d}}

  async function startCamera(){
    if(!navigator.mediaDevices?.getUserMedia){setCameraStatus(false,'CAMERA UNAVAILABLE');showToast('Rear camera is not supported');return false}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
      cameraVideo.srcObject=stream;await cameraVideo.play();cameraReady=true;setCameraStatus(true,'REAR CAMERA LIVE');return true;
    }catch(error){setCameraStatus(false,'CAMERA BLOCKED');showToast(error.name==='NotAllowedError'?'Allow camera permission':'Camera could not start');return false}
  }
  function setCameraStatus(on,text){ui.cameraStatus.classList.toggle('live',on);ui.cameraStatus.querySelector('b').textContent=text}

  function drawWorld(){
    ctx.clearRect(0,0,W.width,W.height);
    if(!cameraReady){ctx.fillStyle='#1a2020';ctx.fillRect(0,0,W.width,W.height);const g=ctx.createLinearGradient(0,0,0,W.height);g.addColorStop(0,'#263237');g.addColorStop(.55,'#465653');g.addColorStop(1,'#171d1e');ctx.fillStyle=g;ctx.globalAlpha=.38;ctx.fillRect(0,W.height*.18,W.width,W.height*.82);ctx.globalAlpha=1}
    ctx.save();ctx.globalAlpha=cameraReady?.08:.0;ctx.fillStyle='#d9ff5b';for(let i=0;i<18;i++){const y=(i*73+time*11)%W.height;ctx.fillRect(0,y,W.width,1)}ctx.restore();
  }
  function ellipse(p,rx,ry,fill){if(!p)return;ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(p.x,p.y,Math.max(.5,rx),Math.max(.5,ry),0,0,Math.PI*2);ctx.fill()}
  function line(a,b,color,width=1){if(!a||!b)return;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
  function drawCharacter(x,z,isBot=false,alpha=1){
    const p=project(x,z,0);if(!p||p.depth>42)return null;
    const k=p.scale,bob=Math.sin(time*7+(isBot?1:0))*k*.012;ctx.save();ctx.globalAlpha=alpha;
    ellipse(project(x,z,.02),k*.42,k*.09,'#05080899');
    const head=project(x,z,1.72+bob),hip=project(x,z,.9+bob),left=project(x-.24,z,1.28+bob),right=project(x+.24,z,1.28+bob),gun=project(x+.28,z+.22,1.18+bob);
    ellipse(head,k*.13,k*.16,isBot?'#9b6c55':'#ad8066');
    ctx.fillStyle=isBot?'#743d38':'#3a4846';ctx.beginPath();ctx.moveTo(left.x,left.y-k*.13);ctx.lineTo(right.x,right.y-k*.13);ctx.lineTo(hip.x+k*.34,hip.y);ctx.lineTo(hip.x-k*.34,hip.y);ctx.closePath();ctx.fill();
    ctx.strokeStyle=isBot?'#ff715f':'#d9ff5b';ctx.lineWidth=Math.max(1,k*.018);ctx.stroke();
    line(project(x-.14,z,.88+bob),project(x-.22,z,.05+bob),isBot?'#353c3d':'#354141',Math.max(2,k*.12));line(project(x+.14,z,.88+bob),project(x+.22,z,.05+bob),isBot?'#343a3c':'#424744',Math.max(2,k*.12));
    line(left,gun,isBot?'#8a544b':'#71796b',Math.max(3,k*.1));line(right,gun,isBot?'#563533':'#424e49',Math.max(3,k*.14));
    ctx.restore();return{x:p.x,y:project(x,z,1.05).y,width:k*.52,height:k*1.82,scale:k}
  }
  function drawGun(){const cx=W.width*.5,base=W.height-145,recoil=player.recoil*16;ctx.save();ctx.translate(cx+W.width*.09,base+recoil);ctx.rotate(-.1);ctx.fillStyle='#252d2c';ctx.beginPath();ctx.moveTo(-20,25);ctx.lineTo(-5,-70);ctx.lineTo(58,-65);ctx.lineTo(48,25);ctx.closePath();ctx.fill();ctx.fillStyle='#151a1a';ctx.fillRect(-4,-66,58,26);ctx.fillStyle='#d9ff5b';ctx.fillRect(46,-64,8,4);if(player.recoil>.5){ctx.fillStyle=`rgba(255,220,142,${player.recoil*.8})`;ctx.beginPath();ctx.moveTo(54,-53);ctx.lineTo(92,-65);ctx.lineTo(76,-48);ctx.lineTo(96,-34);ctx.lineTo(55,-38);ctx.fill()}ctx.restore()}
  function drawShots(){for(const s of shots){ctx.globalAlpha=clamp(s.life*5,0,1);ctx.strokeStyle=s.color;ctx.lineWidth=s.width;ctx.beginPath();ctx.moveTo(s.x1,s.y1);ctx.lineTo(s.x2,s.y2);ctx.stroke()}ctx.globalAlpha=1;shots=shots.filter(s=>s.life>0);for(const p of sparks){ctx.globalAlpha=clamp(p.life*5,0,1);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,3,3)}ctx.globalAlpha=1;sparks=sparks.filter(p=>p.life>0)}
  function draw(){drawWorld();const target=drawCharacter(bot.x,bot.z,true,bot.state==='alive'?1:.35);if(target&&bot.state==='alive'){ctx.fillStyle='#ff715f';ctx.font='9px DM Mono, monospace';ctx.textAlign='center';ctx.fillText(remoteId?'RIVAL':'GHOST',target.x,target.y-target.height*.67);ctx.fillStyle='#121819';ctx.fillRect(target.x-23,target.y-target.height*.58,46,3);ctx.fillStyle='#ff715f';ctx.fillRect(target.x-23,target.y-target.height*.58,46*bot.health/100,3)}drawShots();drawGun();ui.reticle.style.left=mouse.x+'px';ui.reticle.style.top=mouse.y+'px'}

  function tone(freq=180,duration=.07,type='square',volume=.035){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,audio.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(35,freq*.55),audio.currentTime+duration);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(e){}}
  function showToast(text){ui.toast.textContent=text;ui.toast.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>ui.toast.classList.remove('show'),950)}
  function setHealth(n){player.health=clamp(n,0,100);ui.health.style.width=player.health+'%';ui.health.style.background=player.health<35?'#ff715f':'#d9ff5b';ui.healthNum.textContent=player.health}
  function damagePlayer(n){if(!running||player.dodge>0)return;setHealth(player.health-n);ui.damage.classList.remove('hit');void ui.damage.offsetWidth;ui.damage.classList.add('hit');tone(120,.12,'sawtooth',.025);sendNet({t:'damage',damage:n});if(player.health<=0)finishRound(false)}

  function shoot(){if(!running||over||player.reload>0)return;if(player.ammo<=0){showToast('PRESS R TO RELOAD');return}player.ammo--;ui.ammo.textContent=player.ammo;player.recoil=1;tone(115,.1,'sawtooth',.035);const p=project(player.x+.3,player.z+.85,1.23),sx=p?.x??W.width*.59,sy=p?.y??W.height*.86;shots.push({x1:sx,y1:sy,x2:mouse.x,y2:mouse.y,life:.1,color:'#ffdc8e',width:2.1});sendNet({t:'shot',x:mouse.x/W.width,y:mouse.y/W.height});
    const target=drawTarget();if(target){const dx=(mouse.x-target.x)/Math.max(1,target.width*.56),dy=(mouse.y-target.y)/Math.max(1,target.height*.52);if(dx*dx+dy*dy<=1){const damage=35+(Math.random()<.18?15:0);bot.health-=damage;ui.hitValue.textContent=damage;ui.hit.classList.remove('show');void ui.hit.offsetWidth;ui.hit.classList.add('show');ui.reticle.classList.add('hit');setTimeout(()=>ui.reticle.classList.remove('hit'),140);tone(360,.055,'triangle',.025);sendNet({t:'hit',damage});if(bot.health<=0)finishRound(true)}}if(player.ammo===0)showToast('EMPTY — PRESS R')}
  function drawTarget(){const p=project(bot.x,bot.z,0);if(!p)return null;return{x:p.x,y:project(bot.x,bot.z,1.05).y,width:p.scale*.52,height:p.scale*1.82}}
  function reload(){if(!running||player.ammo===12||player.reload>0)return;player._reloading=true;player.reload=1.15;ui.reload.classList.add('ready');showToast('RELOADING…')}
  function dodge(){if(!running||player.dodge>0)return;player.dodge=.46;tone(220,.07,'triangle',.016)}
  function finishRound(won){if(over)return;over=true;running=false;if(won){player.score++;ui.you.textContent=String(player.score).padStart(2,'0');ui.banner.classList.remove('show');void ui.banner.offsetWidth;ui.banner.classList.add('show');tone(620,.22,'triangle',.035)}else{ui.rival.textContent=String(Number(ui.rival.textContent)+1).padStart(2,'0');tone(95,.3,'sawtooth',.03)}const done=player.score>=3||Number(ui.rival.textContent)>=3;ui.roundMessage.textContent=done?(player.score>=3?'VICTORY':'DEFEAT'):(won?'ROUND WON':'ROUND LOST');ui.roundSub.textContent=done?(player.score>=3?'You own the yard.':'The rival takes the match.'):won?'Clean work. Reset and go again.':'You got the drop. Get back in there.';ui.next.querySelector('span').textContent=done?'PLAY AGAIN':'NEXT ROUND';ui.roundOverlay.classList.remove('hidden');sendNet({t:'round',won})}
  function startRound(reset=false){if(!remoteId){showToast('WAITING FOR RIVAL');return false}if(reset){player.score=0;ui.you.textContent='00';ui.rival.textContent='00'}roundStarted=true;over=false;running=true;ui.start.classList.add('hidden');ui.roundOverlay.classList.add('hidden');player.health=100;player.ammo=12;player._reloading=false;player.reload=0;player.x=0;player.z=0;player.dodge=0;bot.x=1.4;bot.z=14;bot.health=100;bot.state='alive';bot.fireTimer=1.5;setHealth(100);ui.ammo.textContent='12';showToast('RIVAL CONNECTED');return true}

  function connectRoom(code){room=(code||'').trim().toUpperCase()||Math.random().toString(36).slice(2,6).toUpperCase();ui.roomCode.textContent='ROOM '+room;ui.tip.textContent='LIVE ROOM';const scheme=location.protocol==='https:'?'wss':'ws';ws=new WebSocket(`${scheme}://${location.host}/`);ws.onopen=()=>ws.send(JSON.stringify({t:'join',room,id:playerId}));ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}handleNet(m)};ws.onclose=()=>{remoteId=null;ui.tip.textContent='CONNECTION LOST'}}
  function sendNet(m){if(ws?.readyState===WebSocket.OPEN){m.id=playerId;ws.send(JSON.stringify(m));}}
  function handleNet(m){const peers=m.players?.filter(id=>id!==playerId)||[];if(m.t==='joined'||m.t==='presence'){remoteId=peers[0]||null;hostId=[...m.players||[],playerId].sort()[0];if(remoteId){showToast('RIVAL CONNECTED');if(playerId===hostId&&!roundStarted)sendNet({t:'start'});}}else if(m.t==='left'){remoteId=peers[0]||null;if(!remoteId){running=false;roundStarted=false;showToast('RIVAL DISCONNECTED');ui.start.classList.remove('hidden')}}else if(m.t==='full'){showToast('ROOM IS FULL');ws.close()}else if(m.t==='start'&&m.id!==playerId){startRound(false)}else if(m.t==='state'&&m.id!==playerId){bot.x=m.x;bot.z=m.z}else if(m.t==='shot'&&m.id!==playerId){const a=project(bot.x,bot.z,1.2);if(a)shots.push({x1:a.x,y1:a.y,x2:m.x*W.width,y2:m.y*W.height,life:.12,color:'#ff715f',width:1.8})}else if(m.t==='hit'&&m.id!==playerId){damagePlayer(m.damage)}else if(m.t==='damage'&&m.id!==playerId){bot.health=clamp(bot.health-m.damage,0,100)}else if(m.t==='round'&&m.id!==playerId){startRound(false)}}

  canvas.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse')return;
    e.preventDefault();
    mouse.x=e.clientX;mouse.y=e.clientY;
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerType==='mouse')return;
    if(e.buttons===0)return;
    e.preventDefault();
    mouse.x=clamp(e.clientX,0,W.width);mouse.y=clamp(e.clientY,0,W.height);
  });
  $('startBtn').addEventListener('click',async()=>{
    $('startBtn').disabled=true;
    await startCamera();
    connectRoom($('roomInput').value);
    showToast('WAITING FOR RIVAL');
    $('startBtn').disabled=false;
  });
  ui.next.addEventListener('click',()=>{if(!remoteId){showToast('WAITING FOR RIVAL');return}const reset=player.score>=3||Number(ui.rival.textContent)>=3;if(playerId===hostId)sendNet({t:'start',reset});startRound(reset)});
  $('soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('soundBtn').querySelector('b').textContent=soundOn?'ON':'OFF';if(soundOn)tone(440,.06,'triangle',.015)});
  $('mobileReload').addEventListener('pointerdown',e=>{e.preventDefault();reload()});
  $('fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();shoot()});
  canvas.style.touchAction='none';
  const joystick=$('joystick'),knob=$('joyKnob');let joyId=null;
  function moveJoy(e){const r=joystick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),limit=r.width*.35,d=Math.hypot(dx,dy),m=Math.min(d,limit),nx=d?dx/d:0,ny=d?dy/d:0;touchMove.x=nx*m/limit;touchMove.y=ny*m/limit;knob.style.left=`calc(50% + ${nx*m}px)`;knob.style.top=`calc(50% + ${ny*m}px)`}function endJoy(){joyId=null;touchMove.x=0;touchMove.y=0;knob.style.left='50%';knob.style.top='50%'}joystick.addEventListener('pointerdown',e=>{joyId=e.pointerId;joystick.setPointerCapture(joyId);moveJoy(e)});joystick.addEventListener('pointermove',e=>{if(e.pointerId===joyId)moveJoy(e)});joystick.addEventListener('pointerup',endJoy);joystick.addEventListener('pointercancel',endJoy);

  function update(dt){time+=dt;if(player.reload>0){player.reload=Math.max(0,player.reload-dt);if(player.reload===0){player.ammo=12;player._reloading=false;ui.ammo.textContent='12';ui.reload.classList.remove('ready');showToast('VANDAL RELOADED')}}if(running){player.recoil=Math.max(0,player.recoil-dt*4.4);player.dodge=Math.max(0,player.dodge-dt);const mx=(touchMove.x||0),mz=(touchMove.y||0),len=Math.hypot(mx,mz);const nx=len>1?mx/len:mx,nz=len>1?mz/len:mz;player.x=clamp(player.x+nx*5.4*dt,-8.2,8.2);player.z=clamp(player.z+nz*5.4*dt,-1.5,8);player.moving=len;player.bob+=dt*len*9;if(performance.now()-lastNet>50){sendNet({t:'state',x:player.x,z:player.z,health:player.health});lastNet=performance.now()}for(const s of shots)s.life-=dt;for(const p of sparks)p.life-=dt}}
  function frame(now){const dt=Math.min((now-last)/1000||0,.04);last=now;update(dt);draw();requestAnimationFrame(frame)}
  window.addEventListener('resize',resize);resize();requestAnimationFrame(frame);
})();
