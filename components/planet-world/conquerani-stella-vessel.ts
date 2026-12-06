import * as THREE from 'three';
import type { BatteryLayout } from '@/components/planet-world/weapon-layout';
import { makeReflectionMap, type Resources } from '@/components/planet-world/cerberus-ogrea-vessel';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

// コンカラニステラ — built from the project owner's own concept art: a blunt split
// prow full of muzzles, two long pale armour beams around an open gun bay, twin
// box pods above a heavy stern of dark machinery and faceted armour, and
// blue-white lights. Modelled in ship lengths, nose toward -Z.

type Vec = [number, number, number];
type Point = [number, number];
/** One cross-section of an armour part: its station and its outline in x/y. */
type Station = [z: number, outline: Point[]];
const ALONG = new THREE.Vector3(0, 0, 1);

/** An eight-sided outline; `top` and `bottom` squeeze the width of those faces. */
function facets(cx: number, cy: number, halfWidth: number, halfHeight: number, top = 0.72, bottom = 0.72): Point[] {
  const w = halfWidth;
  const h = halfHeight;
  return [
    [cx + w, cy - h * 0.42], [cx + w, cy + h * 0.42], [cx + w * top, cy + h], [cx - w * top, cy + h],
    [cx - w, cy + h * 0.42], [cx - w, cy - h * 0.42], [cx - w * bottom, cy - h], [cx + w * bottom, cy - h],
  ];
}

// Flat-faced solid through a series of outlines with the same number of corners.
function solid(stations: Station[]) {
  const positions: number[] = [];
  const corner = (station: Station, index: number) => [...station[1][index % station[1].length], station[0]];
  const triangle = (...points: number[][]) => points.forEach(point => positions.push(...point));
  for (let s = 0; s < stations.length - 1; s += 1) {
    for (let i = 0; i < stations[s][1].length; i += 1) {
      const a = corner(stations[s], i);
      const b = corner(stations[s], i + 1);
      const c = corner(stations[s + 1], i);
      const d = corner(stations[s + 1], i + 1);
      triangle(a, b, c);
      triangle(b, d, c);
    }
  }
  for (const station of [stations[0], stations[stations.length - 1]]) {
    for (let i = 1; i < station[1].length - 1; i += 1) triangle(corner(station, 0), corner(station, i), corner(station, i + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Small turrets on the flat front face (z = -0.492): 3 columns x 6 rows on each side, inside the dark face between the muzzles and the side edge, in ship lengths.
export const STELLA_TURRET_RADIUS = 0.003;
export const STELLA_FRONT_TURRETS: ReadonlyArray<readonly [number, number, number]> = [
  ...[-1, 1].flatMap((side) =>
    [0, 1, 2, 3, 4, 5].flatMap((row) => [0.06, 0.0685, 0.077].map((x) => [side * x, 0.024 - row * 0.01, -0.492] as const))),
  // Upper plate (3 x 2) and lower plate, either side of the lower muzzle (2 x 2 each side).
  ...[0.058, 0.048].flatMap((y) => [-0.02, 0, 0.02].map((x) => [x, y, -0.492] as const)),
  ...[-0.053, -0.063].flatMap((y) => [-0.029, -0.023, 0.023, 0.029].map((x) => [x, y, -0.492] as const)),
];
// The four heavy prow muzzles [x, y, z, radius], in ship lengths.
export const STELLA_MUZZLES: ReadonlyArray<readonly [number, number, number, number]> = [
  [-0.036, -0.004, -0.49, 0.015], [0.036, -0.004, -0.49, 0.015], [0, -0.062, -0.5, 0.0125], [0, 0.028, -0.495, 0.007],
];
// Medium guns on the two pods.
export const STELLA_POD_MUZZLES: ReadonlyArray<readonly [number, number, number, number]> = [-0.083, 0.083].map((x) => [x, 0.122, 0.17, 0.009] as const);
// The great cannon's bore, centre of the prow.
export const STELLA_BORE = [0, 0.008, -0.489] as const;

export const STELLA_LAYOUT: BatteryLayout = {
  small: STELLA_FRONT_TURRETS, smallRadius: STELLA_TURRET_RADIUS, heavy: STELLA_MUZZLES, medium: STELLA_POD_MUZZLES,
  bore: STELLA_BORE, boreRadius: 0.012,
};

export function makeConqueraniStella(renderer: THREE.WebGLRenderer, resources: Resources) {
  const ship = new THREE.Group();
  ship.name = 'CampusSync Conquerani Stella';
  const hull = new THREE.Group();
  hull.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(hull);

  const envMap = makeReflectionMap(renderer, resources, ['#1fd477', '#8affc4']);
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const metal = (color: string, metalness: number, roughness: number, selfLight: ShipSelfLight) => {
    const material = keep(new THREE.MeshStandardMaterial({
      color, metalness, roughness, envMap, envMapIntensity: 0.7, flatShading: true, side: THREE.DoubleSide,
    }));
    applyShipSelfLight(material, selfLight);
    return material;
  };
  // Lacquered armour with a deep green lustre.
  const pale = keep(new THREE.MeshPhysicalMaterial({
    color: '#58ad87', metalness: 0.96, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04,
    envMap, envMapIntensity: 1.7, flatShading: true, side: THREE.DoubleSide,
  }));
  applyShipSelfLight(pale, { fill: 0.02, key: 0.26, rim: '#38ffa0', rimStrength: 0.55 });
  const shade = metal('#31483f', 0.92, 0.22, { fill: 0.13, key: 0.5, rim: '#4dffab', rimStrength: 0.28 });
  const black = metal('#12141a', 0.88, 0.22, { fill: 0.3, key: 0.9, rim: '#8ea0c8', rimStrength: 0.14 });
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const lamp = basic('#cfe2ff');
  const blue = basic('#5f8cff');
  const voidBlack = basic('#010206');
  const red = basic('#b4332c');
  const seam = keep(new THREE.LineBasicMaterial({ color: '#1b202b', transparent: true, opacity: 0.75 }));

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, position: Vec = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(...position);
    hull.add(mesh);
    return mesh;
  };
  // A faceted armour part with its edges drawn in as panel seams.
  const part = (stations: Station[], material: THREE.Material) => {
    const mesh = add(solid(stations), material);
    mesh.add(new THREE.LineSegments(keep(new THREE.EdgesGeometry(mesh.geometry, 12)), seam));
    return mesh;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, position: Vec) => add(new THREE.BoxGeometry(w, h, d), material, position);
  const tube = (front: number, rear: number, depth: number, material: THREE.Material, position: Vec, sides = 16) => {
    const geometry = new THREE.CylinderGeometry(rear, front, depth, sides);
    geometry.rotateX(Math.PI / 2);
    return add(geometry, material, position);
  };
  const ring = (radius: number, thickness: number, material: THREE.Material, position: Vec) =>
    add(new THREE.TorusGeometry(radius, thickness, 8, 48), material, position);

  const glow = makeGlowFactory(resources);
  const halos: Array<{ material: THREE.SpriteMaterial; opacity: number }> = [];
  const halo = (color: string, diameter: number, opacity: number, position: Vec, throttled = false) => {
    const sprite = glow(color, diameter, opacity);
    sprite.position.set(...position);
    hull.add(sprite);
    if (throttled) halos.push({ material: sprite.material, opacity });
  };

  // A muzzle looking forward: collar, dark bore and a lit lens.
  const muzzle = (x: number, y: number, z: number, radius: number) => {
    tube(radius, radius * 1.15, 0.05, black, [x, y, z + 0.025]);
    for (const offset of [0.006, 0.022, 0.04]) ring(radius * 1.1, radius * 0.16, shade, [x, y, z + offset]);
    ring(radius * 0.72, radius * 0.16, lamp, [x, y, z - 0.001]);
    add(new THREE.CircleGeometry(radius * 0.6, 24), voidBlack, [x, y, z - 0.0005]);
    add(new THREE.CircleGeometry(radius * 0.24, 16), blue, [x, y, z - 0.0012]);
    halo('#6f9cff', radius * 3.6, 0.55, [x, y, z - 0.004]);
  };
  // A rounded-slot light lying on a side face (the y/z plane).
  const slot = (x: number, y: number, z: number, length: number, height: number) => {
    const r = height / 2;
    const half = length / 2 - r;
    const points: THREE.Vector3[] = [];
    for (let index = 0; index <= 24; index += 1) {
      const end = index <= 12 ? 1 : -1;
      const angle = -Math.PI / 2 + (index % 13) / 12 * Math.PI;
      points.push(new THREE.Vector3(x, y + end * r * Math.sin(angle), z + end * (half + r * Math.cos(angle))));
    }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.05), 64, 0.0016, 6, true), lamp);
  };
  // A circular light on a side face, around a dark hub.
  const disc = (side: number, x: number, y: number, z: number, radius: number) => {
    const face = (geometry: THREE.BufferGeometry, material: THREE.Material, lift: number) => {
      const mesh = add(geometry, material, [x + side * lift, y, z]);
      mesh.rotation.y = side * Math.PI / 2;
    };
    const drum = new THREE.CylinderGeometry(radius, radius * 1.15, 0.022, 10);
    drum.rotateZ(Math.PI / 2);
    add(drum, black, [x - side * 0.008, y, z]);
    face(new THREE.TorusGeometry(radius * 0.66, radius * 0.09, 8, 40), lamp, 0.005);
    face(new THREE.TorusGeometry(radius * 0.34, radius * 0.06, 8, 32), shade, 0.0055);
    face(new THREE.CircleGeometry(radius * 0.2, 20), voidBlack, 0.006);
    halo('#5f86ff', radius * 2.8, 0.4, [x + side * 0.012, y, z]);
  };

  // Repeatable scatter, so the machinery looks the same on every visit.
  let seed = 11;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blocks = new Map<THREE.Material, Array<{ position: THREE.Vector3; scale: THREE.Vector3 }>>();
  const greeble = (material: THREE.Material, position: Vec, size: Vec) => {
    const list = blocks.get(material) ?? [];
    list.push({ position: new THREE.Vector3(...position), scale: new THREE.Vector3(...size) });
    blocks.set(material, list);
  };
  const clutter = (count: number, x: Point, y: Point, z: Point, lights: number) => {
    for (let index = 0; index < count; index += 1) {
      const at = (range: Point) => range[0] + (range[1] - range[0]) * random();
      for (const side of [-1, 1]) {
        greeble(random() < 0.55 ? black : shade, [side * at(x), at(y), at(z)], [0.005 + random() * 0.016, 0.004 + random() * 0.012, 0.008 + random() * 0.028]);
        if (random() < lights) greeble(random() < 0.6 ? lamp : blue, [side * (x[1] + 0.006), at(y), at(z)], [0.0016, 0.0016, 0.004 + random() * 0.008]);
      }
    }
  };

  // ---- the split prow and the two long beams ---------------------------------
  // Upper beam: narrow at the muzzle end, broadening toward the stern.
  part([
    [-0.455, facets(0, 0.045, 0.058, 0.024, 0.7, 0.9)], [-0.36, facets(0, 0.049, 0.05, 0.02)],
    [-0.14, facets(0, 0.05, 0.064, 0.021)], [0.03, facets(0, 0.056, 0.092, 0.024, 0.62, 0.85)], [0.13, facets(0, 0.056, 0.082, 0.02)],
  ], pale);
  part([[-0.42, facets(0, 0.07, 0.022, 0.005)], [-0.2, facets(0, 0.072, 0.034, 0.005)], [0.0, facets(0, 0.08, 0.044, 0.006)]], pale);
  // Lower beam, slimmer and rising into the stern.
  part([
    [-0.455, facets(0, -0.052, 0.052, 0.022, 0.9, 0.6)], [-0.36, facets(0, -0.055, 0.04, 0.016)],
    [-0.12, facets(0, -0.056, 0.046, 0.014)], [0.06, facets(0, -0.047, 0.074, 0.022)], [0.15, facets(0, -0.036, 0.068, 0.022)],
  ], pale);

  // Dark polygonal jaws capping both beams.
  for (const [y, flip] of [[0.045, 1], [-0.052, -1]]) {
    const cap = (halfWidth: number, halfHeight: number) => facets(0, y, halfWidth, halfHeight, flip > 0 ? 0.68 : 0.9, flip > 0 ? 0.9 : 0.62);
    part([[-0.488, cap(0.047, 0.022)], [-0.474, cap(0.064, 0.031)], [-0.447, cap(0.062, 0.028)]], black);
    part([[-0.492, facets(0, y + flip * 0.004, 0.03, 0.012)], [-0.486, facets(0, y + flip * 0.004, 0.034, 0.015)]], shade);
    for (const side of [-1, 1]) {
      for (const [dx, dy] of [[0.046, 0.013], [0.043, -0.012]]) {
        ring(0.0042, 0.0009, lamp, [side * dx, y + dy, -0.4895]);
      }
      for (let index = 0; index < 6; index += 1) {
        box(0.0022, 0.0022, 0.0012, lamp, [side * (0.012 + (index % 3) * 0.005), y - flip * (0.006 + Math.floor(index / 3) * 0.005), -0.4925]);
      }
    }
  }
  // Muzzles between and below the jaws.
  for (const [x, y, z, radius] of STELLA_MUZZLES) muzzle(x, y, z, radius);
  tube(0.012, 0.014, 0.05, black, [0, 0.008, -0.462]);
  for (const x of [-0.011, 0, 0.011]) box(0.005, 0.005, 0.003, lamp, [x, 0.008, -0.489]);

  // Small turrets: collar, lit lens and dark bore on the flat front face.
  for (const [x, y, z] of STELLA_FRONT_TURRETS) {
    const r = STELLA_TURRET_RADIUS;
    tube(r, r * 1.2, 0.012, black, [x, y, z - 0.005]);
    ring(r * 0.9, r * 0.2, lamp, [x, y, z - 0.0112]);
    add(new THREE.CircleGeometry(r * 0.7, 12), voidBlack, [x, y, z - 0.0113]);
  }

  // ---- the open gun bay ------------------------------------------------------
  part([[-0.45, facets(0, -0.003, 0.018, 0.022)], [-0.1, facets(0, -0.002, 0.024, 0.027)], [0.14, facets(0, 0, 0.05, 0.034)]], black);
  for (const side of [-1, 1]) {
    // Two heavy rails running down the bay.
    for (const [x, y, w, h, z0, z1] of [[0.036, -0.004, 0.012, 0.015, -0.44, 0.0], [0.03, -0.029, 0.01, 0.009, -0.37, 0.02]]) {
      part([[z0, facets(side * x, y, w * 0.7, h * 0.7)], [z0 + 0.03, facets(side * x, y, w, h)], [z1, facets(side * (x + 0.01), y, w, h)]], black);
    }
    tube(0.0045, 0.0045, 0.42, shade, [side * 0.034, 0.019, -0.21], 8);
    for (let z = -0.41; z < 0.0; z += 0.034) {
      box(0.006, 0.05, 0.005, shade, [side * 0.027, -0.002, z]);
      box(0.0016, 0.0016, 0.013, blue, [side * 0.049, 0.021, z + 0.012]);
    }
    slot(side * 0.0505, -0.004, -0.375, 0.038, 0.011);
    slot(side * 0.052, -0.004, -0.3, 0.03, 0.009);
    tube(0.012, 0.012, 0.03, shade, [side * 0.043, -0.004, -0.235]);
    ring(0.0125, 0.0018, lamp, [side * 0.043, -0.004, -0.252]);
    halo('#7fa4ff', 0.05, 0.6, [side * 0.05, -0.004, -0.256]);
    for (let index = 0; index < 7; index += 1) box(0.0018, 0.007, 0.0045, lamp, [side * 0.051, -0.004, -0.17 + index * 0.012]);
    // The great hub where the rails meet the stern.
    disc(side, side * 0.078, 0.006, 0.02, 0.036);
    // Armour sweeping from the lower beam up behind the hub.
    part([
      [-0.06, facets(side * 0.05, -0.052, 0.008, 0.007)], [0.07, facets(side * 0.088, -0.032, 0.02, 0.018)],
      [0.17, facets(side * 0.1, -0.006, 0.022, 0.03)], [0.22, facets(side * 0.1, 0.004, 0.012, 0.018)],
    ], pale);
    box(0.002, 0.004, 0.034, red, [side * 0.0545, -0.058, -0.4]);
  }
  clutter(46, [0.028, 0.044], [-0.03, 0.028], [-0.42, 0.02], 0.35);

  // ---- upper cowl and the twin pods ------------------------------------------
  part([
    [-0.05, facets(0, 0.078, 0.042, 0.006)], [0.03, facets(0, 0.088, 0.1, 0.014, 0.66, 0.9)],
    [0.14, facets(0, 0.09, 0.092, 0.016, 0.6, 0.9)], [0.21, facets(0, 0.082, 0.05, 0.009)],
  ], pale);
  const emblem = add(new THREE.TorusGeometry(0.022, 0.0018, 6, 48, Math.PI * 1.6), lamp, [0, 0.1052, 0.065]);
  emblem.rotation.x = Math.PI / 2;
  ring(0.009, 0.0013, lamp, [0, 0.1052, 0.065]).rotation.x = Math.PI / 2;
  for (let index = 0; index < 5; index += 1) box(0.012, 0.0018, 0.006, black, [0.036, 0.1055, 0.082 + index * 0.012]);

  for (const side of [-1, 1]) {
    const x = side * 0.083;
    const pod = (z: number, halfWidth: number, halfHeight: number, y = 0.158): Station => [z, facets(x, y, halfWidth, halfHeight, 0.8, 0.88)];
    part([pod(0.15, 0.047, 0.019, 0.155), pod(0.19, 0.055, 0.028), pod(0.34, 0.052, 0.027), pod(0.385, 0.036, 0.018)], pale);
    // Dark intake face with its lights.
    part([pod(0.138, 0.037, 0.013, 0.152), pod(0.152, 0.041, 0.016, 0.153)], black);
    box(0.05, 0.003, 0.002, lamp, [x, 0.1625, 0.137]);
    for (const offset of [-0.026, 0.026]) {
      const slit = box(0.016, 0.0028, 0.002, lamp, [x + offset, 0.147, 0.1372]);
      slit.rotation.z = Math.sign(offset) * 0.5;
    }
    ring(0.007, 0.0018, shade, [x, 0.148, 0.136]);
    halo('#6f9cff', 0.06, 0.4, [x, 0.155, 0.132]);
    box(0.018, 0.002, 0.022, black, [x, 0.187, 0.23]);
    slot(side * 0.1395, 0.158, 0.27, 0.07, 0.007);
    // Pylon of machinery under each pod.
    part([[0.2, facets(side * 0.07, 0.115, 0.017, 0.024)], [0.34, facets(side * 0.074, 0.112, 0.022, 0.026)]], black);
    muzzle(x, STELLA_POD_MUZZLES[0][1], STELLA_POD_MUZZLES[0][2], STELLA_POD_MUZZLES[0][3]);
  }

  // ---- the heavy stern -------------------------------------------------------
  part([
    [0.12, facets(0, 0.012, 0.072, 0.058)], [0.22, facets(0, 0.016, 0.122, 0.076)],
    [0.34, facets(0, 0.01, 0.132, 0.078)], [0.43, facets(0, 0.008, 0.08, 0.056)],
  ], black);
  clutter(110, [0.08, 0.14], [-0.07, 0.092], [0.14, 0.41], 0.22);
  // Struts and conduits bracing the flank armour to the core.
  for (const side of [-1, 1]) {
    for (const z of [0.28, 0.33, 0.39]) {
      for (const y of [-0.03, 0.05]) box(0.04, 0.014, 0.018, shade, [side * 0.128, y, z]);
    }
    for (const y of [-0.004, 0.012, 0.028]) tube(0.0045, 0.0045, 0.2, shade, [side * (0.134 - Math.abs(y) * 0.2), y, 0.3], 8);
  }
  // Panel insets and vents breaking up the long armour.
  for (const side of [-1, 1]) {
    for (const [x, y, z, w, d] of [[0.026, 0.0698, -0.39, 0.012, 0.016], [0.03, 0.0708, -0.27, 0.007, 0.036], [0.036, 0.0728, -0.1, 0.014, 0.012], [0.064, 0.1045, 0.1, 0.01, 0.026]]) {
      box(w, 0.0016, d, black, [side * x, y, z]);
      box(w * 0.5, 0.0016, 0.0025, shade, [side * x, y + 0.0004, z + d * 0.72]);
    }
    for (let index = 0; index < 6; index += 1) {
      box(0.0016, 0.012, 0.0035, black, [side * (0.0925 - index * 0.0008), 0.056, 0.035 + index * 0.008]);
    }
  }
  for (let index = 0; index < 70; index += 1) {
    greeble(random() < 0.5 ? shade : black, [(random() - 0.5) * 0.12, 0.07 + random() * 0.03, 0.2 + random() * 0.22], [0.006 + random() * 0.018, 0.005 + random() * 0.014, 0.01 + random() * 0.03]);
  }
  for (const side of [-1, 1]) {
    // Faceted armour blocks, upper and lower, on each flank.
    part([
      [0.25, facets(side * 0.128, 0.058, 0.012, 0.016)], [0.31, facets(side * 0.158, 0.064, 0.032, 0.038, 0.6, 0.8)],
      [0.41, facets(side * 0.152, 0.058, 0.03, 0.034, 0.6, 0.8)], [0.455, facets(side * 0.125, 0.048, 0.014, 0.018)],
    ], pale);
    part([
      [0.22, facets(side * 0.13, -0.028, 0.012, 0.014)], [0.29, facets(side * 0.168, -0.038, 0.034, 0.03, 0.8, 0.55)],
      [0.4, facets(side * 0.162, -0.034, 0.032, 0.032, 0.8, 0.55)], [0.45, facets(side * 0.13, -0.02, 0.012, 0.016)],
    ], pale);
    disc(side, side * 0.19, 0.062, 0.37, 0.022);
    slot(side * 0.2035, -0.038, 0.34, 0.075, 0.016);
    slot(side * 0.128, 0.012, 0.215, 0.028, 0.012);
    slot(side * 0.128, 0.034, 0.255, 0.02, 0.009);
    // Hanging keel blocks with their light slits.
    for (const [x, z, drop] of [[0.06, 0.07, 0.11], [0.1, 0.27, 0.135]]) {
      part([[z - 0.026, facets(side * x, -drop + 0.022, 0.014, 0.024)], [z, facets(side * x, -drop, 0.021, 0.038)], [z + 0.038, facets(side * x, -drop + 0.014, 0.016, 0.028)]], black);
      box(0.018, 0.018, 0.028, shade, [side * x, -drop + 0.047, z + 0.004]);
      slot(side * (x + 0.022), -drop - 0.002, z + 0.006, 0.03, 0.01);
      box(0.0022, 0.034, 0.002, lamp, [side * (x + 0.006), -drop, z - 0.027]);
      halo('#5f86ff', 0.055, 0.35, [side * (x + 0.026), -drop, z]);
      part([[z, facets(side * x, -drop - 0.036, 0.01, 0.009)], [z + 0.05, facets(side * (x + 0.004), -drop - 0.046, 0.002, 0.003)]], pale);
    }
  }

  const cube = keep(new THREE.BoxGeometry(1, 1, 1));
  blocks.forEach((list, material) => {
    const instances = new THREE.InstancedMesh(cube, material, list.length);
    const matrix = new THREE.Matrix4();
    const upright = new THREE.Quaternion();
    list.forEach(({ position, scale }, index) => instances.setMatrixAt(index, matrix.compose(position, upright, scale)));
    instances.frustumCulled = false;
    hull.add(instances);
    resources.push(instances);
  });

  // ---- drives ----------------------------------------------------------------
  const thrust = { value: 1 };
  const time = { value: 0 };
  const plume = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uThrust: thrust, uTime: time },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        vUv = uv;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uThrust;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        #include <logdepthbuf_fragment>
        float along = 1.0 - vUv.y;
        float fade = pow(1.0 - along, 2.4);
        float shock = 0.72 + 0.28 * pow(abs(cos(along * 24.0 - uTime * 10.0)), 3.0);
        vec3 color = mix(vec3(0.1, 0.2, 1.0), vec3(0.85, 0.92, 1.0), pow(fade, 1.5));
        gl_FragColor = vec4(color, fade * shock * pow(vFacing, 1.7) * 0.8 * uThrust);
      }`,
  }));
  const engines: Array<[number, number, number, number]> = [
    [0, 0.012, 0.43, 0.036], [-0.066, 0.045, 0.425, 0.022], [0.066, 0.045, 0.425, 0.022],
    [-0.062, -0.035, 0.42, 0.019], [0.062, -0.035, 0.42, 0.019], [-0.083, 0.155, 0.385, 0.019], [0.083, 0.155, 0.385, 0.019],
  ];
  for (const [x, y, z, radius] of engines) {
    tube(radius * 0.8, radius * 1.05, 0.036, shade, [x, y, z + 0.016], 10);
    ring(radius, radius * 0.13, black, [x, y, z + 0.035]);
    ring(radius * 0.68, radius * 0.12, blue, [x, y, z + 0.037]);
    add(new THREE.CircleGeometry(radius * 0.6, 24), lamp, [x, y, z + 0.036]);
    halo('#5578ff', radius * 3.6, 0.6, [x, y, z + 0.05], true);
    for (const [width, reach] of [[0.85, 1], [0.42, 0.65]]) {
      const depth = radius * 11 * reach;
      const geometry = new THREE.CylinderGeometry(radius * width, radius * width * 0.1, depth, 28, 1, true);
      geometry.rotateX(-Math.PI / 2);
      add(geometry, plume, [x, y, z + 0.039 + depth / 2]);
    }
  }
  // The exhaust shimmers whichever scene owns the ship.
  plume.onBeforeRender = () => { time.value = (performance.now() / 1_000) % 3_600; };

  // 1 is full thrust (the default); lower values dim the plumes and drive halos.
  ship.userData.setThrust = (intensity: number) => {
    thrust.value = intensity;
    halos.forEach(({ material, opacity }) => { material.opacity = opacity * (0.35 + 0.65 * intensity); });
  };

  return ship;
}
