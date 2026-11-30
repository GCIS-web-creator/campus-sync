import type * as THREE from 'three';
import { makeCerberusOgrea } from '@/components/planet-world/cerberus-ogrea-vessel';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { readSelectedShip, type ShipId } from '@/lib/ship-selection';

/** Builds the viewer's chosen vessel. Every vessel shares length, heading and setThrust. */
export function makeVessel(renderer: THREE.WebGLRenderer, resources: Array<{ dispose: () => void }>, ship: ShipId = readSelectedShip()) {
  return ship === 'cerberus' ? makeCerberusOgrea(renderer, resources) : makeExplorationVessel(renderer, resources);
}
