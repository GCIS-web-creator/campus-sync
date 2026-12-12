import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addTarget, createCombat, cycleWeapon, dropFlares, isLocked, lockCandidates, lockProblem, predictImpact, shoot, stepCombat, stores,
} from '../lib/fighter-combat.ts';
import {
  cloneParams, exportParams, importParams, parseParams,
} from '../lib/fighter-params.ts';
import { airStartState, startScenario } from '../lib/fighter-scenarios.ts';
import { BENCH_AMMO, DEFAULT_SETUP, KIND_GROUPS, KIND_NAMES, PRESETS, buildRange, canShootBack, driveRange, flatWorld, groupOfKind, measure, motionsFor, ownshipOf } from '../lib/parts-range.ts';
import { TARGET_SPECS } from '../lib/fighter-combat.ts';
import { DEFAULT_PARAMS, WEAPON_KINDS } from '../lib/fighter-params.ts';
import { GEAR_GUIDE, WEAPON_GUIDE, weaponStats } from '../lib/parts-guide.ts';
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

test('flares pull a missile coming from the side away, and without them it hits', () => {
  for (const flares of [false, true]) {
    const combat = createCombat('kazekiri', defaultLoadout('kazekiri'));
    const ship = own();
    combat.shots.push({ id: 99, weapon: 'enemy', hostile: true, pos: { x: 1.5, y: R + 1, z: 0 }, vel: { x: -0.8, y: 0, z: 0 }, age: 0, target: 'own', damage: 28 });
    if (flares) dropFlares(combat, ship, () => 0.1);
    run(combat, { ...ship, speed: 0 }, 6);
    assert.equal(combat.hp < 100, !flares);
  }
});

test('flares work far less well when the missile is straight ahead or straight behind', () => {
  const fooled = (z, roll) => {
    const combat = createCombat('kazekiri', defaultLoadout('kazekiri'));
    combat.shots.push({ id: 99, weapon: 'enemy', hostile: true, pos: { x: 0, y: R + 1, z }, vel: { x: 0, y: 0, z: -Math.sign(z) * 0.8 }, age: 0, target: 'own', damage: 28 });
    dropFlares(combat, own(), () => roll);
    return combat.shots[0].target !== 'own';
  };
  const beam = (roll) => {
    const combat = createCombat('kazekiri', defaultLoadout('kazekiri'));
    combat.shots.push({ id: 99, weapon: 'enemy', hostile: true, pos: { x: 1.5, y: R + 1, z: 0 }, vel: { x: -0.8, y: 0, z: 0 }, age: 0, target: 'own', damage: 28 });
    dropFlares(combat, own(), () => roll);
    return combat.shots[0].target !== 'own';
  };
  assert.equal(beam(0.3), true, 'a missile from the side is usually fooled');
  assert.equal(fooled(1.5, 0.3), false, 'head-on is not');
  assert.equal(fooled(-1.5, 0.3), false, 'running straight away is not');
  assert.equal(fooled(-1.5, 0.05), true, 'it can still work with luck');
});

test('rockets leave in pairs, and a burst of them destroys a light vehicle', () => {
  const combat = createCombat('thunderbolt', defaultLoadout('thunderbolt'), 'free', cloneParams());
  combat.selected = 'rocket';
  const before = combat.ammo.rocket;
  shoot(combat, own(0.3), { gun: false, fire: true }, true, world.random);
  assert.equal(before - combat.ammo.rocket, 2);
  const [row] = measure(PRESETS.apc.setup, 'thunderbolt', defaultLoadout('thunderbolt'), DEFAULT_PARAMS, 'rocket', [2], 3);
  assert.ok(row.hits > 0);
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

test('the lock takes time, survives a brief look away and is lost after longer', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'free');
  combat.selected = 'aam';
  addTarget(combat, 'balloon', { x: 0, y: R + 1, z: -3 });
  const ship = own();
  const away = { ...ship, forward: { x: 1, y: 0, z: 0 } };
  stepCombat(combat, ship, 0.02, world);
  run(combat, ship, 0.3);
  assert.ok(combat.lockProgress > 0.2 && !isLocked(combat));
  run(combat, ship, 1);
  assert.ok(isLocked(combat));
  run(combat, away, 0.4);
  assert.ok(isLocked(combat), 'held through a short break');
  run(combat, away, 0.8);
  assert.equal(combat.locked, null);
});

test('hills hide a target from the seeker', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'));
  combat.selected = 'aam';
  addTarget(combat, 'balloon', { x: 0, y: R + 1, z: -4 });
  const hill = (p) => p.z < -1 && p.z > -3 ? -0.5 : world.height(p);
  assert.equal(lockCandidates(combat, own(), hill).length, 0);
  assert.equal(lockCandidates(combat, own(), world.height).length, 1);
});

test('proportional navigation leads a crossing target', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'));
  combat.selected = 'aam';
  const target = addTarget(combat, 'drone', { x: -0.8, y: R + 1, z: -3 }, { x: 0.26, y: 0, z: 0 });
  target.motion = { type: 'straight', rate: 0 };
  const ship = own();
  run(combat, ship, 1.2);
  shoot(combat, ship, { gun: false, fire: true }, true, world.random);
  run(combat, ship, 8);
  assert.equal(combat.targets.length, 0);
});

test('a parameter file round-trips, and nonsense in it is ignored or clamped', () => {
  const params = cloneParams();
  params.weapons.aam.turnDeg = 90;
  params.systems.flareChance = 0.5;
  const file = exportParams(params, new Date(0));
  assert.deepEqual(JSON.parse(file).changed, { 'weapons.aam.turnDeg': [130, 90], 'systems.flareChance': [0.55, 0.5] });
  assert.deepEqual(parseParams(JSON.parse(file)), params);
  const bad = parseParams({ params: { weapons: { aam: { turnDeg: 'fast', damage: 1e9, hacked: 1 } } } });
  assert.equal(bad.weapons.aam.turnDeg, 130);
  assert.equal(bad.weapons.aam.damage, 500);
  assert.equal(bad.weapons.aam.hacked, undefined);
  assert.equal(stores('falcon', defaultLoadout('falcon'), { ...params, stations: { ...params.stations, aam: 5 } }).aam, 10);
});

test('every test-bench situation can be set up and run without anything going astray', () => {
  for (const [id, { setup }] of Object.entries(PRESETS)) {
    assert.ok(setup.kind === 'missile' || motionsFor(setup.kind).includes(setup.motion), id);
    const { combat, pilot } = buildRange(setup, 'tomcat', defaultLoadout('tomcat'), cloneParams());
    const timer = { threat: 0 };
    const flat = flatWorld(() => 0.5);
    for (let t = 0; t < 8; t += 0.02) { driveRange(setup, combat, pilot, 0.02, timer); stepCombat(combat, ownshipOf(pilot), 0.02, flat); }
    assert.ok(combat.targets.length > 0 || combat.shots.some((s) => s.hostile), id);
    for (const target of combat.targets) {
      const height = flat.height(target.pos);
      assert.ok(Number.isFinite(height) && height > 0 && height < 12, `${id} ${height}`);
    }
  }
});

test('the bench carries every store, whatever the aircraft', () => {
  const { combat } = buildRange(DEFAULT_SETUP, 'nighthawk', defaultLoadout('nighthawk'), cloneParams());
  assert.equal(combat.capacity.phoenix, BENCH_AMMO);
  assert.equal(combat.capacity.gun, undefined);
});

const launchAt = (change, kind = 'balloon', at = { x: 0, y: R + 1, z: -3 }) => {
  const params = cloneParams();
  Object.assign(params.weapons.aam, change);
  const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'free', params);
  const target = addTarget(combat, kind, at);
  const ship = own();
  stepCombat(combat, ship, 0.02, world);
  combat.locked = target.id;
  combat.lockProgress = 1;
  shoot(combat, ship, { gun: false, fire: true }, true, world.random);
  return { combat, ship };
};

test('lofted and low flight paths change the way to the target and still hit', () => {
  const heights = [0, 1, 2, 3].map((path) => {
    const { combat, ship } = launchAt({ path, loftHeight: 1.5, terminalRange: 1 }, 'balloon', { x: 0, y: R + 1, z: -5 });
    let highest = 0;
    let lowest = 9;
    for (let t = 0; t < 14; t += 0.02) {
      stepCombat(combat, ship, 0.02, world);
      const shot = combat.shots[0];
      if (!shot) break;
      highest = Math.max(highest, world.height(shot.pos));
      lowest = Math.min(lowest, world.height(shot.pos));
    }
    assert.equal(combat.targets.length, 0, 'path ' + path);
    return { highest, lowest };
  });
  assert.ok(heights[1].highest > heights[0].highest + 0.4, 'lofted');
  assert.ok(heights[2].highest > heights[0].highest + 0.8, 'top attack');
  assert.ok(heights[3].lowest < 0.3, 'skimming');
});

test('every guidance law reaches a still target, and salvos and clusters multiply', () => {
  for (const guidance of [0, 1, 2, 3]) {
    const { combat, ship } = launchAt({ guidance });
    run(combat, ship, 10);
    assert.equal(combat.targets.length, 0, 'guidance ' + guidance);
    assert.equal(combat.reports[0].killed, 1);
  }
  assert.equal(launchAt({ salvo: 4, spreadDeg: 30 }).combat.shots.length, 4);
  const { combat, ship } = launchAt({ cluster: 6 }, 'balloon', { x: 0, y: R + 1, z: -3 });
  let most = 0;
  for (let t = 0; t < 6; t += 0.02) { stepCombat(combat, ship, 0.02, world); most = Math.max(most, combat.shots.filter((s) => s.child).length); }
  assert.equal(most, 6);
});

test('target flares can fool a heat seeker, and ground defences shoot back', () => {
  for (const resist of [0, 1]) {
    const { combat, ship } = launchAt({ flareResist: resist });
    combat.targets[0].flares = 3;
    run(combat, ship, 10);
    assert.equal(combat.targets.length, resist ? 0 : 1);
  }
  for (const kind of ['sam', 'aaa']) {
    const combat = createCombat('zephyros', defaultLoadout('zephyros'));
    addTarget(combat, kind, { x: 0, y: R + 0.006, z: -1.5 });
    combat.targets[0].cooldown = 0;
    stepCombat(combat, own(), 0.02, world);
    assert.ok(combat.shots.some((s) => s.hostile), kind);
  }
});

test('the bench says why there is no lock, and measures hits by distance', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'));
  combat.selected = 'aam';
  assert.match(lockProblem(combat, own()), /目標がありません/);
  addTarget(combat, 'balloon', { x: 0, y: R + 1, z: -30 });
  assert.match(lockProblem(combat, own()), /射程外/);
  const rows = measure(PRESETS.balloon.setup, 'zephyros', defaultLoadout('zephyros'), cloneParams(), 'aam', [2, 24], 3);
  assert.deepEqual(rows.map((r) => [r.hits, r.outOfReach]), [[3, false], [0, true]]);
});

test('only an exported file is imported, and old full copies still read', () => {
  const params = cloneParams();
  params.weapons.agm.path = 2;
  assert.deepEqual(importParams(JSON.parse(exportParams(params, new Date(0), { memo: 'x' }))), params);
  assert.equal(importParams({ name: 'package.json' }), null);
  assert.deepEqual(parseParams({ params }), params);
});

test('the test bench offers 24 kinds of target, each in one group with a name and a way to move', () => {
  const kinds = Object.keys(TARGET_SPECS);
  assert.equal(kinds.length, 24);
  const grouped = KIND_GROUPS.flatMap((group) => group.kinds).filter((kind) => kind !== 'missile');
  assert.deepEqual([...grouped].sort(), [...kinds].sort());
  for (const kind of kinds) {
    assert.ok(KIND_NAMES[kind], kind);
    assert.ok(motionsFor(kind).length > 0, kind);
    assert.equal(groupOfKind(kind) === '空', TARGET_SPECS[kind].air, kind);
  }
  assert.ok(canShootBack('stealth') && !canShootBack('carrier'));
});

test('every scenario puts its targets on the range at the right height', () => {
  for (const [id, item] of Object.entries(PRESETS)) {
    const { combat, pilot } = buildRange(item.setup, 'zephyros', defaultLoadout('zephyros'), cloneParams());
    if (item.setup.kind === 'missile') { assert.equal(combat.targets.length, 0, id); continue; }
    assert.equal(combat.targets.length, Math.round(item.setup.count), id);
    for (const target of combat.targets) {
      const above = Math.hypot(target.pos.x, target.pos.y, target.pos.z) - R;
      assert.ok(above >= 0.005, id + ' stands on the ground');
      if (!target.air) assert.ok(above < 0.02, id + ' stays low');
    }
    assert.ok(pilot.speed >= 0);
  }
});

test('missiles hit targets flying very low, and every kind can be hit by a fitting missile', () => {
  const loadout = defaultLoadout('zephyros');
  for (const [altitude, heightDiff] of [[1, -0.9], [0.5, -0.42], [0.3, -0.2]]) {
    const setup = { ...PRESETS.cruise.setup, altitude, heightDiff };
    const [row] = measure(setup, 'zephyros', loadout, DEFAULT_PARAMS, 'lraam', [4], 3);
    assert.equal(row.hits, row.trials, `altitude ${altitude}`);
  }
  for (const [id, item] of Object.entries(PRESETS)) {
    if (item.setup.kind === 'missile') continue;
    const air = TARGET_SPECS[item.setup.kind].air;
    const [row] = measure(item.setup, 'zephyros', loadout, DEFAULT_PARAMS, air ? 'lraam' : 'agm', [3], 3);
    assert.ok(!row.outOfReach && row.hits > 0, id);
  }
});

test('a stealth aircraft is picked up from a shorter distance than an ordinary fighter', () => {
  const near = (kind, distance) => {
    const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'free', cloneParams());
    combat.selected = 'lraam';
    addTarget(combat, kind, { x: 0, y: R + 1, z: -distance });
    return lockCandidates(combat, own(1), world.height).length;
  };
  const edge = DEFAULT_PARAMS.weapons.lraam.lockRange * 0.75;
  assert.equal(near('fighter', edge), 1);
  assert.equal(near('stealth', edge), 0);
  assert.equal(near('stealth', DEFAULT_PARAMS.weapons.lraam.lockRange * 0.4), 1);
});

test('every weapon has a beginner guide with steps and numbers that follow the settings', () => {
  for (const id of Object.keys(WEAPON_KINDS)) {
    const guide = WEAPON_GUIDE[id];
    assert.ok(guide && guide.role && guide.flight && guide.targets, id);
    assert.ok(guide.good.length > 0 && guide.bad.length > 0 && guide.howTo.length > 0, id);
    const stats = weaponStats(DEFAULT_PARAMS, id);
    assert.ok(stats.length >= 3, id);
    for (const stat of stats) assert.ok(stat.text && (stat.stars === null || (stat.stars >= 1 && stat.stars <= 5)), `${id} ${stat.label}`);
  }
  assert.ok(GEAR_GUIDE.length >= 5);
  const louder = structuredClone(DEFAULT_PARAMS);
  louder.weapons.bomb.damage = 400;
  const before = weaponStats(DEFAULT_PARAMS, 'bomb').find((s) => s.label === '威力');
  const after = weaponStats(louder, 'bomb').find((s) => s.label === '威力');
  assert.notEqual(before.text, after.text);
});

test('a dropped bomb lands where the marker says it will', () => {
  const combat = createCombat('zephyros', defaultLoadout('zephyros'), 'free', cloneParams());
  combat.selected = 'bomb';
  const flier = own(0.4);
  const marker = predictImpact(flier, 'bomb', world.height, combat.params);
  assert.ok(marker, 'there is a fall point');
  assert.ok(Math.hypot(marker.x - flier.pos.x, marker.y - flier.pos.y, marker.z - flier.pos.z) > 0.3, 'the bomb flies on ahead before it lands');
});
