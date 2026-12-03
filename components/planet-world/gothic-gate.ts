import * as THREE from 'three';

// A gothic city gate: cut-stone facade, wrought-iron leaves with gold finials, lit windows and gas lamps.
// Surfaces are procedural (no texture files). Units follow the gate's own drawing (1 unit = `scale` km).

type Resources = Array<{ dispose: () => void }>;
type Uniforms = Record<string, THREE.IUniform>;

const TIME: THREE.IUniform<number> = { value: 0 };

const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
float fbm(vec3 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;

type SurfaceDef = { key: string; uniforms: Uniforms; surface: string; bump?: number; physical?: THREE.MeshPhysicalMaterialParameters };

const glslType = (value: unknown) => (typeof value === 'number' ? 'float' : value instanceof THREE.Vector2 ? 'vec2' : 'vec3');

function surfaceMaterial(def: SurfaceDef, resources: Resources) {
  const material = new THREE.MeshPhysicalMaterial({ roughness: 1, metalness: 0, ...def.physical });
  const declarations = Object.entries(def.uniforms).map(([name, uniform]) => `uniform ${glslType(uniform.value)} ${name};`).join('\n');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, def.uniforms, { uTime: TIME });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos; varying vec3 vObjN; varying vec3 vWPos; varying vec3 vOrigin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position; vObjN = normal;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvOrigin = modelMatrix[3].xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObjPos; varying vec3 vObjN; varying vec3 vWPos; varying vec3 vOrigin;\nuniform float uTime;\n${declarations}\n${NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 sAlbedo = diffuseColor.rgb; float sRough = roughness; float sMetal = metalness;
        float sHeight = 0.0; vec3 sEmissive = vec3(0.0); float sAO = 1.0;
        { ${def.surface} }
        diffuseColor.rgb = sAlbedo * sAO;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.02, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 dpdx = dFdx(-vViewPosition); vec3 dpdy = dFdy(-vViewPosition);
          float dhx = dFdx(sHeight), dhy = dFdy(sHeight);
          vec3 r1 = cross(dpdy, normal); vec3 r2 = cross(normal, dpdx);
          float det = dot(dpdx, r1);
          vec3 grad = sign(det) * (dhx * r1 + dhy * r2);
          normal = normalize(abs(det) * normal - ${(def.bump ?? 1).toFixed(3)} * grad);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += sEmissive;');
  };
  material.customProgramCacheKey = () => def.key;
  resources.push(material);
  return material;
}

function materials(resources: Resources) {
  const stone = surfaceMaterial({
    key: 'gate-stone', bump: 1,
    uniforms: { uColorA: { value: new THREE.Color('#383f56') }, uColorB: { value: new THREE.Color('#6a7390') }, uScale: { value: 1 } },
    surface: /* glsl */ `
      vec3 p = vObjPos * uScale; vec3 an = abs(vObjN);
      vec2 uv = (an.y > max(an.x, an.z)) ? p.xz : ((an.x > an.z) ? p.zy : p.xy);
      vec2 bs = vec2(1.6, 0.8);
      float row = floor(uv.y / bs.y);
      float off = hash21(vec2(row, 3.7)) * bs.x;
      vec2 q = vec2((uv.x + off) / bs.x, uv.y / bs.y);
      vec2 cell = vec2(floor(q.x), row);
      vec2 f = fract(q);
      vec2 dE = min(f, 1.0 - f) * bs;
      float edge = min(dE.x, dE.y);
      float mortar = 1.0 - smoothstep(0.012, 0.035, edge);
      float bevel = smoothstep(0.0, 0.10, edge);
      float rnd = hash21(cell);
      float large = fbm(p * 1.5 + rnd * 7.0);
      float mid = fbm(p * 7.0);
      float fine = fbm(p * 32.0);
      sHeight = (bevel * 0.025 + mid * 0.02 + fine * 0.006 - mortar * 0.02);
      vec3 stoneCol = mix(uColorA, uColorB, clamp(large * 1.3 + (rnd - 0.5) * 0.5, 0.0, 1.0));
      stoneCol *= 0.75 + 0.5 * mid;
      float streak = fbm(vec3(uv.x * 6.0, uv.y * 0.5, 1.7));
      stoneCol *= 1.0 - 0.3 * smoothstep(0.45, 0.8, streak);
      float low = 1.0 - smoothstep(0.0, 4.0, vObjPos.y);
      float moss = smoothstep(0.52, 0.75, fbm(p * 2.5 + 11.0) + low * 0.35) * 0.7;
      sAlbedo = mix(stoneCol, uColorA * 0.55, mortar);
      sAlbedo = mix(sAlbedo, mix(vec3(0.03, 0.07, 0.03), vec3(0.07, 0.12, 0.04), fine), moss);
      sRough = mix(0.62 + 0.3 * mid, 0.97, mortar);
      sAO = (1.0 - mortar * 0.5) * (0.78 + 0.22 * bevel);
    `,
  }, resources);
  const metal = (key: string, color: THREE.Color, rough: number, rust: number, glowing = 0) => surfaceMaterial({
    key, bump: 1,
    uniforms: { uColor: { value: color }, uRough: { value: rough }, uRust: { value: rust }, uGlow: { value: glowing } },
    physical: { metalness: 0.75 },
    surface: /* glsl */ `
      vec3 p = vObjPos;
      float grain = fbm(p * 18.0);
      float fine = vnoise(p * 140.0);
      float scratch = pow(vnoise(vec3(p.x * 260.0, p.y * 6.0, p.z * 260.0)), 5.0);
      float rust = smoothstep(0.58, 0.78, fbm(p * 4.0 + 3.0) + 0.2 * grain) * uRust;
      vec3 rustCol = mix(vec3(0.20, 0.07, 0.03), vec3(0.35, 0.14, 0.05), fine);
      sAlbedo = mix(uColor * (0.8 + 0.4 * grain), rustCol, rust);
      sRough = clamp(uRough + grain * 0.2 + scratch * 0.25, 0.0, 1.0);
      sMetal = mix(0.75, 0.15, rust);
      sHeight = grain * 0.003 + fine * 0.0006 - rust * 0.003;
      sEmissive = uColor * uGlow;
    `,
  }, resources);
  const iron = metal('gate-iron', new THREE.Color(0.2, 0.21, 0.25), 0.35, 0.3);
  const gold = metal('gate-gold', new THREE.Color(1.0, 0.71, 0.29), 0.25, 0, 0.35);
  const window = surfaceMaterial({
    key: 'gate-window', bump: 1,
    uniforms: { uSize: { value: new THREE.Vector2(1.4, 3) }, uCols: { value: 2 }, uRows: { value: 4 }, uBar: { value: 0.035 }, uIntensity: { value: 2.8 }, uOffChance: { value: 0.18 } },
    surface: /* glsl */ `
      vec2 uv = vObjPos.xy / uSize + 0.5;
      vec2 cs = uSize / vec2(uCols, uRows);
      vec2 e = min(fract(uv * vec2(uCols, uRows)), 1.0 - fract(uv * vec2(uCols, uRows))) * cs;
      float bar = 1.0 - smoothstep(uBar, uBar * 1.4, min(e.x, e.y));
      vec2 bd = min(uv, 1.0 - uv) * uSize;
      float border = 1.0 - smoothstep(uBar * 1.5, uBar * 2.0, min(bd.x, bd.y));
      float frame = max(bar, border);
      float seed = hash31(floor(vOrigin * 10.0));
      float on = step(uOffChance, seed);
      float flick = 0.92 + 0.08 * sin(uTime * (3.0 + seed * 6.0) + seed * 40.0);
      float curtain = fbm(vec3(uv * vec2(4.0, 2.0), seed * 10.0));
      vec3 warm = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.78, 0.38), smoothstep(0.0, 1.0, uv.y * 0.7 + curtain * 0.5));
      float edgeFade = 0.6 + 0.4 * smoothstep(0.0, 0.25, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
      sEmissive = mix(vec3(0.012, 0.025, 0.045), warm * uIntensity * flick * edgeFade, on) * (1.0 - frame);
      sAlbedo = vec3(0.025);
      sRough = mix(0.08, 0.45, frame);
      sMetal = frame * 0.9;
    `,
  }, resources);
  const lamp = surfaceMaterial({
    key: 'gate-lamp', uniforms: { uIntensity: { value: 4.5 } },
    surface: /* glsl */ `
      float n = fbm(vObjPos * 6.0 + vec3(0.0, uTime * 0.6, 0.0));
      float flick = 0.9 + 0.1 * sin(uTime * 9.0 + hash31(floor(vOrigin * 10.0)) * 30.0);
      sEmissive = mix(vec3(1.0, 0.35, 0.08), vec3(1.0, 0.8, 0.4), n) * uIntensity * flick;
      sAlbedo = vec3(0.1, 0.07, 0.04);
      sRough = 0.2;
    `,
  }, resources);
  return { stone, iron, gold, window, lamp };
}

/**
 * Builds the gate. Its opening is `opening` km wide in the final scene, so one drawing unit is
 * opening / 7.6 km. The front (the side the street faces) points along +Z.
 */
export function makeGothicGate(options: { openingKm: number; resources: Resources }) {
  const { openingKm, resources } = options;
  const m = materials(resources);
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const root = new THREE.Group();
  const gate = new THREE.Group();
  root.add(gate);
  const scale = openingKm / 7.6;
  root.scale.setScalar(scale);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = gate) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  // Facade with the pointed-free round arch cut out of it.
  const W = 8; const H = 15; const r = 3.8;
  const wall = new THREE.Shape();
  wall.moveTo(-W, 0); wall.lineTo(W, 0); wall.lineTo(W, H); wall.lineTo(-W, H); wall.lineTo(-W, 0);
  const hole = new THREE.Path();
  hole.moveTo(-r, 0); hole.lineTo(-r, 8);
  hole.absarc(0, 8, r, Math.PI, 0, true);
  hole.lineTo(r, 0); hole.lineTo(-r, 0);
  wall.holes.push(hole);
  add(new THREE.ExtrudeGeometry(wall, { depth: 1.2, bevelEnabled: false, curveSegments: 48 }), m.stone, 0, 0, 0);
  add(new THREE.TorusGeometry(4.4, 0.6, 24, 96, Math.PI), m.stone, 0, 8, 0.6);
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(1.2, 8, 1.2), m.stone, side * 4.4, 4, 0.6);
  // Cornice, gold crest and tower spires.
  add(new THREE.BoxGeometry(W * 2 + 1, 0.7, 1.7), m.stone, 0, H, 0.6);
  add(new THREE.TorusGeometry(1.3, 0.1, 16, 64), m.gold, 0, 13.2, 1.25);
  add(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8), m.gold, 0, 13.2, 1.25);
  add(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8).rotateZ(Math.PI / 2), m.gold, 0, 13.2, 1.25);
  for (const side of [-1, 1]) {
    const spire = add(new THREE.ConeGeometry(2.1, 7, 4), m.stone, side * 6.4, H + 3.6, 0.6);
    spire.rotation.y = Math.PI / 4;
    add(new THREE.ConeGeometry(0.22, 1.6, 6), m.gold, side * 6.4, H + 7.9, 0.6);
    for (let level = 0; level < 2; level += 1) {
      const lit = add(new THREE.PlaneGeometry(1.1, 4), m.window, side * 6.4, 5 + level * 5, 1.22);
      lit.material = m.window;
    }
  }

  // Iron leaves: bars up to the line of the arch, gold finials, rails and rings. They hinge at the posts.
  const leaves: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * 3.7, 0, 0.6);
    for (let step = 0; step <= 6; step += 1) {
      const x = -side * step * 0.6;
      const worldX = side * 3.7 + x;
      const top = 8 + Math.sqrt(Math.max(0, 3.7 * 3.7 - worldX * worldX));
      add(new THREE.CylinderGeometry(0.045, 0.045, top, 10), m.iron, x, top / 2, 0, hinge);
      add(new THREE.ConeGeometry(0.09, 0.28, 8), m.gold, x, top + 0.12, 0, hinge);
    }
    for (const y of [1, 4, 7]) add(new THREE.BoxGeometry(3.8, 0.12, 0.12), m.iron, -side * 1.8, y, 0, hinge);
    add(new THREE.TorusGeometry(0.9, 0.07, 16, 48), m.gold, -side * 1.9, 5.2, 0.05, hinge);
    gate.add(hinge);
    leaves.push(hinge);
  }

  // Gas lamps beside the way in.
  const lampLight = new THREE.PointLight('#ffb255', 0, 0, 2);
  for (const side of [-1, 1]) {
    for (const z of [6, 13]) {
      const post = new THREE.Group();
      post.position.set(side * 6.6, 0, z);
      add(new THREE.CylinderGeometry(0.07, 0.11, 4.2, 12), m.iron, 0, 2.1, 0, post);
      add(new THREE.SphereGeometry(0.28, 20, 14), m.lamp, 0, 4.5, 0, post);
      add(new THREE.ConeGeometry(0.3, 0.3, 8), m.gold, 0, 4.85, 0, post);
      gate.add(post);
    }
  }
  // Tall lit windows in the wings of the facade.
  for (const side of [-1, 1]) {
    for (const x of [5.3, 7.2]) {
      add(new THREE.PlaneGeometry(0.9, 3.4), m.window, side * x * 0.97, 11.2, 1.22);
    }
    add(new THREE.PlaneGeometry(1.1, 3.4), m.window, side * 5.6, 4.6, 1.22);
  }
  void lampLight;

  /** 0 = shut, 1 = swung wide open. */
  const setOpen = (amount: number) => {
    const swing = THREE.MathUtils.smoothstep(amount, 0, 1) * Math.PI * 0.46;
    leaves[0].rotation.y = swing;
    leaves[1].rotation.y = -swing;
  };
  setOpen(0);
  return { group: root, scale, setOpen, tick: (seconds: number) => { TIME.value = seconds; } };
}
