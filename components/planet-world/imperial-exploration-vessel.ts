import * as THREE from 'three';
import { disposeObject, loadImperialExplorerGLB } from '@/components/planet-world/ImperialExplorationVessel';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

type Resource = { dispose: () => void };

export function makeImperialExplorationVessel(_renderer: THREE.WebGLRenderer, resources: Resource[]) {
  const holder = new THREE.Group();
  holder.name = 'CampusSync Imperial Exploration Vessel';
  let disposed = false;
  let loaded: (THREE.Group & { userData: { update: (timeSec: number) => void; setThrust: (intensity: number) => void } }) | null = null;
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

  void loadImperialExplorerGLB('/models/imperial-explorer.glb.gz.b64', 100, 'gold')
    .then((model) => {
      if (disposed) {
        disposeObject(model);
        return;
      }

      // The supplied hull's bow points along +Z; CampusSync vessels use -Z.
      model.rotation.y = Math.PI;
      model.scale.setScalar(VOYAGE_SCALE.spacecraftLength / 100);
      model.userData.setThrust(thrust);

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
      console.error('Imperial exploration vessel GLB could not be loaded:', error);
    });

  return holder;
}
