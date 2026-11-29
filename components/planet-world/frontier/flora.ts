import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Flora } from '@/lib/planet-frontier';
import { addPlumes, type Frontier, type Land, type Point } from './shared';

type Item = { p: [number, number, number]; s: [number, number, number]; r?: [number, number, number] };

/** Merges transformed copies of simple shapes into one plant-sized geometry. */
function compose(parts: Array<{ shape: THREE.BufferGeometry; at: THREE.Matrix4 }>) {
  const copies = parts.map(({ shape, at }) => (shape.index ? shape.toNonIndexed() : shape.clone()).applyMatrix4(at));
  const merged = mergeGeometries(copies) as THREE.BufferGeometry;
  copies.forEach((copy) => copy.dispose());
  new Set(parts.map((part) => part.shape)).forEach((shape) => shape.dispose());
  return merged;
}
const place = (position: THREE.Vector3, direction: THREE.Vector3, scale: THREE.Vector3) =>
  new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize()), scale);

export function addFlora(frontier: Frontier, land: Land) {
  const { context, kit, world, stage, updates } = frontier;
  const { between, random, instances, keep } = kit;
  const luminous = world.landform === 'glow';
  const dark = luminous || world.landform === 'cavern' || context.planetNumber === 43;
  // Settlements clear some of the land.
  const share = [1, 0.8, 0.62, 0.42, 0.32, 0.26][stage] * (context.compact ? 0.65 : 1);

  const spots = (count: number, near = 0.55) => {
    const found: Point[] = [];
    for (let tries = 0; found.length < Math.round(count * share) && tries < count * 5; tries += 1) {
      const point = land.sample(random() < near);
      // Keep the ground just in front of the viewer open.
      if (point && !(Math.abs(point.x) < 7 && point.z > -18) && !(world.landform === 'twilight' && Math.abs(point.x) > 48)) found.push(point);
    }
    return found;
  };
  const two = (list: Item[], geometry: THREE.BufferGeometry, materials: THREE.Material[], shadows = true) => {
    materials.forEach((material, tone) => {
      const part = list.filter((_, index) => index % materials.length === tone);
      if (part.length) instances(geometry, material, part, shadows);
    });
  };
  const solid = (color: string, glow: number, roughness = 0.6, metalness = 0) => keep(new THREE.MeshStandardMaterial({
    color, emissive: new THREE.Color(color), emissiveIntensity: glow, roughness, metalness,
  }));
  const stems = (list: Item[], color: string) => instances(keep(new THREE.CylinderGeometry(0.7, 1, 1, 7)), keep(new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive: new THREE.Color(color), emissiveIntensity: luminous ? 0.35 : 0.04 })), list, true);

  const builders: Record<Flora, (weight: number) => void> = {
    trees: (weight) => {
      const leaves = context.compact ? kit.leafCluster(70, 0.3) : kit.leafCluster(120, 0.24);
      const materials = world.life.map((color) => kit.leafMaterial(color, luminous ? 1.25 : dark ? 0.45 : 0.12));
      const trunks: Item[] = [], crowns: Item[] = [];
      for (const point of spots(230 * weight, 0.45)) {
        const height = between(3, 8.5) * (point.z < -90 ? 1.25 : 1);
        trunks.push({ p: [point.x, point.y + height * 0.34, point.z], s: [height * 0.05, height * 0.75, height * 0.05] });
        for (let i = 0; i < 4; i += 1) {
          const size = height * between(0.17, 0.3);
          crowns.push({ p: [point.x + between(-0.2, 0.2) * height, point.y + height * between(0.58, 0.95), point.z + between(-0.18, 0.18) * height], s: [size, size * 0.82, size], r: [0, random() * 6, 0] });
        }
      }
      for (const point of spots(260 * weight, 0.9)) {
        const size = between(0.25, 0.75);
        crowns.push({ p: [point.x, point.y + size * 0.5, point.z], s: [size, size * 0.7, size], r: [0, random() * 6, 0] });
      }
      stems(trunks, luminous ? '#1c5a60' : '#5a3a24');
      two(crowns, leaves, materials);
    },
    palms: (weight) => {
      const blade = new THREE.PlaneGeometry(1, 1, 10, 2);
      const position = blade.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        const t = position.getX(i) + 0.5, side = position.getY(i);
        position.setXYZ(i, t, Math.sin(t * Math.PI * 0.85) * 0.28 - t * t * 0.22 - Math.abs(side) * 0.1, side * (1 - t * t) * 0.34 * (i % 2 ? 1 : 0.8));
      }
      blade.computeVertexNormals();
      const crown = compose(Array.from({ length: 9 }, (_, i) => ({ shape: blade, at: new THREE.Matrix4().makeRotationY(i / 9 * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationZ((i % 3) * 0.2 - 0.05)) })));
      const trunks: Item[] = [], crowns: Item[] = [];
      for (const point of spots(120 * weight, 0.55)) {
        const height = between(3.5, 7.5), lean = between(-0.16, 0.16);
        for (let step = 0; step < 6; step += 1) trunks.push({ p: [point.x + lean * height * (step / 6) ** 2, point.y + height * (step + 0.5) / 6, point.z], s: [0.18 - step * 0.012, height / 6 + 0.08, 0.18 - step * 0.012], r: [0, 0, -lean * step * 0.32] });
        const size = height * between(0.38, 0.5);
        crowns.push({ p: [point.x + lean * height, point.y + height, point.z], s: [size, size, size], r: [0, random() * 6, 0] });
      }
      stems(trunks, '#8a6a42');
      two(crowns, keep(crown), world.landform === 'islands' && context.planetNumber === 33 ? [kit.leafMaterial('#3f9a48'), kit.leafMaterial('#7ab83a')] : world.life.map((color) => kit.leafMaterial(color)));
    },
    coral: (weight) => {
      const twig = () => new THREE.CylinderGeometry(0.55, 0.8, 1, 6).translate(0, 0.5, 0);
      const parts: Array<{ shape: THREE.BufferGeometry; at: THREE.Matrix4 }> = [];
      const shape = twig();
      const grow = (from: THREE.Vector3, direction: THREE.Vector3, length: number, width: number, depth: number) => {
        parts.push({ shape, at: place(from, direction, new THREE.Vector3(width, length, width)) });
        if (!depth) return;
        const tip = from.clone().addScaledVector(direction.clone().normalize(), length * 0.92);
        for (let i = 0; i < 3; i += 1) grow(tip, direction.clone().normalize().add(new THREE.Vector3(between(-0.9, 0.9), between(-0.1, 0.5), between(-0.9, 0.9))), length * 0.72, width * 0.64, depth - 1);
      };
      grow(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0.7, 0.2, 3);
      const coral = keep(compose(parts));
      two(spots(190 * weight, 0.75).map((point): Item => {
        const size = between(0.5, 1.8);
        return { p: [point.x, point.y - 0.1, point.z], s: [size, size, size], r: [0, random() * 6, 0] };
      }), coral, [solid(world.life[0], luminous ? 1.1 : 0.12), solid(world.life[1], luminous ? 1.1 : 0.12)]);
      // Colonies under the clear shallows.
      if (context.planetNumber === 33) {
        const reef: Item[] = Array.from({ length: 420 }, () => { const s = between(0.3, 1); return { p: [between(-45, 45), -1.15, between(-70, 14)] as [number, number, number], s: [s * 1.5, s * 0.8, s * 1.5] as [number, number, number], r: [0, random() * 6, 0] as [number, number, number] }; });
        two(reef, coral, [solid(world.life[0], 0.35), solid(world.life[1], 0.3), solid('#b060d0', 0.3)], false);
      }
    },
    crystals: (weight) => {
      const prism = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).translate(0, 0.5, 0);
      const tip = new THREE.ConeGeometry(0.5, 0.45, 6).translate(0, 1.22, 0);
      const parts = [[0, 0, 0, 1], [0.55, 0.45, 0.2, 0.62], [-0.5, -0.5, -0.15, 0.7], [0.1, -0.35, 0.55, 0.45], [-0.25, 0.3, -0.5, 0.5]].flatMap(([lean, tiltX, shift, size]) => {
        const at = place(new THREE.Vector3(shift, 0, shift * 0.6), new THREE.Vector3(lean, 1, tiltX), new THREE.Vector3(size * 0.55, size * 1.7, size * 0.55));
        return [{ shape: prism, at }, { shape: tip, at }];
      });
      const cluster = keep(compose(parts));
      const materials = world.life.map((color) => keep(new THREE.MeshPhysicalMaterial({
        color, emissive: new THREE.Color(color), emissiveIntensity: dark ? 0.85 : 0.18, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.88, flatShading: true, clearcoat: 1,
      })));
      const cave = world.landform === 'cavern';
      const list: Item[] = spots((cave ? 220 : 110) * weight, 0.6).map((point) => {
        const size = between(0.4, 1.7) * (random() < 0.07 ? 3 : 1);
        return { p: [point.x, point.y - 0.2, point.z], s: [size, size, size], r: [between(-0.2, 0.2), random() * 6, between(-0.2, 0.2)] };
      });
      if (cave) for (let i = 0; i < 70; i += 1) {
        const side = i % 2 ? 1 : -1, x = side * between(52, 120), z = between(-230, -20), size = between(2, 7);
        const point = land.at(x, z);
        if (point) list.push({ p: [x, point.y - 1, z], s: [size, size * 1.4, size], r: [between(-0.4, 0.4), random() * 6, side * between(0.1, 0.6)] });
      }
      two(list, cluster, materials);
    },
    fungi: (weight) => {
      const cap = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 0.55, 1).translate(0, 1.55, 0);
      const stem = new THREE.CylinderGeometry(0.13, 0.24, 1.6, 8).translate(0, 0.8, 0);
      const mushroom = keep(compose([{ shape: cap, at: new THREE.Matrix4() }, { shape: stem, at: new THREE.Matrix4() }]));
      const materials = world.life.map((color) => solid(color, luminous ? 1.2 : dark ? 0.7 : 0.1, 0.55));
      const list: Item[] = spots(210 * weight, 0.65).map((point) => {
        const size = between(0.25, 1.1) * (random() < 0.06 ? 4 : 1);
        return { p: [point.x, point.y - 0.05, point.z], s: [size, size * between(0.8, 1.5), size], r: [between(-0.15, 0.15), random() * 6, between(-0.15, 0.15)] };
      });
      two(list, mushroom, materials);
    },
    succulents: (weight) => {
      const trunk = new THREE.CapsuleGeometry(0.24, 1.9, 5, 10).translate(0, 1.1, 0);
      const arm = new THREE.CapsuleGeometry(0.15, 0.7, 4, 8);
      const elbow = (side: number, y: number) => [
        { shape: arm, at: new THREE.Matrix4().compose(new THREE.Vector3(side * 0.45, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), new THREE.Vector3(1, 0.7, 1)) },
        { shape: arm, at: new THREE.Matrix4().makeTranslation(side * 0.75, y + 0.45, 0) },
      ];
      const cactus = keep(compose([{ shape: trunk, at: new THREE.Matrix4() }, ...elbow(1, 1.15), ...elbow(-1, 0.8)]));
      const materials = world.life.map((color) => solid(color, 0.06, 0.8));
      two(spots(60 * weight, 0.5).map((point): Item => { const s = between(0.5, 1.35); return { p: [point.x, point.y - 0.1, point.z], s: [s, s, s], r: [0, random() * 6, 0] }; }), cactus, [materials[0]]);
      two(spots(230 * weight, 0.9).map((point): Item => { const s = between(0.25, 0.7); return { p: [point.x, point.y + s * 0.2, point.z], s: [s, s * 0.8, s], r: [0, random() * 6, 0] }; }), kit.leafCluster(36, 0.34), world.life.map((color) => kit.leafMaterial(color)));
    },
    metal: (weight) => {
      const needle = new THREE.ConeGeometry(0.07, 1, 5).translate(0, 0.5, 0);
      const bush = keep(compose(Array.from({ length: 22 }, () => ({ shape: needle, at: place(new THREE.Vector3(), new THREE.Vector3(between(-1, 1), between(0.35, 1.3), between(-1, 1)), new THREE.Vector3(1, between(0.5, 1.4), 1)) }))));
      two(spots(170 * weight, 0.6).map((point): Item => { const s = between(0.4, 1.5) * (random() < 0.06 ? 3 : 1); return { p: [point.x, point.y, point.z], s: [s, s, s], r: [0, random() * 6, 0] }; }),
        bush, world.life.map((color) => solid(color, dark ? 0.35 : 0.02, 0.22, 0.95)));
    },
    frost: (weight) => {
      const spike = new THREE.ConeGeometry(0.16, 1, 4).translate(0, 0.5, 0);
      const fern = keep(compose(Array.from({ length: 14 }, (_, i) => ({ shape: spike, at: place(new THREE.Vector3(), new THREE.Vector3(between(-0.8, 0.8), i < 3 ? 2 : between(0.5, 1.4), between(-0.8, 0.8)), new THREE.Vector3(between(0.6, 1.2), i < 3 ? 1.5 : between(0.4, 1), 0.4)) }))));
      const materials = world.life.map((color) => keep(new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: dark ? 0.55 : 0.1, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.82, flatShading: true, clearcoat: 1 })));
      two(spots(200 * weight, 0.65).map((point): Item => { const s = between(0.35, 1.5) * (random() < 0.07 ? 3.4 : 1); return { p: [point.x, point.y - 0.1, point.z], s: [s, s, s], r: [0, random() * 6, 0] }; }), fern, materials);
    },
    vents: (weight) => {
      const chimney = keep(new THREE.CylinderGeometry(0.35, 1, 1, 9, 3, true));
      const sites = spots(46 * weight, 0.55);
      const rims: Item[] = [], mouths: Point[] = [], tubes: Item[] = [], tips: Item[] = [];
      for (const point of sites) {
        const h = between(0.8, 3.8), w = h * between(0.3, 0.55);
        rims.push({ p: [point.x, point.y + h / 2 - 0.15, point.z], s: [w, h, w], r: [0, random() * 6, 0] });
        mouths.push({ x: point.x, y: point.y + h, z: point.z });
        for (let i = 0; i < 12; i += 1) {
          const length = between(0.4, 1.3), x = point.x + between(-w, w) * 1.7, z = point.z + between(-w, w) * 1.7;
          tubes.push({ p: [x, point.y + length / 2, z], s: [0.07, length, 0.07], r: [between(-0.25, 0.25), 0, between(-0.25, 0.25)] });
          tips.push({ p: [x, point.y + length, z], s: [0.13, 0.17, 0.13] });
        }
      }
      instances(chimney, keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(world.ground[0]).lerp(new THREE.Color(world.ground[1]), 0.35), roughness: 0.85, side: THREE.DoubleSide, flatShading: true })), rims, true);
      if (tubes.length) {
        instances(keep(new THREE.CylinderGeometry(1, 1, 1, 6)), solid(world.life[1], 0.12), tubes);
        instances(keep(new THREE.SphereGeometry(1, 8, 6)), solid(world.life[0], 0.9), tips);
      }
      if (world.plumes) addPlumes(frontier, mouths.slice(0, 14), world.plumes, 3.4, 13);
    },
    moss: (weight) => {
      const cushion = keep(new THREE.IcosahedronGeometry(1, 2));
      two(spots(240 * weight, 0.85).map((point): Item => { const s = between(0.15, 0.7); return { p: [point.x, point.y, point.z], s: [s * 1.3, s * 0.45, s], r: [0, random() * 6, 0] }; }),
        cushion, world.life.map((color) => solid(color, luminous ? 0.8 : 0.05, 0.95)), false);
      two(spots(520 * weight, 0.95).map((point): Item => { const s = between(0.15, 0.45); return { p: [point.x, point.y + s * 0.4, point.z], s: [s, s, s], r: [0, random() * 6, 0] }; }),
        kit.leafCluster(22, 0.4), world.life.map((color) => kit.leafMaterial(color, luminous ? 1 : 0.1)), false);
    },
    floaters: () => {
      // Living gas bladders drifting through the air of a giant planet.
      const bell = new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.62);
      const tendril = new THREE.CylinderGeometry(0.035, 0.008, 1, 5, 8);
      const position = tendril.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) position.setX(i, position.getX(i) + Math.sin(position.getY(i) * 9) * 0.07);
      const body = keep(compose([{ shape: bell, at: new THREE.Matrix4() }, ...Array.from({ length: 7 }, (_, i) => ({ shape: tendril, at: new THREE.Matrix4().makeTranslation(Math.cos(i * 0.9) * 0.55, -1.4, Math.sin(i * 0.9) * 0.55).multiply(new THREE.Matrix4().makeScale(1, 2.3 + (i % 3) * 0.5, 1)) }))]));
      const materials = world.life.map((color) => keep(new THREE.MeshPhysicalMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.3, roughness: 0.2, transparent: true, opacity: 0.66, side: THREE.DoubleSide, depthWrite: false })));
      const herd = Array.from({ length: context.compact ? 26 : 44 }, (_, index) => {
        const mesh = new THREE.Mesh(body, materials[index % 2]);
        const size = between(0.7, 3.4) * (index < 3 ? 2.4 : 1);
        mesh.scale.setScalar(size);
        const home = new THREE.Vector3((index % 2 ? 1 : -1) * between(14, 120), between(7, 62), between(-230, -18));
        context.scene.add(mesh);
        return { mesh, home, size, phase: random() * 7 };
      });
      updates.push((time) => herd.forEach(({ mesh, home, size, phase }) => {
        const pulse = Math.sin(time * 1.5 + phase);
        mesh.position.set(home.x + Math.sin(time * 0.07 + phase) * 7, home.y + Math.sin(time * 0.32 + phase) * 2.6, home.z);
        mesh.scale.set(size * (1 + pulse * 0.07), size * (1 - pulse * 0.1), size * (1 + pulse * 0.07));
      }));
    },
  };
  world.flora.forEach((flora, index) => builders[flora](index ? 0.6 : 1));
}
