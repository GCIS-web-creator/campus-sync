import * as THREE from 'three';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

/**
 * Height of a finished vessel's centre above the ground when it floats, in km for
 * a vessel one km long: the lower half of the belly rests below the liquid.
 */
export function floatClearance(craft: THREE.Group) {
  craft.updateMatrixWorld(true);
  const toShip = craft.matrixWorld.clone().invert();
  const bounds = new THREE.Box3();
  const part = new THREE.Box3();
  craft.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object instanceof THREE.InstancedMesh) {
      object.computeBoundingBox();
      if (object.boundingBox) part.copy(object.boundingBox);
    } else {
      object.geometry.computeBoundingBox();
      if (!object.geometry.boundingBox) return;
      part.copy(object.geometry.boundingBox);
    }
    bounds.union(part.applyMatrix4(toShip.clone().multiply(object.matrixWorld)));
  });
  return Math.min(0.16, Math.max(0.03, -bounds.min.y / VOYAGE_SCALE.spacecraftLength * 0.45));
}
