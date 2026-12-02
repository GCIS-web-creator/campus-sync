import * as THREE from 'three';
import { disposeObject, loadImperialExplorerGLB, setupLookdev } from '@/components/planet-world/ImperialExplorationVessel';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

type Resource = { dispose: () => void };

/**
 * Use the original verified GLB emitted by prepare-imperial-explorer.mjs.
 * The source pack adds observation sensors, survey domes and propulsion,
 * and intentionally excludes the weapon fittings from the supplied viewer.
 */
export function makeImperialExplorationVessel(renderer: THREE.WebGLRenderer, resources: Resource[]) {
  const holder = new THREE.Group();
  holder.name = 'CampusSync Imperial Exploration Vessel';
  let disposed = false;
  let loaded: (THREE.Group & { userData: { update: (timeSec: number) => void; setThrust: (intensity: number) => void } }) | null = null;
  let thrust = 1;

  // Reuse the source model's gold strip-light look-development environment
  // while keeping it owned by this vessel's resource lifecycle.
  const environmentScene = new THREE.Scene();
  setupLookdev(renderer, environmentScene, undefined, 'gold');
  const reflection = environmentScene.environment;
  if (reflection) resources.push({ dispose: () => reflection.dispose() });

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

  void loadImperialExplorerGLB('/models/imperial-explorer.glb', 100, 'gold')
    .then((model) => {
      if (disposed) {
        disposeObject(model);
        return;
      }

      // The supplied hull is oriented bow +Z after normalization; CampusSync uses -Z.
      model.rotation.y = Math.PI;
      model.scale.setScalar(VOYAGE_SCALE.spacecraftLength / 100);
      model.userData.setThrust(thrust);

      // Preserve the original gold armor shader and give its metal plates the
      // same warm/high-contrast reflection used by the supplied viewer.
      if (reflection) {
        model.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          const materials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of materials) {
            if (!(material instanceof THREE.MeshStandardMaterial)) continue;
            material.envMap = reflection;
            material.envMapIntensity = 1.7;
            material.needsUpdate = true;
          }
        });
      }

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
      console.error('Imperial explorer GLB could not be loaded:', error);
    });

  return holder;
}
