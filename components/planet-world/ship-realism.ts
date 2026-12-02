import * as THREE from 'three';
import { bakeHullOcclusion } from '@/components/planet-world/hull-occlusion';
import { applyHullSurface, type HullSurfaceUniforms } from '@/components/planet-world/hull-surface';
import { makeDeckParts, makeTurretParts } from '@/components/planet-world/ship-fittings';
import { applyShipSelfLight, makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import type { ShipId } from '@/lib/ship-selection';

// Second pass over a finished vessel: detailed armour on every metal part, then
// turrets, deck hardware and navigation lights set onto the hull it already has.

type Resources = Array<{ dispose: () => void }>;
/** Which face a fitting stands on. */
type Face = 'top' | 'bottom' | 'left' | 'right';
type Mount = [x: number, z: number, face: Face, size: number];

type Style = { armour: string; steel: string; lens: string; window: string; turrets: Mount[] };

// Mounts are in ship lengths. A side mount's first number is its height (y).
const pairs = (x: number, z: number, face: Face, size: number): Mount[] => [[x, z, face, size], [-x, z, face, size]];
const STYLES: Record<ShipId, Style> = {
  crimson: {
    armour: '#7a1019', steel: '#4b4f58', lens: '#7fe9ff', window: '#ffd9b0',
    turrets: [...pairs(0.045, 0.14, 'top', 0.021), ...pairs(0.022, -0.1, 'top', 0.015), ...pairs(0.14, 0.25, 'top', 0.019), ...pairs(0.14, 0.27, 'bottom', 0.017), [0, 0.04, 'bottom', 0.024]],
  },
  cerberus: {
    armour: '#24222a', steel: '#6a707e', lens: '#ff3a20', window: '#ff9a6a',
    turrets: [...pairs(0.019, 0.04, 'top', 0.019), ...pairs(0.019, 0.15, 'top', 0.019), ...pairs(0.016, 0.0, 'bottom', 0.019), [0, -0.19, 'bottom', 0.015], [0, 0.12, 'bottom', 0.022]],
  },
  stella: {
    armour: '#2f6a50', steel: '#303743', lens: '#bfd6ff', window: '#dcebff',
    turrets: [[0, -0.3, 'top', 0.022], [0, -0.21, 'top', 0.024], [0, -0.12, 'top', 0.026], ...pairs(0.048, 0.08, 'top', 0.022), ...pairs(0.083, 0.27, 'top', 0.026),
      [0, -0.28, 'bottom', 0.021], [0, -0.17, 'bottom', 0.023], ...pairs(0.05, 0.2, 'bottom', 0.022), [0.012, 0.31, 'left', 0.019], [0.012, 0.31, 'right', 0.019]],
  },
  chryso: {
    armour: '#b88a2c', steel: '#2a2114', lens: '#ffc14a', window: '#ffe2a6',
    turrets: [...pairs(0.074, -0.13, 'top', 0.019), ...pairs(0.074, 0, 'top', 0.022), ...pairs(0.074, 0.09, 'top', 0.022), ...pairs(0.074, -0.24, 'bottom', 0.017), ...pairs(0.074, -0.08, 'bottom', 0.021), ...pairs(0.074, 0.1, 'bottom', 0.021), ...pairs(0.074, 0.26, 'bottom', 0.019), ...pairs(0.074, 0.3, 'top', 0.021)],
  },
  imperial: {
    armour: '#d2a047', steel: '#1a2631', lens: '#72e7ff', window: '#ffe4ac',
    turrets: [],
  },
};

const RAYS: Record<Face, [origin: (a: number, z: number) => THREE.Vector3, direction: THREE.Vector3]> = {
  top: [(x, z) => new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0)],
  bottom: [(x, z) => new THREE.Vector3(x, -1, z), new THREE.Vector3(0, 1, 0)],
  left: [(y, z) => new THREE.Vector3(-1, y, z), new THREE.Vector3(1, 0, 0)],
  right: [(y, z) => new THREE.Vector3(1, y, z), new THREE.Vector3(-1, 0, 0)],
};

const isHullMetal = (material: THREE.Material | THREE.Material[]): material is THREE.MeshStandardMaterial =>
  material instanceof THREE.MeshStandardMaterial && !material.customProgramCacheKey().includes('liquid');

export function applyShipRealism(renderer: THREE.WebGLRenderer, ship: THREE.Group, id: ShipId, resources: Resources, occlusionTile?: number) {
  const style = STYLES[id];
  const unit = VOYAGE_SCALE.spacecraftLength;
  const uniforms: HullSurfaceUniforms = {
    uWindow: { value: new THREE.Color(style.window).multiplyScalar(1.1) },
    uOcclusion: { value: null },
  };
  ship.updateMatrixWorld(true);

  // Record where every vertex sits on the ship, in ship lengths.
  const targets: THREE.Mesh[] = [];
  const casters: THREE.Mesh[] = [];
  const surfaced = new Map<THREE.MeshStandardMaterial, THREE.Matrix4>();
  const toLengths = new THREE.Matrix4().makeScale(1 / unit, 1 / unit, 1 / unit).multiply(ship.matrixWorld.clone().invert());
  const standIn = <T extends THREE.Mesh>(stand: T, place: THREE.Matrix4) => {
    stand.matrixAutoUpdate = false;
    stand.frustumCulled = false;
    stand.matrixWorld.copy(place);
    return stand;
  };
  ship.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !isHullMetal(object.material)) return;
    const place = toLengths.clone().multiply(object.matrixWorld);
    if (object instanceof THREE.InstancedMesh) {
      const copy = new THREE.InstancedMesh(object.geometry, object.material, object.count);
      copy.instanceMatrix = object.instanceMatrix;
      casters.push(standIn(copy, place));
      surfaced.set(object.material, place);
      return;
    }
    const position = object.geometry.getAttribute('position');
    const baked = new Float32Array(position.count * 3);
    const point = new THREE.Vector3();
    for (let index = 0; index < position.count; index += 1) point.fromBufferAttribute(position, index).applyMatrix4(place).toArray(baked, index * 3);
    object.geometry.setAttribute('aHull', new THREE.BufferAttribute(baked, 3));
    targets.push(object);
    casters.push(standIn(new THREE.Mesh(object.geometry, object.material), place));
    if (!surfaced.has(object.material)) surfaced.set(object.material, new THREE.Matrix4());
  });

  // Where a ray from outside first meets the hull, in ship lengths.
  const flattened = targets.map(mesh => standIn(new THREE.Mesh(mesh.geometry, mesh.material), toLengths.clone().multiply(mesh.matrixWorld)));
  const caster = new THREE.Raycaster();
  const land = (a: number, z: number, face: Face) => {
    const [origin, direction] = RAYS[face];
    caster.set(origin(a, z), direction);
    const hit = caster.intersectObjects(flattened, false)[0];
    if (!hit?.face) return null;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (normal.dot(direction) > 0) normal.negate();
    return { point: hit.point, normal, outward: direction.clone().negate() };
  };

  const fittings = new THREE.Group();
  fittings.scale.setScalar(unit);
  ship.add(fittings);
  const metal = (color: string, metalness: number, roughness: number) => {
    const source = [...surfaced.keys()].find(item => Boolean(item.envMap));
    const material = new THREE.MeshStandardMaterial({ color, metalness, roughness, envMap: source?.envMap ?? null, envMapIntensity: 1.1 });
    applyShipSelfLight(material, { fill: 0.1, key: 0.55, rim: '#a8c4ff', rimStrength: 0.2 });
    resources.push(material);
    surfaced.set(material, new THREE.Matrix4().makeScale(1, 1, 1));
    return material;
  };
  const armour = metal(style.armour, 0.85, 0.34);
  const steel = metal(style.steel, 0.95, 0.28);
  const dark = metal('#0b0c10', 0.8, 0.5);
  const lens = new THREE.MeshBasicMaterial({ color: style.lens, toneMapped: false });
  resources.push(lens);

  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
    mesh.frustumCulled = false;
    fittings.add(mesh);
    resources.push(mesh);
    return mesh;
  };
  // Stands a piece on the surface with its front toward the bow.
  const upright = (normal: THREE.Vector3) => {
    const back = new THREE.Vector3(0, 0, 1).addScaledVector(normal, -normal.z).normalize();
    const right = new THREE.Vector3().crossVectors(normal, back).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, normal, back));
  };

  // ---- turrets ---------------------------------------------------------------
  const turrets: Array<{ position: THREE.Vector3; rest: THREE.Quaternion; size: number; phase: number }> = [];
  style.turrets.forEach(([a, z, face, size], index) => {
    const hit = land(a, z, face);
    if (!hit) return;
    // A turret needs deck under its whole ring, not a spar or an antenna.
    const supported = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([da, dz]) => {
      const near = land(a + da * size * 0.4, z + dz * size * 0.4, face);
      return near && Math.abs(near.point.dot(hit.outward) - hit.point.dot(hit.outward)) < size * 0.9;
    }).length;
    if (supported < 2) return;
    // Decks are level enough that the mount follows mostly the face it was asked for.
    const normal = hit.normal.lerp(hit.outward, 0.65).normalize();
    turrets.push({ position: hit.point.addScaledVector(normal, size * 0.02), rest: upright(normal), size, phase: index * 1.9 });
  });
  const turretMatrices = (seconds: number) => turrets.map(({ position, rest, size, phase }) => {
    const swing = Math.sin(seconds * 0.23 + phase) * 0.55 + Math.sin(seconds * 0.071 + phase * 2.3) * 0.25;
    const turn = rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), swing));
    return new THREE.Matrix4().compose(position, turn, new THREE.Vector3(size, size, size));
  });
  const turretMeshes: THREE.InstancedMesh[] = [];
  if (style.turrets.length > 0) {
    const turretParts = makeTurretParts(resources);
    const rest = turretMatrices(0);
    turretMeshes.push(...([
      [turretParts.armour, armour],
      [turretParts.steel, steel],
      [turretParts.bore, dark],
      [turretParts.lens, lens],
    ] as const).map(([geometry, material]) => instanced(geometry, material, rest)));
  }
  // ---- deck hardware scattered over the hull ---------------------------------
  let seed = 23;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const deck = makeDeckParts(resources);
  const kinds = [
    { geometry: deck.hatch, material: steel, size: 0.0055, share: 0.2 },
    { geometry: deck.vent, material: dark, size: 0.0052, share: 0.26 },
    { geometry: deck.dome, material: armour, size: 0.0048, share: 0.14 },
    { geometry: deck.conduit, material: steel, size: 0.0058, share: 0.36 },
    { geometry: deck.mast, material: steel, size: 0.0075, share: 0.04 },
  ].map(kind => ({ ...kind, matrices: [] as THREE.Matrix4[] }));
  const faces: Face[] = ['top', 'bottom', 'left', 'right'];
  for (let attempt = 0, placed = 0; attempt < 900 && placed < 230; attempt += 1) {
    const face = faces[attempt % 4];
    const side = face === 'left' || face === 'right';
    const hit = land(side ? (random() - 0.5) * 0.14 : (random() - 0.5) * 0.3, -0.42 + random() * 0.84, face);
    if (!hit || hit.normal.dot(hit.outward) < 0.62) continue;
    if (turrets.some(turret => turret.position.distanceTo(hit.point) < turret.size * 1.5)) continue;
    let choice = random();
    const kind = kinds.find(candidate => (choice -= candidate.share) <= 0) ?? kinds[0];
    const size = kind.size * (0.65 + random() * 0.75);
    kind.matrices.push(new THREE.Matrix4().compose(hit.point, upright(hit.normal), new THREE.Vector3(size, size, size)));
    placed += 1;
  }
  kinds.filter(kind => kind.matrices.length).forEach(kind => instanced(kind.geometry, kind.material, kind.matrices));

  // ---- navigation lights -----------------------------------------------------
  const glow = makeGlowFactory(resources);
  const beacons: Array<{ material: THREE.SpriteMaterial; period: number; offset: number }> = [];
  for (const [a, z, face, color, period, offset] of [
    [0, 0.3, 'left', '#ff2a20', 1.6, 0], [0, 0.3, 'right', '#28ff6a', 1.6, 0],
    [0.0, 0.22, 'top', '#ffffff', 2.3, 0.5], [0.0, 0.22, 'bottom', '#ffffff', 2.3, 1.1], [0, -0.38, 'top', '#ffffff', 2.3, 1.7],
  ] as const) {
    const hit = land(a, z, face);
    if (!hit) continue;
    const sprite = glow(color, 0.022, 0.9);
    sprite.position.copy(hit.point.addScaledVector(hit.outward, 0.003));
    fittings.add(sprite);
    beacons.push({ material: sprite.material, period, offset });
  }

  // The fittings shade the plating under them, so they go into the maps too.
  fittings.children.forEach((child) => {
    if (!(child instanceof THREE.InstancedMesh)) return;
    const copy = new THREE.InstancedMesh(child.geometry, child.material, child.count);
    copy.instanceMatrix = child.instanceMatrix;
    casters.push(standIn(copy, new THREE.Matrix4()));
  });
  const occlusion = bakeHullOcclusion(renderer, casters, occlusionTile);
  resources.push(occlusion);
  uniforms.uOcclusion.value = occlusion.texture;
  surfaced.forEach((frame, material) => applyHullSurface(material, uniforms, frame));

  // Turrets keep scanning and beacons keep blinking in whichever scene owns the ship.
  const clock = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001), dark);
  clock.geometry.setAttribute('aHull', clock.geometry.getAttribute('position').clone());
  resources.push(clock.geometry);
  clock.frustumCulled = false;
  clock.onBeforeRender = () => {
    const seconds = (performance.now() / 1_000) % 3_600;
    const matrices = turretMatrices(seconds);
    turretMeshes.forEach((mesh) => {
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
    });
    beacons.forEach(({ material, period, offset }) => {
      const beat = ((seconds + offset) % period) / period;
      material.opacity = beat < 0.09 || (beat > 0.16 && beat < 0.21) ? 0.95 : 0.08;
    });
  };
  fittings.add(clock);

  return ship;
}
