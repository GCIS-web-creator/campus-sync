import * as THREE from 'three';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

type Resources = Array<{ dispose: () => void }>;

/**
 * Landing struts under a finished vessel. Returns the height of the ship's centre
 * above the ground when it stands on them, in km, for a vessel one km long.
 */
export function addLandingGear(craft: THREE.Group, resources: Resources) {
  const unit = VOYAGE_SCALE.spacecraftLength;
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
  const clearance = Math.min(0.3, Math.max(0.06, -bounds.min.y / unit + 0.04));

  const gear = new THREE.Group();
  gear.scale.setScalar(unit);
  const metal = new THREE.MeshStandardMaterial({ color: '#8a93a3', metalness: 0.9, roughness: 0.35, emissive: '#141820' });
  const pad = new THREE.MeshStandardMaterial({ color: '#1a1d24', metalness: 0.6, roughness: 0.6 });
  const strut = new THREE.CylinderGeometry(0.0055, 0.0075, clearance, 10);
  const foot = new THREE.BoxGeometry(0.034, 0.012, 0.055);
  resources.push(metal, pad, strut, foot);
  for (const [x, z] of [[0, -0.28], [-0.07, 0.2], [0.07, 0.2]]) {
    const leg = new THREE.Mesh(strut, metal);
    leg.position.set(x, -clearance / 2, z);
    const shoe = new THREE.Mesh(foot, pad);
    shoe.position.set(x, -clearance + 0.006, z);
    gear.add(leg, shoe);
  }
  gear.visible = false;
  craft.add(gear);
  return { gear, clearance };
}
