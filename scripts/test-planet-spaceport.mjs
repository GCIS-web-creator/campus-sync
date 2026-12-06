import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM as R } from '../lib/planet-free-flight-physics.ts';
import {
  APPROACH_SPEED_KM_S, ATMOSPHERE_ENTRY_ALTITUDE_KM, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM,
  altitudeKm, approachState, enterAtmosphere, makeAirport, runwayCoordinates, stepAtmosphericFlight, terrainHeightKm,
  CANAL, isAtPortal, isOnWater, toHarborFrame,
} from '../lib/planet-spaceport.ts';
import { HALL_LEVEL, arrivalPath, berthOf, dockSpeedKmS, dockedShips, pathLength, taxiPath, walkPath } from '../lib/planet-harbor.ts';
import { SHIPS } from '../lib/ship-selection.ts';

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
  const away = fly(stopped, state => ({ throttle: 1, pitch: state.speed > 0.47 ? 1 : 0 }), 60, 'takeoff');
  assert.equal(away.event, 'takeoff');
  assert.ok(fly(away.state, { throttle: 1 }, 10, 'failure').state.position && altitudeKm(fly(away.state, { throttle: 1 }, 10, 'failure').state.position) > 0.15);
});

test('too fast, too steep, crooked or off-runway touchdowns fail', () => {
  const low = (change) => {
    const start = approachState(airport, CLEARANCE);
    const state = { ...start, ...change(start) };
    return fly(state, {}, 400, 'touchdown');
  };
  assert.equal(low(() => ({ speed: 1.3 })).event, 'failure');
  assert.match(low(() => ({ pitch: -0.5 })).state.failure, /水路の外|滑走路の外|急すぎ/);
  const diving = fly({ ...approachState(airport, CLEARANCE), position: fly(approachState(airport, CLEARANCE), {}, 112, 'failure').state.position, pitch: -0.3 }, {}, 60, 'touchdown');
  assert.equal(diving.event, 'failure');
  assert.match(low(() => ({ speed: APPROACH_SPEED_KM_S, pitch: -0.2 })).state.failure, /水路の外|滑走路の外/);
  const turned = fly(approachState(airport, CLEARANCE), { turn: 1 }, 400, 'touchdown');
  assert.equal(turned.event, 'failure');
});

test('after a failure the ship stays where it is', () => {
  const failed = fly({ ...approachState(airport, CLEARANCE), pitch: -0.5 }, {}, 60, 'touchdown').state;
  assert.deepEqual(stepAtmosphericFlight(failed, { ...idle, throttle: 1 }, airport, CLEARANCE).state, failed);
});

test('orbital flight hands over at the top of the atmosphere and climbing leaves it', () => {
  const position = { x: 0, y: 0, z: R + 1_199 };
  const state = enterAtmosphere(position, { x: 0.2, y: 0, z: -1 }, 40);
  assert.ok(altitudeKm(state.position) <= ATMOSPHERE_ENTRY_ALTITUDE_KM);
  assert.ok(state.pitch < 0 && state.pitch >= -0.6);
  assert.ok(state.speed <= 40);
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

test('the automatic taxi runs straight on from the runway end to the underground entrance', () => {
  for (const [along, across] of [[-8, 0.2], [3, -0.6], [12.3, 0.5], [13.5, 0.1]]) {
    const path = taxiPath(along, across);
    const [lane, north] = toHarborFrame(...path.at(-1));
    assert.ok(Math.abs(lane - CANAL.alongKm) < 1e-9 && north <= CANAL.portalAcrossKm, 'ends inside the tunnel from ' + along);
    for (const [a, c] of path) {
      const [l, n] = toHarborFrame(a, c);
      assert.ok(n < CANAL.portalAcrossKm - 0.4 || isOnWater(a, c), 'left the water from ' + along + ' at ' + a);
      assert.ok(l === l && n === n);
    }
    // Past the runway end it stays between the canal banks.
    assert.ok(path.filter(([a]) => a > 12.5).every(([, c]) => Math.abs(c) <= CANAL.halfWidthKm));
  }
});

test('a ship stopped at the entrance is recognised, and the quay stops a slow ship', () => {
  const landed = fly(approachState(airport, CLEARANCE), {}, 200, 'touchdown').state;
  const stopped = fly(landed, { brake: true }, 60, 'failure').state;
  assert.equal(isAtPortal(airport, stopped), false);
  const crawling = fly({ ...stopped, speed: 0.02 }, state => ({ turn: 1, throttle: state.speed < 0.02 ? 1 : 0 }), 200, 'failure').state;
  assert.equal(crawling.failure, null);
  const { along, across } = runwayCoordinates(airport, crawling.position);
  assert.ok(isOnWater(along, across));
});

test('every ship has its own berth and the other three are already docked', () => {
  for (const { id } of SHIPS) {
    const others = dockedShips(id);
    assert.equal(others.length, SHIPS.length - 1);
    const own = berthOf(id);
    assert.ok(others.every(ship => Math.abs(ship.x - own.x) >= 1));
    const path = arrivalPath(id);
    assert.deepEqual(path.at(-1), [own.x, HALL_LEVEL, own.z]);
    // The ship never sails through a docked neighbour: past the pier heads it is already in its lane.
    assert.ok(path.filter(point => point[2] < -7.9).every(point => Math.abs(point[0] - own.x) < 0.12));
    let travelled = 0;
    const total = pathLength(path);
    for (let frame = 0; frame < 3_000 && travelled < total - 0.002; frame += 1) travelled += dockSpeedKmS(travelled, total) * 0.05;
    assert.ok(total - travelled <= 0.002);
    assert.ok(Math.abs(walkPath(path, total).position[0] - own.x) < 1e-9);
  }
});

test('hills begin close to the waterway while the approach and the city stay flat', () => {
  const at = (east, north) => {
    const d = { x: airport.up.x + (airport.east.x * east + airport.north.x * north) / R, y: airport.up.y + (airport.east.y * east + airport.north.y * north) / R, z: airport.up.z + (airport.east.z * east + airport.north.z * north) / R };
    const n = Math.hypot(d.x, d.y, d.z);
    return terrainHeightKm(airport, { x: d.x / n, y: d.y / n, z: d.z / n });
  };
  for (let east = -30; east <= 13; east += 1) assert.equal(at(east, 0), 0);
  for (let north = 2; north <= 20; north += 1) assert.equal(at(0, north), 0);
  const near = [];
  for (let east = -30; east <= 30; east += 0.5) near.push(at(east, -13), at(east, -18));
  assert.ok(Math.max(...near) > 0.4);
});
