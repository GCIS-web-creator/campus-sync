import type * as THREE from 'three';
import { makeCerberusOgrea } from '@/components/planet-world/cerberus-ogrea-vessel';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { makeChrysoLevir } from '@/components/planet-world/chryso-levir-vessel';
import { makeImperialExplorerVessel } from '@/components/planet-world/imperial-explorer-vessel';
import { makeConqueraniStella } from '@/components/planet-world/conquerani-stella-vessel';
import { applyShipRealism } from '@/components/planet-world/ship-realism';
import { readSelectedShip, type ShipId } from '@/lib/ship-selection';

const BUILDERS = { crimson: makeExplorationVessel, cerberus: makeCerberusOgrea, stella: makeConqueraniStella, chryso: makeChrysoLevir, imperial: makeImperialExplorerVessel };

/** Builds the viewer's chosen vessel. Every vessel shares length, heading and setThrust. */
export function makeVessel(renderer: THREE.WebGLRenderer, resources: Array<{ dispose: () => void }>, ship: ShipId = readSelectedShip(), occlusionTile?: number) {
  // Ships seen only from a distance can be measured more coarsely to save video memory.
  return applyShipRealism(renderer, BUILDERS[ship](renderer, resources), ship, resources, occlusionTile);
}
