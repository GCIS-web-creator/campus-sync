// Atmospheric flight and runway landing, in kilometres and seconds. The handling
// is a fictional simulation tuned for a kilometre-long ship, not real aerodynamics.
import type { Vector3Km } from './planet-free-flight-physics.ts';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM } from './planet-free-flight-physics.ts';
import { FIGHTER_LIMITS, FRESH_FIGHTER, stepFighter, type FighterControls, type FighterFlight } from './fighter-flight.ts';
import { getActiveRelief, reliefKmAt } from './planet-relief.ts';

const R = FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM;

export const ATMOSPHERE_ENTRY_ALTITUDE_KM = 1_200;
export const ATMOSPHERE_EXIT_ALTITUDE_KM = 1_300;
/** Fighters breathe air: they cannot climb past this, let alone reach space. */
export const FIGHTER_CEILING_KM = 15;
export const RUNWAY_LENGTH_KM = 25;
export const RUNWAY_WIDTH_KM = 2;
export const STALL_SPEED_KM_S = 0.33;
export const TAKEOFF_SPEED_KM_S = 0.46;
export const APPROACH_SPEED_KM_S = 0.6;
export const LANDING_MAX_SPEED_KM_S = 0.8;
export const LANDING_MAX_SINK_KM_S = 0.05;
/** Fighters have landing gear and must touch down gently. */
export const FIGHTER_LANDING_MAX_SINK_KM_S = 0.012;
export const LANDING_MAX_HEADING_ERROR = 12 * Math.PI / 180;
export const GLIDE_ANGLE = 4 * Math.PI / 180;
/** Distance of the aiming point past the runway threshold. */
export const AIM_POINT_KM = 2;
const APPROACH_DISTANCE_KM = 36;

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

/** The land strip for fighters, beside the spacecraft's waterway and at real size: 3 km by 60 m. */
export const LAND_RUNWAY = { alongKm: 0, acrossKm: 1.9, lengthKm: 3, widthKm: 0.06 } as const;
export const isOverLandRunway = (along: number, across: number) =>
  Math.abs(along - LAND_RUNWAY.alongKm) <= LAND_RUNWAY.lengthKm / 2 && Math.abs(across - LAND_RUNWAY.acrossKm) <= LAND_RUNWAY.widthKm / 2;

/**
 * Land waves as [x, y, z, phase], in radians per kilometre: short ones make the
 * near hills, long ones the far ranges. The terrain shader is generated from
 * these lists, so what is drawn is what the ship hits.
 */
export const HILL_WAVES = [
  [0.93, 0.41, -0.52, 0.3], [-0.47, 1.12, 0.38, 1.9], [0.58, -0.66, 1.21, 3.3], [-1.31, 0.17, 0.55, 5.0], [0.22, 0.87, -1.43, 2.6],
] as const;
export const MOUNTAIN_WAVES = [
  [0.21, 0.11, -0.13, 0.7], [-0.09, 0.16, 0.19, 2.1], [0.37, -0.29, 0.12, 4.4], [0.07, 0.43, -0.41, 1.3], [-0.55, 0.13, 0.47, 5.2],
] as const;
export const TERRAIN_SHAPE = {
  /** Flat approach corridor either side of the waterway. */
  corridorKm: [3.5, 9], corridorEndKm: [42, 70],
  /** Flat basin the city stands on, centred this far north. */
  cityNorthKm: 9, cityFlatKm: [14, 25],
  mountainKm: [22, 80], fadeKm: [330, 430],
  hillKm: 1.9, mountainHeightKm: 5.5,
} as const;

/**
 * Flying ground for the fighters: a high plateau south-west of the airport, cut by a winding gorge.
 * The gorge floor is open to the sky and its walls climb 1 km, so it has to be flown, not crossed.
 */
export const CANYON = {
  /** Plateau edges (km, east then north), each given as [outer, inner] so they blend in. */
  eastKm: [-100, -92, -24, -16], northKm: [-46, -38, -17, -11],
  plateauKm: 1.15, floorKm: 0.1, halfFloorKm: 0.42, wallKm: 0.7,
  /** The gorge's centre line: north = baseKm + sum of A * sin(k * (east + 16)). */
  baseKm: -27, bends: [[3.2, 0.33], [1.0, 0.9]],
} as const;
export const canyonCentre = (east: number) => CANYON.baseKm + CANYON.bends.reduce((sum, [amplitude, rate]) => sum + amplitude * Math.sin(rate * (east + 16)), 0);
/** 1 inside the canyon plateau, fading to 0 across its edges. */
export const canyonMask = (east: number, north: number) =>
  smooth(CANYON.eastKm[0], CANYON.eastKm[1], east) * (1 - smooth(CANYON.eastKm[2], CANYON.eastKm[3], east))
  * smooth(CANYON.northKm[0], CANYON.northKm[1], north) * (1 - smooth(CANYON.northKm[2], CANYON.northKm[3], north));
export function canyonHeightKm(east: number, north: number) {
  const walls = smooth(CANYON.halfFloorKm, CANYON.halfFloorKm + CANYON.wallKm, Math.abs(north - canyonCentre(east)));
  // The plateau top is a little uneven so the rim is not a ruler line.
  const top = CANYON.plateauKm * (0.92 + 0.08 * Math.sin(east * 0.9) * Math.sin(north * 0.7 + 1));
  return CANYON.floorKm + (top - CANYON.floorKm) * walls;
}

export function terrainHeightKm(airport: Airport, direction: Vector3Km) {
  const offset = add(direction, scale(airport.up, -1));
  const distance = R * length(offset);
  const east = R * dot(offset, airport.east);
  const north = R * dot(offset, airport.north);
  const shape = TERRAIN_SHAPE;
  const corridor = (1 - smooth(...shape.corridorKm, Math.abs(north))) * (1 - smooth(...shape.corridorEndKm, Math.abs(east)));
  const basin = 1 - smooth(...shape.cityFlatKm, Math.hypot(east, north - shape.cityNorthKm));
  const reach = (1 - corridor) * (1 - basin) * (1 - smooth(...shape.fadeKm, distance));
  const gorge = canyonMask(east, north);
  if (reach <= 0 && gorge <= 0) return 0;
  const point = scale(direction, R);
  const wave = (list: readonly (readonly [number, number, number, number])[]) =>
    list.reduce((sum, [x, y, z, phase]) => sum + Math.sin(point.x * x + point.y * y + point.z * z + phase), 0) / list.length;
  // The map decides where the highlands, ranges and plains are; the waves add local texture.
  const relief = reliefKmAt(getActiveRelief(), direction.x, direction.y, direction.z);
  const hills = Math.max(0, wave(HILL_WAVES) + 0.22) ** 1.6 * shape.hillKm * (0.3 + relief * 0.28);
  const grain = 0.55 + 0.9 * Math.max(0, wave(MOUNTAIN_WAVES) + 0.5);
  const mountains = relief * grain * smooth(...shape.mountainKm, distance);
  const land = (hills + mountains) * reach;
  return gorge > 0 ? land * (1 - gorge) + canyonHeightKm(east, north) * gorge : land;
}

/** The side canal that leaves the waterway and runs under the hill to the berths. */
export const CANAL = { alongKm: 11.2, halfWidthKm: 0.7, portalAcrossKm: -3.4 } as const;
/**
 * The harbour is drawn and laid out in its own frame (the canal runs toward -across at alongKm). It is
 * stood on the end of the runway so the water simply carries straight on from the strip into the gate:
 * harbour (along, across) = (alongKm + runway across, HARBOR_ALONG_KM - runway along).
 */
export const HARBOR_ALONG_KM = 11.5;
export const toHarborFrame = (along: number, across: number): [number, number] => [CANAL.alongKm + across, HARBOR_ALONG_KM - along];
export const fromHarborFrame = (along: number, across: number): [number, number] => [HARBOR_ALONG_KM - across, along - CANAL.alongKm];

/** Whether a ship floating here has liquid under it. */
export function isOnWater(along: number, across: number) {
  const [lane, north] = toHarborFrame(along, across);
  return isOverRunway(along, across)
    || (Math.abs(lane - CANAL.alongKm) <= CANAL.halfWidthKm && north <= 0 && north >= CANAL.portalAcrossKm - 0.4);
}

/** True once a floating ship has reached the mouth of the underground passage. */
export function isAtPortal(airport: Airport, state: FlightState) {
  const { along, across } = runwayCoordinates(airport, state.position);
  const [lane, north] = toHarborFrame(along, across);
  return state.grounded && !state.failure && Math.abs(lane - CANAL.alongKm) <= CANAL.halfWidthKm && north <= CANAL.portalAcrossKm;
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
} & Partial<FighterFlight>;

export type FlightInput = { dtSeconds: number; pitch: number; turn: number; throttle: number; brake: boolean; /** Handling multiplier for turn and pitch (1 = standard). */ agility?: number; /** Fly-by-wire controls: set for the fighters, which then use the full flight model. */ fighter?: Pick<FighterControls, 'roll' | 'yaw' | 'gearDown' | 'flapsTarget' | 'override'>; /** Afterburner: much more thrust and a higher speed ceiling. */ afterburner?: boolean };
export type FlightEvent = 'none' | 'touchdown' | 'takeoff' | 'failure' | 'exit';

export const altitudeKm = (position: Vector3Km) => length(position) - R;
export const maxAtmosphereSpeedKmS = (altitude: number) => 1.2 + Math.max(0, altitude) * 0.06;

/** Over the city, low down, ships must keep to this speed. */
export const CITY_SPEED_LIMIT_KM_S = 0.9;
export const CITY_LIMIT_RADIUS_KM = 26;
export const CITY_LIMIT_CEILING_KM = 4;
export function overCity(airport: Airport, position: Vector3Km) {
  const { along, across } = runwayCoordinates(airport, position);
  return Math.hypot(along, across - TERRAIN_SHAPE.cityNorthKm) <= CITY_LIMIT_RADIUS_KM
    && altitudeKm(position) - terrainHeightKm(airport, unit(position)) <= CITY_LIMIT_CEILING_KM;
}
/** The fastest allowed speed at this spot. */
export const speedLimitKmS = (airport: Airport, position: Vector3Km) =>
  Math.min(maxAtmosphereSpeedKmS(altitudeKm(position)), overCity(airport, position) ? CITY_SPEED_LIMIT_KM_S : Infinity);
/** Height of the ship's centre above the terrain. */
export const heightAboveGroundKm = (airport: Airport, position: Vector3Km) =>
  altitudeKm(position) - terrainHeightKm(airport, unit(position));

export function noseDirection(state: Pick<FlightState, 'position' | 'heading' | 'pitch'> & Partial<Pick<FighterFlight, 'aoa' | 'aoaExtra'>>): Vector3Km {
  const pitch = state.pitch + (state.aoa ?? 0) + (state.aoaExtra ?? 0);
  return add(scale(state.heading, Math.cos(pitch)), scale(unit(state.position), Math.sin(pitch)));
}

/** Takes over from orbital flight with whatever heading the ship already has. */
export function enterAtmosphere(position: Vector3Km, forward: Vector3Km, speedKmS: number): FlightState {
  const up = unit(position);
  const altitude = Math.min(ATMOSPHERE_ENTRY_ALTITUDE_KM, altitudeKm(position));
  return {
    position: scale(up, R + altitude),
    heading: level(forward, up, Math.abs(up.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }),
    pitch: clamp(Math.asin(clamp(dot(unit(forward), up), -1, 1)), -0.6, -0.12),
    speed: clamp(speedKmS, 1, maxAtmosphereSpeedKmS(altitude) * 1.5),
    grounded: false,
    sink: 0,
    failure: null,
  };
}

/** A ship lying still on the liquid, nose pointing along the given east/north direction. */
export function mooredState(airport: Airport, along: number, across: number, eastward: number, northward: number, clearanceKm: number): FlightState {
  const east = Math.sin(along / R);
  const north = Math.sin(across / R);
  const direction = unit(add(add(scale(airport.east, east), scale(airport.north, north)), scale(airport.up, Math.sqrt(Math.max(0, 1 - east * east - north * north)))));
  return {
    position: scale(direction, R + terrainHeightKm(airport, direction) + clearanceKm),
    heading: level(add(scale(airport.east, eastward), scale(airport.north, northward)), direction, airport.east),
    pitch: 0,
    speed: 0,
    grounded: true,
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

/** A fighter lined up on the land strip, 4 km out, wheels and flaps down, on a 3 degree path. */
export function landApproachState(airport: Airport, clearanceKm: number): FlightState {
  const out = 4.2;
  const along = LAND_RUNWAY.alongKm - LAND_RUNWAY.lengthKm / 2 - out + 0.25;
  const east = Math.tan(along / R);
  const north = Math.tan(LAND_RUNWAY.acrossKm / R);
  const direction = unit(add(add(airport.up, scale(airport.east, east)), scale(airport.north, north)));
  const height = clearanceKm + out * Math.tan(3 * Math.PI / 180);
  return {
    position: scale(direction, R + height),
    heading: level(airport.east, direction, airport.north),
    pitch: -3 * Math.PI / 180,
    speed: 0.3,
    grounded: false,
    sink: 0.3 * Math.sin(3 * Math.PI / 180),
    failure: null,
    ...FRESH_FIGHTER,
    gear: 1,
    flaps: 1,
  };
}

/** A fighter at the mouth of the canyon, heading west, level at 550 m with the gear up, at 1,600 km/h (the wings need speed to bank hard). */
export function canyonStartState(airport: Airport): FlightState {
  const east = CANYON.eastKm[3] - 1;
  const north = canyonCentre(east);
  const direction = unit(add(add(airport.up, scale(airport.east, east / R)), scale(airport.north, north / R)));
  return {
    position: scale(direction, R + 0.55), heading: level(scale(airport.east, -1), direction, airport.north), pitch: 0, speed: 0.45,
    grounded: false, sink: 0, failure: null, ...FRESH_FIGHTER,
  };
}

/** Angle between the heading and the runway, counting both landing directions. */
export function runwayHeadingError(airport: Airport, heading: Vector3Km) {
  return Math.acos(clamp(Math.abs(dot(heading, level(airport.east, airport.up, airport.north))), 0, 1));
}

/** Why a touchdown fails, or null for a good landing. */
export function judgeTouchdown(airport: Airport, state: FlightState): string | null {
  const { along, across } = runwayCoordinates(airport, state.position);
  // Fighters have wheels, not floats: they land on the land strip.
  // A fighter that meets anything but its strip (a canyon wall, a hillside, the waterway) has crashed.
  if (state.gear !== undefined && !isOverLandRunway(along, across)) return '地形に衝突しました（滑走路の外）';
  if (state.gear !== undefined && state.gear < 0.9) return '車輪を出さずに降りました';
  if (state.gear !== undefined ? !isOverLandRunway(along, across) : !isOverRunway(along, across)) return '滑走路の外に降りました';
  if (state.speed > LANDING_MAX_SPEED_KM_S) return '速度が速すぎました';
  if (state.gear !== undefined) {
    if (state.gear < 0.9) return '車輪を出さずに降りました';
    if (state.sink > FIGHTER_LANDING_MAX_SINK_KM_S) return '降下が急すぎました';
    if (state.pitch + (state.aoa ?? 0) > 0.3) return '機首を上げすぎました（尾部を接地）';
    if (Math.abs(state.roll ?? 0) > 0.17) return '機体が傾いたまま接地しました';
  } else {
    if (state.sink > LANDING_MAX_SINK_KM_S) return '降下が急すぎました';
    if (state.pitch > 0.25) return '機首を上げすぎました';
  }
  if (runwayHeadingError(airport, state.heading) > LANDING_MAX_HEADING_ERROR) return '着水路に対して斜めに着水しました';
  return null;
}

export function stepAtmosphericFlight(state: FlightState, input: FlightInput, airport: Airport, clearanceKm: number): { state: FlightState; event: FlightEvent } {
  if (state.failure) return { state, event: 'none' };
  const dt = clamp(input.dtSeconds, 0, 0.1);
  const up = unit(state.position);
  let { speed, pitch, grounded } = state;
  const agility = input.agility ?? 1;
  const fighter = input.fighter;
  const turnRate = (grounded ? 0.16 * Math.min(1, speed / 0.01) : 0.3 / (1 + speed * 0.5)) * (grounded ? Math.min(agility, 1.5) : agility);
  const fighterPart = (source: Partial<FighterFlight>): FighterFlight => ({
    roll: source.roll ?? FRESH_FIGHTER.roll, rollRate: source.rollRate ?? FRESH_FIGHTER.rollRate, aoa: source.aoa ?? FRESH_FIGHTER.aoa,
    aoaExtra: source.aoaExtra ?? FRESH_FIGHTER.aoaExtra, gear: source.gear ?? FRESH_FIGHTER.gear, flaps: source.flaps ?? FRESH_FIGHTER.flaps,
    g: source.g ?? FRESH_FIGHTER.g, stalled: source.stalled ?? FRESH_FIGHTER.stalled,
  });
  let extras: FighterFlight | null = fighter ? fighterPart(state) : null;
  let flown: ReturnType<typeof stepFighter> | null = null;
  if (fighter && extras && !grounded) {
    const burning = Boolean(input.afterburner) && input.throttle > 0;
    flown = stepFighter({ ...extras, speed, gamma: pitch }, {
      pitch: input.pitch, roll: fighter.roll, yaw: fighter.yaw, throttle: input.throttle, afterburner: burning, airbrake: input.brake,
      gearDown: fighter.gearDown, flapsTarget: fighter.flapsTarget, override: fighter.override,
    }, dt, speedLimitKmS(airport, state.position) * (burning ? 1.35 : 1));
    extras = fighterPart(flown);
  }
  // Positive turn swings the nose left.
  const angle = flown ? flown.headingRate * dt : clamp(input.turn, -1, 1) * turnRate * dt;
  const left = cross(up, state.heading);
  let heading = unit(add(scale(state.heading, Math.cos(angle)), scale(left, Math.sin(angle))));

  if (grounded) {
    // The land strip is short: wheel brakes and rolling drag stop a fighter inside it.
    const { along: gAlong, across: gAcross } = runwayCoordinates(airport, state.position);
    const onLand = isOverLandRunway(gAlong, gAcross);
    const drive = input.throttle > 0 ? (onLand ? 0.12 : 0.03) : input.throttle < 0 ? -0.02 : onLand ? -0.012 : -0.002;
    speed = clamp(speed + (drive - (input.brake ? (onLand ? 0.16 : 0.04) : 0)) * dt, 0, CITY_SPEED_LIMIT_KM_S);
    pitch = 0;
    if (extras) extras = { ...extras, roll: 0, rollRate: 0, aoa: 0, aoaExtra: 0, gear: 1, g: 1, stalled: false };
  } else if (flown) {
    speed = flown.speed;
    pitch = flown.gamma;
  } else {
    const burning = Boolean(input.afterburner) && input.throttle > 0;
    const rate = (0.045 + speed * 0.55) * (burning ? 2.4 : 1);
    speed += (input.throttle * rate - (input.brake ? 0.06 + speed * 1.1 : 0) - 0.006 * Math.sin(pitch)) * dt;
    const limit = speedLimitKmS(airport, state.position) * (burning ? 1.35 : 1);
    if (speed > limit) speed = Math.max(limit, speed - (speed - limit) * 1.2 * dt - 0.02 * dt);
    speed = Math.max(0.1, speed);
    // Agile ships level themselves when the stick is released, so they are easy to hold steady.
    const levelling = agility > 1 && input.pitch === 0 ? -pitch * Math.min(1, 1.2 * dt) : 0;
    pitch = clamp(pitch + clamp(input.pitch, -1, 1) * 0.38 * agility * dt + levelling, -0.7, 0.7);
  }

  if (fighter && !grounded) {
    // Near the ceiling the air gets too thin to climb: the flight path is eased level.
    const room = FIGHTER_CEILING_KM - altitudeKm(state.position);
    if (room < 2) pitch = Math.min(pitch, room > 0 ? room / 2 * 0.6 : -0.08);
  }

  const lift = clamp(speed / STALL_SPEED_KM_S, 0, 1);
  const vertical = grounded ? 0 : flown ? speed * Math.sin(pitch) : speed * Math.sin(pitch) - (1 - lift * lift) * 0.15;
  const moved = add(state.position, scale(add(scale(heading, speed * Math.cos(grounded ? 0 : pitch)), scale(up, vertical)), dt));
  const nextUp = unit(moved);
  heading = level(heading, nextUp, state.heading);
  const ground = terrainHeightKm(airport, nextUp);
  const next: FlightState = { position: moved, heading, pitch, speed, grounded, sink: Math.max(0, -vertical), failure: null, ...(extras ?? {}) };
  const rest = scale(nextUp, R + ground + clearanceKm);

  if (grounded) {
    next.position = rest;
    const { along, across } = runwayCoordinates(airport, rest);
    if (!isOnWater(along, across) && !isOverLandRunway(along, across)) {
      // At a crawl the quay simply stops the ship; at speed it is wrecked.
      return speed > 0.03
        ? { state: { ...next, speed: 0, failure: '着水路から外れました' }, event: 'failure' }
        : { state: { ...next, position: state.position, speed: 0 }, event: 'none' };
    }
    const rotate = fighter ? FIGHTER_LIMITS.rotateSpeed : TAKEOFF_SPEED_KM_S;
    if (input.pitch > 0 && speed >= rotate) {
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
    const touched: FlightState = { ...next, position: rest, speed: 0, failure };
    return failure
      ? { state: touched, event: 'failure' }
      : { state: { ...next, position: rest, pitch: 0, sink: 0, grounded: true, ...(extras ? { roll: 0, rollRate: 0, aoa: 0, aoaExtra: 0, g: 1, stalled: false } : {}) }, event: 'touchdown' };
  }
  return { state: next, event: !fighter && altitudeKm(moved) > ATMOSPHERE_EXIT_ALTITUDE_KM && vertical > 0 ? 'exit' : 'none' };
}
