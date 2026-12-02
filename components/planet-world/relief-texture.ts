import * as THREE from 'three';
import { RELIEF_HEIGHT, RELIEF_WIDTH, createRelief, fillRelief, setActiveRelief } from '@/lib/planet-relief';

/**
 * The planet's land relief as a texture for the terrain shader, filled in once the
 * surface map has loaded. The same numbers drive collision in the flight model.
 */
export function makeReliefSource() {
  const relief = createRelief();
  const half = new Uint16Array(RELIEF_WIDTH * RELIEF_HEIGHT);
  const texture = new THREE.DataTexture(half, RELIEF_WIDTH, RELIEF_HEIGHT, THREE.RedFormat, THREE.HalfFloatType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  const fill = (rgba: ArrayLike<number>, width: number, height: number) => {
    fillRelief(relief, rgba, width, height);
    for (let index = 0; index < half.length; index += 1) half[index] = THREE.DataUtils.toHalfFloat(relief.data[index]);
    texture.needsUpdate = true;
    setActiveRelief(relief);
  };
  return { relief, texture, fill, dispose: () => { texture.dispose(); setActiveRelief(null); } };
}
