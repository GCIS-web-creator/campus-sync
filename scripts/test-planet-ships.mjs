import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DEFAULT_SHIP_ID, SHIPS, parseShipId, readSelectedShip, subscribeSelectedShip, writeSelectedShip } from '../lib/ship-selection.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('five vessels are offered and unknown values fall back to the red explorer', () => {
  assert.deepEqual(SHIPS.map((ship) => ship.id), ['crimson', 'cerberus', 'stella', 'chryso', 'imperial']);
  assert.equal(SHIPS[1].name, 'ケルベロス・オウガレア');
  assert.equal(SHIPS[2].name, 'コンカラニステラ');
  assert.equal(SHIPS[3].name, 'クリソレビル');
  assert.equal(SHIPS[4].name, 'インペリアル探査艦');
  assert.equal(parseShipId('imperial'), 'imperial');
  assert.equal(parseShipId('cerberus'), 'cerberus');
  assert.equal(parseShipId('unknown'), DEFAULT_SHIP_ID);
  assert.equal(parseShipId(null), 'crimson');
});

test('the choice holds and notifies even without browser storage', () => {
  assert.equal(readSelectedShip(), 'crimson');
  let calls = 0;
  const stop = subscribeSelectedShip(() => { calls += 1; });
  writeSelectedShip('cerberus');
  assert.equal(readSelectedShip(), 'cerberus');
  stop();
  writeSelectedShip('crimson');
  assert.equal(calls, 1);
});

test('free flight, star voyage and warp all build the chosen vessel', () => {
  for (const name of ['FreeFlightSimulator', 'StarSystemVoyage', 'WarpSequence']) {
    assert.match(read(`components/planet-world/${name}.tsx`), /makeVessel\(renderer, resources\)/);
  }
  assert.match(read('components/Planet3DPanel.tsx'), /<ShipSelector \/>/);
  for (const model of ['cerberus-ogrea', 'conquerani-stella', 'chryso-levir']) {
    assert.match(read(`components/planet-world/${model}-vessel.ts`), /userData\.setThrust/);
  }
  assert.match(read('components/planet-world/imperial-explorer-vessel.ts'), /non-armed-exploration/);
  assert.match(read('components/planet-world/imperial-explorer-vessel.ts'), /createImperialExplorerHullGeometry/);
  assert.match(read('components/planet-world/imperial-explorer-mesh-data.ts'), /createImperialExplorerHullGeometry/);
});
