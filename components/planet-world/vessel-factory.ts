import type * as THREE from 'three';
import { makeCerberusOgrea } from '@/components/planet-world/cerberus-ogrea-vessel';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { makeChrysoLevir } from '@/components/planet-world/chryso-levir-vessel';
import { CRIMSON_LAYOUT } from '@/components/planet-world/crimson-exploration-vessel';
import { STELLA_LAYOUT } from '@/components/planet-world/conquerani-stella-vessel';
import type { BatteryLayout } from '@/components/planet-world/weapon-layout';
import { makeConqueraniStella } from '@/components/planet-world/conquerani-stella-vessel';
import { fighterLayout, makeBoreas, makeKazekiri, makeZephyros } from '@/components/planet-world/fighter-vessels';
import { makeImperialExplorationVessel } from '@/components/planet-world/imperial-exploration-vessel';
import { applyShipRealism } from '@/components/planet-world/ship-realism';
import { readLoadout } from '@/lib/ship-loadout';
import { readSelectedShip, type ShipId } from '@/lib/ship-selection';

const BUILDERS = { crimson: makeExplorationVessel, cerberus: makeCerberusOgrea, stella: makeConqueraniStella, chryso: makeChrysoLevir };

/** Builds the viewer's chosen vessel. Every vessel shares length, heading and setThrust. */
export function makeVessel(renderer: THREE.WebGLRenderer, resources: Array<{ dispose: () => void }>, ship: ShipId = readSelectedShip(), occlusionTile?: number) {
  // The imported explorer owns its gold shader, scan animation and fittings.
  // Skip generic fittings for this vessel; they are already part of its model.
  if (ship === 'imperial') return makeImperialExplorationVessel(renderer, resources);
  // The fighters carry their own finish too.
  if (ship === 'zephyros') return makeZephyros(renderer, resources);
  if (ship === 'kazekiri') return makeKazekiri(renderer, resources);
  if (ship === 'boreas') return makeBoreas(renderer, resources);
  // Ships seen only from a distance can be measured more coarsely to save video memory.
  return applyShipRealism(renderer, BUILDERS[ship](renderer, resources), ship, resources, occlusionTile);
}

/** The ships that carry neutron guns, and where. */
export function weaponLayoutOf(ship: ShipId): BatteryLayout | null {
  if (ship === 'zephyros' || ship === 'kazekiri' || ship === 'boreas') return fighterLayout(ship, readLoadout(ship));
  return ship === 'stella' ? STELLA_LAYOUT : ship === 'crimson' ? CRIMSON_LAYOUT : null;
}
