import * as THREE from 'three';
import { makeReflectionMap, skin, type Resources, type Section } from '@/components/planet-world/cerberus-ogrea-vessel';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import type { BatteryLayout } from '@/components/planet-world/weapon-layout';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { DEFAULT_LOADOUT, readLoadout, type Loadout, type LoadoutItemId, type LoadoutStationId } from '@/lib/ship-loadout';

// Two original fifth-generation style fighters built for manoeuvring:
// ゼフィロス (twin-engine air superiority, canted twin tails, diamond wings) and
// 風切 (single-engine multirole, blended wings, lift-fan hatch).
// Modelled in ship lengths, nose toward -Z, like the other vessels.

type Vec = [number, number, number];
type Point = [x: number, z: number];

type FighterSpec = {
  name: string;
  paint: string; shade: string; accent: string; glass: string; reflection: [string, string];
  fuselage: Section[];
  facet: number;
  canopy: { z: number; y: number; half: Vec };
  wing: Point[]; wingY: number; wingThickness: number;
  stabiliser: Point[];
  tail: { points: Point[]; x: number; y: number; cant: number; thickness: number };
  intakes: { x: number; y: number; z: number; size: Vec };
  nozzles: Array<[x: number, y: number]>;
  nozzleRadius: number;
  liftFan?: { y: number; z: number; radius: number };
  /** Leading-edge root extensions that blend the wing into the nose. */
  lerx?: Point[];
  /** Separate engine bodies with a flat tunnel between them. */
  nacelles?: { x: number; sections: Section[] };
};

/** A flat plate in the horizontal plane (x, z), centred on y. */
function plate(points: Point[], thickness: number) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSize: thickness * 0.4, bevelThickness: thickness * 0.4, bevelSegments: 1 });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, -thickness / 2, 0);
  return geometry;
}

/** A thin fin standing in the (z, y) plane, root on y = 0. */
function fin(points: Point[], thickness: number) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelSize: thickness * 0.4, bevelThickness: thickness * 0.4, bevelSegments: 1 });
  geometry.rotateY(Math.PI / 2);
  geometry.translate(-thickness / 2, 0, 0);
  return geometry;
}

export type FighterId = 'zephyros' | 'kazekiri' | 'boreas';
const SPECS: Record<FighterId, FighterSpec> = {
  zephyros: {
    name: 'CampusSync Zephyros',
    paint: '#566474', shade: '#2b333d', accent: '#5fd8ff', glass: '#0b2a3a', reflection: ['#7fd0ff', '#cfe6ff'],
    fuselage: [
      [-0.5, 0, 0, 0.0015, 0.0015], [-0.44, 0, 0.002, 0.012, 0.01], [-0.33, 0, 0.004, 0.026, 0.02], [-0.2, 0, 0.004, 0.04, 0.026],
      [0, 0, 0, 0.052, 0.028], [0.2, 0, 0, 0.054, 0.028], [0.38, 0, 0, 0.05, 0.026], [0.48, 0, 0, 0.046, 0.022],
    ],
    facet: 0.62,
    canopy: { z: -0.29, y: 0.024, half: [0.02, 0.014, 0.07] },
    wing: [[0.04, -0.12], [0.39, 0.15], [0.39, 0.23], [0.045, 0.3]], wingY: -0.004, wingThickness: 0.006,
    stabiliser: [[0.05, 0.3], [0.16, 0.37], [0.16, 0.43], [0.05, 0.43]],
    tail: { points: [[0.24, 0], [0.42, 0], [0.4, 0.1], [0.33, 0.1]], x: 0.05, y: 0.02, cant: 0.5, thickness: 0.004 },
    intakes: { x: 0.058, y: -0.004, z: -0.12, size: [0.03, 0.034, 0.1] },
    nozzles: [[-0.027, 0], [0.027, 0]], nozzleRadius: 0.019,
  },
  kazekiri: {
    name: 'CampusSync Kazekiri',
    paint: '#8c97a3', shade: '#37404a', accent: '#ff9a3c', glass: '#2a1a0a', reflection: ['#ffb066', '#ffe8cc'],
    fuselage: [
      [-0.5, 0, 0, 0.0015, 0.0015], [-0.45, 0, 0, 0.014, 0.013], [-0.35, 0, 0.004, 0.032, 0.026], [-0.2, 0, 0.006, 0.05, 0.034],
      [0, 0, 0, 0.062, 0.036], [0.2, 0, 0, 0.062, 0.034], [0.38, 0, 0, 0.052, 0.03], [0.48, 0, 0, 0.04, 0.026],
    ],
    facet: 0.7,
    canopy: { z: -0.26, y: 0.032, half: [0.026, 0.018, 0.085] },
    wing: [[0.055, -0.06], [0.4, 0.16], [0.4, 0.24], [0.06, 0.3]], wingY: -0.004, wingThickness: 0.007,
    stabiliser: [[0.06, 0.32], [0.16, 0.37], [0.16, 0.43], [0.06, 0.44]],
    tail: { points: [[0.24, 0], [0.42, 0], [0.41, 0.09], [0.34, 0.09]], x: 0.06, y: 0.026, cant: 0.45, thickness: 0.004 },
    intakes: { x: 0.066, y: -0.004, z: -0.15, size: [0.028, 0.034, 0.08] },
    nozzles: [[0, 0]], nozzleRadius: 0.03,
    liftFan: { y: 0.037, z: -0.06, radius: 0.02 },
  },
  boreas: {
    name: 'CampusSync Boreas',
    paint: '#4a5a52', shade: '#232b27', accent: '#ff5a3c', glass: '#1a0c08', reflection: ['#ff8a66', '#e8f0e8'],
    fuselage: [
      [-0.5, 0, 0, 0.0015, 0.0015], [-0.45, 0, 0.002, 0.013, 0.011], [-0.36, 0, 0.004, 0.03, 0.02], [-0.22, 0, 0.004, 0.058, 0.025],
      [-0.02, 0, 0, 0.078, 0.027], [0.16, 0, 0, 0.074, 0.025], [0.3, 0, 0, 0.05, 0.02], [0.46, 0, 0, 0.018, 0.012],
    ],
    facet: 0.55,
    canopy: { z: -0.3, y: 0.022, half: [0.021, 0.014, 0.075] },
    wing: [[0.075, -0.05], [0.39, 0.15], [0.39, 0.23], [0.085, 0.31]], wingY: -0.004, wingThickness: 0.006,
    stabiliser: [[0.1, 0.3], [0.2, 0.38], [0.2, 0.45], [0.1, 0.45]],
    tail: { points: [[0.22, 0], [0.43, 0], [0.42, 0.11], [0.34, 0.12]], x: 0.105, y: 0.018, cant: 0.38, thickness: 0.004 },
    intakes: { x: 0.074, y: -0.01, z: -0.1, size: [0.034, 0.03, 0.12] },
    nozzles: [[-0.056, 0], [0.056, 0]], nozzleRadius: 0.021,
    lerx: [[0.02, -0.4], [0.105, -0.05], [0.075, -0.05]],
    nacelles: { x: 0.056, sections: [[0.0, 0, 0, 0.031, 0.026], [0.2, 0, 0, 0.031, 0.026], [0.36, 0, 0, 0.029, 0.024], [0.49, 0, 0, 0.024, 0.02]] },
  },
};

/** Where each hardpoint hangs: along the wing for the pairs, on the centreline for the belly. */
function stationPoints(spec: FighterSpec): Record<LoadoutStationId, Array<[x: number, y: number, z: number]>> {
  const [root, tip] = spec.wing;
  const at = (t: number): [number, number] => [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t];
  const pair = (t: number, dz: number, y: number): Array<[number, number, number]> => {
    const [x, z] = at(t);
    return [-1, 1].map((side) => [side * x, y, z + dz] as [number, number, number]);
  };
  return {
    inner: pair(0.3, 0.06, spec.wingY - 0.012),
    mid: pair(0.58, 0.05, spec.wingY - 0.012),
    tip: pair(1, 0.02, spec.wingY),
    belly: [[0, -spec.fuselage[4][4] - 0.012, 0.04]],
  };
}

/** Gun positions: along each wing's leading edge, medium guns at the tips, the great gun in the nose; fitted pods add their own. */
function layoutFor(spec: FighterSpec, loadout: Loadout = DEFAULT_LOADOUT): BatteryLayout {
  const [root, tip] = spec.wing;
  const edge = [0.25, 0.5, 0.75].map((t) => [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t] as const);
  const stations = stationPoints(spec);
  const small: Array<readonly [number, number, number]> = [-1, 1].flatMap((side) => edge.map(([x, z]) => [side * x, spec.wingY, z - 0.012] as const));
  const heavy: Array<readonly [number, number, number, number]> = [];
  for (const id of Object.keys(stations) as LoadoutStationId[]) {
    for (const [x, y, z] of stations[id]) {
      if (loadout[id] === 'missile') small.push([x, y, z - 0.07]);
      if (loadout[id] === 'gunpod') heavy.push([x, y, z - 0.085, 0.006]);
    }
  }
  return {
    small,
    smallRadius: 0.003,
    heavy,
    medium: [-1, 1].map((side) => [side * tip[0], spec.wingY, tip[1] - 0.004, 0.005] as const),
    bore: [0, 0.002, -0.5],
    boreRadius: 0.005,
  };
}
export const fighterLayout = (id: FighterId, loadout: Loadout) => layoutFor(SPECS[id], loadout);

function makeFighter(renderer: THREE.WebGLRenderer, resources: Resources, spec: FighterSpec, loadout: Loadout) {
  const ship = new THREE.Group();
  ship.name = spec.name;
  const hull = new THREE.Group();
  hull.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(hull);

  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const envMap = makeReflectionMap(renderer, resources, spec.reflection);
  const metal = (color: string, metalness: number, roughness: number, selfLight: ShipSelfLight) => {
    const material = keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap, envMapIntensity: 1.8, flatShading: true, side: THREE.DoubleSide }));
    applyShipSelfLight(material, selfLight);
    return material;
  };
  const paint = metal(spec.paint, 0.85, 0.32, { fill: 0.16, key: 0.6, rim: spec.accent, rimStrength: 0.3 });
  const shade = metal(spec.shade, 0.9, 0.3, { fill: 0.2, key: 0.7, rim: spec.accent, rimStrength: 0.2 });
  const glass = keep(new THREE.MeshStandardMaterial({ color: spec.glass, metalness: 1, roughness: 0.04, envMap, envMapIntensity: 2.6 }));
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const lamp = basic(spec.accent);
  const voidBlack = basic('#010308');

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, position: Vec = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(...position);
    hull.add(mesh);
    return mesh;
  };

  // Fuselage, canopy and intakes.
  add(skin(spec.fuselage, spec.facet, -0.5, 0.48, 0, Math.PI * 2, 64, 12), paint);
  const canopy = add(new THREE.SphereGeometry(1, 20, 12), glass, [0, spec.canopy.y, spec.canopy.z]);
  canopy.scale.set(...spec.canopy.half);
  for (const side of [-1, 1]) {
    const { x, y, z, size } = spec.intakes;
    const body = add(new THREE.BoxGeometry(...size), shade, [side * x, y, z]);
    body.rotation.y = side * -0.06;
    add(new THREE.BoxGeometry(size[0] * 0.8, size[1] * 0.8, 0.004), voidBlack, [side * x, y, z - size[2] / 2 - 0.001]);
  }

  // Wings, stabilisers and canted tails: the surfaces that make it turn on a point.
  for (const side of [-1, 1]) {
    const mirrored = (points: Point[]) => points.map(([x, z]) => [side * x, z] as Point);
    const wing = add(plate(mirrored(spec.wing), spec.wingThickness), paint, [0, spec.wingY, 0]);
    wing.name = 'wing';
    add(plate(mirrored(spec.stabiliser), spec.wingThickness * 0.8), shade, [0, spec.wingY, 0]);
    const tail = add(fin(spec.tail.points, spec.tail.thickness), paint, [side * spec.tail.x, spec.tail.y, 0]);
    tail.rotation.z = -side * spec.tail.cant;
    // Leading-edge running lights and wingtip lamps.
    const [, tip] = spec.wing;
    const lampMesh = add(new THREE.SphereGeometry(0.0035, 8, 6), lamp, [side * tip[0], spec.wingY, tip[1] - 0.002]);
    lampMesh.name = 'wingtip';
  }
  if (spec.lerx) {
    for (const side of [-1, 1]) add(plate(spec.lerx.map(([x, z]) => [side * x, z] as Point), spec.wingThickness * 0.9), paint, [0, spec.wingY + 0.002, 0]);
  }
  if (spec.nacelles) {
    for (const side of [-1, 1]) {
      const sections = spec.nacelles.sections.map(([z, , y, hw, hh]) => [z, side * spec.nacelles!.x, y, hw, hh] as Section);
      add(skin(sections, 0.7, 0.0, 0.49, 0, Math.PI * 2, 20, 12), paint);
    }
  }
  if (spec.liftFan) {
    const hatch = add(new THREE.TorusGeometry(spec.liftFan.radius, 0.0025, 6, 28), shade, [0, spec.liftFan.y, spec.liftFan.z]);
    hatch.rotation.x = Math.PI / 2;
    add(new THREE.CircleGeometry(spec.liftFan.radius * 0.9, 20), voidBlack, [0, spec.liftFan.y + 0.0005, spec.liftFan.z]).rotation.x = -Math.PI / 2;
  }
  // A panel line down the spine and cockpit-edge lamps.
  add(new THREE.BoxGeometry(0.002, 0.001, 0.5), shade, [0, spec.fuselage[4][4] + 0.001 + (spec.fuselage[4][2] ?? 0), 0.05]);

  // ---- machinery: panel seams, control surfaces, vents, sensors, antennae ----------
  let seed = spec.name.length * 977;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const boxes = new Map<THREE.Material, Array<{ p: Vec; s: Vec; ry?: number }>>();
  const greeble = (material: THREE.Material, p: Vec, s: Vec, ry = 0) => {
    const list = boxes.get(material) ?? [];
    list.push({ p, s, ry });
    boxes.set(material, list);
  };
  const seamMaterial = basic('#0a0e14');
  const spineY = spec.fuselage[4][4] + (spec.fuselage[4][2] ?? 0);
  // Spine: vent grilles, an access hatch and a dorsal antenna cluster.
  for (let i = 0; i < 9; i += 1) greeble(shade, [0, spineY + 0.001, 0.03 + i * 0.03], [0.018, 0.0015, 0.014]);
  for (let i = 0; i < 9; i += 1) greeble(seamMaterial, [0, spineY + 0.0022, 0.03 + i * 0.03], [0.012, 0.0006, 0.004]);
  for (const [z, h] of [[0.12, 0.03], [0.3, 0.022]] as const) greeble(paint, [0.012, spineY + h / 2, z], [0.0016, h, 0.018]);
  // Panel seams across the nose and flanks.
  for (let i = 0; i < 12; i += 1) {
    const z = -0.46 + i * 0.075;
    const [, , , hw] = spec.fuselage.reduce((best, sec) => (Math.abs(sec[0] - z) < Math.abs(best[0] - z) ? sec : best));
    for (const side of [-1, 1]) greeble(seamMaterial, [side * hw * 0.99, 0.002, z], [0.0014, 0.02, 0.0016]);
  }
  // Wings: ribs, hinge lines and darker control surfaces (flaps and ailerons) on the trailing edge.
  for (const side of [-1, 1]) {
    const [root, tip, tipRear, rootRear] = spec.wing;
    for (let i = 1; i < 7; i += 1) {
      const t = i / 7;
      const lead = [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t];
      const trail = [rootRear[0] + (tipRear[0] - rootRear[0]) * t, rootRear[1] + (tipRear[1] - rootRear[1]) * t];
      greeble(seamMaterial, [side * (lead[0] + trail[0]) / 2, spec.wingY + spec.wingThickness / 2 + 0.0004, (lead[1] + trail[1]) / 2], [0.0012, 0.0006, Math.abs(trail[1] - lead[1]) * 0.92]);
    }
    for (const [t0, t1] of [[0.08, 0.5], [0.55, 0.95]] as const) {
      const x = (root[0] + (tip[0] - root[0]) * (t0 + t1) / 2 + rootRear[0] + (tipRear[0] - rootRear[0]) * (t0 + t1) / 2) / 2;
      const zt = rootRear[1] + (tipRear[1] - rootRear[1]) * (t0 + t1) / 2;
      greeble(shade, [side * x * 0.96, spec.wingY + spec.wingThickness / 2 + 0.0008, zt - 0.03], [Math.abs((tip[0] - root[0]) * (t1 - t0)) * 0.9, 0.0012, 0.045]);
    }
    // Tail: rudder insert and hinge.
    greeble(shade, [side * (spec.tail.x + 0.012), spec.tail.y + 0.05, 0.37], [0.0018, 0.06, 0.04]);
    // Sensor blisters and formation lights.
    greeble(lamp, [side * (spec.fuselage[3][3] + 0.001), 0.004, -0.27], [0.003, 0.004, 0.012]);
    greeble(lamp, [side * 0.1, spec.wingY + 0.004, 0.2], [0.004, 0.002, 0.02]);
  }
  // Nose: a pitot boom and a sensor window ring behind it.
  const probe = new THREE.CylinderGeometry(0.0006, 0.001, 0.05, 6);
  probe.rotateX(Math.PI / 2);
  add(probe, shade, [0, 0.0015, -0.5 - 0.02]);
  add(new THREE.TorusGeometry(spec.fuselage[2][3] * 0.55, 0.0012, 5, 16), lamp, [0, spec.fuselage[2][2], -0.37]);
  // Belly: weapons-bay doors outlined by seams.
  for (const x of [-0.016, 0.016]) greeble(seamMaterial, [x, -spec.fuselage[4][4] - 0.0004, 0.0], [0.0016, 0.0008, 0.15]);
  for (const z of [-0.075, 0.075]) greeble(seamMaterial, [0, -spec.fuselage[4][4] - 0.0004, z], [0.034, 0.0008, 0.0016]);
  // Scattered machinery boxes along the fuselage shoulders.
  for (let i = 0; i < 40; i += 1) {
    const z = -0.2 + random() * 0.6;
    const side = random() < 0.5 ? -1 : 1;
    const hw = spec.fuselage.reduce((best, sec) => (Math.abs(sec[0] - z) < Math.abs(best[0] - z) ? sec : best))[3];
    greeble(i % 3 ? shade : paint, [side * hw * (0.75 + random() * 0.2), spineY * (0.8 + random() * 0.15), z], [0.004 + random() * 0.01, 0.0025 + random() * 0.003, 0.006 + random() * 0.016]);
  }
  const unit = new THREE.Matrix4();
  boxes.forEach((list, material) => {
    const mesh = keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), material, list.length));
    list.forEach(({ p, s, ry }, index) => {
      unit.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry ?? 0, 0)), new THREE.Vector3(...s));
      mesh.setMatrixAt(index, unit);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    hull.add(mesh);
  });

  // ---- hardpoints: whatever the pilot hung under the wings and belly -------------
  const pylonGeometry = keep(new THREE.BoxGeometry(0.004, 0.016, 0.05));
  const equip = (item: LoadoutItemId, position: Vec, side: number) => {
    if (item === 'none') return;
    const group = new THREE.Group();
    group.position.set(...position);
    hull.add(group);
    const part = (geometry: THREE.BufferGeometry, material: THREE.Material, p: Vec = [0, 0, 0]) => {
      const mesh = new THREE.Mesh(keep(geometry), material);
      mesh.position.set(...p);
      group.add(mesh);
      return mesh;
    };
    const along = (geometry: THREE.BufferGeometry) => geometry.rotateX(Math.PI / 2);
    part(pylonGeometry, shade, [0, 0.012, 0]);
    if (item === 'missile') {
      part(along(new THREE.CylinderGeometry(0.0045, 0.0045, 0.11, 10)), paint);
      part(along(new THREE.ConeGeometry(0.0045, 0.03, 10)).rotateY(Math.PI), paint, [0, 0, -0.07]);
      part(new THREE.SphereGeometry(0.0022, 8, 6), lamp, [0, 0, -0.086]);
      for (let i = 0; i < 4; i += 1) {
        const fin = part(new THREE.BoxGeometry(0.0012, 0.014, 0.018), shade, [0, 0, 0.045]);
        fin.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      }
      part(along(new THREE.CylinderGeometry(0.0046, 0.0046, 0.006, 10)), lamp, [0, 0, -0.02]);
    } else if (item === 'tank') {
      part(along(new THREE.CapsuleGeometry(0.009, 0.1, 6, 14)), paint, [0, -0.002, 0]);
      for (const z of [-0.03, 0.03]) part(along(new THREE.CylinderGeometry(0.0094, 0.0094, 0.004, 14)), shade, [0, -0.002, z]);
      for (let i = 0; i < 3; i += 1) {
        const fin = part(new THREE.BoxGeometry(0.0012, 0.014, 0.02), shade, [0, -0.002, 0.06]);
        fin.rotation.z = (i * Math.PI) / 3;
      }
    } else if (item === 'gunpod') {
      part(new THREE.BoxGeometry(0.014, 0.014, 0.1), shade, [0, 0, 0]);
      part(along(new THREE.CylinderGeometry(0.0022, 0.0022, 0.05, 8)), paint, [0, 0, -0.07]);
      part(along(new THREE.CylinderGeometry(0.0036, 0.0036, 0.008, 8)), lamp, [0, 0, -0.05]);
      part(new THREE.BoxGeometry(0.016, 0.003, 0.03), paint, [0, 0.0085, 0.01]);
    } else if (item === 'ecm') {
      part(along(new THREE.CylinderGeometry(0.0065, 0.0065, 0.09, 12)), paint);
      part(along(new THREE.ConeGeometry(0.0065, 0.02, 12)).rotateY(Math.PI), voidBlack, [0, 0, -0.055]);
      for (const z of [-0.02, 0.02]) part(new THREE.BoxGeometry(0.002, 0.012, 0.01), shade, [side * 0.0045, 0.0065, z]);
      part(new THREE.SphereGeometry(0.0025, 8, 6), lamp, [0, -0.0065, 0.02]);
    } else if (item === 'bomb') {
      part(along(new THREE.CylinderGeometry(0.0075, 0.0075, 0.075, 12)), shade);
      part(along(new THREE.ConeGeometry(0.0075, 0.02, 12)).rotateY(Math.PI), paint, [0, 0, -0.045]);
      for (let i = 0; i < 4; i += 1) {
        const fin = part(new THREE.BoxGeometry(0.0012, 0.02, 0.016), paint, [0, 0, 0.035]);
        fin.rotation.z = (i * Math.PI) / 2;
      }
      part(along(new THREE.CylinderGeometry(0.0078, 0.0078, 0.006, 12)), lamp, [0, 0, -0.01]);
    }
  };
  const stations = stationPoints(spec);
  for (const id of Object.keys(stations) as LoadoutStationId[]) {
    for (const [x, y, z] of stations[id]) equip(loadout[id], [x, y, z], Math.sign(x) || 1);
  }

  // Engines: bell nozzles with a hot plume that follows the throttle.
  const glow = makeGlowFactory(resources);
  const halos: Array<{ material: THREE.SpriteMaterial; opacity: number }> = [];
  const haloSprites: THREE.Sprite[] = [];
  const plumes: THREE.Mesh[] = [];
  const plumeMaterial = keep(new THREE.MeshBasicMaterial({ color: spec.accent, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const r = spec.nozzleRadius;
  for (const [x, y] of spec.nozzles) {
    const bell = new THREE.CylinderGeometry(r, r * 1.15, r * 2.4, 18, 1, true);
    bell.rotateX(Math.PI / 2);
    add(bell, shade, [x, y, 0.49]);
    add(new THREE.CircleGeometry(r * 0.95, 18), voidBlack, [x, y, 0.488]);
    const plume = add(new THREE.ConeGeometry(r * 0.9, r * 9, 16, 1, true).rotateX(-Math.PI / 2), plumeMaterial, [x, y, 0.5 + r * 4.8]);
    plumes.push(plume);
    const sprite = glow(spec.accent, r * 7, 0.9);
    sprite.position.set(x, y, 0.505);
    hull.add(sprite);
    halos.push({ material: sprite.material, opacity: 0.9 });
    haloSprites.push(sprite);
  }

  // 1 is full thrust (the default); above 1 is the afterburner: long white-hot plumes and big halos. Lower values dim.
  const cool = new THREE.Color(spec.accent);
  const hot = new THREE.Color('#fff4d6');
  ship.userData.setThrust = (intensity: number) => {
    const burn = Math.max(0, Math.min(1, (intensity - 1) / 0.7));
    const base = Math.min(1, intensity);
    plumes.forEach((plume) => {
      plume.scale.set(1 + burn * 0.35, 1 + burn * 0.35, 0.25 + 0.75 * base + burn * 1.9);
      plume.visible = intensity > 0.02;
    });
    plumeMaterial.color.copy(cool).lerp(hot, burn * 0.8);
    plumeMaterial.opacity = 0.25 + 0.6 * base + burn * 0.15;
    halos.forEach(({ material, opacity }, index) => {
      material.opacity = opacity * (0.35 + 0.65 * base);
      haloSprites[index].scale.setScalar(r * 7 * (1 + burn * 1.1));
    });
  };

  return ship;
}

export const makeZephyros = (renderer: THREE.WebGLRenderer, resources: Resources) => makeFighter(renderer, resources, SPECS.zephyros, readLoadout('zephyros'));
export const makeBoreas = (renderer: THREE.WebGLRenderer, resources: Resources) => makeFighter(renderer, resources, SPECS.boreas, readLoadout('boreas'));
export const makeKazekiri = (renderer: THREE.WebGLRenderer, resources: Resources) => makeFighter(renderer, resources, SPECS.kazekiri, readLoadout('kazekiri'));
