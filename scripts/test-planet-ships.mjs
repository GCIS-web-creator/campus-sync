import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { DEFAULT_SHIP_ID, SHIPS, parseShipId, readSelectedShip, subscribeSelectedShip, writeSelectedShip } from '../lib/ship-selection.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the vessels are offered and unknown values fall back to the red explorer', () => {
  assert.deepEqual(SHIPS.map((ship) => ship.id), ['crimson', 'cerberus', 'stella', 'chryso', 'imperial', 'zephyros', 'kazekiri', 'boreas', 'aardvark', 'falcon', 'thunderbolt', 'nighthawk', 'tomcat']);
  assert.equal(SHIPS[1].name, 'ケルベロス・オウガレア');
  assert.equal(SHIPS[2].name, 'コンカラニステラ');
  assert.equal(SHIPS[3].name, 'クリソレビル');
  assert.equal(SHIPS[4].name, 'インペリアル級探査艦');
  assert.equal(parseShipId('cerberus'), 'cerberus');
  assert.equal(parseShipId('imperial'), 'imperial');
  assert.equal(parseShipId('unknown'), DEFAULT_SHIP_ID);
  assert.equal(parseShipId(null), 'crimson');
});

test('the choice holds and notifies even without browser storage', () => {
  assert.equal(readSelectedShip(), 'crimson');
  let calls = 0;
  const stop = subscribeSelectedShip(() => { calls += 1; });
  writeSelectedShip('imperial');
  assert.equal(readSelectedShip(), 'imperial');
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
  assert.match(read('components/planet-world/vessel-factory.ts'), /ship === 'imperial'/);
  assert.match(read('components/planet-world/vessel-factory.ts'), /makeImperialExplorationVessel/);
  assert.match(read('components/planet-world/imperial-exploration-vessel.ts'), /loadImperialExplorerGLB/);
});

test('the fifth vessel is a non-weapon explorer with scan animation and engine thrust only', () => {
  const source = read('components/planet-world/ImperialExplorationVessel.tsx');
  const builder = read('components/planet-world/imperial-exploration-vessel.ts');
  assert.match(source, /sensorDome/);
  assert.match(source, /equipmentBay/);
  assert.match(source, /scannerRings/);
  assert.match(source, /ship\.userData\.setThrust/);
  assert.doesNotMatch(source, /missile|rocket|cannon|projectile|warhead|launch cell|中性子砲|ミサイル|ロケット|砲塔/i);
  assert.match(builder, /model\.rotation\.y = Math\.PI/);
  assert.match(builder, /VOYAGE_SCALE\.spacecraftLength \/ 100/);
  assert.match(builder, /model\.userData\.setThrust\(thrust\)/);
});

test('the supplied GLB is regenerated from the canonical checked source pack', () => {
  const glb = readFileSync(new URL('../public/models/imperial-explorer.glb', import.meta.url));
  assert.equal(glb.length, 32544);
  assert.equal(createHash('sha256').update(glb).digest('hex'), 'd652b48119b6706b02b9aece0637bd5a1f807fd2f34d1bd6f564471bdaf0e698');
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(4), 2);
  assert.equal(glb.readUInt32LE(8), glb.length);
});
