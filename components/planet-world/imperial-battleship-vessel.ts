import * as THREE from 'three';
import { loadImperialBattleshipGLB, disposeObject, type ShipGLB } from '@/components/planet-world/ImperialBattleshipGLB';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

type Resource = { dispose: () => void };

/**
 * Adds the imported Imperial Battleship without making the flight/warp scenes
 * wait for network loading. A lightweight holder is returned synchronously;
 * the GLB is attached as soon as it arrives.
 *
 * The authoring builder points the bow along +Z. CampusSync vessels use -Z,
 * so the loaded model is turned around once, then fitted to the shared 1 km scale.
 */
export function makeImperialBattleship(resources: Resource[]) {
  const holder = new THREE.Group();
  holder.name = 'CampusSync Imperial Battleship';
  let disposed = false;
  let loaded: ShipGLB | null = null;
  let thrust = 1;

  holder.userData.setThrust = (intensity: number) => {
    thrust = THREE.MathUtils.clamp(intensity, 0, 1);
    loaded?.userData.setThrust(thrust);
  };

  holder.userData.update = (seconds: number) => {
    loaded?.userData.update(seconds);
  };

  resources.push({
    dispose: () => {
      disposed = true;
      if (loaded) {
        holder.remove(loaded);
        disposeObject(loaded);
        loaded = null;
      }
    },
  });

  void loadImperialBattleshipGLB('/models/imperial-battleship.glb', 100, 'gold')
    .then((model) => {
      if (disposed) {
        disposeObject(model);
        return;
      }

      model.rotation.y = Math.PI;
      model.scale.setScalar(VOYAGE_SCALE.spacecraftLength / 100);
      model.userData.setThrust(thrust);

      // Keep the liquid-metal reflection and engine flame animations alive in
      // the existing voyage/free-flight/warp render loops.
      let updateAttached = false;
      model.traverse((object) => {
        if (!updateAttached && object instanceof THREE.Mesh) {
          object.onBeforeRender = () => model.userData.update(performance.now() / 1_000);
          updateAttached = true;
        }
      });

      loaded = model;
      holder.add(model);
    })
    .catch((error: unknown) => {
      console.error('Imperial Battleship GLB could not be loaded:', error);
    });

  return holder;
}
