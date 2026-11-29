import * as THREE from 'three';
import type { PlanetCity } from '@/lib/planet-cities';

const WIDTH = 2048;
const HEIGHT = 1024;

function seeded(seed: number) {
  let value = seed >>> 0;
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
}

/** Paints each city inside its own dry radius, in the same projection as the surface map. */
export function makeCityLightsTexture(cities: readonly PlanetCity[]) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (context) {
    context.fillStyle = '#000';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.globalCompositeOperation = 'lighter';
    cities.forEach((city, index) => {
      const random = seeded(index * 7919 + Math.round(city.lat * 100) + 41);
      const stretch = 1 / Math.max(0.35, Math.cos(city.lat * Math.PI / 180));
      const reach = city.radius * HEIGHT / 180;
      const x = (city.lon + 180) / 360 * WIDTH;
      const y = (90 - city.lat) / 180 * HEIGHT;
      for (const offset of [-WIDTH, 0, WIDTH]) {
        context.save();
        context.translate(x + offset, y);
        context.scale(stretch, 1);
        const glow = context.createRadialGradient(0, 0, 0, 0, 0, reach);
        glow.addColorStop(0, city.capital ? 'rgba(255,214,150,0.75)' : 'rgba(255,184,104,0.55)');
        glow.addColorStop(0.4, 'rgba(255,150,70,0.18)');
        glow.addColorStop(1, 'rgba(255,130,50,0)');
        context.fillStyle = glow;
        context.fillRect(-reach, -reach, reach * 2, reach * 2);
        context.restore();
      }
      const dots = Math.round(8 + Math.log10(city.population) ** 2 * 3);
      for (let dot = 0; dot < dots; dot += 1) {
        const angle = random() * Math.PI * 2;
        const distance = random() ** 1.5 * reach * 0.9;
        const dx = Math.cos(angle) * distance * stretch;
        const dy = Math.sin(angle) * distance;
        context.fillStyle = random() < 0.2 ? 'rgba(255,244,222,0.95)' : 'rgba(255,' + Math.floor(168 + random() * 60) + ',96,0.85)';
        for (const offset of [-WIDTH, 0, WIDTH]) context.fillRect(x + dx + offset, y + dy, 1.4 + random(), 1.4 + random());
      }
      context.fillStyle = '#fff2d6';
      context.beginPath();
      context.ellipse(x, y, (city.capital ? 3 : 1.8) * stretch, city.capital ? 3 : 1.8, 0, 0, Math.PI * 2);
      context.fill();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Shows the lights on the night side only. Apply after applyPlanetSurfaceDetail:
 * the lights are sampled with the same coastline warp, so they stay on dry ground.
 */
export function applyCityLights(material: THREE.MeshStandardMaterial, texture: THREE.Texture, sunDirections: readonly THREE.Vector3[], intensity = 1.7) {
  const previousCompile = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  const first = sunDirections[0]?.clone().normalize() ?? new THREE.Vector3(0, 1, 0);
  const second = sunDirections[1]?.clone().normalize() ?? first;
  material.onBeforeCompile = (shader, renderer) => {
    previousCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, {
      uCityMap: { value: texture },
      uCityGlow: { value: intensity },
      uCitySunA: { value: first },
      uCitySunB: { value: second },
      // A rogue planet has no sun, so its whole surface is night.
      uCityStarless: { value: sunDirections.length ? 0 : 1 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCityNormal;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCityNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCityMap; uniform float uCityGlow, uCityStarless; uniform vec3 uCitySunA, uCitySunB; varying vec3 vCityNormal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef USE_MAP
        {
          vec3 n = normalize(vCityNormal);
          float facing = max(dot(n, uCitySunA), dot(n, uCitySunB));
          float night = max(1.0 - smoothstep(-0.08, 0.12, facing), uCityStarless);
          totalEmissiveRadiance += texture2D(uCityMap, vMapUv + detailWarp).rgb * night * uCityGlow;
        }
        #endif`);
  };
  material.customProgramCacheKey = () => previousKey + '-city-lights';
}

/** Direction from the planet centre to a latitude and longitude of its surface map (SphereGeometry UVs). */
export function surfaceDirection(lat: number, lon: number, target = new THREE.Vector3()) {
  const phi = (lon + 180) * Math.PI / 180;
  const theta = (90 - lat) * Math.PI / 180;
  return target.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}

export function surfaceLatLon(direction: THREE.Vector3) {
  const unit = direction.clone().normalize();
  const phi = Math.atan2(unit.z, -unit.x);
  const turn = ((phi / (Math.PI * 2)) % 1 + 1) % 1;
  return { lat: Math.asin(THREE.MathUtils.clamp(unit.y, -1, 1)) * 180 / Math.PI, lon: turn * 360 - 180 };
}
