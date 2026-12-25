import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Drive the bundle's real phase integrator and painter with a simulated clock.
const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const start = source.indexOf('const PHI =');
const end = source.indexOf('function RailSky(', start);
assert.ok(start > 0 && end > start);
const { advanceSky, paintSky, stretchDock, dockOutline } = new Function(
  source.slice(start, end) + '\nreturn { advanceSky, paintSky, stretchDock, dockOutline };'
)();

test('dock stretches continuously beyond the last stop and stays bounded', () => {
  for (const width of [128, 180, 260]) {
    const end = 1 + 38 / width;
    for (const value of [0, .25, .98, 1]) assert.equal(stretchDock(value, end), value);
    let previous = 0;
    for (let x = 1; x <= 500; x++) {
      const offset = (stretchDock(1 + x / width, end) - 1) * width;
      assert.ok(offset >= previous && offset < 18);
      if (x === 38) assert.ok(offset > 7 && offset < 9);
      previous = offset;
    }
    assert.equal(stretchDock(3, 1), 1);
  }
});

test('dock outline stays symmetric and closes into the 30px button', () => {
  for (let d = 38; d >= 0; d -= .25) {
    const path = dockOutline(d, 15 + 2.4 * Math.min(1, d / 12), 15);
    const coords = path.split(' ').filter(s => !/^[A-Z]$/.test(s)).map(Number);
    assert.ok(coords.every(Number.isFinite));
    const [a, y, u, cy, v, cz, b, z] = coords;
    assert.ok(a <= u && u <= v && v <= b && cy < 0 && cz < 0);
    assert.deepEqual(coords.slice(15, 21), [v, -cz, u, -cy, a, -y]);
    if (!d) assert.ok(a === 0 && b === 0 && y === -15 && z === -15);
  }
});

function state(overrides) {
  return { time: 0, wind: 0, orbit: 0, wash: 0, fast: 0, peak: 0, goal: 0, ...overrides };
}

function particles(s, visible) {
  const points = [];
  paintSky({
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() {}, beginPath() {}, fill() {},
    arc(x, y) { points.push({ x, y }); }
  }, visible + 15, s);
  return points;
}

test('ordinary Fast levels show sparse particles proportional to visible length', () => {
  const s = state({ fast: 1 });
  for (let i = 0; i < 180; i++) {
    const counts = [0, 30, 60, 90, 120, 150].map(width => particles(s, width).length);
    assert.deepEqual(counts.slice(0, 2), [0, 0]);
    assert.ok(counts[2] <= 2 && counts[3] <= 6);
    assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
    advanceSky(s, 1 / 60, true, false, false);
  }
  assert.equal(particles(state(), 150).length, 0);
});

test('Ultra drifts without Fast and accelerates left without resetting phase', () => {
  const s = state({ peak: 1 });
  const before = particles(s, 180);
  for (let i = 0; i < 30; i++) advanceSky(s, 1 / 60, false, true, false);
  assert.notDeepEqual(particles(s, 180), before);
  assert.equal(s.wind, 0);
  advanceSky(s, 1 / 60, true, true, false);
  assert.ok(s.wind > 0 && s.wind < 1);
  for (let i = 0; i < 60; i++) advanceSky(s, 1 / 60, true, true, false);
  const wind = s.wind;
  assert.ok(wind > 90 && wind < 107);
  advanceSky(s, 1 / 60, false, true, false);
  assert.ok(s.wind > wind && s.fast > .5);
});

test('Persistent keeps a long moving gap for a full turn at both speeds', () => {
  for (const fast of [0, 1]) {
    const s = state({ goal: 1, fast });
    const seconds = fast ? 12 : 18;
    const sectors = new Set();
    for (let i = 0; i < seconds * 30; i++) {
      const dots = particles(s, 218);
      advanceSky(s, 1 / 30, fast, false, true);
      const next = particles(s, 218);
      assert.equal(dots.length, 22);
      // Measure the empty arc in the actual drawing, including the wrap at ±π.
      const angles = dots.map(({ x, y }) => Math.atan2((y - 13) / 7.5, (x - 109) / 94))
        .sort((a, b) => a - b);
      const gaps = angles.map((a, j) => (angles[j + 1] ?? angles[0] + 2 * Math.PI) - a);
      const gap = Math.max(...gaps);
      assert.ok(gap > .46 * Math.PI && gap < .86 * Math.PI);
      const centre = angles[gaps.indexOf(gap)] + gap / 2;
      sectors.add(Math.floor(centre / (Math.PI / 2) + 4) % 4);
      dots.forEach(({ x, y }, j) => {
        if (Math.abs(x - 109) < 55) assert.ok(Math.abs(y - 13) > 3.5);
        if (y < 11) assert.ok(next[j].x > x);
        if (y > 15) assert.ok(next[j].x < x);
      });
    }
    assert.equal(sectors.size, 4);
    assert.ok(Math.abs(s.orbit - 2 * Math.PI) < 1e-6);
  }
});

test('toggling Fast eases between speeds without jumping or restarting the arc', () => {
  const s = state({ goal: 1, orbit: 3.5 });
  for (const fast of [true, false]) {
    const before = s.orbit;
    advanceSky(s, 1 / 60, fast, false, true);
    const rate = (s.orbit - before) * 60;
    assert.ok(rate > 2 * Math.PI / 18 && rate < 2 * Math.PI / 12);
    for (let i = 0; i < 60; i++) advanceSky(s, 1 / 60, fast, false, true);
  }
});
