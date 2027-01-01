const test = require('node:test');
const assert = require('node:assert');
const { createGame, MAP, blocked, nextStep } = require('./game');

const setup = (random = () => 0) => {
  const g = createGame(random);
  g.join(1, 'a');
  return [g, g.players.get(1)];
};
const run = (g, seconds) => { for (let i = 0; i < seconds * 20 && g.phase !== 'over'; i++) g.tick(0.05); };

test('pick, sell, buy', () => {
  const [g, p] = setup();
  for (const [x, y] of MAP.bushes.slice(0, 3)) { Object.assign(p, { x, y }); g.action(1, 'use'); }
  assert.equal(p.bag, 3);
  [p.x, p.y] = MAP.stall; g.action(1, 'use');
  assert.equal(p.coins, 30);
  [p.x, p.y] = MAP.bench; g.action(1, 'buy', 'trap');
  assert.deepEqual([p.coins, p.traps], [0, 1]);
});

test('bad input is ignored', () => {
  const [g, p] = setup();
  p.coins = 999; [p.x, p.y] = MAP.bench;
  g.action(1, 'buy', 'toString'); g.action(1, 'buy', { toString: 1 }); g.input(1, NaN, 'x');
  assert.deepEqual([p.coins, p.dx, p.dy], [999, 0, 0]);
});

test('walls stop players', () => {
  const [g, p] = setup();
  Object.assign(p, { x: 700, y: 600 }); g.input(1, 0, -1); run(g, 3);
  assert.ok(!blocked(p.x, p.y) && p.y >= 454);
});

test('monster finds a way into the house', () => {
  const m = { x: 100, y: 100 }, to = { x: 800, y: 600 };
  for (let i = 0; i < 2000 && Math.hypot(m.x - to.x, m.y - to.y) > 5; i++) {
    const n = nextStep(m, to), d = Math.hypot(n.x - m.x, n.y - m.y);
    m.x += (n.x - m.x) / d * Math.min(5, d); m.y += (n.y - m.y) / d * Math.min(5, d);
    assert.ok(!blocked(m.x, m.y));
  }
  assert.ok(Math.hypot(m.x - to.x, m.y - to.y) <= 5);
});

for (const [kind, roll, safe] of [['lurker', 0, true], ['hound', 0.4, false], ['ghost', 0.9, true]]) {
  test(`hiding from a ${kind}`, () => {
    const [g, p] = setup(() => roll);
    [p.x, p.y] = MAP.wardrobes[0]; g.action(1, 'use');
    run(g, 45 + 30);
    assert.equal(g.kind, kind);
    assert.equal(p.hp === 3, safe);
  });
}

test('game over then restart', () => {
  const [g, p] = setup(() => 0.4);
  run(g, 45 + 30);
  assert.equal(g.phase, 'over'); assert.equal(p.hp, 0);
  for (let i = 0; i < 9 * 20; i++) g.tick(0.05);
  assert.deepEqual([g.phase, g.night, p.hp], ['day', 0, 3]);
});
