import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Deck hardware shared by every vessel: turrets, point-defence mounts, hatches,
// vents, pipes and antennae. All pieces stand on y = 0 and face -Z.

type Resources = Array<{ dispose: () => void }>;

function merged(parts: THREE.BufferGeometry[], resources: Resources) {
  const flat = parts.map(part => (part.index ? part.toNonIndexed() : part));
  const geometry = mergeGeometries(flat);
  new Set([...parts, ...flat]).forEach(part => part.dispose());
  resources.push(geometry);
  return geometry;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const drum = (radius: number, height: number, x: number, y: number, z: number, sides = 20, top = radius) =>
  new THREE.CylinderGeometry(top, radius, height, sides).translate(x, y, z);
const barrel = (front: number, rear: number, length: number, x: number, y: number, z: number, sides = 12) =>
  new THREE.CylinderGeometry(rear, front, length, sides).rotateX(Math.PI / 2).translate(x, y, z);
const hoop = (radius: number, tube: number, x: number, y: number, z: number) => new THREE.TorusGeometry(radius, tube, 6, 14).translate(x, y, z);

// A chamfered gun house, drawn from its top view and extruded upward.
function house(outline: Array<[number, number]>, base: number, height: number) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  const bevel = Math.min(0.06, height * 0.25);
  return new THREE.ExtrudeGeometry(shape, { depth: height - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 })
    .rotateX(Math.PI / 2).translate(0, base + height - bevel, 0);
}

export function makeTurretParts(resources: Resources) {
  const armour = [
    house([[-0.2, -0.52], [0.2, -0.52], [0.48, -0.2], [0.5, 0.36], [0.32, 0.54], [-0.32, 0.54], [-0.5, 0.36], [-0.48, -0.2]], 0.16, 0.3),
    house([[-0.16, -0.26], [0.16, -0.26], [0.3, 0.02], [0.26, 0.36], [-0.26, 0.36], [-0.3, 0.02]], 0.44, 0.1),
    box(0.16, 0.12, 0.4, -0.56, 0.31, 0.1), box(0.16, 0.12, 0.4, 0.56, 0.31, 0.1),
    drum(0.11, 0.07, 0.12, 0.57, 0.17), box(0.2, 0.09, 0.16, -0.13, 0.58, 0.08),
  ];
  const steel = [
    drum(0.62, 0.1, 0, 0.05, 0, 28), drum(0.52, 0.08, 0, 0.13, 0, 28),
    new THREE.TorusGeometry(0.58, 0.022, 6, 32).rotateX(Math.PI / 2).translate(0, 0.1, 0),
    box(0.62, 0.2, 0.18, 0, 0.29, -0.55),
    box(0.05, 0.05, 0.3, -0.34, 0.5, 0.3), drum(0.012, 0.5, 0.3, 0.76, 0.34, 6),
  ];
  const bore: THREE.BufferGeometry[] = [];
  for (const x of [-0.19, 0.19]) {
    steel.push(barrel(0.1, 0.12, 0.34, x, 0.29, -0.76), barrel(0.052, 0.07, 0.92, x, 0.29, -1.33), barrel(0.082, 0.082, 0.17, x, 0.29, -1.82, 8));
    for (const z of [-0.98, -1.1, -1.22]) steel.push(hoop(0.075, 0.016, x, 0.29, z));
    bore.push(barrel(0.04, 0.04, 0.012, x, 0.29, -1.912));
  }
  for (let index = 0; index < 12; index += 1) {
    const angle = index / 12 * Math.PI * 2;
    steel.push(drum(0.024, 0.04, Math.cos(angle) * 0.58, 0.12, Math.sin(angle) * 0.58, 6));
  }
  for (let slat = 0; slat < 4; slat += 1) bore.push(box(0.34, 0.012, 0.025, 0, 0.545, 0.17 + slat * 0.05));
  const lens = [barrel(0.035, 0.035, 0.02, -0.13, 0.58, -0.005), box(0.012, 0.04, 0.1, -0.645, 0.31, 0.02), box(0.012, 0.04, 0.1, 0.645, 0.31, 0.02)];
  return { armour: merged(armour, resources), steel: merged(steel, resources), bore: merged(bore, resources), lens: merged(lens, resources) };
}

/** Small deck pieces, each about one unit across. */
export function makeDeckParts(resources: Resources) {
  const hatch = merged([
    drum(0.5, 0.12, 0, 0.06, 0), drum(0.36, 0.08, 0, 0.16, 0), box(0.5, 0.06, 0.08, 0, 0.23, 0),
    new THREE.TorusGeometry(0.43, 0.04, 6, 24).rotateX(Math.PI / 2).translate(0, 0.13, 0),
  ], resources);
  const slats = [box(1, 0.14, 1.3, 0, 0.07, 0)];
  for (let index = 0; index < 6; index += 1) slats.push(box(0.8, 0.13, 0.08, 0, 0.19, -0.48 + index * 0.19));
  const vent = merged(slats, resources);
  const dome = merged([drum(0.45, 0.22, 0, 0.11, 0), new THREE.SphereGeometry(0.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.22, 0)], resources);
  const conduit: THREE.BufferGeometry[] = [];
  for (const x of [-0.22, 0.06, 0.28]) conduit.push(barrel(0.07, 0.07, 2.6, x, 0.12, 0, 8));
  for (const z of [-1.1, -0.35, 0.45, 1.15]) conduit.push(box(0.78, 0.22, 0.16, 0.03, 0.11, z));
  const mast = merged([drum(0.16, 0.2, 0, 0.1, 0, 8), drum(0.035, 2.4, 0, 1.4, 0, 5, 0.012), box(0.5, 0.03, 0.03, 0, 1.7, 0), box(0.3, 0.03, 0.03, 0, 2.1, 0)], resources);
  return { hatch, vent, dome, conduit: merged(conduit, resources), mast };
}
