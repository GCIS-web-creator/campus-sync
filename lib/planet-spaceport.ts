// Atmospheric flight and runway landing, in kilometres and seconds. The handling
// is a fictional simulation tuned for a kilometre-long ship, not real aerodynamics.
import type { Vector3Km } from './planet-free-flight-physics.ts';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM } from './planet-free-flight-physics.ts';

const R = FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM;

export const ATMOSPHERE_ENTRY_ALTITUDE_KM = 150;
export const ATMOSPHERE_EXIT_ALTITUDE_KM = 160;
export const RUNWAY_LENGTH_KM = 25;
export const RUNWAY_WIDTH_KM = 2;
export const STALL_SPEED_KM_S = 0.08;
export const TAKEOFF_SPEED_KM_S = 0.11;
export const APPROACH_SPEED_KM_S = 0.14;
export const LANDING_MAX_SPEED_KM_S = 0.2;
export const LANDING_MAX_SINK_KM_S = 0.015;
export const LANDING_MAX_HEADING_ERROR = 12 * Math.PI / 180;
export const GLIDE_ANGLE = 4 * Math.PI / 180;
/** Distance of the aiming point past the runway threshold. */
export const AIM_POINT_KM = 2;
const APPROACH_DISTANCE_KM = 15;

const add = (a: Vector3Km, b: Vector3Km): Vector3Km => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const scale = (a: Vector3Km, s: number): Vector3Km => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a: Vector3Km, b: Vector3Km) => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vector3Km) => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vector3Km) => scale(a, 1 / Math.max(length(a), 1e-12));
const cross = (a: Vector3Km, b: Vector3Km): Vector3Km => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const smooth = (low: number, high: number, v: number) => { const t = clamp((v - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };
/** Removes the vertical part of a direction. */
const level = (direction: Vector3Km, up: Vector3Km, fallback: Vector3Km) => {
  const flat = add(direction, scale(up, -dot(direction, up)));
  return length(flat) > 1e-6 ? unit(flat) : unit(add(fallback, scale(up, -dot(fallback, up))));
};

/** Direction of a surface point, matching the planet texture and the city lights. */
export function surfaceDirection(latDegrees: number, lonDegrees: number): Vector3Km {
  const phi = (lonDegrees + 180) * Math.PI / 180;
  const theta = (90 - latDegrees) * Math.PI / 180;
  return { x: -Math.cos(phi) * Math.sin(theta), y: Math.cos(theta), z: Math.sin(phi) * Math.sin(theta) };
}

export type Airport = { id: string; name: string; up: Vector3Km; east: Vector3Km; north: Vector3Km };

/** The runway runs east–west. */
export function makeAirport(id: string, name: string, lat: number, lon: number): Airport {
  const up = surfaceDirection(lat, lon);
  const east = unit(cross({ x: 0, y: 1, z: 0 }, up));
  return { id, name, up, east, north: cross(up, east) };
}

export function runwayCoordinates(airport: Airport, position: Vector3Km) {
  const direction = unit(position);
  return {
    along: R * Math.asin(clamp(dot(direction, airport.east), -1, 1)),
    across: R * Math.asin(clamp(dot(direction, airport.north), -1, 1)),
    distance: R * length(add(direction, scale(airport.up, -1))),
  };
}

export const isOverRunway = (along: number, across: number) =>
  Math.abs(along) <= RUNWAY_LENGTH_KM / 2 && Math.abs(across) <= RUNWAY_WIDTH_KM / 2;

/**
 * Mountain waves as [x, y, z, phase], in radians per kilometre. The terrain
 * shader is generated from this list, so what is drawn is what the ship hits.
 */
export const TERRAIN_WAVES = [
  [0.21, 0.11, -0.13, 0.7], [-0.09, 0.16, 0.19, 2.1], [0.37, -0.29, 0.12, 4.4], [0.07, 0.43, -0.41, 1.3], [-0.55, 0.13, 0.47, 5.2],
] as const;
export const TERRAIN_SHAPE = { flatKm: 40, fullKm: 90, fadeStartKm: 320, fadeEndKm: 420, heightKm: 2.4 } as const;

/** Mountains ring the airport at a distance; the land around the runway is flat. */
export function terrainHeightKm(airport: Airport, direction: Vector3Km) {
  const distance = R * length(add(direction, scale(airport.up, -1)));
  const reach = smooth(TERRAIN_SHAPE.flatKm, TERRAIN_SHAPE.fullKm, distance)
    * (1 - smooth(TERRAIN_SHAPE.fadeStartKm, TERRAIN_SHAPE.fadeEndKm, distance));
  if (reach <= 0) return 0;
  const point = scale(direction, R);
  let sum = 0;
  TERRAIN_WAVES.forEach(([x, y, z, phase]) => { sum += Math.sin(point.x * x + point.y * y + point.z * z + phase); });
  return Math.max(0, sum / TERRAIN_WAVES.length) ** 1.5 * TERRAIN_SHAPE.heightKm * 2 * reach;
}

export type FlightState = {
  position: Vector3Km;
  /** Level unit vector the nose points along. */
  heading: Vector3Km;
  pitch: number;
  speed: number;
  grounded: boolean;
  /** Positive while sinking, in km/s. */
  sink: number;
  /** Set once the flight has ended in a failed landing. */
  failure: string | null;
};

export type FlightInput = { dtSeconds: number; pitch: number; turn: number; throttle: number; brake: boolean };
export type FlightEvent = 'none' | 'touchdown' | 'takeoff' | 'failure' | 'exit';

export const altitudeKm = (position: Vector3Km) => length(position) - R;
export const maxAtmosphereSpeedKmS = (altitude: number) => 0.35 + Math.max(0, altitude) * 0.1;
/** Height of the ship's centre above the terrain. */
export const heightAboveGroundKm = (airport: Airport, position: Vector3Km) =>
  altitudeKm(position) - terrainHeightKm(airport, unit(position));

export function noseDirection(state: Pick<FlightState, 'position' | 'heading' | 'pitch'>): Vector3Km {
  return add(scale(state.heading, Math.cos(state.pitch)), scale(unit(state.position), Math.sin(state.pitch)));
}

/** Takes over from orbital flight with whatever heading the ship already has. */
export function enterAtmosphere(position: Vector3Km, forward: Vector3Km, speedKmS: number): FlightState {
  const up = unit(position);
  const altitude = Math.min(ATMOSPHERE_ENTRY_ALTITUDE_KM, altitudeKm(position));
  return {
    position: scale(up, R + altitude),
    heading: level(forward, up, Math.abs(up.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }),
    pitch: clamp(Math.asin(clamp(dot(unit(forward), up), -1, 1)), -0.6, -0.12),
    speed: clamp(speedKmS, 1, maxAtmosphereSpeedKmS(altitude)),
    grounded: false,
    sink: 0,
    failure: null,
  };
}

/** Lined up on a four-degree glide path to the western threshold. */
export function approachState(airport: Airport, clearanceKm: number): FlightState {
  const along = -RUNWAY_LENGTH_KM / 2 - APPROACH_DISTANCE_KM;
  const height = clearanceKm + (APPROACH_DISTANCE_KM + AIM_POINT_KM) * Math.tan(GLIDE_ANGLE);
  const direction = unit(add(airport.up, scale(airport.east, Math.tan(along / R))));
  return {
    position: scale(direction, R + height),
    heading: level(airport.east, direction, airport.north),
    pitch: -GLIDE_ANGLE,
    speed: APPROACH_SPEED_KM_S,
    grounded: false,
    sink: APPROACH_SPEED_KM_S * Math.sin(GLIDE_ANGLE),
    failure: null,
  };
}

/** Angle between the heading and the runway, counting both landing directions. */
export function runwayHeadingError(airport: Airport, heading: Vector3Km) {
  return Math.acos(clamp(Math.abs(dot(heading, level(airport.east, airport.up, airport.north))), 0, 1));
}

/** Why a touchdown fails, or null for a good landing. */
export function judgeTouchdown(airport: Airport, state: FlightState): string | null {
  const { along, across } = runwayCoordinates(airport, state.position);
  if (!isOverRunway(along, across)) return '滑走路の外に接地しました';
  if (state.speed > LANDING_MAX_SPEED_KM_S) return '速度が速すぎました';
  if (state.sink > LANDING_MAX_SINK_KM_S) return '降下が急すぎました';
  if (state.pitch > 0.25) return '機首を上げすぎました';
  if (runwayHeadingError(airport, state.heading) > LANDING_MAX_HEADING_ERROR) return '滑走路に対して斜めに接地しました';
  return null;
}

export function stepAtmosphericFlight(state: FlightState, input: FlightInput, airport: Airport, clearanceKm: number): { state: FlightState; event: FlightEvent } {
  if (state.failure) return { state, event: 'none' };
  const dt = clamp(input.dtSeconds, 0, 0.1);
  const up = unit(state.position);
  let { speed, pitch, grounded } = state;
  const turnRate = grounded ? 0.16 * Math.min(1, speed / 0.01) : 0.17 / (1 + speed * 0.5);
  // Positive turn swings the nose left.
  const angle = clamp(input.turn, -1, 1) * turnRate * dt;
  const left = cross(up, state.heading);
  let heading = unit(add(scale(state.heading, Math.cos(angle)), scale(left, Math.sin(angle))));

  if (grounded) {
    const drive = input.throttle > 0 ? 0.006 : input.throttle < 0 ? -0.004 : -0.0004;
    speed = clamp(speed + (drive - (input.brake ? 0.007 : 0)) * dt, 0, maxAtmosphereSpeedKmS(0));
    pitch = 0;
  } else {
    const rate = 0.006 + speed * 0.25;
    speed += (input.throttle * rate - (input.brake ? 0.012 + speed * 0.5 : 0) - 0.0025 * Math.sin(pitch)) * dt;
    const limit = maxAtmosphereSpeedKmS(altitudeKm(state.position));
    if (speed > limit) speed = Math.max(limit, speed - (speed - limit) * 1.5 * dt - 0.01 * dt);
    speed = Math.max(0.03, speed);
    pitch = clamp(pitch + clamp(input.pitch, -1, 1) * 0.16 * dt, -0.7, 0.7);
  }

  const lift = clamp(speed / STALL_SPEED_KM_S, 0, 1);
  const vertical = grounded ? 0 : speed * Math.sin(pitch) - (1 - lift * lift) * 0.06;
  const moved = add(state.position, scale(add(scale(heading, speed * Math.cos(grounded ? 0 : pitch)), scale(up, vertical)), dt));
  const nextUp = unit(moved);
  heading = level(heading, nextUp, state.heading);
  const ground = terrainHeightKm(airport, nextUp);
  const next: FlightState = { position: moved, heading, pitch, speed, grounded, sink: Math.max(0, -vertical), failure: null };
  const rest = scale(nextUp, R + ground + clearanceKm);

  if (grounded) {
    next.position = rest;
    const { along, across } = runwayCoordinates(airport, rest);
    if (speed > 0.03 && !isOverRunway(along, across)) {
      return { state: { ...next, speed: 0, failure: '滑走路から外れました' }, event: 'failure' };
    }
    if (input.pitch > 0 && speed >= TAKEOFF_SPEED_KM_S) {
      next.grounded = false;
      next.pitch = 0.09;
      next.position = scale(nextUp, R + ground + clearanceKm + 0.004);
      return { state: next, event: 'takeoff' };
    }
    return { state: next, event: 'none' };
  }

  if (altitudeKm(moved) - ground <= clearanceKm) {
    if (vertical > 0) return { state: { ...next, position: rest }, event: 'none' };
    const failure = judgeTouchdown(airport, { ...next, position: rest });
    return failure
      ? { state: { ...next, position: rest, speed: 0, failure }, event: 'failure' }
      : { state: { ...next, position: rest, pitch: 0, sink: 0, grounded: true }, event: 'touchdown' };
  }
  return { state: next, event: altitudeKm(moved) > ATMOSPHERE_EXIT_ALTITUDE_KM && vertical > 0 ? 'exit' : 'none' };
}
