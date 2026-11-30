import * as THREE from 'three';

// Shaders of the warp sequence: gate rings, the folded-space corridor and hyperspace.

type Resources = Array<{ dispose: () => void }>;

const NOISE = /* glsl */ `
  float wHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float wNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float wFbm(vec3 p) {
    float sum = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) { sum += amplitude * wNoise(p); p = p * 2.13 + 5.2; amplitude *= 0.52; }
    return sum;
  }
`;

const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export type WarpEffect = {
  mesh: THREE.Mesh;
  uniforms: { uTime: { value: number }; uPower: { value: number } };
};

const FACING_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vFacing;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
    gl_Position = projectionMatrix * view;
  }
`;

function effect(geometry: THREE.BufferGeometry, fragmentShader: string, resources: Resources, extra: THREE.ShaderMaterialParameters = {}): WarpEffect {
  const uniforms = { uTime: { value: 0 }, uPower: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: UV_VERTEX,
    fragmentShader: 'uniform float uTime;\nuniform float uPower;\nvarying vec2 vUv;\n' + NOISE + fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    ...extra,
  });
  resources.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** A burning hoop of distorted space around the hull. Lies in the XY plane. */
export function makeGateRing(radius: number, color: THREE.Color, resources: Resources) {
  const ring = effect(new THREE.PlaneGeometry(radius * 2.7, radius * 2.7), /* glsl */ `
    uniform vec3 uColor;
    void main() {
      vec2 p = (vUv - 0.5) * 2.7;
      float r = length(p);
      float angle = atan(p.y, p.x);
      vec3 around = vec3(cos(angle), sin(angle), 0.0);
      float turbulence = wFbm(around * 3.4 + vec3(0.0, 0.0, uTime * 1.3));
      float edge = r - 1.0 - (turbulence - 0.5) * 0.09;
      float core = exp(-edge * edge * 2600.0);
      float inner = exp(-pow(r - 0.86, 2.0) * 5200.0) * 0.55;
      float halo = exp(-abs(edge) * 11.0);
      float tongues = pow(wFbm(vec3(around.xy * 7.0, r * 5.0 - uTime * 2.4)), 4.0) * exp(-abs(edge) * 5.0) * 5.0;
      float film = smoothstep(1.0, 0.2, r) * wFbm(vec3(p * 3.0, uTime * 0.9)) * 0.12;
      vec3 hot = vec3(1.0, 0.86, 0.66);
      vec3 color = uColor * (halo * 0.85 + tongues + inner + film) + mix(uColor, hot, 0.7) * core * 1.5;
      gl_FragColor = vec4(color * uPower * smoothstep(1.34, 1.08, r), 1.0);
      #include <colorspace_fragment>
    }`, resources);
  (ring.mesh.material as THREE.ShaderMaterial).uniforms.uColor = { value: color };
  return ring;
}

/**
 * The folded corridor between the ship and the exit: a bell of plasma filaments.
 * Built along +X from the ship's end at the origin to the mouth at the exit.
 */
export function makeFoldCorridor(length: number, near: number, mouth: number, resources: Resources) {
  const geometry = new THREE.CylinderGeometry(1, 1, length, 96, 64, true);
  geometry.rotateZ(-Math.PI / 2);
  geometry.translate(length / 2, 0, 0);
  const vertices = geometry.attributes.position;
  for (let index = 0; index < vertices.count; index += 1) {
    const along = vertices.getX(index) / length;
    const swell = near + (mouth - near) * Math.pow(Math.min(1, along / 0.86), 0.65);
    const closing = Math.max(0, (along - 0.86) / 0.14);
    const radius = swell * (1 - 0.45 * closing * closing);
    vertices.setXYZ(index, vertices.getX(index), vertices.getY(index) * radius, vertices.getZ(index) * radius);
  }
  geometry.computeVertexNormals();
  return effect(geometry, /* glsl */ `
    varying float vFacing;
    void main() {
      float angle = vUv.x * 6.28318;
      float along = vUv.y;
      vec3 p = vec3(cos(angle) * 2.2, sin(angle) * 2.2, along * 4.0 - uTime * 3.2);
      float bend = wFbm(p * 1.4);
      float threads = pow(1.0 - abs(wFbm(p * 1.9 + bend * 1.6) * 2.0 - 1.0), 9.0);
      float sheets = pow(wFbm(p * 0.9 - bend), 3.0);
      float front = smoothstep(0.0, 0.16, uPower * 1.2 - (1.0 - along));
      float ends = smoothstep(0.0, 0.22, along) * (1.0 - smoothstep(0.97, 1.0, along));
      float rim = exp(-pow((along - 0.9) * 22.0, 2.0)) * (0.35 + 1.4 * pow(bend, 2.0));
      vec3 red = vec3(1.0, 0.04, 0.06);
      vec3 gold = vec3(1.0, 0.62, 0.28);
      vec3 color = red * (sheets * 0.32 + threads * 0.85) + gold * (threads * pow(along, 3.0) * 0.8 + rim * 0.75);
      gl_FragColor = vec4(color * ends * front * smoothstep(0.0, 0.55, vFacing), 1.0);
      #include <colorspace_fragment>
    }`, resources, { vertexShader: FACING_VERTEX });
}

/** The blinding mouth of the corridor. */
export function makeExitLight(size: number, resources: Resources) {
  return effect(new THREE.PlaneGeometry(size, size), /* glsl */ `
    void main() {
      vec2 p = (vUv - 0.5) * 2.0;
      float r = length(p);
      float angle = atan(p.y, p.x);
      float rays = pow(wNoise(vec3(cos(angle) * 9.0, sin(angle) * 9.0, uTime * 1.7)), 3.0);
      float core = exp(-r * r * 70.0) * 2.0;
      float glow = exp(-r * 4.6) * (0.7 + rays);
      float streak = exp(-p.y * p.y * 900.0) * exp(-abs(p.x) * 2.2);
      vec3 color = vec3(1.0, 0.9, 0.78) * core + vec3(1.0, 0.3, 0.18) * (glow + streak);
      gl_FragColor = vec4(color * uPower * smoothstep(1.0, 0.7, r), 1.0);
      #include <colorspace_fragment>
    }`, resources);
}

/**
 * Hyperspace. Eight axes (x1..x8) turn against each other; their projections bend
 * the walls of an endless tunnel of luminous matter. Drawn behind everything.
 */
export function makeHyperspace(resources: Resources) {
  const uniforms = {
    uTime: { value: 0 },
    uPower: { value: 0 },
    uAspect: { value: 1 },
    uCentre: { value: new THREE.Vector2() },
    uAxes: { value: Array.from({ length: 8 }, () => 0) },
  };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uPower;
      uniform float uAspect;
      uniform vec2 uCentre;
      uniform float uAxes[8];
      varying vec2 vUv;
      ${NOISE}
      vec3 layer(vec2 p, float k, vec3 tintA, vec3 tintB) {
        float r = length(p) + 1e-4;
        float angle = atan(p.y, p.x) + uAxes[int(k)] * 0.35 + 0.22 / (r + 0.25);
        float depth = (0.9 + k * 0.23) / (r + 0.06) + uTime * (2.4 + k * 0.8);
        // Angle is taken on a circle so the wall has no seam.
        vec3 q = vec3(cos(angle) * (2.1 + k * 0.7), sin(angle) * (2.1 + k * 0.7), depth);
        q += vec3(uAxes[int(k) + 3], uAxes[int(k) + 4], uAxes[int(k) + 5]) * 0.45;
        float bend = wFbm(q * 0.9);
        float body = wFbm(q * vec3(1.1, 1.1, 0.8) + bend * 2.6);
        float cloud = pow(smoothstep(0.46, 0.82, body), 2.0) * 1.5;
        float filament = pow(1.0 - abs(wFbm(q * 2.1 - bend * 1.8) * 2.0 - 1.0), 14.0) * smoothstep(0.4, 0.7, body) * 1.4;
        float spark = pow(wNoise(vec3(q.xy * 9.0, depth * 2.2 + bend * 2.0)), 16.0) * 11.0 * smoothstep(0.35, 0.65, body);
        vec3 tint = mix(tintA, tintB, smoothstep(0.38, 0.62, wNoise(q * 0.7 + k * 4.0)));
        return (tint * (cloud + spark) + mix(tint, vec3(1.0), 0.65) * filament) * smoothstep(0.04, 0.55, r);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        p.x *= uAspect;
        p -= uCentre;
        float r = length(p);
        vec3 color = vec3(0.002, 0.002, 0.008);
        color += layer(p, 0.0, vec3(0.1, 0.18, 0.85), vec3(0.6, 0.55, 1.0)) * 0.75;
        color += layer(p * 1.35, 1.0, vec3(0.42, 0.05, 0.7), vec3(0.05, 0.62, 0.22)) * 0.6;
        color += layer(p * 0.72, 2.0, vec3(0.85, 0.4, 0.04), vec3(0.08, 0.45, 0.8)) * 0.5;
        color += vec3(0.6, 0.68, 1.0) * exp(-r * r * 22.0) * 0.55;
        gl_FragColor = vec4(color * uPower * 0.82, 1.0);
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  resources.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}
