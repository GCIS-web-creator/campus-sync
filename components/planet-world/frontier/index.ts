import * as THREE from 'three';
import { getFrontierWorld } from '@/lib/planet-frontier';
import { addSun, makeKit, type GroundContext, type GroundScene } from '../ground/kit';
import { addFlora } from './flora';
import { addSettlement } from './settlement';
import type { Frontier } from './shared';
import { addFrontierSky } from './sky';
import { buildLand } from './terrain';

/** The ground view of a planet whose environment is far from temperate. */
export function buildFrontier(context: GroundContext, planetId: string, stage: number): GroundScene {
  const world = getFrontierWorld(planetId);
  if (!world) throw new Error('No frontier world for ' + planetId);
  const frontier: Frontier = { context, kit: makeKit(context, 601), world, stage, updates: [] };
  const sky = addFrontierSky(frontier);
  const land = buildLand(frontier, sky.toSun, sky.haze);
  // Terrain details are merged before the settlement and flora are placed on it.
  frontier.kit.flush(true);
  addSettlement(frontier, land);
  frontier.kit.flush(true);
  addFlora(frontier, land);
  const light = sky.toSun.clone();
  light.y = Math.max(light.y, 0.28);
  addSun(context, world.secondSun ? '#ffd090' : world.sun.color, world.sun.power, light, [0, 0, -55], 120);

  const dim = world.landform === 'glow' || world.landform === 'cavern' || (world.stars ?? 0) >= 0.7;
  const cavern = world.landform === 'cavern';
  // Snow fields and pale skies need a shorter exposure to keep their relief.
  const horizon = new THREE.Color(world.sky[1]);
  const pale = world.landform === 'ice' || 0.2126 * horizon.r + 0.7152 * horizon.g + 0.0722 * horizon.b > 0.55;
  return {
    camera: { ...land.camera, far: 4_000 },
    exposure: cavern ? 0.9 : dim ? 1.08 : pale ? 0.76 : 0.98,
    bloom: world.landform === 'glow' ? { strength: 0.46, radius: 0.5, threshold: 0.8 } : cavern ? { strength: 0.28, radius: 0.4, threshold: 0.92 } : dim ? { strength: 0.45, radius: 0.5, threshold: 0.84 } : pale ? { strength: 0.14, radius: 0.3, threshold: 1.05 } : { strength: 0.24, radius: 0.4, threshold: 0.95 },
    update: (time) => frontier.updates.forEach((update) => update(time)),
  };
}
