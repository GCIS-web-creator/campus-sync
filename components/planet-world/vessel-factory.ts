import type * as THREE from 'three';
import { makeCerberusOgrea } from '@/components/planet-world/cerberus-ogrea-vessel';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { makeConqueraniStella } from '@/components/planet-world/conquerani-stella-vessel';
import { readSelectedShip, type ShipId } from '@/lib/ship-selection';

/** Builds the viewer's chosen vessel. Every vessel shares length, heading and setThrust. */
export function makeVessel(renderer: THREE.WebGLRenderer, resources: Array<{ dispose: () => void }>, ship: ShipId = readSelectedShip()) {
  if (ship === 'cerberus') return makeCerberusOgrea(renderer, resources);
  if (ship === 'stella') return makeConqueraniStella(renderer, resources);
  return makeExplorationVessel(renderer, resources);
}
