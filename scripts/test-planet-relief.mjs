import assert from 'node:assert/strict';
import test from 'node:test';
import { RELIEF_HEIGHT, RELIEF_MAX_KM, RELIEF_WIDTH, createRelief, fillRelief, reliefKmAt } from '../lib/planet-relief.ts';

// A synthetic 512x256 map: sea on the left, dark forest inland on the right, a dry plain strip, ice caps.
const W = 512;
const H = 256;
const rgba = new Uint8ClampedArray(W * H * 4);
const paint = (x, y, [r, g, b]) => { const at = (y * W + x) * 4; rgba[at] = r; rgba[at + 1] = g; rgba[at + 2] = b; rgba[at + 3] = 255; };
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    let color = [12, 60, 84];
    if (x >= 256) color = [30, 80, 40];
    if (x >= 400 && x < 450) color = [156, 180, 108];
    if (y < 14 || y > H - 15) color = [228, 252, 228];
    paint(x, y, color);
  }
}
const relief = createRelief();
fillRelief(relief, rgba, W, H);
const at = (column, row) => relief.data[row * RELIEF_WIDTH + column];

test('sea is level and inland forest is high', () => {
  assert.equal(at(40, 64), 0);
  assert.ok(at(150, 64) > 0.8, 'inland dark forest should be highland, got ' + at(150, 64));
  assert.ok(Math.max(...relief.data) <= RELIEF_MAX_KM + 1e-6);
});

test('dry plains stay much lower than the forested highlands around them', () => {
  assert.ok(at(212, 64) < at(150, 64) * 0.6);
});

test('the coast rises gradually rather than as a wall', () => {
  const coast = [];
  for (let column = 124; column < 140; column += 1) coast.push(at(column, 64));
  for (let index = 1; index < coast.length; index += 1) assert.ok(coast[index] - coast[index - 1] < 1.2);
});

test('relief can be sampled in any direction and wraps around the planet', () => {
  const direction = (lon, lat) => {
    const phi = (lon + 180) * Math.PI / 180;
    const theta = (90 - lat) * Math.PI / 180;
    return [-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
  };
  const [x, y, z] = direction(35, 0);
  assert.ok(reliefKmAt(relief, x, y, z) > 0.8);
  const [ax, ay, az] = direction(-179.9, 0);
  const [bx, by, bz] = direction(179.9, 0);
  assert.ok(Math.abs(reliefKmAt(relief, ax, ay, az) - reliefKmAt(relief, bx, by, bz)) < 0.3);
  assert.equal(reliefKmAt(null, 1, 0, 0), 0);
  assert.ok(RELIEF_HEIGHT === 128);
});
