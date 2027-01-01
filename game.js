// All game rules. No networking here, so it can be tested directly.
const W = 1600, H = 1200, CELL = 40, COLS = W / CELL, ROWS = H / CELL, R = 14;
const DAY = 45, NIGHT = 50, SPEED = 180, BAG = 10;
const MAP = {
  W, H,
  walls: [[560,400,200,40],[840,400,200,40],[560,760,200,40],[840,760,200,40],
          [560,440,40,120],[560,640,40,120],[1000,440,40,120],[1000,640,40,120]],
  wardrobes: [[660,500],[940,500],[660,700]],
  stall: [800,940], bench: [930,700],
  bushes: [[150,150],[300,260],[180,420],[1350,160],[1450,330],[1250,280],
           [200,900],[340,1040],[150,1080],[1400,900],[1280,1060],[1480,1080]],
};
const KINDS = {
  lurker: { speed: 110, hint: 'Slow. It cannot find you in a wardrobe.' },
  hound:  { speed: 165, hint: 'It SMELLS hiders. Run or fight!' },
  ghost:  { speed: 95,  hint: 'Walks through walls. Wardrobes still work.' },
};
const PRICES = { trap: 30, flare: 80, heal: 20 };

const dist = (a, x, y) => Math.hypot(a.x - x, a.y - y);
const blocked = (x, y, r = R) => x < r || y < r || x > W - r || y > H - r ||
  MAP.walls.some(([wx, wy, w, h]) => x > wx - r && x < wx + w + r && y > wy - r && y < wy + h + r);

// Axis by axis, so you slide along walls.
function move(e, dx, dy, ghost) {
  const free = (x, y) => ghost || !blocked(x, y);
  if (free(e.x + dx, e.y)) e.x += dx;
  if (free(e.x, e.y + dy)) e.y += dy;
}

// Breadth-first search back from the target; returns the next point to walk to.
function nextStep(from, to) {
  const cell = p => Math.floor(p.y / CELL) * COLS + Math.floor(p.x / CELL);
  const centre = c => ({ x: (c % COLS) * CELL + CELL / 2, y: Math.floor(c / COLS) * CELL + CELL / 2 });
  const start = cell(from), goal = cell(to);
  if (start === goal) return to;
  const prev = new Map([[goal, goal]]), queue = [goal];
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % COLS, y = Math.floor(c / COLS);
    for (const [nx, ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
      const n = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || prev.has(n)) continue;
      const p = centre(n);
      if (blocked(p.x, p.y, 0)) continue;
      if (n === start) return centre(c);
      prev.set(n, c); queue.push(n);
    }
  }
  return to;
}

function createGame(random = Math.random) {
  const g = { players: new Map(), monsters: [], traps: [], bushes: MAP.bushes.map(() => 0),
    phase: 'day', time: DAY, night: 0, kind: null, msg: 'Day 1: pick berries, sell them, get ready.' };

  const fresh = () => ({ x: 760 + random() * 80, y: 580 + random() * 40, hp: 3, coins: 0, bag: 0,
    traps: 0, flare: false, hidden: false, cool: 0, safe: 0, dx: 0, dy: 0 });
  const list = () => [...g.players.values()];

  g.join = (id, name) => g.players.set(id, { id, name, ...fresh() });
  g.leave = id => { g.players.delete(id); if (!g.players.size) reset(); };
  g.input = (id, dx, dy) => {
    const p = g.players.get(id);
    if (!p || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const len = Math.hypot(dx, dy) || 1, k = len > 1 ? 1 / len : 1;
    p.dx = dx * k; p.dy = dy * k;
  };

  g.action = (id, type, item) => {
    const p = g.players.get(id);
    if (!p || p.hp <= 0 || g.phase === 'over') return;
    const near = ([x, y], d = 60) => dist(p, x, y) < d;
    if (type === 'use') {
      if (p.hidden) { p.hidden = false; return; }
      const w = MAP.wardrobes.find(w => near(w));
      if (w) { p.hidden = true; [p.x, p.y] = w; return; }
      const b = MAP.bushes.findIndex((b, i) => g.bushes[i] <= 0 && near(b));
      if (b >= 0 && p.bag < BAG) { p.bag++; g.bushes[b] = 12; return; }
      if (near(MAP.stall)) { p.coins += p.bag * 10; p.bag = 0; }
    } else if (type === 'buy' && near(MAP.bench, 90) && typeof item === 'string' && Object.hasOwn(PRICES, item) && p.coins >= PRICES[item]) {
      if (item === 'flare' && p.flare) return;
      if (item === 'heal' && p.hp >= 3) return;
      p.coins -= PRICES[item];
      if (item === 'trap') p.traps++;
      if (item === 'flare') p.flare = true;
      if (item === 'heal') p.hp++;
    } else if (type === 'trap' && p.traps > 0 && !p.hidden) {
      p.traps--; g.traps.push({ x: p.x, y: p.y });
    } else if (type === 'shoot' && p.flare && !p.hidden && p.cool <= 0) {
      const m = g.monsters.filter(m => dist(m, p.x, p.y) < 260)
        .sort((a, b) => dist(a, p.x, p.y) - dist(b, p.x, p.y))[0];
      if (!m) return;
      p.cool = 1; m.hp--; m.stun = Math.max(m.stun, 0.4);
    }
  };

  function reset() {
    for (const p of g.players.values()) Object.assign(p, fresh());
    Object.assign(g, { monsters: [], traps: [], phase: 'day', time: DAY, night: 0, kind: null,
      msg: 'Day 1: pick berries, sell them, get ready.' });
    g.bushes.fill(0);
  }

  function startNight() {
    g.phase = 'night'; g.time = NIGHT; g.night++;
    const kinds = Object.keys(KINDS);
    g.kind = kinds[Math.floor(random() * kinds.length)];
    g.msg = `SIREN! A ${g.kind.toUpperCase()} is coming. ${KINDS[g.kind].hint}`;
    const count = 1 + Math.floor(g.night / 3);
    g.monsters = Array.from({ length: count }, (_, i) =>
      ({ x: i % 2 ? W - 60 : 60, y: 620, hp: 4 + 2 * g.players.size, stun: 3 }));
  }

  function startDay(killed) {
    for (const p of list()) {
      if (p.hp > 0) p.coins += killed ? 60 : 30;
      else p.hp = 3;
      p.hidden = false;
    }
    g.monsters = []; g.phase = 'day'; g.time = DAY;
    g.msg = `Day ${g.night + 1}: ${killed ? 'monster defeated!' : 'you survived!'}`;
  }

  g.tick = dt => {
    if (!g.players.size) return;
    g.time -= dt;
    if (g.phase === 'over') { if (g.time <= 0) reset(); return; }
    g.bushes = g.bushes.map(t => Math.max(0, t - dt));
    for (const p of list()) {
      p.cool -= dt; p.safe -= dt;
      if (p.hp > 0 && !p.hidden) move(p, p.dx * SPEED * dt, p.dy * SPEED * dt);
    }
    if (g.phase === 'day') { if (g.time <= 0) startNight(); return; }

    const { speed } = KINDS[g.kind], ghost = g.kind === 'ghost';
    for (const m of g.monsters) {
      const trap = g.traps.findIndex(t => dist(m, t.x, t.y) < 30);
      if (trap >= 0) { g.traps.splice(trap, 1); m.stun = 3; m.hp -= 2; }
      m.stun -= dt;
      if (m.stun > 0) continue;
      const target = list().filter(p => p.hp > 0 && (!p.hidden || g.kind === 'hound'))
        .sort((a, b) => dist(m, a.x, a.y) - dist(m, b.x, b.y))[0];
      if (!target) continue;
      const to = ghost ? target : nextStep(m, target);
      const d = dist(m, to.x, to.y), step = Math.min(speed * dt, d);
      if (d > 0) move(m, (to.x - m.x) / d * step, (to.y - m.y) / d * step, ghost);
      if (dist(m, target.x, target.y) < 30 && target.safe <= 0) {
        target.hp--; target.safe = 2; target.hidden = false; m.stun = 1;
      }
    }
    g.monsters = g.monsters.filter(m => m.hp > 0);
    if (list().every(p => p.hp <= 0)) {
      g.phase = 'over'; g.time = 8; g.monsters = [];
      g.msg = `Everyone is down. You reached night ${g.night}.`;
    } else if (!g.monsters.length) startDay(true);
    else if (g.time <= 0) startDay(false);
  };

  g.state = () => ({ phase: g.phase, time: Math.ceil(g.time), night: g.night, kind: g.kind, msg: g.msg,
    players: list().map(({ id, name, x, y, hp, coins, bag, traps, flare, hidden }) =>
      ({ id, name, x, y, hp, coins, bag, traps, flare, hidden })),
    monsters: g.monsters, traps: g.traps, bushes: g.bushes.map(t => t <= 0) });

  return g;
}

module.exports = { createGame, MAP, PRICES, blocked, nextStep };
