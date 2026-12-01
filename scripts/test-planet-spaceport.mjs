import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM as R } from '../lib/planet-free-flight-physics.ts';
import {
  APPROACH_SPEED_KM_S, ATMOSPHERE_ENTRY_ALTITUDE_KM, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM,
  altitudeKm, approachState, enterAtmosphere, makeAirport, runwayCoordinates, stepAtmosphericFlight, terrainHeightKm,
} from '../lib/planet-spaceport.ts';

const airport = makeAirport('test', 'テスト', 33.4, -164.9);
const CLEARANCE = 0.12;
const idle = { dtSeconds: 0.05, pitch: 0, turn: 0, throttle: 0, brake: false };

/** Flies until the event happens or the time runs out. */
function fly(state, input, seconds, stopOn) {
  let current = state;
  for (let frame = 0; frame < seconds / 0.05; frame += 1) {
    const stepped = stepAtmosphericFlight(current, { ...idle, ...(typeof input === 'function' ? input(current) : input) }, airport, CLEARANCE);
    current = stepped.state;
    if (stepped.event === stopOn || stepped.event === 'failure') return { state: current, event: stepped.event };
  }
  return { state: current, event: 'none' };
}

test('the world is 15,000 km across and the runway is 25 km by 2 km', () => {
  assert.equal(R * 2, 15_000);
  assert.deepEqual([RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM], [25, 2]);
});

test('holding the approach path lands on the runway, and braking stops the ship on it', () => {
  const landed = fly(approachState(airport, CLEARANCE), {}, 200, 'touchdown');
  assert.equal(landed.event, 'touchdown');
  assert.equal(landed.state.grounded, true);
  const stopped = fly(landed.state, { brake: true }, 60, 'failure');
  assert.equal(stopped.state.failure, null);
  assert.equal(stopped.state.speed, 0);
  const { along, across } = runwayCoordinates(airport, stopped.state.position);
  assert.ok(Math.abs(along) < RUNWAY_LENGTH_KM / 2 && Math.abs(across) < 0.1);
  assert.ok(Math.abs(altitudeKm(stopped.state.position) - CLEARANCE) < 1e-6);
});

test('a stopped ship accelerates and takes off again', () => {
  const landed = fly(approachState(airport, CLEARANCE), {}, 200, 'touchdown').state;
  const stopped = fly(landed, { brake: true }, 60, 'failure').state;
  const away = fly(stopped, state => ({ throttle: 1, pitch: state.speed > 0.115 ? 1 : 0 }), 60, 'takeoff');
  assert.equal(away.event, 'takeoff');
  assert.ok(fly(away.state, { throttle: 1 }, 10, 'failure').state.position && altitudeKm(fly(away.state, { throttle: 1 }, 10, 'failure').state.position) > 0.15);
});

test('too fast, too steep, crooked or off-runway touchdowns fail', () => {
  const low = (change) => {
    const start = approachState(airport, CLEARANCE);
    const state = { ...start, ...change(start) };
    return fly(state, {}, 400, 'touchdown');
  };
  assert.equal(low(() => ({ speed: 0.3 })).event, 'failure');
  assert.match(low(() => ({ pitch: -0.5 })).state.failure, /滑走路の外|急すぎ/);
  const diving = fly({ ...approachState(airport, CLEARANCE), position: fly(approachState(airport, CLEARANCE), {}, 112, 'failure').state.position, pitch: -0.3 }, {}, 60, 'touchdown');
  assert.equal(diving.event, 'failure');
  assert.match(low(() => ({ speed: APPROACH_SPEED_KM_S, pitch: -0.2 })).state.failure, /滑走路の外/);
  const turned = fly(approachState(airport, CLEARANCE), { turn: 1 }, 400, 'touchdown');
  assert.equal(turned.event, 'failure');
});

test('after a failure the ship stays where it is', () => {
  const failed = fly({ ...approachState(airport, CLEARANCE), pitch: -0.5 }, {}, 60, 'touchdown').state;
  assert.deepEqual(stepAtmosphericFlight(failed, { ...idle, throttle: 1 }, airport, CLEARANCE).state, failed);
});

test('orbital flight hands over at the top of the atmosphere and climbing leaves it', () => {
  const position = { x: 0, y: 0, z: R + 149 };
  const state = enterAtmosphere(position, { x: 0.2, y: 0, z: -1 }, 40);
  assert.ok(altitudeKm(state.position) <= ATMOSPHERE_ENTRY_ALTITUDE_KM);
  assert.ok(state.pitch < 0 && state.pitch >= -0.6);
  assert.ok(state.speed <= 15.4);
  const climb = fly({ ...state, pitch: 0.5 }, { throttle: 1 }, 120, 'exit');
  assert.equal(climb.event, 'exit');
});

test('the airport sits on flat ground with mountains farther out', () => {
  assert.equal(terrainHeightKm(airport, airport.up), 0);
  const heights = [];
  for (let step = -300; step <= 300; step += 3) {
    const d = { x: airport.up.x + airport.east.x * step / R, y: airport.up.y + airport.east.y * step / R, z: airport.up.z + airport.east.z * step / R };
    const norm = Math.hypot(d.x, d.y, d.z);
    heights.push(terrainHeightKm(airport, { x: d.x / norm, y: d.y / norm, z: d.z / norm }));
  }
  assert.ok(Math.max(...heights) > 0.4 && Math.max(...heights) < 5);
});

test('free flight shows a kilometre-long ship and the landing world', () => {
  const simulator = readFileSync(new URL('../components/planet-world/FreeFlightSimulator.tsx', import.meta.url), 'utf8');
  assert.match(simulator, /CRAFT_LENGTH_METERS = 1_000/);
  assert.match(simulator, /makeSurfaceWorld\(/);
  assert.match(simulator, /stepAtmosphericFlight\(/);
});
