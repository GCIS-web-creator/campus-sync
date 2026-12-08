import assert from 'node:assert/strict';
import test from 'node:test';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM as R } from '../lib/planet-free-flight-physics.ts';
import { FIGHTER_LIMITS, G_GAME, stepFighter, FRESH_FIGHTER } from '../lib/fighter-flight.ts';
import { altitudeKm, approachState, makeAirport, stepAtmosphericFlight, GLIDE_ANGLE, LAND_RUNWAY } from '../lib/planet-spaceport.ts';

const airport = makeAirport('test', 'テスト', 33.4, -164.9);
const CLEARANCE = 0.01;
const stick = { roll: 0, yaw: 0, gearDown: false, flapsTarget: 0, override: false };
const base = { dtSeconds: 0.05, pitch: 0, turn: 0, throttle: 0, brake: false };

function fly(state, input, seconds, stopOn) {
  let current = state;
  for (let frame = 0; frame < seconds / 0.05; frame += 1) {
    const change = typeof input === 'function' ? input(current) : input;
    const stepped = stepAtmosphericFlight(current, { ...base, ...change, fighter: { ...stick, ...(change.fighter ?? {}) } }, airport, CLEARANCE);
    current = stepped.state;
    if (stepped.event === stopOn || stepped.event === 'failure') return { state: current, event: stepped.event };
  }
  return { state: current, event: 'none' };
}
const cruise = (speed, altKm = 6) => {
  const start = approachState(airport, CLEARANCE);
  const up = start.position;
  const len = Math.hypot(up.x, up.y, up.z);
  return { ...start, position: { x: up.x / len * (R + altKm), y: up.y / len * (R + altKm), z: up.z / len * (R + altKm) }, pitch: 0, speed, sink: 0 };
};
const heading = (s) => Math.atan2(s.heading.y, s.heading.x);

test('with a neutral stick the flight computer holds the flight path', () => {
  const start = cruise(0.6);
  const after = fly(start, { throttle: 0.27 }, 30).state;
  assert.ok(Math.abs(altitudeKm(after.position) - 6) < 0.25, 'altitude ' + altitudeKm(after.position));
  assert.ok(Math.abs(after.speed - 0.6) < 0.05);
});

test('a banked pull turns the aircraft at the rate lift allows, and loads it in g', () => {
  const start = cruise(0.6);
  const banked = fly(start, { throttle: 0.27, fighter: { roll: 1 } }, 0.5).state;
  assert.ok(Math.abs(banked.roll) > 0.5);
  let turning = banked;
  const first = turning.heading;
  turning = fly(turning, { throttle: 0.6, pitch: 1, fighter: { roll: 0 } }, 3).state;
  assert.ok(turning.g > 3 && turning.g <= FIGHTER_LIMITS.gMax + 1e-9, 'g ' + turning.g);
  const swing = Math.acos(Math.min(1, first.x * turning.heading.x + first.y * turning.heading.y + first.z * turning.heading.z));
  assert.ok(swing > 0.25, 'turned ' + swing);
});

test('g can never exceed the limit and the angle of attack stays inside its limit', () => {
  let state = { ...FRESH_FIGHTER, speed: 1, gamma: 0 };
  for (let i = 0; i < 100; i += 1) state = { ...state, ...stepFighter(state, { pitch: 1, roll: 0, yaw: 0, throttle: 1, afterburner: false, airbrake: false, gearDown: false, flapsTarget: 0, override: false }, 0.05, 2) };
  assert.ok(state.g <= FIGHTER_LIMITS.gMax + 1e-9);
  assert.ok(state.aoa <= FIGHTER_LIMITS.aoaLimit + 1e-9);
});

test('below stall speed the nose cannot hold the aircraft up and it sinks', () => {
  const slow = cruise(0.12);
  const after = fly(slow, { throttle: 0 }, 3).state;
  assert.ok(altitudeKm(after.position) < 5.95, 'alt ' + altitudeKm(after.position));
});

test('the override raises the nose past the limit and bleeds speed', () => {
  let state = { ...FRESH_FIGHTER, speed: 0.4, gamma: 0 };
  const controls = { pitch: 1, roll: 0, yaw: 0, throttle: 0, afterburner: false, airbrake: false, gearDown: false, flapsTarget: 0, override: true };
  for (let i = 0; i < 40; i += 1) state = { ...state, ...stepFighter(state, controls, 0.05, 2) };
  assert.ok(state.aoa + state.aoaExtra > FIGHTER_LIMITS.aoaLimit * 1.4);
  assert.ok(state.speed < 0.4);
});

test('landing needs the gear down and a gentle touchdown', () => {
  const noGear = fly(approachState(airport, CLEARANCE), {}, 200, 'touchdown');
  assert.equal(noGear.event, 'failure');
  assert.match(noGear.state.failure, /車輪|衝突|滑走路/);
  const hard = fly(approachState(airport, CLEARANCE), { fighter: { gearDown: true, flapsTarget: 1 } }, 200, 'touchdown');
  assert.equal(hard.event, 'failure');
  assert.match(hard.state.failure, /降下|滑走路|着水/);
});

test('a flared approach with gear and flaps lands on the land strip, and the brakes stop it', () => {
  const along = -4.2;
  const across = LAND_RUNWAY.acrossKm;
  const direction = { x: 0, y: 0, z: 0 };
  const sum = (a, b, k) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
  let d = sum(airport.up, airport.east, Math.tan(along / R));
  d = sum(d, airport.north, Math.tan(across / R));
  const len = Math.hypot(d.x, d.y, d.z);
  const height = CLEARANCE + 4.2 * Math.tan(3 * Math.PI / 180);
  const start = { position: { x: d.x / len * (R + height), y: d.y / len * (R + height), z: d.z / len * (R + height) }, heading: airport.east, pitch: -3 * Math.PI / 180, speed: 0.27, grounded: false, sink: 0.014, failure: null, gear: 1, flaps: 1 };
  void direction;
  const flare = (state) => {
    const above = altitudeKm(state.position) - CLEARANCE;
    return { pitch: above < 0.02 && state.sink > 0.005 ? 0.35 : 0, throttle: above < 0.02 ? 0.05 : 0.22, fighter: { gearDown: true, flapsTarget: 1 } };
  };
  const landed = fly(start, flare, 120, 'touchdown');
  assert.equal(landed.event, 'touchdown', String(landed.state.failure) + ' sink ' + landed.state.sink + ' v ' + landed.state.speed);
  const stopped = fly(landed.state, { brake: true, throttle: 0 }, 30, 'failure');
  assert.equal(stopped.state.failure, null);
  assert.equal(stopped.state.speed, 0);
});

test('the gravity scale is 2.5 times real', () => {
  assert.ok(Math.abs(G_GAME - 0.0098 * 2.5) < 0.001);
  assert.ok(GLIDE_ANGLE > 0);
});

import { CANYON, terrainHeightKm, canyonMask } from '../lib/planet-spaceport.ts';
import { buildCityObstacles, CITY_FRAME_NORTH_KM } from '../lib/planet-city-obstacles.ts';

const pointAt = (east, north, altKm = 0) => {
  const d = { x: airport.up.x + (airport.east.x * east + airport.north.x * north) / R, y: airport.up.y + (airport.east.y * east + airport.north.y * north) / R, z: airport.up.z + (airport.east.z * east + airport.north.z * north) / R };
  const len = Math.hypot(d.x, d.y, d.z);
  return { x: d.x / len * (R + altKm), y: d.y / len * (R + altKm), z: d.z / len * (R + altKm) };
};

test('the land strip is well clear of the buildings and of the plateau', () => {
  const city = buildCityObstacles(airport, 6, 4, 5, 9000);
  assert.ok(city.count > 500, 'buildings ' + city.count);
  // Nothing within a kilometre of the strip, at any height.
  for (let east = LAND_RUNWAY.alongKm - 2.5; east <= LAND_RUNWAY.alongKm + 2.5; east += 0.1) {
    for (let north = LAND_RUNWAY.acrossKm - 1; north <= LAND_RUNWAY.acrossKm + 1; north += 0.1) {
      assert.equal(city.hits(pointAt(east, north, 0.02), 0), false, east.toFixed(1) + ',' + north.toFixed(1));
    }
  }
  assert.equal(terrainHeightKm(airport, pointAt(LAND_RUNWAY.alongKm, LAND_RUNWAY.acrossKm, 1 - R)), 0);
});

test('flying into a building is detected, and open air beside it is not', () => {
  const city = buildCityObstacles(airport, 6, 4, 5, 9000);
  let found = null;
  for (let east = -8; east <= 8 && !found; east += 0.05) for (let north = 3.5; north <= 14 && !found; north += 0.05) {
    const south = CITY_FRAME_NORTH_KM - north;
    for (const alt of [0.03, 0.06]) if (city.containsLocal(east * 1000, alt * 1000, south * 1000, 0)) { found = { east, north, alt }; break; }
  }
  assert.ok(found, 'some building exists in the city');
  assert.equal(city.hits(pointAt(found.east, found.north, 3), 8), false, 'high above the roof is clear');
});

test('the canyon floor is low, its walls are high and it is a long way from the airport', () => {
  const east = -60;
  let floor = Infinity; let rim = 0;
  for (let north = -44; north <= -12; north += 0.05) {
    const h = terrainHeightKm(airport, pointAt(east, north, 1 - R));
    floor = Math.min(floor, h); rim = Math.max(rim, h);
  }
  assert.ok(floor < 0.2, 'floor ' + floor);
  assert.ok(rim > 0.9, 'rim ' + rim);
  assert.equal(canyonMask(0, 0), 0);
  assert.ok(Math.abs(CANYON.eastKm[3]) > 10);
});
