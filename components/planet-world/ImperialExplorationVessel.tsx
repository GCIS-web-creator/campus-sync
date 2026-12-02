/**
 * CampusSync integration of the supplied ImperialBattleshipGLB model.
 * The GLB hull, gold armor shader and explorer fittings are retained.
 * This CampusSync variant is a peaceful survey craft with no armament.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ */
/* Palette (参考画像からサンプリング: 明部 #92afc0 / 中間 #677988 / 影 #3a4452) */
/* ------------------------------------------------------------------ */
export type ShipTheme = "gold" | "silver";
export interface ThemeDef {
  mode: 0 | 1; // 0 = 塗装装甲 / 1 = 黒い下地 + 金属プレート
  paint: number; shade: number; panel: number; gunmetal: number; glow: number; glowCyan: number;
  chrome: number; nose: number; flame: number; darkMetal: number;
  bg: number; envBase: number; envIntensity: number; exposure: number;
  keyColor: number; rimColor: number; bloom: number; bloomThreshold: number;
}
export const SHIP_THEMES: Record<ShipTheme, ThemeDef> = {
  silver: {
    mode: 0,
    paint: 0x86a3b4, // 淡い青灰色の装甲(明部)
    shade: 0x566676, panel: 0x1a1f2e, gunmetal: 0x56657a,
    glow: 0xb7a6ff, glowCyan: 0xb4ecff, chrome: 0xeef5f9, nose: 0xc2503c, flame: 0x8a7dff, darkMetal: 0.45,
    bg: 0x04060e, envBase: 0x5b6b82, envIntensity: 1.0, exposure: 0.9,
    keyColor: 0xffffff, rimColor: 0x8a7dff, bloom: 0.35, bloomThreshold: 1.5,
  },
  gold: {
    mode: 1,
    paint: 0xffc84e, // 金のプレート
    shade: 0xa8761e, // 腹側の暗い金
    panel: 0x0b0a0d, // 黒い下地
    gunmetal: 0x1a161a, glow: 0xffa83a, glowCyan: 0xffe0a0, chrome: 0xffd98a, nose: 0xd2552a, flame: 0xff9a2e, darkMetal: 0.85,
    bg: 0x040302, envBase: 0x8a6a3a, envIntensity: 1.7, exposure: 1.0,
    keyColor: 0xfff0d0, rimColor: 0xff9a40, bloom: 0.45, bloomThreshold: 2.6,
  },
};
/** 旧名互換 */
export const SHIP_COLORS = SHIP_THEMES.silver;

/* ------------------------------------------------------------------ */
/* GLSL                                                                 */
/* ------------------------------------------------------------------ */
const NOISE_GLSL = /* glsl */ `
float sHash(vec3 p){ p = fract(p*0.3183099 + vec3(0.1,0.2,0.3)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float sHash2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float sNoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(
    mix(mix(sHash(i+vec3(0,0,0)), sHash(i+vec3(1,0,0)), f.x), mix(sHash(i+vec3(0,1,0)), sHash(i+vec3(1,1,0)), f.x), f.y),
    mix(mix(sHash(i+vec3(0,0,1)), sHash(i+vec3(1,0,1)), f.x), mix(sHash(i+vec3(0,1,1)), sHash(i+vec3(1,1,1)), f.x), f.y),
    f.z);
}
`;

/** 装甲マテリアル。silver=淡い青灰色マット塗装 / gold=黒い下地に浮かぶ金の鏡面プレート+発光ライン */
export function createArmorMaterial(theme: ShipTheme = "gold"): THREE.MeshPhysicalMaterial {
  const T = SHIP_THEMES[theme];
  const gold = T.mode === 1;
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: gold ? 1.0 : 0.12,
    roughness: gold ? 0.2 : 0.55,
    clearcoat: gold ? 0.0 : 0.25,
    clearcoatRoughness: gold ? 0.08 : 0.35,
    flatShading: true,
    envMapIntensity: gold ? 1.3 : 1.0,
  });
  const col = (hex: number) => new THREE.Color(hex);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPaint = { value: col(T.paint) };
    shader.uniforms.uShade = { value: col(T.shade) };
    shader.uniforms.uPanel = { value: col(T.panel) };
    shader.uniforms.uGlow = { value: col(T.glow) };
    shader.uniforms.uCyan = { value: col(T.glowCyan) };
    shader.uniforms.uMode = { value: T.mode };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vSP;\nvarying vec3 vSN;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSP = position;\nvSN = normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uPaint; uniform vec3 uShade; uniform vec3 uPanel; uniform vec3 uGlow; uniform vec3 uCyan; uniform float uMode;
varying vec3 vSP;
varying vec3 vSN;
${NOISE_GLSL}`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
vec3 shipEmis = vec3(0.0);
float shipRough = 0.55;
float shipMetal = 0.12;
{
  vec3 p = vSP;
  vec3 n = normalize(vSN);
  vec3 an = abs(n);
  vec2 pu; float axis;
  if (an.y >= an.x && an.y >= an.z) { pu = p.xz; axis = 1.0; }
  else if (an.x >= an.z)            { pu = p.yz; axis = 0.0; }
  else                              { pu = p.xy; axis = 2.0; }
  vec2 w = vec2(sNoise(p*0.12), sNoise(p*0.12 + vec3(7.3,1.7,4.1)));
  pu += (w - 0.5) * 1.6;
  float cs = 6.5;
  vec2 g = pu / cs;
  vec2 ci = floor(g);
  vec2 f = fract(g);
  float h = sHash2(ci + axis*41.0 + ((n.x+n.y+n.z) > 0.0 ? 7.0 : 0.0));
  float d = min(min(f.x, 1.0-f.x), min(f.y, 1.0-f.y)) * cs;
  float aa = fwidth(d);
  float line = 1.0 - smoothstep(0.03, 0.06 + 1.2*aa, d);
  float inner = step(0.12, f.x) * step(f.x, 0.88) * step(0.12, f.y) * step(f.y, 0.88);
  float dotL = step(0.30, h) * (1.0 - step(0.38, h)) * (1.0 - smoothstep(0.045, 0.07, length(f - vec2(0.88, 0.12))));
  float strip = step(0.50, h) * (1.0 - step(0.53, h)) * inner * step(0.44, f.y) * step(f.y, 0.56);

  if (uMode > 0.5) {
    // ---- 金: 黒い下地 + 浮いた金属プレート ----
    float inset = smoothstep(0.0, 0.10, min(min(f.x, 1.0-f.x), min(f.y, 1.0-f.y)));
    float plate = smoothstep(0.26, 0.30, h) * inset;
    vec3 goldc = mix(uShade, uPaint, smoothstep(-0.6, 0.4, n.y));
    goldc *= 0.62 + 0.80*h;
    goldc = mix(goldc, uPaint*1.35, step(0.88, h)*0.7);
    goldc *= 0.92 + 0.16*sNoise(p*0.25);       // 金の微妙なムラ
    goldc = mix(goldc, uShade*0.4, line*0.5);
    // 黒い下地側の発光シーム(h 0.10-0.14) / 金プレート上の六角風リング(h 0.60-0.66)
    float seam = step(0.10, h) * (1.0 - step(0.14, h)) * inner * step(0.40, f.y) * step(f.y, 0.60);
    float ring = step(0.60, h) * (1.0 - step(0.66, h)) * smoothstep(0.30, 0.36, d) * (1.0 - smoothstep(0.52, 0.58, d)) * plate;
    diffuseColor.rgb = mix(uPanel, goldc, plate);
    shipMetal = mix(0.7, 1.0, plate);
    shipRough = mix(0.40, 0.09 + 0.10*h, plate);
    shipEmis = uGlow * (ring*2.8 + seam*2.4 + strip*2.0) + uCyan * dotL * 3.0;
  } else {
    // ---- 銀: 淡い青灰色のマット塗装 ----
    vec3 base = mix(uShade, uPaint, smoothstep(-0.7, 0.35, n.y));
    base *= 0.90 + 0.20*h;
    base *= 0.92 + 0.16*sNoise(p*0.05);
    vec3 c = base;
    float vent = step(0.945, h);
    c = mix(c, uPanel, vent * inner * 0.9);
    vec2 sub = fract(f*5.0) - 0.5;
    float holes = step(0.87, h) * (1.0 - step(0.945, h)) * inner * (1.0 - smoothstep(0.20, 0.27, length(sub)));
    c = mix(c, uPanel*0.7, holes*0.9);
    c = mix(c, uShade*0.55, line*0.7);
    shipEmis = uCyan * dotL * 2.0 + uGlow * strip * 1.6;
    diffuseColor.rgb = c;
    shipRough = mix(0.58, 0.34, clamp(vent + line*0.5, 0.0, 1.0));
    shipMetal = 0.12;
  }
}`,
      )
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = shipRough;`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = shipMetal;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += shipEmis;`);
  };
  mat.customProgramCacheKey = () => "imperial-armor-v4-" + theme;
  return mat;
}

/** 液体金属(鏡面クローム)。頂点がゆっくりうねる */
export function createChromeMaterial(theme: ShipTheme = "gold"): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: SHIP_THEMES[theme].chrome,
    metalness: 1.0,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.8,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    mat.userData.shader = shader;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float wob = sin(position.x*0.9 + uTime*1.6) * sin(position.y*1.1 - uTime*1.3) * sin(position.z*0.8 + uTime*1.1);
transformed += normal * wob * 0.35;`,
      );
  };
  mat.customProgramCacheKey = () => "imperial-chrome-v4-" + theme;
  return mat;
}

/* ------------------------------------------------------------------ */
/* ジオメトリ小道具                                                      */
/* ------------------------------------------------------------------ */
const V3 = THREE.Vector3;

/** position だけの非インデックス形状にして面法線を計算(=フラットシェード用) */
function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ni = g.index ? g.toNonIndexed() : g;
  const p = ni.getAttribute("position");
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    arr[i * 3] = p.getX(i);
    arr[i * 3 + 1] = p.getY(i);
    arr[i * 3 + 2] = p.getZ(i);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  out.computeVertexNormals();
  return out;
}

function put(
  g: THREE.BufferGeometry,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scl: [number, number, number] = [1, 1, 1],
) {
  const m = new THREE.Matrix4().compose(new V3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new V3(...scl));
  g.applyMatrix4(m);
  return g;
}

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 前面が斜めに落ちた楔形ブロック(+Z が前) */
function wedge(w: number, h: number, l: number, slope = 0.75) {
  const g = new THREE.BoxGeometry(w, h, l);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > 0 && p.getY(i) > 0) {
      p.setY(i, p.getY(i) - h * slope);
      p.setX(i, p.getX(i) * 0.8);
    }
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* CampusSync explorer adaptation                                     */
/* ------------------------------------------------------------------ */
export type ShipGLB = THREE.Group & {
  userData: {
    update: (timeSec: number) => void;
    setThrust: (intensity: number) => void;
  };
};

/** Build a gold, non-armed exploration vessel around the supplied GLB hull. */
export function buildShipFromScene(source: THREE.Object3D, length = 100, theme: ShipTheme = "gold"): ShipGLB {
  const T = SHIP_THEMES[theme];
  const raw: THREE.BufferGeometry[] = [];
  source.updateWorldMatrix(true, true);
  source.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    raw.push(clean(geometry));
  });
  if (!raw.length) throw new Error('Imperial explorer GLB has no mesh geometry');
  const mergedHull = mergeGeometries(raw, false);
  raw.forEach((geometry) => geometry.dispose());
  if (!mergedHull) throw new Error('Could not merge Imperial explorer hull geometry');
  mergedHull.computeBoundingBox();
  const bounds = mergedHull.boundingBox!;
  const center = bounds.getCenter(new V3());
  const initialSize = bounds.getSize(new V3());
  mergedHull.translate(-center.x, -center.y, -center.z);
  // Supplied GLB bow points along -X. Rotate it to CampusSync's +Z convention.
  mergedHull.rotateY(Math.PI / 2);
  const scale = length / Math.max(initialSize.x, 1e-6);
  mergedHull.scale(scale, scale, scale);
  mergedHull.computeBoundingBox();
  const hullBounds = mergedHull.boundingBox!;

  // Surface probes are used only to place scientific equipment on the real hull.
  const probeMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const probe = new THREE.Mesh(mergedHull, probeMaterial);
  probe.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();
  const cast = (origin: THREE.Vector3, direction: THREE.Vector3) => {
    raycaster.set(origin, direction);
    return raycaster.intersectObject(probe, false)[0]?.point ?? null;
  };
  const topY = (x: number, z: number) => cast(new V3(x, 300, z), new V3(0, -1, 0))?.y ?? null;
  const bottomY = (x: number, z: number) => cast(new V3(x, -300, z), new V3(0, 1, 0))?.y ?? null;
  const midY = (z: number) => {
    const top = topY(0, z), bottom = bottomY(0, z);
    return top !== null && bottom !== null ? (top + bottom) / 2 : 0;
  };
  const sideX = (sign: number, y: number, z: number) =>
    cast(new V3(sign * 300, y, z), new V3(-sign, 0, 0))?.x ?? null;
  const sternZ = hullBounds.min.z;

  // Hull, raised armor blocks, sensor masts, survey instruments and propulsion.
  const armor: THREE.BufferGeometry[] = [mergedHull];
  const dark: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const flame: THREE.BufferGeometry[] = [];
  const halfPi = Math.PI / 2;

  // Angular armor panels retain the supplied model's faceted low-poly silhouette.
  const random = mulberry32(11);
  for (let index = 0; index < 22; index += 1) {
    const z = THREE.MathUtils.lerp(-44, 32, random());
    const wide = z < -5 ? 1 : 0.5;
    const x = (random() - 0.5) * 2 * (z < -5 ? 15 : 5);
    const y = topY(x, z);
    if (y === null) continue;
    const width = (5 + random() * 6) * wide + 1.5;
    const height = (2 + random() * 3.2) * (0.6 + wide * 0.5);
    const depth = (6 + random() * 9) * (0.6 + wide * 0.4);
    armor.push(put(wedge(width, height, depth), [x, y + height / 2 - 0.6, z]));
  }

  // Sensor masts replace the original weapon-like protrusions.
  for (const [x, z] of [[-9, -26], [9, -30], [-4, -38], [14, -18]] as [number, number][]) {
    const y = topY(x, z);
    if (y === null) continue;
    armor.push(put(new THREE.ConeGeometry(0.28, 10, 4), [x, y + 4.2, z]));
    chrome.push(put(new THREE.SphereGeometry(0.9, 10, 8), [x, y + 9.3, z]));
    glow.push(put(new THREE.SphereGeometry(0.32, 10, 8), [x, y + 9.8, z]));
  }

  // Long-range observation dish and optical survey domes. No barrels or launch tubes.
  const sensorDome = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const scannerRings = new THREE.TorusGeometry(1, 0.12, 6, 24);
  for (const [x, z, radius] of [[0, 18, 2.8], [-5.5, -3, 1.7], [5.5, -3, 1.7]] as [number, number, number][]) {
    const y = topY(x, z);
    if (y === null) continue;
    dark.push(put(new THREE.CylinderGeometry(radius * 0.42, radius * 0.58, 0.7, 8), [x, y + 0.35, z]));
    chrome.push(put(sensorDome.clone().scale(radius, radius, radius), [x, y + 0.8, z]));
    glow.push(put(scannerRings.clone().scale(radius * 0.72, radius * 0.72, radius * 0.72), [x, y + 0.85, z]));
  }
  // Low-profile scientific sensor pods along both shoulders.
  const equipmentBay = new THREE.BoxGeometry(3.6, 2.8, 7.5);
  for (const sign of [-1, 1]) {
    for (const z of [-18, 2, 23]) {
      const y = midY(z);
      const x = sideX(sign, y, z);
      if (x === null) continue;
      dark.push(put(equipmentBay.clone(), [x + sign * 1.2, y, z]));
      armor.push(put(new THREE.BoxGeometry(4.0, 0.5, 6.0), [x + sign * 1.2, y + 1.55, z - 0.3]));
      glow.push(put(new THREE.SphereGeometry(0.48, 10, 8), [x + sign * 3.05, y, z]));
    }
  }

  // Three rear thrusters provide propulsion only.
  for (const x of [-10, 0, 10]) {
    const y = midY(sternZ + 6);
    dark.push(put(new THREE.CylinderGeometry(4.3, 5.0, 5, 10), [x, y, sternZ - 0.5], [halfPi, 0, 0]));
    glow.push(put(new THREE.CylinderGeometry(3.2, 3.2, 0.5, 14), [x, y, sternZ - 3.2], [halfPi, 0, 0]));
    flame.push(put(new THREE.ConeGeometry(2.8, 12, 14, 1, true), [x, y, sternZ - 9.6], [-halfPi, 0, 0]));
  }

  const armorMaterial = createArmorMaterial(theme);
  const darkMaterial = new THREE.MeshStandardMaterial({ color: T.gunmetal, metalness: T.darkMetal, roughness: 0.38, flatShading: true });
  const chromeMaterial = createChromeMaterial(theme);
  const glowMaterial = new THREE.MeshStandardMaterial({ color: 0x20243a, emissive: T.glow, emissiveIntensity: 5.5 });
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: T.flame, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });

  const ship = new THREE.Group() as ShipGLB;
  ship.name = 'Imperial Gold Survey Explorer';
  const addMerged = (geometries: THREE.BufferGeometry[], material: THREE.Material, smooth = false) => {
    if (!geometries.length) return;
    const prepared = geometries.map((geometry) => smooth ? geometry : clean(geometry));
    const merged = mergeGeometries(prepared, false);
    if (merged) ship.add(new THREE.Mesh(merged, material));
  };
  addMerged(armor, armorMaterial);
  addMerged(dark, darkMaterial);
  addMerged(chrome, chromeMaterial, true);
  addMerged(glow, glowMaterial, true);
  addMerged(flame, flameMaterial, true);

  let thrust = 0.35;
  ship.userData.setThrust = (intensity: number) => {
    thrust = THREE.MathUtils.clamp(intensity, 0, 1);
    flameMaterial.opacity = 0.025 + thrust * 0.28;
    glowMaterial.emissiveIntensity = 1.2 + thrust * 5.0;
  };
  ship.userData.update = (time: number) => {
    const shader = chromeMaterial.userData.shader as THREE.WebGLProgramParametersWithUniforms | undefined;
    if (shader) shader.uniforms.uTime.value = time;
    flameMaterial.opacity = 0.025 + thrust * (0.24 + 0.06 * Math.sin(time * 9.0));
  };
  ship.userData.setThrust(thrust);

  // Dispose probe-only resources; the geometry used by ship meshes is retained.
  probeMaterial.dispose();
  return ship;
}


/** Gold reflection probe adapted from the original viewer's look-development rig. */
export function createGoldEnvironmentMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const T = SHIP_THEMES.gold;
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(
    new THREE.SphereGeometry(50, 32, 16),
    new THREE.MeshBasicMaterial({ color: T.envBase, side: THREE.BackSide }),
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

export async function loadImperialExplorerGLB(url: string, length = 100, theme: ShipTheme = 'gold'): Promise<ShipGLB> {
  // The repository stores the original GLB as four base64 chunks of one gzip
  // stream so the model asset stays compact in Git while decoding to the exact GLB.
  const chunks = await Promise.all([1, 2, 3, 4].map(async (part) => {
    const response = await fetch(`${url}.part${part}`);
    if (!response.ok) throw new Error(`Imperial explorer model part ${part} returned HTTP ${response.status}`);
    return response.text();
  }));
  const encoded = chunks.join('').replace(/\\s/g, '');
  const decoded = atob(encoded);
  const compressed = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index += 1) compressed[index] = decoded.charCodeAt(index);
  const stream = new Blob([compressed.buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
  const arrayBuffer = await new Response(stream).arrayBuffer();

  const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>((resolve, reject) => {
    new GLTFLoader().parse(arrayBuffer, '', resolve, reject);
  });
  return buildShipFromScene(gltf.scene, length, theme);
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else if (material) material.dispose();
  });
}
