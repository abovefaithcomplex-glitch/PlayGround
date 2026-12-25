(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = (id) => document.getElementById(id);
  const ui = { you: $('youScore'), rival: $('rivalScore'), round: $('roundNum'), health: $('healthFill'), healthNum: $('healthNum'), ammo: $('ammoNum'), reticle: $('reticle'), hit: $('hitFeedback'), hitValue: $('hitValue'), banner: $('eliminatedBanner'), damage: $('damageFlash'), start: $('startOverlay'), roundOverlay: $('roundOverlay'), roundMessage: $('roundMessage'), roundSub: $('roundSub'), next: $('nextBtn'), toast: $('toast'), reload: $('reloadMark') };
  const W = { width: 0, height: 0, dpr: 1 };
  const keys = new Set();
  const player = { x: 0, z: 0, health: 100, ammo: 12, moving: 0, bob: 0, recoil: 0, dodge: 0, reload: 0, score: 0, wins: 0 };
  const bot = { x: 1.4, z: 14, health: 100, bob: 0, strafe: 1, fireTimer: 1.7, flash: 0, state: 'alive' };
  const camera = { x: 0, z: -5.2, height: 2, fov: 0.78, sway: 0 };
  let running = false, over = false, last = 0, time = 0, round = 1, shots = [], sparks = [], dust = [], mouse = { x: innerWidth * .5, y: innerHeight * .42 }, aimAssist = false, soundOn = true, audio;
  const obstacles = [
    {x:-4.3,z:7,w:1.6,h:1.5,d:1.1,color:'#555148'}, {x:3.8,z:10,w:1.35,h:1.9,d:1.25,color:'#55534b'},
    {x:-2.6,z:19,w:1.8,h:1.2,d:1.3,color:'#3c4547'}, {x:5.2,z:22,w:1.6,h:2.2,d:1.6,color:'#42494a'},
    {x:1.2,z:27,w:2,h:1.5,d:1.4,color:'#4a4b46'}
  ];
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function resize(){ W.width=innerWidth; W.height=innerHeight; W.dpr=Math.min(devicePixelRatio||1,2); canvas.width=Math.round(W.width*W.dpr);canvas.height=Math.round(W.height*W.dpr);canvas.style.width=W.width+'px';canvas.style.height=W.height+'px';ctx.setTransform(W.dpr,0,0,W.dpr,0,0);mouse.x=W.width*.5;mouse.y=W.height*.42; }
  function project(x,z,y=0){ const d=z-camera.z; if(d<.3)return null; const scale=(W.height*camera.fov)/d; return {x:W.width*.5+(x-camera.x)*scale, y:W.height*.39+(camera.height-y)*scale, scale, depth:d}; }
  function line(a,b,color,width=1){if(!a||!b)return;ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  function poly(points,fill,stroke){if(points.some(p=>!p))return;ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y);ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke();}}
  function ellipse(p,rx,ry,fill){if(!p)return;ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(p.x,p.y,Math.max(.5,rx),Math.max(.5,ry),0,0,Math.PI*2);ctx.fill();}
  function rectWorld(x,z,w,h,d,color){
    const x0=x-w/2,x1=x+w/2,z0=z-d/2,z1=z+d/2;
    const a=project(x0,z0,0),b=project(x1,z0,0),c=project(x1,z1,0),e=project(x0,z1,0);
    const at=project(x0,z0,h),bt=project(x1,z0,h),ct=project(x1,z1,h),et=project(x0,z1,h);
    poly([e,c,ct,et],shade(color,1.14));poly([b,c,ct,bt],shade(color,.73));poly([at,bt,ct,et],shade(color,1.25),'#d8d4b922');poly([a,b,bt,at],color,'#c2c3ad35');
    const frontMid=project(x,z0,h*.69),frontLeft=project(x-w*.36,z0,h*.69),frontRight=project(x+w*.36,z0,h*.69);line(frontLeft,frontRight,'#d9ff5b28',Math.max(1,(frontMid?.scale||1)*.012));
  }
  function shade(hex,m){const n=parseInt(hex.slice(1),16),r=clamp(((n>>16)&255)*m,0,255)|0,g=clamp(((n>>8)&255)*m,0,255)|0,b=clamp((n&255)*m,0,255)|0;return `rgb(${r},${g},${b})`;}
  function drawWorld(){
    const horizon=W.height*.39;
    const sky=ctx.createLinearGradient(0,0,0,horizon+2);sky.addColorStop(0,'#263339');sky.addColorStop(.55,'#465653');sky.addColorStop(1,'#a28d68');ctx.fillStyle=sky;ctx.fillRect(0,0,W.width,horizon+2);
    // distant floodlit skyline
    for(let i=0;i<13;i++){const x=(i*137+time*2)% (W.width+120)-60;const bw=30+(i*23)%85;const bh=35+(i*41)%105;ctx.fillStyle=i%3?'#293334':'#343b38';ctx.fillRect(x,horizon-bh,bw,bh);for(let wy=horizon-bh+9;wy<horizon-4;wy+=13)for(let wx=x+7;wx<x+bw-4;wx+=12){ctx.fillStyle=(Math.floor(wx+wy)%4===0)?'#d9ff5b33':'#f7d69a22';ctx.fillRect(wx,wy,4,5)}}
    const floor=ctx.createLinearGradient(0,horizon,0,W.height);floor.addColorStop(0,'#6f6654');floor.addColorStop(.27,'#4e5149');floor.addColorStop(1,'#242d2c');ctx.fillStyle=floor;ctx.fillRect(0,horizon,W.width,W.height-horizon);
    // arena perimeter walls and bright edge strips
    const wallL0=project(-10,2,0),wallL1=project(-10,42,0),wallLtop0=project(-10,2,4.6),wallLtop1=project(-10,42,4.6);
    const wallR0=project(10,2,0),wallR1=project(10,42,0),wallRtop0=project(10,2,4.6),wallRtop1=project(10,42,4.6);
    poly([wallL0,wallL1,wallLtop1,wallLtop0],'#333a37');poly([wallR0,wallR1,wallRtop1,wallRtop0],'#353c39');
    line(project(-10,2,4.6),project(-10,42,4.6),'#d9ff5b7c',2);line(project(10,2,4.6),project(10,42,4.6),'#d9ff5b70',2);
    // floor markings and perspective seams
    for(let x=-9;x<=9;x+=3) line(project(x,1,0),project(x,42,0),x===0?'#d9ff5b25':'#e8dfc318',x===0?1.4:1);
    for(let z=3;z<43;z+=2.3){let a=project(-9.8,z,0),b=project(9.8,z,0);line(a,b,'#d3d0bb12',1)}
    const marker=project(0,11,0);if(marker){ctx.strokeStyle='#d9ff5b59';ctx.lineWidth=Math.max(1,marker.scale*.012);ctx.beginPath();ctx.ellipse(marker.x,marker.y,marker.scale*.65,marker.scale*.16,0,0,Math.PI*2);ctx.stroke()}
    // rear wall signage and lamps
    for(const x of [-8.8,8.8]){let p=project(x,18,3.4);if(p){ctx.fillStyle='#d9ff5b';ctx.shadowColor='#d9ff5b';ctx.shadowBlur=17;ctx.fillRect(p.x-2,p.y-2,4,4);ctx.shadowBlur=0}}
    // painted safety stripes on near side
    for(let z=4;z<28;z+=4){let p=project(-9.95,z,0);if(p){ctx.fillStyle='#d9ff5b88';ctx.fillRect(p.x,p.y-2,p.scale*.11,Math.max(1,p.scale*.027))}}
    obstacles.slice().sort((a,b)=>b.z-a.z).forEach(o=>rectWorld(o.x,o.z,o.w,o.h,o.d,o.color));
    // small ground debris specks
    for(let i=0;i<20;i++){const x=((i*47+8)%18)-9,z=4+((i*31+time*.2)%30);const p=project(x,z,.015);if(p&&p.y<W.height){ctx.fillStyle='#d1c7a622';ctx.fillRect(p.x,p.y,p.scale*.018,p.scale*.009)}}
  }
  function drawCharacter(x,z,botChar=false,alpha=1){
    const bob=Math.sin(time*7+(botChar?1:0))*(botChar?.035:.012)+(botChar?bot.bob:player.bob)*.03;
    const s=project(x,z,0);if(!s||s.y>W.height+200||s.y< -200)return null;const k=s.scale;
    const p=(dx,h)=>project(x+dx,z,h+bob);
    const leftFoot=p(-.22,.08),rightFoot=p(.22,.08),hip=p(0,.88),shoulder=p(0,1.42),head=p(0,1.76),neck=p(0,1.57);
    const width=k*(botChar?.52:.57);ctx.save();ctx.globalAlpha=alpha;
    ellipse(project(x,z,.04),width*.72,k*.13,'#0b1110a8');
    // boots and legs
    line(leftFoot,project(x-.13,z,.54+bob),botChar?'#222a2d':'#202b2b',Math.max(2,k*.13));line(rightFoot,project(x+.15,z,.54+bob),botChar?'#252c2d':'#252e2d',Math.max(2,k*.13));
    line(project(x-.13,z,.54+bob),hip,botChar?'#353c3d':'#3a4140',Math.max(3,k*.19));line(project(x+.15,z,.54+bob),hip,botChar?'#343a3c':'#424744',Math.max(3,k*.19));
    // torso silhouette, shoulders, armor
    const torsoTop=project(x, z,1.48+bob), torsoBottom=project(x,z,.84+bob);
    if(torsoTop&&torsoBottom){ctx.fillStyle=botChar?'#4f2928':'#354141';ctx.beginPath();ctx.moveTo(torsoTop.x-width*.43,torsoTop.y);ctx.lineTo(torsoTop.x+width*.43,torsoTop.y);ctx.lineTo(torsoBottom.x+width*.37,torsoBottom.y);ctx.lineTo(torsoBottom.x-width*.37,torsoBottom.y);ctx.closePath();ctx.fill();ctx.strokeStyle=botChar?'#ff715f':'#d9ff5b';ctx.globalAlpha=alpha*.23;ctx.lineWidth=Math.max(1,k*.018);ctx.stroke();ctx.globalAlpha=alpha}
    // belt and back plate
    line(project(x-.16,z,.93+bob),project(x+.16,z,.93+bob),botChar?'#171f22':'#182120',Math.max(2,k*.09));
    const plate=project(x,z,1.2+bob);if(plate){ctx.fillStyle=botChar?'#713d38':'#52605a';ctx.fillRect(plate.x-width*.17,plate.y-k*.13,width*.34,k*.25);ctx.fillStyle=botChar?'#ff715f':'#d9ff5b';ctx.fillRect(plate.x-width*.035,plate.y-k*.08,width*.07,k*.025)}
    // arms angled into pistol stance
    const armL=project(x-.38,z,1.18+bob),handL=project(x-.12,z,1.12+bob),armR=project(x+.38,z,1.2+bob),hand=project(x+.13,z+.08,1.17+bob);
    line(shoulder,armL,botChar?'#573533':'#49554f',Math.max(3,k*.13));line(armL,handL,botChar?'#7b5047':'#687064',Math.max(3,k*.1));
    line(shoulder,armR,botChar?'#563533':'#424e49',Math.max(3,k*.14));line(armR,hand,botChar?'#8a544b':'#71796b',Math.max(3,k*.1));
    // head and headset
    const headR=k*.115;ellipse(head,headR,headR*1.2,botChar?'#986b55':'#b1886c');
    if(head){ctx.fillStyle=botChar?'#302b2b':'#293031';ctx.fillRect(head.x-headR*1.04,head.y-headR*1.05,headR*2.08,headR*.64);ctx.fillStyle=botChar?'#ff715f':'#d9ff5b';ctx.fillRect(head.x-headR*.64,head.y-headR*.59,headR*1.28,headR*.11)}
    // pistol and muzzle
    const gun=project(x+.28,z+.22,1.2+bob);if(gun&&hand){line(hand,gun,botChar?'#25292a':'#242929',Math.max(2,k*.08));const muzzle=project(x+.3,z+.82,1.23+bob);line(gun,muzzle,botChar?'#1c2223':'#171d1e',Math.max(2,k*.06));if(botChar&&bot.flash>0){ctx.fillStyle=`rgba(255,199,91,${bot.flash})`;ctx.shadowColor='#ffbd55';ctx.shadowBlur=14;ellipse(muzzle,k*.07,k*.06,'#ffe29c');ctx.shadowBlur=0}}
    ctx.restore();return {x:s.x,y:project(x,z,1.05)?.y||s.y,width:width,height:k*1.82,scale:k};
  }
  function drawGun(){
    const cx=W.width*.5,base=W.height-195, recoil=player.recoil*16, sway=Math.sin(time*7)*player.moving*4, lean=player.dodge?Math.sin(time*19)*14:0;
    ctx.save();ctx.translate(cx+W.width*.1+lean+sway,base+recoil);ctx.rotate(-.1+lean*.002);
    // forearm sleeve
    const arm=ctx.createLinearGradient(-12,-70,60,35);arm.addColorStop(0,'#535e56');arm.addColorStop(1,'#242b2a');ctx.fillStyle=arm;ctx.beginPath();ctx.moveTo(-28,18);ctx.lineTo(-2,-65);ctx.lineTo(42,-56);ctx.lineTo(61,29);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ad8066';ctx.beginPath();ctx.ellipse(30,-45,23,16,-.4,0,Math.PI*2);ctx.fill();
    // pistol slide & frame
    ctx.fillStyle='#161c1d';ctx.beginPath();ctx.moveTo(-9,-65);ctx.lineTo(55,-66);ctx.lineTo(61,-39);ctx.lineTo(44,-33);ctx.lineTo(41,8);ctx.lineTo(20,15);ctx.lineTo(13,-31);ctx.lineTo(-12,-34);ctx.closePath();ctx.fill();
    ctx.fillStyle='#394344';ctx.beginPath();ctx.moveTo(-5,-70);ctx.lineTo(56,-70);ctx.lineTo(53,-58);ctx.lineTo(-5,-57);ctx.closePath();ctx.fill();ctx.fillStyle='#858b7b';ctx.fillRect(1,-67,40,2);ctx.fillStyle='#d9ff5b';ctx.fillRect(39,-62,8,3);
    ctx.fillStyle='#272e2e';ctx.beginPath();ctx.moveTo(20,-33);ctx.lineTo(39,-33);ctx.lineTo(39,17);ctx.lineTo(27,28);ctx.lineTo(19,17);ctx.closePath();ctx.fill();ctx.strokeStyle='#808676';ctx.lineWidth=2;for(let y=-23;y<9;y+=7){ctx.beginPath();ctx.moveTo(22,y);ctx.lineTo(37,y);ctx.stroke()}
    ctx.fillStyle='#111615';ctx.fillRect(0,-39,52,4);ctx.fillStyle='#d9ff5b';ctx.fillRect(48,-40,8,5);
    if(player.recoil>.5){ctx.globalAlpha=player.recoil*.7;ctx.fillStyle='#ffd984';ctx.beginPath();ctx.moveTo(56,-39);ctx.lineTo(92,-49);ctx.lineTo(78,-37);ctx.lineTo(96,-25);ctx.lineTo(57,-32);ctx.closePath();ctx.fill()}
    ctx.restore();
  }
  function drawShots(){for(const s of shots){ctx.globalAlpha=clamp(s.life*4,0,1);ctx.strokeStyle=s.color;ctx.lineWidth=s.width;ctx.shadowColor=s.color;ctx.shadowBlur=12;ctx.beginPath();ctx.moveTo(s.x1,s.y1);ctx.lineTo(s.x2,s.y2);ctx.stroke();ctx.shadowBlur=0}ctx.globalAlpha=1;shots=shots.filter(s=>s.life>0);for(const p of sparks){ctx.globalAlpha=clamp(p.life*5,0,1);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,3,3)}ctx.globalAlpha=1;sparks=sparks.filter(p=>p.life>0)}
  function draw(){
    ctx.clearRect(0,0,W.width,W.height);camera.x=player.x+1+Math.sin(time*1.8)*.028;camera.z=player.z-5.2;camera.sway=player.moving;
    drawWorld();
    // bot overhead marker
    const target=drawCharacter(bot.x,bot.z,true,bot.state==='alive'?1:.4);
    if(target&&bot.state==='alive'){
      const tagY=target.y-target.height*.69;ctx.fillStyle='#ff715f';ctx.font='9px DM Mono, monospace';ctx.textAlign='center';ctx.fillText('GHOST',target.x,tagY-9);
      ctx.fillStyle='#121819';ctx.fillRect(target.x-23,tagY-5,46,3);ctx.fillStyle='#ff715f';ctx.fillRect(target.x-23,tagY-5,46*bot.health/100,3);
      ctx.strokeStyle='#ff715f';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(target.x-3,tagY+3);ctx.lineTo(target.x+3,tagY+3);ctx.stroke();
    }
    drawCharacter(player.x,player.z,false,1);
    drawShots();drawGun();
    // subtle atmospheric scan line, reticle remains DOM positioned on cursor
    const g=ctx.createLinearGradient(0,W.height*.72,0,W.height);g.addColorStop(0,'#0c111100');g.addColorStop(1,'#0b101270');ctx.fillStyle=g;ctx.fillRect(0,W.height*.72,W.width,W.height*.28);
  }
  function tone(freq=180,duration=.07,type='square',volume=.035){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.setValueAtTime(freq,audio.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(35,freq*.55),audio.currentTime+duration);g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration)}catch(e){}}
  function update(dt){if(!running)return;time+=dt;player.recoil=Math.max(0,player.recoil-dt*4.4);player.dodge=Math.max(0,player.dodge-dt);player.reload=Math.max(0,player.reload-dt);if(player.reload===0&&player.ammo<12&&player._reloading){player.ammo=12;player._reloading=false;ui.ammo.textContent=player.ammo;showToast('VANDAL RELOADED');}
    const isMobile=innerWidth<700;let mx=(keys.has('d')?1:0)-(keys.has('a')?1:0),mz=(keys.has('w')?1:0)-(keys.has('s')?1:0);if(isMobile){mx=clamp(touchMove.x,-1,1);mz=-clamp(touchMove.y,-1,1)}const len=Math.hypot(mx,mz);if(len>1){mx/=len;mz/=len}const speed=player.dodge?9:5.4;player.x=clamp(player.x+mx*speed*dt,-8.2,8.2);player.z=clamp(player.z+mz*speed*dt,-1.5,8);player.moving=len;player.bob+=dt*len*(player.dodge?18:9);
    if(bot.state==='alive'){
      bot.bob+=dt;bot.fireTimer-=dt;
      const dist=bot.z-player.z;bot.x=clamp(bot.x+Math.sin(time*.75)*dt*bot.strafe*1.3,-6.3,6.3);
      if(bot.fireTimer<=0&&dist<26){bot.fireTimer=1.35+Math.random()*.8;const chance=clamp(.54-dist*.009,.24,.48);if(Math.random()<chance){damagePlayer(11+Math.floor(Math.random()*8));const a=project(bot.x,bot.z,1.18),b={x:W.width*.59+Math.random()*25,y:W.height*.53};if(a)shots.push({x1:a.x,y1:a.y,x2:b.x,y2:b.y,life:.12,color:'#ff715f',width:1.2})}else {const a=project(bot.x,bot.z,1.2);if(a){sparks.push({x:a.x+(Math.random()-.5)*70,y:a.y+20,life:.22,color:'#ff715f'})}}}
    }
    for(const s of shots)s.life-=dt;for(const p of sparks)p.life-=dt;
    // marker tracks the pointer (and is centered for touch aim)
    ui.reticle.style.left=mouse.x+'px';ui.reticle.style.top=mouse.y+'px';
  }
  function frame(now){const dt=Math.min((now-last)/1000||0,.04);last=now;update(dt);draw();requestAnimationFrame(frame)}
  function showToast(text){ui.toast.textContent=text;ui.toast.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>ui.toast.classList.remove('show'),950)}
  function setHealth(n){player.health=clamp(n,0,100);ui.health.style.width=player.health+'%';ui.health.style.background=player.health<35?'#ff715f':'#d9ff5b';ui.healthNum.textContent=player.health}
  function damagePlayer(n){if(!running||player.dodge>0)return;setHealth(player.health-n);ui.damage.classList.remove('hit');void ui.damage.offsetWidth;ui.damage.classList.add('hit');tone(120,.12,'sawtooth',.025);if(player.health<=0)finishRound(false)}
  function shoot(){if(!running||over||player.reload>0)return;if(player.ammo<=0){showToast('PRESS R TO RELOAD');tone(90,.045,'square',.01);return}player.ammo--;ui.ammo.textContent=player.ammo;player.recoil=1;tone(115,.1,'sawtooth',.035);
    const p=project(player.x+.3,player.z+.85,1.23);const sx=p?.x??W.width*.59,sy=p?.y??W.height*.86;const x2=mouse.x,y2=mouse.y;
    shots.push({x1:sx,y1:sy,x2,y2,life:.1,color:'#ffdc8e',width:2.1});for(let i=0;i<5;i++)sparks.push({x:sx+(Math.random()-.5)*14,y:sy+(Math.random()-.5)*14,life:.16,color:i%2?'#ffb95f':'#fff0bd'});
    const target=bot.state==='alive'?drawTarget():null;if(target){const dx=(mouse.x-target.x)/Math.max(1,target.width*.56),dy=(mouse.y-target.y)/Math.max(1,target.height*.52);const tolerance=aimAssist?.94:1; if(dx*dx+dy*dy<=tolerance*tolerance){const damage=35+(Math.random()<.18?15:0);bot.health-=damage;ui.hitValue.textContent=damage;ui.hit.classList.remove('show');void ui.hit.offsetWidth;ui.hit.classList.add('show');ui.reticle.classList.add('hit');setTimeout(()=>ui.reticle.classList.remove('hit'),140);tone(360,.055,'triangle',.025);for(let i=0;i<8;i++)sparks.push({x:target.x+(Math.random()-.5)*target.width*.55,y:target.y-target.height*.48+(Math.random()-.5)*target.height*.3,life:.25+Math.random()*.12,color:i%2?'#ff715f':'#ffe19a'});if(bot.health<=0)finishRound(true)}}
    if(player.ammo===0)showToast('EMPTY — PRESS R');
  }
  function drawTarget(){const x=project(bot.x,bot.z,0);if(!x)return null;return{x:x.x,y:project(bot.x,bot.z,1.05).y,width:x.scale*.56,height:x.scale*1.82,scale:x.scale}}
  function reload(){if(!running||player.ammo===12||player.reload>0)return;player._reloading=true;player.reload=1.15;ui.reload.classList.add('ready');showToast('RELOADING…');tone(440,.045,'triangle',.012);setTimeout(()=>ui.reload.classList.remove('ready'),1100)}
  function dodge(){if(!running||player.dodge>0)return;player.dodge=.46;tone(220,.07,'triangle',.016);if(keys.has('a'))player.x=clamp(player.x-1.2,-8,8);else if(keys.has('d'))player.x=clamp(player.x+1.2,-8,8);else player.z=clamp(player.z-1,-1.5,8)}
  function finishRound(won){if(over)return;over=true;running=false;if(won){player.score++;player.wins++;ui.you.textContent=String(player.score).padStart(2,'0');ui.banner.classList.remove('show');void ui.banner.offsetWidth;ui.banner.classList.add('show');tone(620,.22,'triangle',.035)}else{ui.rival.textContent=String(Number(ui.rival.textContent)+1).padStart(2,'0');tone(95,.3,'sawtooth',.03)}
    const matchDone=player.score>=3||Number(ui.rival.textContent)>=3;ui.roundMessage.textContent=matchDone?(player.score>=3?'VICTORY':'DEFEAT'):(won?'ROUND WON':'ROUND LOST');ui.roundMessage.className=player.score>=3?'win':(!won?'loss':'win');ui.roundSub.textContent=matchDone?(player.score>=3?'You own the yard.':'Ghost takes the match.'):won?'Clean work. Reset and go again.':'Ghost got the drop. Get back in there.';ui.next.querySelector('span').textContent=matchDone?'PLAY AGAIN':'NEXT ROUND';ui.roundOverlay.classList.remove('hidden');ui.round++;
  }
  function startRound(resetScores=false){if(resetScores){player.score=0;ui.you.textContent='00';ui.rival.textContent='00';round=1}over=false;running=true;ui.start.classList.add('hidden');ui.roundOverlay.classList.add('hidden');player.health=100;player.ammo=12;player._reloading=false;player.reload=0;player.x=0;player.z=0;player.dodge=0;bot.x=(Math.random()-.5)*3;bot.z=13+Math.random()*3;bot.health=100;bot.state='alive';bot.fireTimer=1.5;setHealth(100);ui.ammo.textContent='12';ui.round.textContent=String(round).padStart(2,'0');showToast('GHOST ONLINE');}
  function begin(){startRound(false);canvas.requestPointerLock?.().catch?.(()=>{});}
  canvas.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){mouse.x=clamp(mouse.x+e.movementX,0,W.width);mouse.y=clamp(mouse.y+e.movementY,0,W.height)}else{mouse.x=e.clientX;mouse.y=e.clientY}});
  canvas.addEventListener('click',()=>{if(document.pointerLockElement!==canvas&&running)canvas.requestPointerLock?.().catch?.(()=>{});shoot()});
  document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement===canvas)document.body.classList.add('locked');else document.body.classList.remove('locked')});
  window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();if(['w','a','s','d',' ','r'].includes(k))e.preventDefault();keys.add(k);if(k==='r')reload();if(k===' ')dodge();if(k==='escape'&&running)showToast('MATCH PAUSED — PRESS ESC TO AIM')});window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  $('startBtn').addEventListener('click',begin);ui.next.addEventListener('click',()=>{const done=player.score>=3||Number(ui.rival.textContent)>=3;startRound(done)});
  $('soundBtn').addEventListener('click',()=>{soundOn=!soundOn;$('soundBtn').querySelector('b').textContent=soundOn?'ON':'OFF';if(soundOn)tone(440,.06,'triangle',.015)});
  $('mobileReload').addEventListener('pointerdown',e=>{e.preventDefault();reload()});$('fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();shoot()});
  const touchMove={x:0,y:0};const joystick=$('joystick'),knob=$('joyKnob');let joyId=null;
  joystick.addEventListener('pointerdown',e=>{joyId=e.pointerId;joystick.setPointerCapture(joyId);moveJoy(e)});joystick.addEventListener('pointermove',e=>{if(e.pointerId===joyId)moveJoy(e)});function moveJoy(e){const r=joystick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),limit=r.width*.35,d=Math.hypot(dx,dy),m=Math.min(d,limit),nx=d?dx/d:0,ny=d?dy/d:0;touchMove.x=nx*m/limit;touchMove.y=ny*m/limit;knob.style.left=`calc(50% + ${nx*m}px)`;knob.style.top=`calc(50% + ${ny*m}px)`}function endJoy(){joyId=null;touchMove.x=0;touchMove.y=0;knob.style.left='50%';knob.style.top='50%'}joystick.addEventListener('pointerup',endJoy);joystick.addEventListener('pointercancel',endJoy);
  // On touch, aiming is centered; movement joystick shifts the rival into the sights.
  document.addEventListener('touchstart',()=>{if(innerWidth<700){mouse.x=W.width*.5;mouse.y=W.height*.42}}, {passive:true});
  window.addEventListener('resize',resize);resize();mouse.x=W.width*.5;mouse.y=W.height*.42;requestAnimationFrame(frame);
})();
