// The way from the waterway down to the underground berths, and back out.
// Surface legs are in runway coordinates, the underground in kilometres of the dock.
import { SHIPS, type ShipId } from './ship-selection.ts';
import { CANAL } from './planet-spaceport.ts';

export type Point2 = [number, number];
export type Point3 = [number, number, number];

/** A smooth curve through the points (centripetal enough for evenly spread ones). */
export function curveThrough<T extends number[]>(points: T[], steps = 24): T[] {
  const result: T[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const [a, b, c, d] = [points[Math.max(0, index - 1)], points[index], points[index + 1], points[Math.min(points.length - 1, index + 2)]];
    // Tangents are shortened where neighbouring legs differ a lot in length, to avoid loops.
    const span = (p: T, q: T) => Math.hypot(...p.map((value, axis) => value - q[axis]));
    const leg = span(b, c);
    const into = Math.min(1, leg / Math.max(span(a, c) / 2, 1e-6));
    const out = Math.min(1, leg / Math.max(span(b, d) / 2, 1e-6));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      result.push(b.map((value, axis) => (2 * t3 - 3 * t2 + 1) * value + (t3 - 2 * t2 + t) * (c[axis] - a[axis]) / 2 * into
        + (-2 * t3 + 3 * t2) * c[axis] + (t3 - t2) * (d[axis] - b[axis]) / 2 * out) as T);
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/** Position and direction a given distance along a dense polyline. */
export function walkPath<T extends number[]>(path: T[], distance: number) {
  let left = Math.max(0, distance);
  for (let index = 0; index < path.length - 1; index += 1) {
    const [a, b] = [path[index], path[index + 1]];
    const length = Math.hypot(...a.map((value, axis) => b[axis] - value));
    if (left <= length || index === path.length - 2) {
      const t = length > 0 ? Math.min(1, left / length) : 0;
      return {
        position: a.map((value, axis) => value + (b[axis] - value) * t) as T,
        direction: a.map((value, axis) => (b[axis] - value) / Math.max(length, 1e-9)) as T,
      };
    }
    left -= length;
  }
  return { position: path[0], direction: path[0].map(() => 0) as T };
}

export const pathLength = (path: number[][]) =>
  path.slice(1).reduce((total, point, index) => total + Math.hypot(...point.map((value, axis) => value - path[index][axis])), 0);

/** Automatic taxi from wherever the ship floats to the underground entrance, as [along, across]. */
/** How far inside the mound the ship runs before the berth hall takes over. */
export const PIT = { lengthKm: 16, depthKm: 1.0, halfWidthKm: 0.78 } as const;
export const TUNNEL_ENTRY_KM = PIT.lengthKm + 0.6;

/** How far below ground level the ramp floor is, this far past the gate. */
export function rampDrop(distanceKm: number) {
  const t = Math.min(1, Math.max(0, distanceKm / PIT.lengthKm));
  return PIT.depthKm * t * t * (3 - 2 * t);
}

/** Slope of the ramp (km down per km along). */
export function rampSlope(distanceKm: number) {
  const t = Math.min(1, Math.max(0, distanceKm / PIT.lengthKm));
  return (PIT.depthKm / PIT.lengthKm) * 6 * t * (1 - t);
}

export function taxiPath(along: number, across: number): Point2[] {
  if (Math.abs(along - CANAL.alongKm) <= CANAL.halfWidthKm && across < -0.7) {
    return curveThrough<Point2>([[along, across], [CANAL.alongKm, CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM]]);
  }
  const side = along <= CANAL.alongKm ? -1 : 1;
  // The turn onto the canal axis is the only bend; from there it runs dead straight into the tunnel.
  const lead = CANAL.alongKm + side * 2.6;
  const points: Point2[] = [[along, across]];
  if (side * (along - lead) > 0.6) points.push([lead, 0]);
  points.push([CANAL.alongKm + side * 0.9, -0.12], [CANAL.alongKm, -1.2], [CANAL.alongKm, -2.6], [CANAL.alongKm, CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM]);
  return curveThrough(points);
}

/** Liquid level of the berth hall, below the tunnel mouth. */
export const HALL_LEVEL = -0.25;
export const BERTH_SPACING_KM = 1.05;
export const BERTH_PARK_Z = -9.1;

/** Each vessel type has its own berth; yours stands empty until you arrive. */
export function berthOf(ship: ShipId) {
  const index = SHIPS.findIndex(item => item.id === ship);
  return { number: index + 1, x: (index - (SHIPS.length - 1) / 2) * BERTH_SPACING_KM, z: BERTH_PARK_Z };
}

export function dockedShips(own: ShipId) {
  return SHIPS.filter(item => item.id !== own).map(item => ({ id: item.id, name: item.name, ...berthOf(item.id) }));
}

/** From the tunnel mouth down the slope, across the basin and into the berth. */
export function arrivalPath(ship: ShipId): Point3[] {
  const { x, z } = berthOf(ship);
  // Almost level all the way: the whole run to the hall drops only a few hundred metres.
  const fall = (fraction: number) => HALL_LEVEL * fraction;
  return curveThrough<Point3>([
    [0, 0, 0], [0, fall(0.06), -1], [0.35, fall(0.38), -2.3], [0.35, fall(0.69), -3.5], [0, fall(0.95), -4.7], [0, HALL_LEVEL, -5.6],
    [0, HALL_LEVEL, -6.2], [x * 0.55, HALL_LEVEL, -6.95], [x, HALL_LEVEL, -7.65], [x, HALL_LEVEL, -8.35], [x, HALL_LEVEL, z],
  ]);
}

/** Cruising speed down the tunnel, slowing to a stop at the berth. */
export function dockSpeedKmS(travelled: number, total: number) {
  const remaining = Math.max(0, total - travelled);
  const cruise = travelled < 5 ? 0.42 : Math.max(0.17, 0.42 - (travelled - 5) * 0.2);
  return Math.min(cruise, 0.012 + remaining * 0.16);
}
