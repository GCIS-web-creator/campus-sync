import * as THREE from 'three';
import { OCCLUSION_GLSL } from '@/components/planet-world/hull-occlusion';

// Procedural armour for any metal hull: plate seams, rivets, tone that differs
// from plate to plate, scratches, soot streaks and rows of tiny lit windows.
// Everything is laid out in ship lengths, so it stays put at every scene scale.

export type HullSurfaceUniforms = {
  uWindow: { value: THREE.Color };
  uOcclusion: { value: THREE.Texture | null };
};

const DECLARE = /* glsl */ `
  uniform vec3 uWindow;
  varying vec3 vHull;
  float hullHeight;
  float hullRough;
  float hullGlow;
  float hHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float hNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hHash(i), hHash(i + vec2(1, 0)), f.x), mix(hHash(i + vec2(0, 1)), hHash(i + vec2(1, 1)), f.x), f.y);
  }
  // Distance to the nearest seam of a staggered plate grid, plus the plate's id.
  vec3 hPlates(vec2 p, vec2 size) {
    float row = floor(p.y / size.y);
    float shifted = p.x / size.x + hHash(vec2(row, 3.7)) * 7.0;
    vec2 cell = vec2(floor(shifted), row);
    vec2 local = vec2(fract(shifted), fract(p.y / size.y));
    // Some plates are split into two smaller ones.
    float split = step(0.58, hHash(cell + 11.3));
    float halves = mix(1.0, 2.0, split);
    float part = floor(local.x * halves);
    local.x = fract(local.x * halves);
    vec2 edge = min(local, 1.0 - local) * vec2(size.x / halves, size.y);
    return vec3(min(edge.x, edge.y), hHash(cell + part * 5.1), hHash(cell * 1.7 + part + 2.0));
  }
`;

const SURFACE = /* glsl */ `
  {
    vec3 flatNormal = abs(normalize(cross(dFdx(vHull), dFdy(vHull))));
    // u always runs along the keel where it can, so plates follow the ship.
    vec2 p = flatNormal.x > flatNormal.y && flatNormal.x > flatNormal.z ? vHull.zy
      : flatNormal.y > flatNormal.z ? vHull.zx + 0.37 : vHull.xy + 0.71;
    float pixel = max(length(fwidth(vHull)), 1e-6);
    vec3 big = hPlates(p, vec2(0.052, 0.019));
    vec3 small = hPlates(p + 0.013, vec2(0.0135, 0.0062));
    // Fine detail fades out before it would shimmer.
    float nearBig = 1.0 - smoothstep(0.0016, 0.006, pixel);
    float nearSmall = 1.0 - smoothstep(0.0006, 0.002, pixel);
    float seam = (1.0 - smoothstep(0.00022, 0.00022 + pixel, big.x)) * nearBig;
    float minor = (1.0 - smoothstep(0.00008, 0.00008 + pixel, small.x)) * step(0.62, big.z) * nearSmall;
    vec2 stud = fract(p / 0.0042) - 0.5;
    float rivet = (1.0 - smoothstep(0.1, 0.1 + pixel / 0.0042, length(stud))) * (1.0 - smoothstep(0.0009, 0.0016, big.x)) * step(0.0004, big.x) * nearSmall;
    float blotch = hNoise(p * 46.0) * 0.65 + hNoise(p * 170.0) * 0.35;
    float streak = pow(hNoise(vec2(p.x * 22.0, p.y * 420.0)), 3.0) * smoothstep(0.3, 0.8, hNoise(p * 31.0 + 9.0));
    float scratch = smoothstep(0.86, 0.97, hNoise(vec2(p.x * 90.0 + p.y * 40.0, p.y * 900.0 - p.x * 130.0))) * nearSmall;
    float grime = clamp((1.0 - smoothstep(0.0, 0.0032, big.x)) * blotch * 1.1 + streak * 0.8, 0.0, 1.0);

    float tone = 0.8 + 0.34 * big.y + (small.y - 0.5) * 0.1 * nearSmall;
    diffuseColor.rgb *= tone * (1.0 - 0.42 * grime) * (1.0 - 0.72 * seam) * (1.0 - 0.4 * minor);
    diffuseColor.rgb *= 1.0 + rivet * 0.35 + scratch * 0.5;
    hullRough = (big.z - 0.5) * 0.26 + grime * 0.34 + blotch * 0.1 - 0.05 - scratch * 0.14 + seam * 0.3;
    // Heights in ship lengths: sunk seams, slightly proud plates and rivet heads.
    hullHeight = (-0.0007 * seam - 0.00028 * minor + (big.y - 0.5) * 0.00045 * nearBig + rivet * 0.00028 + (blotch - 0.5) * 0.00006 * nearSmall);

    // Windows: short rows on upright faces, only on a few plates.
    vec2 pane = p / vec2(0.0034, 0.0027);
    vec2 inside = abs(fract(pane) - 0.5);
    float lit = step(0.935, hHash(floor(p / vec2(0.027, 0.0081)))) * step(0.35, hHash(floor(pane)));
    float shape = (1.0 - smoothstep(0.22, 0.3, inside.x)) * (1.0 - smoothstep(0.12, 0.2, inside.y));
    hullGlow = lit * shape * step(flatNormal.y, 0.75) * (1.0 - smoothstep(0.0011, 0.0026, pixel)) * step(0.0008, big.x);
  }
`;

// Bumps the shading normal from the height field, independent of scene scale.
const BUMP = /* glsl */ `
  {
    vec3 surfaceAt = -vViewPosition;
    vec3 sigmaX = dFdx(surfaceAt);
    vec3 sigmaY = dFdy(surfaceAt);
    float unitsPerLength = length(fwidth(surfaceAt)) / max(length(fwidth(vHull)), 1e-9);
    vec2 slope = vec2(dFdx(hullHeight), dFdy(hullHeight)) * unitsPerLength;
    vec3 r1 = cross(sigmaY, normal);
    vec3 r2 = cross(normal, sigmaX);
    float det = dot(sigmaX, r1);
    vec3 gradient = sign(det) * (slope.x * r1 + slope.y * r2);
    if (abs(det) > 0.0) normal = normalize(abs(det) * normal - gradient);
  }
`;

const OCCLUDE = /* glsl */ `
  {
    // Gaps, recesses and the feet of fittings receive less light.
    vec3 outward = normalize(cross(dFdx(vHull), dFdy(vHull)));
    float open = smoothstep(0.04, 0.82, hullOpen(vHull, outward));
    outgoingLight *= mix(0.16, 1.0, open);
    outgoingLight += uWindow * hullGlow;
  }
`;

/** `instanceFrame` places this material's instanced meshes in ship lengths. */
export function applyHullSurface(material: THREE.MeshStandardMaterial, uniforms: HullSurfaceUniforms, instanceFrame: THREE.Matrix4) {
  const earlier = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    earlier.call(material, shader, renderer);
    shader.uniforms.uWindow = uniforms.uWindow;
    shader.uniforms.uOcclusion = uniforms.uOcclusion;
    shader.uniforms.uInstanceFrame = { value: instanceFrame };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aHull;\nuniform mat4 uInstanceFrame;\nvarying vec3 vHull;')
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  vHull = (uInstanceFrame * instanceMatrix * vec4(position, 1.0)).xyz;',
        '#else',
        '  vHull = aHull;',
        '#endif',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + DECLARE + OCCLUSION_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + SURFACE)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + hullRough, 0.06, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP)
      .replace('#include <opaque_fragment>', OCCLUDE + '\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => key + '|campus-sync-hull-surface';
}
