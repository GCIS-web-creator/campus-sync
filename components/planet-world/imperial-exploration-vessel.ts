import * as THREE from 'three';
import { disposeObject, loadImperialExplorerGLB } from '@/components/planet-world/ImperialExplorationVessel';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

type Resource = { dispose: () => void };

function createGoldEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.MeshBasicMaterial({ color: 0x8a6a3a, side: THREE.BackSide }),
  ));
  const strip = (width: number, height: number, color: number, intensity: number, position: [number, number, number]) => {
    const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false });
    material.color.multiplyScalar(intensity);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  strip(40, 8, 0xffe9b8, 6, [0, 40, 10]);
  strip(8, 34, 0xffe2a8, 6, [-40, 5, 10]);
  strip(8, 34, 0xffe9b8, 5, [40, 5, -15]);
  strip(30, 6, 0xff9a40, 6, [0, -10, -40]);
  strip(26, 6, 0xffd080, 5, [30, 25, 30]);
  strip(10, 10, 0xfff0d0, 7, [-25, 30, -30]);
  strip(6, 24, 0xffb060, 5, [20, -5, 40]);
  strip(24, 4, 0xffd890, 5, [-20, -25, 25]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(env, 0.01);
  pmrem.dispose();
  env.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  });
  return target;
}

export function makeImperialExplorationVessel(renderer: THREE.WebGLRenderer, resources: Resource[]) {
  const holder = new THREE.Group();
  holder.name = 'CampusSync Imperial Exploration Vessel';
  let disposed = false;
  let loaded: (THREE.Group & { userData: { update: (timeSec: number) => void; setThrust: (intensity: number) => void } }) | null = null;
  let thrust = 1;
  const reflection = createGoldEnvironmentMap(renderer);
  resources.push(reflection);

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
      // The source gold shader is fully metallic; give it the high-contrast
      // strip-light environment used by its original viewer, even in the
      // planet/flight scenes whose world environment is intentionally dark.
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (!(material instanceof THREE.MeshStandardMaterial)) continue;
          material.envMap = reflection.texture;
          material.envMapIntensity = 1.7;
          material.needsUpdate = true;
        }
      });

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
