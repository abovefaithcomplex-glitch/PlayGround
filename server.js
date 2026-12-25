const http = require('http');
const fs = require('fs');
const path = require('path');

const port = Number(process.env.PORT || 3002);
const publicDir = __dirname;
const rooms = new Map();

const mime = { '.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml' };

function serve(req, res) {
  let pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(publicDir, pathname));
  if (!file.startsWith(publicDir)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store' });
    res.end(data);
  });
}

const server = http.createServer(serve);

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  const accept = require('crypto').createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');

  let roomCode = null;
  let playerId = null;

  socket.on('data', buf => {
    const messages = decodeFrames(buf);
    for (const text of messages) {
      let msg;
      try { msg = JSON.parse(text); } catch { continue; }
      if (msg.t === 'join') {
        roomCode = String(msg.room || 'AUTO').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8) || 'AUTO';
        playerId = msg.id;
        if (!rooms.has(roomCode)) rooms.set(roomCode, new Map());
        const room = rooms.get(roomCode);
        if (room.size >= 2 && !room.has(playerId)) { send(socket,{t:'full'}); continue; }
        room.set(playerId, socket);
        send(socket,{t:'joined',room:roomCode,players:[...room.keys()]});
        broadcast(room,{t:'presence',players:[...room.keys()]},socket);
      } else if (roomCode && rooms.has(roomCode)) {
        if (msg.t === 'state') msg.id = playerId;
        broadcast(rooms.get(roomCode), msg, socket);
      }
    }
  });

  socket.on('close', () => leave());
  socket.on('error', () => leave());
  function leave() {
    if (!roomCode || !playerId) return;
    const room = rooms.get(roomCode);
    if (!room) return;
    room.delete(playerId);
    broadcast(room,{t:'left',id:playerId,players:[...room.keys()]});
    if (!room.size) rooms.delete(roomCode);
  }
});

function decodeFrames(buf) {
  const out=[];
  let i=0;
  while (i+2 <= buf.length) {
    const first=buf[i++], opcode=first & 15, masked=!!(buf[i]&128);
    let len=buf[i++] & 127;
    if (len===126) { if(i+2>buf.length)break; len=buf.readUInt16BE(i); i+=2; }
    else if (len===127) { if(i+8>buf.length)break; len=Number(buf.readBigUInt64BE(i)); i+=8; }
    let mask=null;
    if(masked){if(i+4>buf.length)break;mask=buf.slice(i,i+4);i+=4}
    if(i+len>buf.length)break;
    let data=buf.slice(i,i+len);i+=len;
    if(masked){for(let n=0;n<data.length;n++)data[n]^=mask[n%4]}
    if(opcode===8)return out;
    if(opcode===1)out.push(data.toString());
  }
  return out;
}

function encodeFrame(text) {
  const data=Buffer.from(text);
  let header;
  if(data.length<126) header=Buffer.from([0x81, data.length]);
  else if(data.length<65536){header=Buffer.alloc(4);header[0]=0x81;header[1]=126;header.writeUInt16BE(data.length,2)}
  else {header=Buffer.alloc(10);header[0]=0x81;header[1]=127;header.writeBigUInt64BE(BigInt(data.length),2)}
  return Buffer.concat([header,data]);
}
function send(socket,msg){if(!socket.destroyed)socket.write(encodeFrame(JSON.stringify(msg)))}
function broadcast(room,msg,except=null){for(const socket of room.values())if(socket!==except)send(socket,msg)}

server.listen(port, '0.0.0.0', () => console.log(`LAST LIGHT server: http://localhost:${port}`));
