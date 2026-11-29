import * as THREE from 'three';
import type { FrontierWorld } from '@/lib/planet-frontier';
import type { GroundContext, makeKit } from '../ground/kit';

export type Kit = ReturnType<typeof makeKit>;
export type Point = { x: number; y: number; z: number };

export type Land = {
  /** A random standing place. `near` favours the foreground. */
  sample: (near: boolean) => Point | null;
  /** The surface at a chosen spot, or null where nothing can stand. */
  at: (x: number, z: number) => Point | null;
  camera: { position: [number, number, number]; pitch: number; portraitPitch: number; fov: number };
};

export type Frontier = { context: GroundContext; kit: Kit; world: FrontierWorld; stage: number; updates: Array<(time: number) => void> };

export const smooth = (a: number, b: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const hash = (x: number, y: number) => {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43_758.5453;
  return value - Math.floor(value);
};
export const noise = (x: number, y: number) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
  const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
  return top + (bottom - top) * fy;
};
export const fractal = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 5.2, y * 2.1 + 1.3) * 0.3 + noise(x * 4.4 + 9.1, y * 4.4 + 7.7) * 0.15;
export const cellHash = hash;

export const glowing = (frontier: Frontier, color: THREE.ColorRepresentation, strength: number) =>
  frontier.kit.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength) }));

/** Soft billboards that rise and fade: steam, ash, geysers and smoke. */
export function addPlumes(frontier: Frontier, sources: Point[], color: string, size: number, rise: number) {
  if (!sources.length) return;
  const { context, kit, updates } = frontier;
  const map = kit.glowMap();
  const puffs = sources.flatMap((source, index) => Array.from({ length: 7 }, (_, step) => {
    const material = kit.keep(new THREE.SpriteMaterial({ map, color, transparent: true, opacity: 0, depthWrite: false }));
    const sprite = new THREE.Sprite(material);
    context.scene.add(sprite);
    return { sprite, material, source, phase: step / 7 + index * 0.37 };
  }));
  updates.push((time) => puffs.forEach(({ sprite, material, source, phase }) => {
    const life = (time * 0.09 + phase) % 1;
    sprite.position.set(source.x + life * rise * 0.35 + Math.sin(phase * 31) * size * 0.2, source.y + life * rise, source.z);
    sprite.scale.setScalar(size * (0.35 + life * 1.4));
    material.opacity = Math.sin(life * Math.PI) * 0.34;
  }));
}
