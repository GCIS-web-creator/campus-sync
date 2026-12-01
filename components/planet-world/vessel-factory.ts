import type * as THREE from 'three';
import { makeCerberusOgrea } from '@/components/planet-world/cerberus-ogrea-vessel';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { makeChrysoLevir } from '@/components/planet-world/chryso-levir-vessel';
import { makeConqueraniStella } from '@/components/planet-world/conquerani-stella-vessel';
import { makeImperialBattleship } from '@/components/planet-world/imperial-battleship-vessel';
import { applyShipRealism } from '@/components/planet-world/ship-realism';
import { readSelectedShip, type ShipId } from '@/lib/ship-selection';

const BUILDERS = { crimson: makeExplorationVessel, cerberus: makeCerberusOgrea, stella: makeConqueraniStella, chryso: makeChrysoLevir };

/** Builds the viewer's chosen vessel. Every vessel shares length, heading and setThrust. */
export function makeVessel(renderer: THREE.WebGLRenderer, resources: Array<{ dispose: () => void }>, ship: ShipId = readSelectedShip()) {
  // The imported GLB already carries its own complete material and detail pass.
  // Do not add the generic fittings a second time to this vessel.
  if (ship === 'imperial') return makeImperialBattleship(resources);
  return applyShipRealism(renderer, BUILDERS[ship](renderer, resources), ship, resources);
}
