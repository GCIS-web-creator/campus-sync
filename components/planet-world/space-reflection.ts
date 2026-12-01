import * as THREE from 'three';

type Resources = Array<{ dispose: () => void }>;

// The surroundings that polished hulls mirror: a starry sky with dust clouds,
// a planet's lit limb below and a small, very bright sun.
export function addSpaceBackdrop(room: THREE.Scene, owned: Resources, tint: THREE.ColorRepresentation) {
  const geometry = new THREE.SphereGeometry(40, 64, 48);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTint: { value: new THREE.Color(tint) } },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() { vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      varying vec3 vDirection;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 p) {
        vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 d = normalize(vDirection);
        float cloud = noise(d * 2.6) * 0.6 + noise(d * 6.1 + 4.0) * 0.28 + noise(d * 15.0) * 0.12;
        float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.9, 0.2))) * 3.2, 2.0));
        vec3 color = vec3(0.012, 0.015, 0.026) + uTint * pow(cloud, 3.0) * (0.25 + band * 0.9);
        // A planet underneath, bright along its day-side limb.
        float below = dot(d, normalize(vec3(-0.15, -1.0, 0.1)));
        float ground = smoothstep(0.52, 0.56, below);
        vec3 surface = mix(vec3(0.03, 0.07, 0.14), vec3(0.28, 0.34, 0.42), smoothstep(0.45, 0.75, noise(d * 9.0)));
        color = mix(color, surface * (0.35 + 0.9 * max(dot(d, normalize(vec3(-0.8, -0.3, -0.5))), 0.0)), ground);
        color += vec3(0.35, 0.6, 1.0) * exp(-pow((below - 0.54) * 38.0, 2.0)) * 0.55;
        float sun = max(dot(d, normalize(vec3(-0.6, 0.55, -0.58))), 0.0);
        color += vec3(1.0, 0.93, 0.82) * (pow(sun, 900.0) * 26.0 + pow(sun, 24.0) * 0.4);
        gl_FragColor = vec4(color, 1.0);
      }`,
  });
  room.add(new THREE.Mesh(geometry, material));
  owned.push(geometry, material);
}
