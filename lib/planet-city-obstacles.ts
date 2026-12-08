import { buildCityLayout, type CityShape } from './planet-city.ts';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM as R, type Vector3Km } from './planet-free-flight-physics.ts';
import { altitudeKm, runwayCoordinates, terrainHeightKm, TERRAIN_SHAPE, type Airport } from './planet-spaceport.ts';

/** Size of the street blocks, shared by the ground paint and the outer buildings. */
export const BLOCK_KM = 0.32;
/** Centre of the city, this far north of the waterway. */
const CITY_NORTH_KM = TERRAIN_SHAPE.cityNorthKm;
/** The city's drawing frame sits this far north of the waterway. */
export const CITY_FRAME_NORTH_KM = CITY_NORTH_KM - 5.2;

/**
 * Buildings around the central districts, thinning and getting lower with
 * distance, so that the city fades into the country. Metres in the city frame.
 */
export function outskirts(airport: Airport, frameNorthKm: number, tiles: number, count: number) {
  let seed = 20_261_201;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const coreEast = tiles * 0.825;
  const coreNorth = [frameNorthKm - 0.4, frameNorthKm + (tiles - 1) * 1.6 + 1.2];
  const list: Array<{ x: number; y: number; z: number; width: number; height: number; depth: number; seed: number; style: number; tier: number }> = [];
  for (let attempt = 0; attempt < count * 12 && list.length < count; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const reach = 1.5 + random() ** 0.85 * 20;
    // Snapped inside a street block, clear of the roads painted on the ground.
    const east = (Math.floor(Math.cos(angle) * reach / 0.75 / BLOCK_KM) + 0.28 + random() * 0.44) * BLOCK_KM;
    const north = (Math.floor((CITY_NORTH_KM + Math.sin(angle) * reach) / BLOCK_KM) + 0.28 + random() * 0.44) * BLOCK_KM;
    if (Math.abs(east) < coreEast && north > coreNorth[0] && north < coreNorth[1]) continue;
    if (north < 3 && north > -7 && Math.abs(east) < 15) continue;
    const away = Math.hypot(east * 0.75, north - CITY_NORTH_KM);
    const dense = Math.max(0, 1 - away / 21);
    // Clumps, like districts grown round their own centres.
    const clump = 0.5 + 0.5 * Math.sin(east * 1.35 + Math.sin(north * 0.8) * 2) * Math.sin(north * 1.1 + 1.7);
    if (random() > dense ** 1.3 * (0.35 + clump)) continue;
    const direction = { x: airport.up.x + (airport.east.x * east + airport.north.x * north) / R,
      y: airport.up.y + (airport.east.y * east + airport.north.y * north) / R,
      z: airport.up.z + (airport.east.z * east + airport.north.z * north) / R };
    const size = Math.hypot(direction.x, direction.y, direction.z);
    const ground = terrainHeightKm(airport, { x: direction.x / size, y: direction.y / size, z: direction.z / size });
    if (ground > 0.3) continue;
    const tower = random() < dense * dense * 0.16;
    const height = tower ? 140 + random() * 320 * dense : 16 + random() ** 2 * 150 * (0.25 + dense);
    const width = tower ? 55 + random() * 50 : 34 + random() * 62;
    const south = frameNorthKm - north;
    list.push({
      x: east * 1_000,
      y: (ground - (east * east + south * south) / (2 * R)) * 1_000 - 4,
      z: south * 1_000,
      width, height, depth: 34 + random() * 62, seed: random(), style: Math.floor(random() * 4), tier: tower ? 2 : height > 55 ? 1 : 0,
    });
  }
  return list;
}


type Box = { x: number; z: number; y: number; width: number; depth: number; height: number; shape: CityShape };

/**
 * Every building of the drawn city as a solid, so that an aircraft can fly into one.
 * Built from the same layout, copies and outskirts the ground view draws; metres in the city frame.
 */
export function buildCityObstacles(airport: Airport, planetNumber: number, stage: number, tiles: number, count: number) {
  const layout = buildCityLayout(planetNumber, stage);
  const boxes: Box[] = [];
  const places: Array<[number, number, boolean]> = [];
  for (let row = 0; row < tiles; row += 1) {
    for (let column = 0; column < tiles; column += 1) places.push([(column - (tiles - 1) / 2) * 1_650, -row * 1_600, (row + column) % 2 === 1]);
  }
  places.forEach(([px, pz, turned], place) => {
    for (const building of layout.buildings) {
      if (building.tier === 'landmark' && place !== Math.floor(places.length / 2)) continue;
      boxes.push({ ...building, x: px + (turned ? -building.x : building.x), z: pz + (turned ? -900 - building.z : building.z) });
    }
  });
  for (const building of outskirts(airport, CITY_FRAME_NORTH_KM, tiles, count)) boxes.push({ ...building, shape: 'box' });

  // Buckets of 200 m so a lookup only tests the few buildings nearby.
  const CELL = 200;
  const grid = new Map<string, Box[]>();
  for (const box of boxes) {
    const reach = Math.max(box.width, box.depth) / 2;
    for (let cx = Math.floor((box.x - reach) / CELL); cx <= Math.floor((box.x + reach) / CELL); cx += 1) {
      for (let cz = Math.floor((box.z - reach) / CELL); cz <= Math.floor((box.z + reach) / CELL); cz += 1) {
        const key = cx + ',' + cz;
        const list = grid.get(key);
        if (list) list.push(box); else grid.set(key, [box]);
      }
    }
  }
  const inside = (box: Box, x: number, y: number, z: number, margin: number) => {
    if (y < box.y - margin || y > box.y + box.height + margin) return false;
    const dx = Math.abs(x - box.x);
    const dz = Math.abs(z - box.z);
    if (box.shape === 'round') return (dx / (box.width / 2 + margin)) ** 2 + (dz / (box.depth / 2 + margin)) ** 2 <= 1;
    const shrink = box.shape === 'taper' ? 0.78 : 1;
    return dx <= box.width / 2 * shrink + margin && dz <= box.depth / 2 * shrink + margin;
  };
  return {
    count: boxes.length,
    /** True when a point (city-frame metres) is inside a building, with a margin for the aircraft's size. */
    containsLocal(x: number, y: number, z: number, margin = 8) {
      const list = grid.get(Math.floor(x / CELL) + ',' + Math.floor(z / CELL));
      return Boolean(list?.some((box) => inside(box, x, y, z, margin)));
    },
    /** True when the aircraft at this position has flown into a building. */
    hits(position: Vector3Km, margin = 8) {
      const { along, across } = runwayCoordinates(airport, position);
      const south = CITY_FRAME_NORTH_KM - across;
      const drop = (along * along + south * south) / (2 * R);
      return this.containsLocal(along * 1_000, (altitudeKm(position) - drop) * 1_000, south * 1_000, margin);
    },
  };
}
