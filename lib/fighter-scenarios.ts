// Where each training mode and mission starts and what is in it.
import { addTarget, createCombat, say, type Combat, type Mode, type Vec3 } from './fighter-combat.ts';
import type { Params } from './fighter-params.ts';
import { FRESH_FIGHTER } from './fighter-flight.ts';
import type { FighterId } from './fighters.ts';
import type { Loadout } from './ship-loadout.ts';
import {
  CANYON, canyonCentre, canyonStartState, terrainHeightKm, type Airport, type FlightState,
} from './planet-spaceport.ts';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM as R } from './planet-free-flight-physics.ts';

/** A world point `above` km over the ground at the given offset (km) east and north of the airport. */
export function pointAt(airport: Airport, east: number, north: number, above: number): Vec3 {
  const mix = (k: 'x' | 'y' | 'z') => airport.up[k] + airport.east[k] * east / R + airport.north[k] * north / R;
  const raw = { x: mix('x'), y: mix('y'), z: mix('z') };
  const length = Math.hypot(raw.x, raw.y, raw.z);
  const direction = { x: raw.x / length, y: raw.y / length, z: raw.z / length };
  const radius = R + terrainHeightKm(airport, direction) + above;
  return { x: direction.x * radius, y: direction.y * radius, z: direction.z * radius };
}

/** Level flight heading east, gear up, at the given offset from the airport. */
export function airStartState(airport: Airport, east: number, north: number, above: number, speed = 0.4): FlightState {
  const position = pointAt(airport, east, north, above);
  const up = Math.hypot(position.x, position.y, position.z);
  const lift = (airport.east.x * position.x + airport.east.y * position.y + airport.east.z * position.z) / (up * up);
  const flat = { x: airport.east.x - position.x * lift, y: airport.east.y - position.y * lift, z: airport.east.z - position.z * lift };
  const length = Math.hypot(flat.x, flat.y, flat.z);
  return {
    position, heading: { x: flat.x / length, y: flat.y / length, z: flat.z / length },
    pitch: 0, speed, grounded: false, sink: 0, failure: null, ...FRESH_FIGHTER,
  };
}

export function startScenario(airport: Airport, fighter: FighterId, loadout: Loadout, mode: Mode, params?: Params): { combat: Combat; state: FlightState } {
  const combat = createCombat(fighter, loadout, mode, params);
  let state = airStartState(airport, -8, 0, 0.8);
  if (mode === 'range') {
    for (let i = 0; i < 8; i += 1) addTarget(combat, 'balloon', pointAt(airport, -2 + i * 1.6, Math.sin(i * 2.3) * 0.9, 0.5 + (i % 3) * 0.25));
    for (let i = 0; i < 6; i += 1) addTarget(combat, i % 3 === 2 ? 'tank' : 'truck', pointAt(airport, 2 + i * 1.3, -2.2 - (i % 2) * 0.35, 0.006));
    say(combat, '気球と地上の的をすべて撃て', 5);
  } else if (mode === 'drone') {
    for (let i = 0; i < 4; i += 1) {
      const pos = pointAt(airport, 1 + i * 2.2, (i - 1.5) * 1.6, 1.2 + (i % 2) * 0.5);
      addTarget(combat, 'drone', pos, { x: -airport.east.x * 0.2, y: -airport.east.y * 0.2, z: -airport.east.z * 0.2 });
    }
    say(combat, '無人機4機を撃墜せよ。撃ち返してくる', 5);
  } else if (mode === 'ground') {
    for (let i = 0; i < 8; i += 1) addTarget(combat, i < 3 ? 'tank' : 'truck', pointAt(airport, 4 + (i % 4) * 0.5, -2 - Math.floor(i / 4) * 0.4, 0.006));
    say(combat, '240秒以内に車列を全滅させろ', 5);
  } else if (mode === 'canyon') {
    state = canyonStartState(airport);
    const start = CANYON.eastKm[3] - 1;
    for (let i = 1; i <= 8; i += 1) {
      const east = start - i * 6;
      combat.gates.push({ pos: pointAt(airport, east, canyonCentre(east), 0.4), passed: false });
    }
    const east = start - 58;
    addTarget(combat, 'bunker', pointAt(airport, east, canyonCentre(east), 0.02));
    say(combat, 'ゲートを抜けて奥の施設を破壊せよ', 5);
  }
  return { combat, state };
}
