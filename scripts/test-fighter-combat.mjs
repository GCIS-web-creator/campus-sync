import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTarget, createCombat, cycleWeapon, dropFlares, predictImpact, shoot, stepCombat, stores,
} from '../lib/fighter-combat.ts';
import { airStartState, startScenario } from '../lib/fighter-scenarios.ts';
import { allowedItems, defaultLoadout, parseLoadout } from '../lib/ship-loadout.ts';
import { FIGHTER_CEILING_KM, altitudeKm, makeAirport, stepAtmosphericFlight } from '../lib/planet-spaceport.ts';

// A flat world 6371 km below the aircraft, with "up" along +y.
const R = 6371;
const world = { height: (p) => Math.hypot(p.x, p.y, p.z) - R, random: () => 0.5 };
const own = (altitude = 1, speed = 0.4) => ({ pos: { x: 0, y: R + altitude, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 }, right: { x: 1, y: 0, z: 0 }, speed, flying: true });
const run = (combat, ship, seconds, triggers = { gun: false, fire: false }) => {
  for (let t = 0; t < seconds; t += 0.02) { shoot(combat, ship, triggers, false, world.random); stepCombat(combat, ship, 0.02, world); }
};

test('exclusive equipment stays on its own aircraft', () => {
  assert.ok(allowedItems('tomcat', 'mid').includes('phoenix'));
  assert.ok(!allowedItems('falcon', 'mid').includes('phoenix'));
  assert.equal(parseLoadout({ mid: 'phoenix' }, 'falcon').mid, defaultLoadout('falcon').mid);
  assert.equal(stores('nighthawk', defaultLoadout('nighthawk')).gun, undefined);
  assert.ok(stores('thunderbolt', defaultLoadout('thunderbolt')).gun > stores('falcon', defaultLoadout('falcon')).gun);
});

test('the cannon destroys a balloon straight ahead', () => {
  const combat = createCombat('falcon', defaultLoadout('falcon'), 'range');
  addTarget(combat, 'balloon', { x: 0, y: R + 1, z: -0.8 });
  run(combat, own(), 2, { gun: true, fire: false });
  assert.equal(combat.targets.length, 0);
  assert.equal(combat.result, 'success');
});

test('a locked missile turns on to an off-axis target', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'range');
  combat.selected = 'aam';
  addTarget(combat, 'balloon', { x: 0.8, y: R + 1.3, z: -2.5 });
  const ship = own();
  run(combat, ship, 1.5);
  shoot(combat, ship, { gun: false, fire: true }, true, world.random);
  run(combat, ship, 8);
  assert.equal(combat.targets.length, 0);
});

test('bombs land where the reticle says', () => {
  const combat = createCombat('aardvark', defaultLoadout('aardvark'), 'free');
  combat.selected = 'bomb';
  const ship = own(0.8);
  const point = predictImpact(ship, 'bomb', world.height);
  assert.ok(point && point.z < -2);
  shoot(combat, ship, { gun: false, fire: true }, true, world.random);
  let blast = null;
  for (let t = 0; t < 20 && !blast; t += 0.02) blast = stepCombat(combat, ship, 0.02, world)[0] ?? null;
  assert.ok(Math.hypot(blast.pos.x - point.x, blast.pos.z - point.z) < 0.1);
});

test('flares pull an enemy missile away, and without them it hits', () => {
  for (const flares of [false, true]) {
    const combat = createCombat('kazekiri', defaultLoadout('kazekiri'));
    const ship = own();
    combat.shots.push({ id: 99, weapon: 'aam', hostile: true, pos: { x: 0, y: R + 1, z: 1.5 }, vel: { x: 0, y: 0, z: -0.8 }, age: 0, target: 'own', damage: 28 });
    if (flares) dropFlares(combat, ship, () => 0.1);
    run(combat, { ...ship, speed: 0 }, 6);
    assert.equal(combat.hp < 100, !flares);
  }
});

test('weapon cycling skips stores the aircraft does not carry', () => {
  const combat = createCombat('nighthawk', defaultLoadout('nighthawk'));
  const seen = new Set();
  for (let i = 0; i < 6; i += 1) { cycleWeapon(combat); seen.add(combat.selected); }
  assert.deepEqual([...seen].sort(), ['bomb', 'lgb']);
});

test('drones chase and shoot, and every mode starts with targets', () => {
  const airport = makeAirport('t', 'test', 20, 0);
  for (const mode of ['range', 'drone', 'ground', 'canyon']) {
    const { combat, state } = startScenario(airport, 'zephyros', defaultLoadout('zephyros'), mode);
    assert.ok(combat.targets.length > 0, mode);
    assert.equal(state.grounded, false);
  }
  const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'drone');
  addTarget(combat, 'drone', { x: 0, y: R + 1, z: 2.5 }, { x: 0, y: 0, z: -0.2 });
  let ship = own(1, 0.1);
  let shot = false;
  for (let t = 0; t < 20; t += 0.02) {
    ship = { ...ship, pos: { ...ship.pos, z: ship.pos.z - 0.1 * 0.02 } };
    stepCombat(combat, ship, 0.02, world);
    shot ||= combat.shots.some((s) => s.hostile);
  }
  assert.ok(shot);
});

test('fighters cannot climb out of the atmosphere', () => {
  const airport = makeAirport('t', 'test', 20, 0);
  let state = airStartState(airport, 0, 0, 13, 0.8);
  for (let t = 0; t < 400; t += 0.05) {
    const step = stepAtmosphericFlight(state, { dtSeconds: 0.05, pitch: 1, turn: 0, throttle: 1, brake: false, afterburner: true, fighter: { roll: 0, yaw: 0, gearDown: false, flapsTarget: 0, override: false } }, airport, 0.002);
    assert.notEqual(step.event, 'exit');
    state = step.state;
    if (state.failure) break;
    assert.ok(altitudeKm(state.position) < FIGHTER_CEILING_KM + 0.5, String(altitudeKm(state.position)));
  }
});
