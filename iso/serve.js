#!/usr/bin/env node
// The co-op server of the isometric build. Run: node iso/serve.js [port]. It needs Node and no packages.
// It serves the game's files, and it passes messages between one host and up to three guests. One server is one game.
// The host's browser runs the game; this only relays. Every message from the host goes to every guest. Every message from a guest goes to the host
// with the guest's number, 1 to 3, put in front, so no guest can speak as another. What the relay itself tells the host has 0 in front.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const ROOT = path.join(__dirname, '..'), PORT = +process.argv[2] || 8080, MAX = 16 << 20; // MAX: the largest message taken, in bytes
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };

const server = http.createServer((req, res) => {
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { p = '\0'; }
  if (p.includes('\0')) { res.writeHead(400).end(); return; }
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT + path.sep) || p.split('/').some(s => s.startsWith('.'))) { res.writeHead(403).end(); return; } // nothing from above the game's folder, and no dot files
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(data);
  });
});

// WebSocket, by hand: the handshake, and frames of text (1), bytes (2), close (8), ping (9) and pong (10).
let host = null; const guests = {}; // the guests' sockets by number
const frame = (op, data) => {
  const n = data.length; let h;
  if (n < 126) h = Buffer.from([0x80 | op, n]); else if (n < 65536) h = Buffer.from([0x80 | op, 126, n >> 8, n & 255]); else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([h, data]);
};
const text = (o, pre = '') => frame(1, Buffer.from(pre + JSON.stringify(o)));
const put = (sock, buf) => { if (sock.writableLength > MAX * 4) sock.destroy(); else sock.write(buf); }; // a browser too slow to keep up is dropped, not waited for

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'], q = new URL(req.url, 'http://x'), isHost = q.searchParams.has('host'); if (!key || q.pathname !== '/ws') { sock.destroy(); return; } // ?room= is for worker.js; one server here is one game
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  sock.setNoDelay(true); sock.on('error', () => {}); sock.on('end', () => sock.destroy()); // a browser that goes without a word is gone all the same
  const id = isHost ? 0 : [1, 2, 3].find(n => !guests[n]), why = isHost ? host && 'This server already has a host.' : !host ? 'No one hosts a game here yet.' : !id && 'The claim is full: four miners work it.';
  if (why) { sock.write(text({ t: 'no', why }, isHost ? '0' : '')); sock.end(frame(8, Buffer.alloc(0))); return; }
  if (isHost) host = sock; else { guests[id] = sock; sock.write(text({ t: 'id', n: id })); put(host, text({ t: 'hi', n: id }, '0')); }
  console.log(isHost ? 'The host is in.' : 'Miner ' + id + ' has joined.');

  let buf = Buffer.alloc(0), parts = [], size = 0, kind = 0;
  sock.on('data', d => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    for (;;) {
      if (buf.length < 2) return;
      let n = buf[1] & 127, o = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); o = 10; }
      if (!(buf[1] & 128) || (size += n) > MAX) { sock.destroy(); return; } // a browser masks every frame; what does not is no browser
      if (buf.length < o + 4 + n) { size -= n; return; }
      const mask = buf.subarray(o, o + 4), data = Buffer.from(buf.subarray(o + 4, o + 4 + n)), fin = buf[0] & 128, op = buf[0] & 15; for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
      buf = buf.subarray(o + 4 + n);
      if (op >= 8) { size -= n; if (op === 8) { sock.end(frame(8, Buffer.alloc(0))); return; } if (op === 9) sock.write(frame(10, data)); continue; }
      if (op) kind = op; parts.push(data); if (!fin) continue;
      const msg = parts.length === 1 ? parts[0] : Buffer.concat(parts); parts = []; size = 0;
      if (isHost) { const f = frame(kind, msg); for (const n in guests) put(guests[n], f); }
      else if (kind === 1 && host) put(host, frame(1, Buffer.concat([Buffer.from(String(id)), msg])));
    }
  });
  sock.on('close', () => {
    if (isHost) { if (host !== sock) return; host = null; for (const n in guests) guests[n].end(frame(8, Buffer.alloc(0))); console.log('The host has left. The game is over.'); }
    else if (guests[id] === sock) { delete guests[id]; if (host) put(host, text({ t: 'bye', n: id }, '0')); console.log('Miner ' + id + ' has left.'); }
  });
});

server.listen(PORT, () => {
  const lan = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address);
  console.log('Paystreak co-op server. Ctrl+C stops it.\n\n  The host opens    http://localhost:' + PORT + '/iso/?host\n' + ['localhost', ...lan].map(a => '  The others open   http://' + a + ':' + PORT + '/iso/?join').join('\n') + '\n');
});
