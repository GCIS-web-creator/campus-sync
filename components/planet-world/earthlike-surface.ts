import * as THREE from 'three';

const smooth = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/**
 * Loads a planet map and deepens its seas toward a clear blue, with lighter shallows,
 * so that white cloud and green or brown land stand out from them as on Earth.
 * Used by both the orbit view and the surface view so the two agree.
 */
export function loadEarthlikeTexture(url: string, onFail?: () => void, onPixels?: (rgba: Uint8ClampedArray, width: number, height: number) => void) {
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) { texture.image = image; texture.needsUpdate = true; return; }
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = data.data;
    onPixels?.(pixels.slice(), canvas.width, canvas.height);
    for (let index = 0; index < pixels.length; index += 4) {
      const r = pixels[index] / 255;
      const g = pixels[index + 1] / 255;
      const b = pixels[index + 2] / 255;
      const sea = smooth(-0.02, 0.04, b - g) * (1 - smooth(0.3, 0.5, r));
      const light = (r + g + b) / 3;
      // Deep water is a saturated navy; the lighter parts of the map become shallows.
      const shallow = smooth(0.2, 0.5, light);
      const seaR = 0.02 + shallow * 0.12;
      const seaG = 0.17 + shallow * 0.4;
      const seaB = 0.5 + shallow * 0.3;
      // Land keeps its own colour with a little more life.
      const mean = (r + g + b) / 3;
      const landR = Math.min(1, mean + (r - mean) * 1.2);
      const landG = Math.min(1, mean + (g - mean) * 1.25);
      const landB = Math.min(1, mean + (b - mean) * 1.1);
      pixels[index] = Math.round((landR + (seaR - landR) * sea) * 255);
      pixels[index + 1] = Math.round((landG + (seaG - landG) * sea) * 255);
      pixels[index + 2] = Math.round((landB + (seaB - landB) * sea) * 255);
    }
    context.putImageData(data, 0, 0);
    texture.image = canvas;
    texture.needsUpdate = true;
  };
  image.onerror = () => onFail?.();
  image.src = url;
  return texture;
}
