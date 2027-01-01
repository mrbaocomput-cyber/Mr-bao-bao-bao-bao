const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');
const { createGame, MAP, PRICES } = require('./game');

const MAX_PLAYERS = 8, MAX_ROOMS = 50, TICK = 50;
const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
const rooms = new Map();

const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] !== '/') return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page);
});
const wss = new WebSocketServer({ server, maxPayload: 512 });
let nextId = 1;
// Clients can send any JSON type; String() throws on some objects.
const text = (v, fallback) => (typeof v === 'string' && v) || fallback;

wss.on('connection', ws => {
  const id = nextId++;
  let game, code;
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && !game) {
      code = text(m.room, 'lobby').toLowerCase().slice(0, 12);
      let room = rooms.get(code);
      if (!room && rooms.size < MAX_ROOMS) rooms.set(code, room = { game: createGame(), sockets: new Set() });
      if (!room || room.sockets.size >= MAX_PLAYERS) return ws.close(1013, 'Room full');
      game = room.game;
      room.sockets.add(ws);
      game.join(id, text(m.name, 'Player').slice(0, 12));
      ws.send(JSON.stringify({ t: 'hello', id, map: MAP, prices: PRICES }));
    } else if (!game) return;
    else if (m.t === 'move') game.input(id, m.dx, m.dy);
    else game.action(id, m.t, m.item);
  });
  ws.on('close', () => {
    const room = game && rooms.get(code);
    if (!room) return;
    room.sockets.delete(ws);
    game.leave(id);
    if (!room.sockets.size) rooms.delete(code);
  });
});

setInterval(() => {
  for (const { game, sockets } of rooms.values()) {
    game.tick(TICK / 1000);
    const msg = JSON.stringify({ t: 'state', ...game.state() });
    for (const ws of sockets) if (ws.readyState === 1) ws.send(msg);
  }
}, TICK);

// Drop connections that vanished without closing, so they free their seat.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else { ws.alive = false; ws.ping(); }
  }
}, 30000);

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Night Siren on http://localhost:${port}`));
