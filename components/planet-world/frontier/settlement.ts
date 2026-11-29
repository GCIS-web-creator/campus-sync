import * as THREE from 'three';
import type { Habitat } from '@/lib/planet-frontier';
import { addPlumes, glowing, type Frontier, type Land, type Point } from './shared';

type Skin = { body: string; trim: string; glow: string; metalness: number; roughness: number; opacity?: number };

const SKINS: Record<Habitat, Skin> = {
  timber: { body: '#8a5a34', trim: '#c89a4a', glow: '#ffb45a', metalness: 0, roughness: 0.85 },
  stilt: { body: '#b08050', trim: '#d8b468', glow: '#ffc06a', metalness: 0, roughness: 0.85 },
  adobe: { body: '#c88a58', trim: '#8a4a2c', glow: '#ffb860', metalness: 0, roughness: 0.95 },
  salt: { body: '#f4ede2', trim: '#d89aa8', glow: '#8affe0', metalness: 0.05, roughness: 0.42 },
  glass: { body: '#4ad0d8', trim: '#f0fffc', glow: '#ffb860', metalness: 0.55, roughness: 0.06, opacity: 0.74 },
  dome: { body: '#c8ccd4', trim: '#5a606c', glow: '#ffd08a', metalness: 0.55, roughness: 0.4 },
  heavy: { body: '#6a6e78', trim: '#38342f', glow: '#ff9a38', metalness: 0.96, roughness: 0.3 },
  heatpod: { body: '#e8e0d4', trim: '#c85a20', glow: '#6ae8ff', metalness: 0.45, roughness: 0.32 },
  thermopod: { body: '#d8e0ea', trim: '#c04830', glow: '#ffb050', metalness: 0.85, roughness: 0.24 },
  skyraft: { body: '#e4e8f0', trim: '#7a86a0', glow: '#ffd078', metalness: 0.6, roughness: 0.3 },
  crystal: { body: '#8a6ad0', trim: '#c8b0ff', glow: '#8ff0ff', metalness: 0.35, roughness: 0.12 },
  carbon: { body: '#15181e', trim: '#48505c', glow: '#cff4ff', metalness: 0.8, roughness: 0.22 },
  glowshell: { body: '#1c4a58', trim: '#0c2430', glow: '#4affd8', metalness: 0.2, roughness: 0.45 },
};

/** Dwellings, towers and works that grow with the civilization stage. */
export function addSettlement(frontier: Frontier, land: Land) {
  const { context, kit, world, stage, updates } = frontier;
  if (stage < 1) return;
  const { between, random, put, strut, keep } = kit;
  const habitat = world.habitat;
  const skin = SKINS[habitat];

  const windows = (columns: number, rows: number) => kit.texture(256, (g, size) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    for (let y = 0; y < rows; y += 1) for (let x = 0; x < columns; x += 1) {
      const lit = random();
      if (lit < 0.45) continue;
      g.fillStyle = 'rgba(255,255,255,' + (lit * 0.9) + ')';
      g.fillRect(x * size / columns + 3, y * size / rows + 5, size / columns - 6, size / rows - 11);
    }
  }, [3, 2]);
  const grain = kit.texture(256, (g, size) => {
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, size, size);
    for (let i = 0; i < 2_600; i += 1) {
      const tone = Math.floor(between(170, 255));
      g.fillStyle = 'rgb(' + tone + ',' + tone + ',' + tone + ')';
      g.fillRect(between(0, size), between(0, size), between(1, 4), between(1, habitat === 'timber' || habitat === 'stilt' ? 26 : 6));
    }
    if (skin.metalness > 0.4) {
      g.fillStyle = '#8c8c8c';
      for (let y = 0; y < size; y += 64) g.fillRect(0, y, size, 2);
      for (let x = 0; x < size; x += 128) g.fillRect(x, 0, 2, size);
    }
  }, [2, 2]);
  const standard = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => keep(new THREE.MeshStandardMaterial({
    color, metalness: skin.metalness, roughness: skin.roughness, map: grain, envMapIntensity: 0.9, ...extra,
  }));
  const see = skin.opacity ? { transparent: true, opacity: skin.opacity, depthWrite: false } : {};
  const body = standard(skin.body, see);
  const trim = standard(skin.trim);
  const tall = standard(skin.body, { emissive: new THREE.Color(skin.glow), emissiveMap: windows(8, 10), emissiveIntensity: 1.5, map: grain, ...(skin.opacity ? { transparent: true, opacity: 0.8 } : {}) });
  const glow = glowing(frontier, skin.glow, 2.1);
  const accent = glowing(frontier, world.life[0], 2.4);
  const snow = keep(new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 0.75 }));
  const glassDome = keep(new THREE.MeshPhysicalMaterial({ color: '#bfe8ff', roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.24, depthWrite: false, clearcoat: 1, side: THREE.DoubleSide }));
  const leaf = keep(new THREE.MeshStandardMaterial({ color: world.life[0], roughness: 0.9, emissive: new THREE.Color(world.life[0]), emissiveIntensity: 0.12 }));

  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const round = keep(new THREE.CylinderGeometry(1, 1, 1, 24));
  const octagon = keep(new THREE.CylinderGeometry(0.72, 1, 1, 8));
  const hex = keep(new THREE.CylinderGeometry(0.72, 1, 1, 6));
  const cone = keep(new THREE.ConeGeometry(1, 1, 20));
  const spike = keep(new THREE.ConeGeometry(1, 1, 6));
  const ball = keep(new THREE.SphereGeometry(1, 28, 20));
  const half = keep(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2));
  const capsule = keep(new THREE.CapsuleGeometry(1, 1, 8, 24));
  const pole = keep(new THREE.CylinderGeometry(1, 1, 1, 8));
  const ring = keep(new THREE.TorusGeometry(1, 0.05, 8, 40).rotateX(Math.PI / 2));
  const pyramid = keep(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4));
  const gableShape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
  const gable = keep(new THREE.ExtrudeGeometry(gableShape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5));

  const frame = (point: Point, turn: number, size: number) => new THREE.Matrix4().compose(
    new THREE.Vector3(point.x, point.y, point.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(size, size, size));
  type V = [number, number, number];
  const part = (base: THREE.Matrix4) => (shape: THREE.BufferGeometry, material: THREE.Material, p: V, s: V = [1, 1, 1], r: V = [0, 0, 0]) => put(shape, material, p, s, r, base);
  const door = (add: ReturnType<typeof part>, z: number, y = 0.9) => { add(box, trim, [0, y, z], [1.25, 1.85, 0.2]); add(box, glow, [0, y - 0.05, z + 0.08], [0.8, 1.45, 0.1]); };
  const windowRing = (add: ReturnType<typeof part>, y: number, radius: number, count: number, size = 0.3) => {
    for (let i = 0; i < count; i += 1) {
      const a = i / count * Math.PI * 2 + 0.3;
      add(box, glow, [Math.sin(a) * radius, y, Math.cos(a) * radius], [size, size * 1.2, 0.12], [0, a, 0]);
    }
  };

  const dwelling: Record<Habitat, (add: ReturnType<typeof part>) => void> = {
    timber: (add) => {
      add(box, body, [0, 1.5, 0], [4.4, 3, 5]);
      for (const side of [-1, 1]) add(box, trim, [side * 1.35, 4, 0], [3.7, 0.3, 5.9], [0, 0, -side * 0.74]);
      add(gable, body, [0, 3, 0], [4.4, 2.2, 5]);
      add(box, body, [1.2, 4.8, -1.2], [0.7, 1.7, 0.7]);
      door(add, 2.55);
      for (const [x, y] of [[-1.35, 1.8], [1.4, 1.8], [0, 3.7]]) add(box, glow, [x, y, 2.56], [0.7, 0.75, 0.08]);
    },
    stilt: (add) => {
      for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) add(pole, body, [x, 0.8, z], [0.17, 3.2, 0.17]);
      add(box, body, [0, 2.4, 0], [5.4, 0.28, 5.4]);
      add(round, body, [0, 3.7, 0], [2, 2.4, 2]);
      add(cone, trim, [0, 6, 0], [3.3, 2.5, 3.3]);
      add(cone, trim, [0, 7.3, 0], [1.5, 1.3, 1.5]);
      add(box, glow, [0, 3.4, 1.98], [0.95, 1.6, 0.1]);
      windowRing(add, 3.9, 2.01, 5, 0.45);
      for (let i = 0; i < 20; i += 1) { const a = i / 20 * Math.PI * 2; add(pole, trim, [Math.sin(a) * 2.55, 2.95, Math.cos(a) * 2.55], [0.05, 0.9, 0.05]); }
      add(ring, trim, [0, 3.35, 0], [2.55, 1.4, 2.55]);
      add(box, body, [0, 1.15, 3.6], [1.1, 0.14, 3.4], [0.62, 0, 0]);
    },
    adobe: (add) => {
      add(round, body, [0, 1.4, 0], [2.5, 2.8, 2.5]);
      add(half, body, [0, 2.8, 0], [2.4, 1.7, 2.4]);
      add(box, body, [2.5, 1.1, 0.4], [2.2, 2.2, 3]);
      add(box, trim, [2.5, 2.35, 0.4], [2.45, 0.3, 3.25]);
      add(box, body, [-2.2, 3, -0.8], [1, 4.4, 1]);
      add(pyramid, trim, [-2.2, 5.6, -0.8], [1.05, 0.9, 1.05]);
      door(add, 2.45);
      windowRing(add, 2, 2.52, 6);
      for (let i = 0; i < 8; i += 1) { const a = i / 8 * Math.PI * 2; add(pole, trim, [Math.sin(a) * 2.6, 2.75, Math.cos(a) * 2.6], [0.1, 0.8, 0.1], [Math.PI / 2, a, 0]); }
    },
    salt: (add) => {
      add(octagon, body, [0, 1.6, 0], [2.9, 3.2, 2.9]);
      add(octagon, body, [0.3, 3.9, -0.2], [2, 1.5, 2]);
      add(box, trim, [0, 3.25, 0], [4.3, 0.18, 4.3], [0, 0.78, 0]);
      for (let i = 0; i < 6; i += 1) { const a = i * 1.1; add(spike, body, [Math.sin(a) * 2.9, 0.8, Math.cos(a) * 2.9], [0.45, between(1.4, 3), 0.45], [between(-0.3, 0.3), 0, between(-0.3, 0.3)]); }
      door(add, 2.55);
      windowRing(add, 2.1, 2.35, 7);
    },
    glass: (add) => {
      add(box, glow, [0, 1.1, 0], [1.5, 1.7, 1.5], [0, 0.4, 0]);
      add(hex, body, [0, 2, 0], [2.8, 4, 2.8]);
      add(spike, body, [0, 5.1, 0], [2.05, 2.2, 2.05]);
      add(hex, body, [2.4, 1.1, 0.8], [1.2, 2.2, 1.2]);
      add(spike, body, [2.4, 2.8, 0.8], [0.88, 1.3, 0.88]);
      for (let i = 0; i < 6; i += 1) { const a = i / 6 * Math.PI * 2; add(pole, trim, [Math.sin(a) * 2.45, 2, Math.cos(a) * 2.45], [0.07, 4.2, 0.07], [Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18]); }
      add(ring, trim, [0, 0.15, 0], [3.1, 3, 3.1]);
    },
    dome: (add) => {
      add(round, trim, [0, 0.3, 0], [3.5, 0.6, 3.5]);
      add(half, glassDome, [0, 0.55, 0], [3.35, 3.35, 3.35]);
      add(round, body, [-0.6, 1.4, -0.4], [1.2, 1.7, 1.2]);
      add(half, body, [-0.6, 2.25, -0.4], [1.2, 0.8, 1.2]);
      add(box, body, [1.4, 1.1, 0.6], [1.3, 1.1, 1.7]);
      windowRing(add, 1.5, 1.8, 5);
      add(ball, leaf, [0.7, 0.95, -1.7], [0.75, 0.65, 0.75]);
      for (let i = 0; i < 8; i += 1) add(ring, trim, [0, 0.55, 0], [3.37, 1, 3.37], [Math.PI / 2, i * Math.PI / 8, 0]);
      add(round, body, [0, 0.95, 3.9], [0.95, 1.9, 0.95], [Math.PI / 2, 0, 0]);
      add(box, glow, [0, 0.9, 4.86], [0.85, 1.15, 0.08]);
    },
    heavy: (add) => {
      add(octagon, body, [0, 1.25, 0], [3.7, 2.5, 3.7]);
      add(octagon, trim, [0, 2.75, 0], [2.85, 0.5, 2.85]);
      add(octagon, body, [0, 3.55, 0], [2.2, 1.1, 2.2]);
      add(round, trim, [0, 4.3, 0], [0.85, 0.4, 0.85]);
      for (let i = 0; i < 4; i += 1) { const a = i * Math.PI / 2 + Math.PI / 4; add(box, trim, [Math.sin(a) * 3.35, 1, Math.cos(a) * 3.35], [0.85, 2.7, 1.9], [0, a, 0]); }
      for (const y of [1.45, 3.6]) for (let i = 0; i < 4; i += 1) { const a = i * Math.PI / 2; const r = y < 2 ? 3.03 : 1.74; add(box, glow, [Math.sin(a) * r, y, Math.cos(a) * r], [y < 2 ? 1.7 : 1, 0.22, 0.14], [0, a, 0]); }
      add(box, trim, [0, 0.85, 3.35], [1.5, 1.7, 0.7]);
      add(box, glow, [0, 0.75, 3.72], [0.8, 1.2, 0.08]);
    },
    heatpod: (add) => {
      for (let i = 0; i < 4; i += 1) { const a = i * Math.PI / 2 + 0.5; add(pole, trim, [Math.sin(a) * 1.9, 0.75, Math.cos(a) * 1.9], [0.18, 2, 0.18], [Math.cos(a) * -0.45, 0, Math.sin(a) * 0.45]); }
      add(ball, body, [0, 3.2, 0], [2.7, 2.15, 2.7]);
      add(half, trim, [0, 2.65, 0], [2.74, 1.7, 2.74], [Math.PI, 0, 0]);
      add(ring, trim, [0, 3.15, 0], [2.85, 2.6, 2.85]);
      add(ring, accent, [0, 2.5, 0], [2.55, 0.9, 2.55]);
      windowRing(add, 3.75, 2.55, 8, 0.45);
      for (let i = 0; i < 5; i += 1) add(box, trim, [-1 + i * 0.5, 5.5, -0.7], [0.09, 1.35, 1.5]);
      add(round, body, [0, 0.9, 0], [0.55, 1.8, 0.55]);
      add(box, glow, [0, 0.75, 0.57], [0.5, 1.1, 0.06]);
    },
    thermopod: (add) => {
      add(round, trim, [0, 0.3, 0], [2.65, 0.6, 2.65]);
      add(capsule, body, [0, 2.5, 0], [2.3, 1.9, 2.3]);
      add(round, glow, [0, 2.55, 0], [2.34, 0.62, 2.34]);
      for (let i = 0; i < 10; i += 1) { const a = i / 10 * Math.PI * 2; add(box, body, [Math.sin(a) * 2.34, 2.55, Math.cos(a) * 2.34], [0.2, 0.75, 0.14], [0, a, 0]); }
      for (const y of [1.15, 3.75]) add(ring, trim, [0, y, 0], [2.36, 2, 2.36]);
      add(half, snow, [0, 4.75, 0], [1.75, 0.65, 1.75]);
      add(pole, trim, [0.5, 5.7, 0], [0.07, 1.3, 0.07]);
      add(ball, accent, [0.5, 6.4, 0], [0.16, 0.16, 0.16]);
      add(capsule, body, [0, 1, 3.1], [0.95, 1.2, 0.95], [Math.PI / 2, 0, 0]);
      add(box, glow, [0, 0.9, 4.62], [0.7, 0.95, 0.1]);
    },
    skyraft: (add) => {
      add(round, trim, [0, 0.35, 0], [2.6, 0.7, 2.6]);
      add(round, body, [0, 1.65, 0], [2.2, 1.9, 2.2]);
      add(round, glow, [0, 1.75, 0], [2.23, 0.5, 2.23]);
      add(half, body, [0, 2.6, 0], [2.2, 1.15, 2.2]);
      add(ball, body, [0, 6.3, 0], [1.5, 1.75, 1.5]);
      add(ring, accent, [0, 6.3, 0], [1.54, 1.2, 1.54]);
      for (let i = 0; i < 3; i += 1) { const a = i * 2.1; add(pole, trim, [Math.sin(a) * 0.95, 4.15, Math.cos(a) * 0.95], [0.05, 2.4, 0.05], [Math.cos(a) * -0.18, 0, Math.sin(a) * 0.18]); }
      door(add, 2.2);
    },
    crystal: (add) => {
      add(half, body, [0, 0, 0], [2.6, 2.7, 2.6]);
      for (let i = 0; i < 6; i += 1) {
        const a = i * 1.05 + 0.4, h = between(3, 6.5);
        add(hex, body, [Math.sin(a) * 2.3, h / 2 - 0.3, Math.cos(a) * 2.3], [0.7, h, 0.7], [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]);
        add(spike, trim, [Math.sin(a) * (2.3 + h * 0.11), h * 0.98 + 0.25, Math.cos(a) * (2.3 + h * 0.11)], [0.52, 1.2, 0.52], [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]);
      }
      door(add, 2.5);
      windowRing(add, 1.35, 2.3, 7);
    },
    carbon: (add) => {
      add(pyramid, body, [0, 2.1, 0], [4, 4.2, 4]);
      add(box, trim, [0, 0.3, 0], [5.9, 0.6, 5.9]);
      add(pyramid, body, [2.9, 1.1, -1.2], [1.8, 2.2, 1.8]);
      for (const side of [-1, 1]) {
        strut(box, glow, new THREE.Vector3(side * 2.8, 0.62, 2.84).applyMatrix4(addBase), new THREE.Vector3(0, 4.22, 0.03).applyMatrix4(addBase), 0.07 * addBase.getMaxScaleOnAxis());
      }
      add(spike, glow, [0, 4.7, 0], [0.35, 1, 0.35]);
      door(add, 2.35);
    },
    glowshell: (add) => {
      add(octagon, body, [0, 1.6, 0], [1.9, 3.2, 1.9]);
      add(half, body, [0, 3, 0], [3.6, 2, 3.6]);
      add(round, glow, [0, 2.98, 0], [3.3, 0.1, 3.3]);
      add(ring, accent, [0, 3.05, 0], [3.58, 1.4, 3.58]);
      for (let i = 0; i < 14; i += 1) { const a = i * 0.9, r = between(1, 2.9); add(ball, accent, [Math.sin(a) * r, 3 + 2 * Math.sqrt(1 - (r / 3.6) ** 2), Math.cos(a) * r], [0.18, 0.1, 0.18]); }
      door(add, 1.75);
      windowRing(add, 2.1, 1.65, 5);
    },
  };
  // The carbon house draws edge lights in world space, so it needs the current frame.
  let addBase = new THREE.Matrix4();

  const taken: Array<Point & { r: number }> = [];
  const claim = (r: number, near: boolean) => {
    for (let tries = 0; tries < 70; tries += 1) {
      const point = land.sample(near);
      if (!point || (Math.abs(point.x) < 7 + r && point.z > -34)) continue;
      if (taken.every((other) => Math.hypot(point.x - other.x, point.z - other.z) > r + other.r)) {
        taken.push({ ...point, r });
        return point;
      }
    }
    return null;
  };
  const house = (point: Point, size: number) => {
    const facing = Math.atan2(-point.x, 30 - point.z) + between(-0.45, 0.45);
    addBase = frame(point, facing, size);
    dwelling[habitat](part(addBase));
  };

  // A tower in the local building tradition.
  const tower = (point: Point, height: number, width: number) => {
    const add = part(frame(point, between(0, 1.5), 1));
    const tiers = 3 + Math.floor(random() * 3);
    let y = 0, w = width;
    if (habitat === 'heatpod' || habitat === 'skyraft') add(round, trim, [0, height / 2, 0], [w * 0.22, height, w * 0.22]);
    for (let tier = 0; tier < tiers; tier += 1) {
      const h = height / tiers * (tier === 0 ? 1.25 : 0.92);
      switch (habitat) {
        case 'heavy': add(octagon, tall, [0, y + h / 2, 0], [w * 1.25, h, w * 1.25]); add(octagon, trim, [0, y + h, 0], [w * 1.12, h * 0.08, w * 1.12]); break;
        case 'heatpod': add(ball, tall, [0, y + h * 0.55, 0], [w, h * 0.4, w]); add(ring, trim, [0, y + h * 0.55, 0], [w * 1.08, w * 0.7, w * 1.08]); add(ring, accent, [0, y + h * 0.18, 0], [w * 0.5, w * 0.4, w * 0.5]); break;
        case 'thermopod': add(capsule, tall, [0, y + h * 0.5, 0], [w * 0.78, h * 0.42, w * 0.78]); add(ring, trim, [0, y + h * 0.96, 0], [w * 0.82, w * 0.7, w * 0.82]); add(round, glow, [0, y + h * 0.5, 0], [w * 0.8, h * 0.04, w * 0.8]); break;
        case 'skyraft': add(round, tall, [0, y + h * 0.5, 0], [w * 0.62, h * 0.82, w * 0.62]); add(round, trim, [0, y + h * 0.96, 0], [w * 1.2, h * 0.06, w * 1.2]); add(ring, accent, [0, y + h * 0.96, 0], [w * 1.22, w * 0.35, w * 1.22]); break;
        case 'crystal': case 'glass': case 'carbon': case 'salt': {
          const shape = habitat === 'carbon' ? pyramid : hex;
          add(shape, tall, [0, y + h * 0.52, 0], [w, h * 1.06, w], [0, tier * 0.5, 0]);
          for (let i = 0; i < 3; i += 1) { const a = i * 2.1 + tier; add(spike, habitat === 'carbon' ? trim : body, [Math.sin(a) * w * 0.85, y + h * 0.4, Math.cos(a) * w * 0.85], [w * 0.28, h * between(0.6, 1.2), w * 0.28], [Math.cos(a) * 0.2, 0, -Math.sin(a) * 0.2]); }
          add(box, glow, [0, y + h * 0.5, w * 0.86], [0.12, h * 0.7, 0.12]);
          break;
        }
        case 'glowshell': add(octagon, tall, [0, y + h * 0.5, 0], [w * 0.7, h, w * 0.7]); add(half, body, [0, y + h * 0.9, 0], [w * 1.5, w * 0.6, w * 1.5]); add(round, glow, [0, y + h * 0.9, 0], [w * 1.35, 0.14, w * 1.35]); break;
        case 'adobe': add(round, tall, [0, y + h * 0.5, 0], [w, h, w]); add(round, trim, [0, y + h, 0], [w * 1.15, h * 0.07, w * 1.15]); break;
        case 'dome': add(round, tall, [0, y + h * 0.5, 0], [w * 0.68, h, w * 0.68]); add(half, glassDome, [0, y + h * 0.88, 0], [w, w * 0.8, w]); add(round, trim, [0, y + h * 0.88, 0], [w * 1.02, h * 0.05, w * 1.02]); break;
        default: add(round, tall, [0, y + h * 0.5, 0], [w * 0.85, h, w * 0.85]); add(round, trim, [0, y + h, 0], [w * 1.2, h * 0.06, w * 1.2]); add(ball, leaf, [w * 0.7, y + h + w * 0.25, 0], [w * 0.42, w * 0.36, w * 0.42]);
      }
      y += h;
      w *= habitat === 'heavy' ? 0.74 : 0.8;
    }
    if (habitat === 'adobe') add(half, trim, [0, y, 0], [w * 1.15, w * 1.2, w * 1.15]);
    else if (habitat === 'timber' || habitat === 'stilt') add(cone, trim, [0, y + w, 0], [w * 1.2, w * 2.2, w * 1.2]);
    else if (habitat === 'thermopod') add(half, snow, [0, y + w * 0.12, 0], [w * 0.7, w * 0.45, w * 0.7]);
    add(pole, trim, [0, y + height * 0.11, 0], [w * 0.09, height * 0.22, w * 0.09]);
    add(ball, accent, [0, y + height * 0.23, 0], [w * 0.2, w * 0.2, w * 0.2]);
  };

  // Welcoming houses close to the viewer, then the rest of the settlement.
  const near: Array<[number, number]> = [[-15, -17], [16, -25], [-12, -38], [22, -8]];
  near.forEach(([x, z]) => {
    const point = land.at(x, z);
    if (!point) return;
    taken.push({ ...point, r: 5 });
    house(point, stage >= 4 ? 0.85 : 1);
  });
  const homes = [0, 12, 36, 30, 24, 20][stage] * (context.compact ? 0.8 : 1);
  for (let i = 0; i < homes; i += 1) {
    const point = claim(4.6, i < homes * 0.45);
    if (point) house(point, between(0.75, 1.15));
  }

  const lamps: Point[] = [];
  if (stage >= 2) {
    const landmarks = stage === 2 ? 5 : stage === 3 ? 7 : 0;
    for (let i = 0; i < landmarks; i += 1) {
      const point = claim(6, false);
      if (point) tower(point, between(14, 26), between(2.2, 3.4));
    }
    for (let i = 0; i < 90; i += 1) {
      const point = land.sample(i < 50);
      if (!point || (Math.abs(point.x) < 6 && point.z > -26)) continue;
      put(pole, trim, [point.x, point.y + 1.2, point.z], [0.08, 2.4, 0.08]);
      put(ball, glow, [point.x, point.y + 2.5, point.z], [0.22, 0.26, 0.22]);
      lamps.push({ x: point.x, y: point.y + 2.5, z: point.z });
    }
  }

  if (stage === 3) {
    const iron = keep(new THREE.MeshStandardMaterial({ color: '#7a7e86', metalness: 0.9, roughness: 0.36, map: grain }));
    const red = keep(new THREE.MeshStandardMaterial({ color: '#b84028', metalness: 0.3, roughness: 0.55 }));
    const stacks: Point[] = [];
    const works: Point[] = [];
    for (let i = 0; i < 26; i += 1) {
      const point = claim(5, i < 5);
      if (!point) continue;
      works.push(point);
      const h = between(9, 24), r = between(0.7, 1.6);
      if (i % 3 === 0) {
        put(round, iron, [point.x, point.y + h / 2, point.z], [r, h, r]);
        for (let k = 1; k <= 4; k += 1) put(ring, red, [point.x, point.y + h * k / 4, point.z], [r * 1.35, r * 2, r * 1.35]);
        put(half, iron, [point.x, point.y + h, point.z], [r, r, r]);
        for (let k = 0; k < 5; k += 1) put(ball, glow, [point.x + Math.sin(k * 1.3) * r * 1.4, point.y + h * between(0.25, 1.05), point.z + r * 1.3], [0.2, 0.2, 0.2]);
      } else if (i % 3 === 1) {
        for (let k = 0; k < 6; k += 1) put(round, k % 2 ? snow : red, [point.x, point.y + h * (k + 0.5) / 6, point.z], [r * 0.75, h / 6, r * 0.75]);
        put(ball, accent, [point.x, point.y + h + 0.3, point.z + r], [0.3, 0.3, 0.3]);
        stacks.push({ x: point.x, y: point.y + h + 0.6, z: point.z });
      } else {
        put(ball, iron, [point.x, point.y + r * 2.6, point.z], [r * 2, r * 2, r * 2]);
        for (let k = 0; k < 6; k += 1) { const a = k * 1.05; put(pole, iron, [point.x + Math.sin(a) * r * 1.7, point.y + r * 1.2, point.z + Math.cos(a) * r * 1.7], [0.2, r * 2.8, 0.2]); }
        put(ring, glow, [point.x, point.y + r * 2.6, point.z], [r * 2.03, 1, r * 2.03]);
      }
    }
    // Pipe runs linking neighbouring works.
    works.forEach((from, index) => {
      const to = works.slice(index + 1).find((other) => Math.hypot(other.x - from.x, other.z - from.z) < 34 && Math.abs(other.y - from.y) < 5);
      if (!to) return;
      for (const rise of [2.2, 3.4]) strut(pole, iron, new THREE.Vector3(from.x, from.y + rise, from.z), new THREE.Vector3(to.x, to.y + rise, to.z), 0.28);
    });
    addPlumes(frontier, stacks.slice(0, 10), '#c8c4cc', 5, 18);
  }

  if (stage >= 4) {
    const count = Math.round((stage === 4 ? 46 : 58) * (context.compact ? 0.8 : 1));
    for (let i = 0; i < count; i += 1) {
      const point = claim(stage === 4 ? 4.8 : 5.2, i < 7);
      if (!point) continue;
      const distant = Math.min(1, Math.max(0, -point.z - 20) / 150);
      const height = stage === 4 ? between(10, 22) + distant * between(8, 34) : between(16, 34) + distant * between(24, 80);
      tower(point, height, between(1.6, 2.6) + distant * (stage === 5 ? 2.2 : 1.2));
      if (i % 5 === 0) put(ring, accent, [point.x, point.y + height * 0.72, point.z], [6, 3, 6]);
    }
  }

  if (stage === 5) {
    // Great spires, orbital tethers and traffic.
    let raised = 0;
    for (let tries = 0; raised < 3 && tries < 60; tries += 1) {
      const point = claim(8, false);
      if (!point || point.z > -80) continue;
      raised += 1;
      tower(point, between(95, 140), between(6, 9));
      if (world.landform !== 'cavern') put(pole, accent, [point.x, point.y + 420, point.z], [0.45, 600, 0.45]);
      for (const level of [48, 82]) put(ring, accent, [point.x, point.y + level, point.z], [between(14, 22), 6, between(14, 22)]);
    }
  }

  kit.flush(true);

  if (stage >= 2) {
    const flare = new THREE.BufferGeometry().setFromPoints(lamps.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    context.scene.add(new THREE.Points(keep(flare), keep(new THREE.PointsMaterial({ map: kit.glowMap(), color: skin.glow, size: 2.2, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }))));
  }
  if (stage >= 3) {
    const shape = keep(new THREE.ConeGeometry(0.6, 3.6, 6).rotateZ(-Math.PI / 2));
    const hull = glowing(frontier, skin.glow, 1.5);
    const roof = world.landform === 'cavern' ? 42 : 80;
    const fleet = Array.from({ length: [0, 0, 0, 6, 16, 34][stage] }, (_, index) => {
      const mesh = new THREE.Mesh(shape, index % 3 ? hull : accent);
      if (index % 2) mesh.rotation.y = Math.PI;
      context.scene.add(mesh);
      return { mesh, y: between(18, roof), z: -between(35, 220), speed: between(8, 24) * (index % 2 ? -1 : 1), phase: random() * 500 };
    });
    updates.push((time) => fleet.forEach(({ mesh, y, z, speed, phase }) => {
      mesh.position.set((((phase + time * speed) % 460) + 460) % 460 - 230, y, z);
    }));
  }
}
