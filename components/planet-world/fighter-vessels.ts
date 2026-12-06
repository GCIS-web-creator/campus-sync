import * as THREE from 'three';
import { makeReflectionMap, skin, type Resources, type Section } from '@/components/planet-world/cerberus-ogrea-vessel';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import type { BatteryLayout } from '@/components/planet-world/weapon-layout';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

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

const SPECS: Record<'zephyros' | 'kazekiri', FighterSpec> = {
  zephyros: {
    name: 'CampusSync Zephyros',
    paint: '#566474', shade: '#2b333d', accent: '#5fd8ff', glass: '#0b2a3a', reflection: ['#7fd0ff', '#cfe6ff'],
    fuselage: [
      [-0.5, 0, 0, 0.0015, 0.0015], [-0.44, 0, 0.002, 0.012, 0.01], [-0.33, 0, 0.004, 0.026, 0.02], [-0.2, 0, 0.004, 0.04, 0.026],
      [0, 0, 0, 0.052, 0.028], [0.2, 0, 0, 0.054, 0.028], [0.38, 0, 0, 0.05, 0.026], [0.48, 0, 0, 0.046, 0.022],
    ],
    facet: 0.62,
    canopy: { z: -0.29, y: 0.024, half: [0.02, 0.014, 0.07] },
    wing: [[0.04, -0.12], [0.27, 0.12], [0.27, 0.2], [0.045, 0.3]], wingY: -0.004, wingThickness: 0.006,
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
    wing: [[0.055, -0.06], [0.27, 0.14], [0.27, 0.22], [0.06, 0.3]], wingY: -0.004, wingThickness: 0.007,
    stabiliser: [[0.06, 0.32], [0.16, 0.37], [0.16, 0.43], [0.06, 0.44]],
    tail: { points: [[0.24, 0], [0.42, 0], [0.41, 0.09], [0.34, 0.09]], x: 0.06, y: 0.026, cant: 0.45, thickness: 0.004 },
    intakes: { x: 0.066, y: -0.004, z: -0.15, size: [0.028, 0.034, 0.08] },
    nozzles: [[0, 0]], nozzleRadius: 0.03,
    liftFan: { y: 0.037, z: -0.06, radius: 0.02 },
  },
};

/** Gun positions: along each wing's leading edge, medium guns at the tips, the great gun in the nose. */
function layoutFor(spec: FighterSpec): BatteryLayout {
  const [root, tip] = spec.wing;
  const edge = [0.25, 0.5, 0.75].map((t) => [root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t] as const);
  return {
    small: [-1, 1].flatMap((side) => edge.map(([x, z]) => [side * x, spec.wingY, z - 0.012] as const)),
    smallRadius: 0.003,
    heavy: [],
    medium: [-1, 1].map((side) => [side * tip[0], spec.wingY, tip[1] - 0.004, 0.005] as const),
    bore: [0, 0.002, -0.5],
    boreRadius: 0.005,
  };
}
export const ZEPHYROS_LAYOUT = layoutFor(SPECS.zephyros);
export const KAZEKIRI_LAYOUT = layoutFor(SPECS.kazekiri);

function makeFighter(renderer: THREE.WebGLRenderer, resources: Resources, spec: FighterSpec) {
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
  if (spec.liftFan) {
    const hatch = add(new THREE.TorusGeometry(spec.liftFan.radius, 0.0025, 6, 28), shade, [0, spec.liftFan.y, spec.liftFan.z]);
    hatch.rotation.x = Math.PI / 2;
    add(new THREE.CircleGeometry(spec.liftFan.radius * 0.9, 20), voidBlack, [0, spec.liftFan.y + 0.0005, spec.liftFan.z]).rotation.x = -Math.PI / 2;
  }
  // A panel line down the spine and cockpit-edge lamps.
  add(new THREE.BoxGeometry(0.002, 0.001, 0.5), shade, [0, spec.fuselage[4][4] + 0.001 + (spec.fuselage[4][2] ?? 0), 0.05]);

  // Engines: bell nozzles with a hot plume that follows the throttle.
  const glow = makeGlowFactory(resources);
  const halos: Array<{ material: THREE.SpriteMaterial; opacity: number }> = [];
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
  }

  // 1 is full thrust (the default); lower values dim the plumes and halos.
  ship.userData.setThrust = (intensity: number) => {
    plumes.forEach((plume) => { plume.scale.z = 0.25 + 0.75 * intensity; plume.visible = intensity > 0.02; });
    plumeMaterial.opacity = 0.25 + 0.6 * intensity;
    halos.forEach(({ material, opacity }) => { material.opacity = opacity * (0.35 + 0.65 * intensity); });
  };

  return ship;
}

export const makeZephyros = (renderer: THREE.WebGLRenderer, resources: Resources) => makeFighter(renderer, resources, SPECS.zephyros);
export const makeKazekiri = (renderer: THREE.WebGLRenderer, resources: Resources) => makeFighter(renderer, resources, SPECS.kazekiri);
