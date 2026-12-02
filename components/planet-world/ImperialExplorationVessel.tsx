"use client";

/**
 * ImperialExplorationVessel.tsx
 * Builds the supplied low-poly hull into a gold-plated deep-space explorer.
 * Its additions are strictly non-weapon systems: navigation sensors,
 * rotating observation rings, communications aerials, utility bays,
 * radiator panels and illuminated propulsion nozzles.
 *
 * The original hull is kept intact; the procedural pass adds the material,
 * panel-line and lighting treatment used by the CampusSync spacecraft viewer.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/* ------------------------------------------------------------------ */
/* Palette (参考画像からサンプリング: 明部 #92afc0 / 中間 #677988 / 影 #3a4452) */
/* ------------------------------------------------------------------ */
export type ShipTheme = "gold" | "silver";
export interface ThemeDef {
  mode: 0 | 1; // 0 = 塗装装甲 / 1 = 黒い下地 + 金属プレート
  paint: number; shade: number; panel: number; gunmetal: number; glow: number; glowCyan: number;
  chrome: number; flame: number; darkMetal: number;
  bg: number; envBase: number; envIntensity: number; exposure: number;
  keyColor: number; rimColor: number; bloom: number; bloomThreshold: number;
}
export const SHIP_THEMES: Record<ShipTheme, ThemeDef> = {
  silver: {
    mode: 0,
    paint: 0x86a3b4, // 淡い青灰色の装甲(明部)
    shade: 0x566676, panel: 0x1a1f2e, gunmetal: 0x56657a,
    glow: 0xb7a6ff, glowCyan: 0xb4ecff, chrome: 0xeef5f9, flame: 0x8a7dff, darkMetal: 0.45,
    bg: 0x04060e, envBase: 0x5b6b82, envIntensity: 1.0, exposure: 0.9,
    keyColor: 0xffffff, rimColor: 0x8a7dff, bloom: 0.35, bloomThreshold: 1.5,
  },
  gold: {
    mode: 1,
    paint: 0xffc84e, // 金のプレート
    shade: 0xa8761e, // 腹側の暗い金
    panel: 0x0b0a0d, // 黒い下地
    gunmetal: 0x1a161a, glow: 0xffa83a, glowCyan: 0xffe0a0, chrome: 0xffd98a, flame: 0xff9a2e, darkMetal: 0.85,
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
/* ビルダー                                                              */
/* ------------------------------------------------------------------ */
export type ShipGLB = THREE.Group & { userData: { update: (timeSec: number) => void; setThrust: (intensity: number) => void } };

/**
 * 読み込み済みの GLTF シーンから艦を組み立てる。
 * 向き: GLB の -X が艦首 → +Z に回転 / 全長を length に正規化 / 中心を原点へ。
 */
export function buildShipFromScene(source: THREE.Object3D, length = 100, theme: ShipTheme = "gold"): ShipGLB {
  const T = SHIP_THEMES[theme];
  /* ---- 船体(フラットシェード) ---- */
  const raw: THREE.BufferGeometry[] = [];
  source.updateWorldMatrix(true, true);
  source.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    raw.push(clean(g));
  });
  const hull = mergeGeometries(raw, false)!;
  hull.computeBoundingBox();
  const box = hull.boundingBox!;
  const c0 = box.getCenter(new V3());
  const size0 = box.getSize(new V3());
  hull.translate(-c0.x, -c0.y, -c0.z);
  hull.rotateY(Math.PI / 2); // 艦首 -X → +Z
  hull.scale(length / Math.max(size0.x, 1e-6), length / Math.max(size0.x, 1e-6), length / Math.max(size0.x, 1e-6));
  hull.computeBoundingBox();
  const hb = hull.boundingBox!;

  /* ---- 表面プローブ(レイキャスト) ---- */
  const probeMesh = new THREE.Mesh(hull, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  probeMesh.updateMatrixWorld(true);
  const rc = new THREE.Raycaster();
  const cast = (o: THREE.Vector3, d: THREE.Vector3) => {
    rc.set(o, d);
    const h = rc.intersectObject(probeMesh, false)[0];
    return h ? h.point : null;
  };
  const topY = (x: number, z: number) => cast(new V3(x, 300, z), new V3(0, -1, 0))?.y ?? null;
  const botY = (x: number, z: number) => cast(new V3(x, -300, z), new V3(0, 1, 0))?.y ?? null;
  const sideX = (sign: number, y: number, z: number) => cast(new V3(sign * 300, y, z), new V3(-sign, 0, 0))?.x ?? null;
  const midY = (z: number) => {
    const t = topY(0, z), b = botY(0, z);
    return t !== null && b !== null ? (t + b) / 2 : 0;
  };

  // 艦首の先端 / 艦尾
  const pos = hull.getAttribute("position");
  let tip = new V3(0, 0, -1e9);
  for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > tip.z) tip = new V3(pos.getX(i), pos.getY(i), pos.getZ(i));
  const zStern = hb.min.z;

  /* ---- パーツ用バケット ---- */
  const armor: THREE.BufferGeometry[] = [hull];
  const dark: THREE.BufferGeometry[] = [];
  const chrome: THREE.BufferGeometry[] = [];
  const glow: THREE.BufferGeometry[] = [];
  const flame: THREE.BufferGeometry[] = [];
  const HALF = Math.PI / 2;

  /* ---- 甲板の傾斜装甲ブロック(カクカク感) ---- */
  const rng = mulberry32(11);
  for (let i = 0; i < 22; i++) {
    const z = THREE.MathUtils.lerp(-44, 32, rng());
    const wide = z < -5 ? 1 : 0.5;
    const x = (rng() - 0.5) * 2 * (z < -5 ? 15 : 5);
    const y0 = topY(x, z);
    if (y0 === null) continue;
    const w = (5 + rng() * 6) * wide + 1.5;
    const h = (2 + rng() * 3.2) * (0.6 + wide * 0.5);
    const l = (6 + rng() * 9) * (0.6 + wide * 0.4);
    armor.push(put(wedge(w, h, l), [x, y0 + h / 2 - 0.6, z]));
  }

  /* ---- アンテナ ---- */
  for (const [x, z] of [[-9, -26], [9, -30], [-4, -38], [14, -18]] as [number, number][]) {
    const y0 = topY(x, z);
    if (y0 === null) continue;
    armor.push(put(new THREE.ConeGeometry(0.28, 10, 4), [x, y0 + 4.2, z]));
  }

  /* ---- 艦首: 航法・測距センサー(非武装) ---- */
  {
    const sensorZ = tip.z - 5.5;
    const sensorY = topY(0, sensorZ);
    if (sensorY !== null) {
      dark.push(put(new THREE.CylinderGeometry(2.1, 2.5, 1.1, 10), [0, sensorY + 0.45, sensorZ]));
      chrome.push(put(new THREE.SphereGeometry(1.85, 24, 16), [0, sensorY + 1.15, sensorZ], [0, 0, 0], [1, 0.72, 1.08]));
      glow.push(put(new THREE.TorusGeometry(2.2, 0.11, 8, 28), [0, sensorY + 0.72, sensorZ], [Math.PI / 2, 0, 0]));
      // A short aerial and two receiver fins identify this as sensor hardware.
      armor.push(put(new THREE.CylinderGeometry(0.16, 0.22, 3.2, 6), [0, sensorY + 3.0, sensorZ - 1.6]));
      armor.push(put(new THREE.BoxGeometry(2.3, 0.12, 0.28), [-1.25, sensorY + 2.0, sensorZ], [0, 0, -0.12]));
      armor.push(put(new THREE.BoxGeometry(2.3, 0.12, 0.28), [1.25, sensorY + 2.0, sensorZ], [0, 0, 0.12]));
    }
  }

  /* ---- 上面: 回転式の観測・通信ドーム(非武装) ---- */
  const rotatingSensors: Array<{ x: number; y: number; z: number; scale: number; speed: number }> = [];
  const sensorDome = (x: number, z: number, s: number) => {
    const y0 = topY(x, z);
    if (y0 === null) return;
    dark.push(put(new THREE.CylinderGeometry(3.2 * s, 3.6 * s, 1.2 * s, 10), [x, y0 + 0.35 * s, z]));
    chrome.push(put(new THREE.SphereGeometry(2.45 * s, 28, 18), [x, y0 + 1.35 * s, z], [0, 0, 0], [1, 0.72, 1.1]));
    glow.push(put(new THREE.TorusGeometry(2.8 * s, 0.1 * s, 8, 32), [x, y0 + 0.78 * s, z], [Math.PI / 2, 0, 0]));
    armor.push(put(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 2.8 * s, 6), [x, y0 + 3.1 * s, z - 1.6 * s]));
    rotatingSensors.push({ x, y: y0 + 1.55 * s, z, scale: s, speed: 0.18 + rotatingSensors.length * 0.07 });
  };
  sensorDome(0, 27, 0.82);
  sensorDome(0, 8, 1.0);
  sensorDome(0, -17, 0.72);

  /* ---- 側面: 研究機器・補給用ユーティリティベイ(非武装) ---- */
  const equipmentBay = (sign: number, z: number, big: number) => {
    const y = midY(z);
    const xs = sideX(sign, y, z);
    if (xs === null) return;
    const w = 5.8 * big, h = 6.4 * big, l = 15.5 * big;
    const cx = xs + sign * (w / 2 - 1.2);
    dark.push(put(new THREE.BoxGeometry(w, h, l), [cx, y, z]));
    armor.push(put(new THREE.BoxGeometry(w + 0.8, 0.9, l * 0.84), [cx, y + h / 2 + 0.3, z - 0.35]));
    armor.push(put(new THREE.BoxGeometry(w + 0.8, 0.9, l * 0.84), [cx, y - h / 2 - 0.3, z - 0.35]));
    armor.push(put(new THREE.BoxGeometry(0.9, h * 0.84, l * 0.9), [cx + sign * (w / 2 + 0.2), y, z]));
    // Recessed radiator louvers and service-panel dividers.
    for (let index = 0; index < 5; index += 1) {
      const zPanel = z - l * 0.34 + index * l * 0.17;
      armor.push(put(new THREE.BoxGeometry(0.55, h * 0.48, 0.42 * big), [cx + sign * (w / 2 + 0.72), y, zPanel]));
      dark.push(put(new THREE.BoxGeometry(0.18, h * 0.38, 0.22 * big), [cx + sign * (w / 2 + 0.77), y, zPanel]));
      glow.push(put(new THREE.SphereGeometry(0.35 * big, 10, 8), [cx + sign * (w / 2 + 0.9), y + h * 0.22, zPanel]));
    }
    for (const offset of [-1, 1]) {
      armor.push(put(new THREE.BoxGeometry(0.55, h * 0.72, 0.5 * big), [cx + sign * (w / 2 + 0.78), y + offset * h * 0.28, z]));
    }
  };
  for (const sign of [-1, 1]) {
    equipmentBay(sign, -8, 1.0);
    equipmentBay(sign, -28, 0.84);
  }

  /* ---- 艦尾: スラスター ---- */
  for (const x of [-10, 0, 10]) {
    const y = midY(zStern + 6);
    dark.push(put(new THREE.CylinderGeometry(4.3, 5.0, 5, 10), [x, y, zStern - 0.5], [HALF, 0, 0]));
    glow.push(put(new THREE.CylinderGeometry(3.2, 3.2, 0.5, 14), [x, y, zStern - 3.2], [HALF, 0, 0]));
    flame.push(put(new THREE.ConeGeometry(2.8, 12, 14, 1, true), [x, y, zStern - 9.6], [-HALF, 0, 0]));
  }

  /* ---- マテリアル / メッシュ ---- */
  const armorMat = createArmorMaterial(theme);
  const chromeMat = createChromeMaterial(theme);
  const darkMat = new THREE.MeshStandardMaterial({ color: T.gunmetal, metalness: T.darkMetal, roughness: 0.38, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x20243a, emissive: T.glow, emissiveIntensity: 5.5 });
  const flameMat = new THREE.MeshBasicMaterial({
    color: T.flame, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });

  const ship = new THREE.Group() as ShipGLB;
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, smooth = false) => {
    if (!geos.length) return;
    const merged = mergeGeometries(geos.map(smooth ? (g) => g : clean), false);
    if (merged) ship.add(new THREE.Mesh(merged, mat));
  };
  add(armor, armorMat);
  add(dark, darkMat);
  // 滑らかに見せたい液体金属 / 発光は法線を維持
  const smoothPrep = (geos: THREE.BufferGeometry[]) =>
    geos.map((g) => {
      const o = new THREE.BufferGeometry();
      const ni = g.index ? g.toNonIndexed() : g;
      o.setAttribute("position", ni.getAttribute("position"));
      o.setAttribute("normal", ni.getAttribute("normal"));
      return o;
    });
  add(smoothPrep(chrome), chromeMat, true);
  add(smoothPrep(glow), glowMat, true);
  add(smoothPrep(flame), flameMat, true);

  // Small rotating rings on the observation domes. These are sensors, not turrets.
  const scannerRings: Array<{ group: THREE.Group; speed: number }> = [];
  rotatingSensors.forEach(({ x, y, z, scale, speed }) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.35 * scale, 0.09 * scale, 8, 32), chromeMat);
    ring.rotation.x = Math.PI / 2;
    group.add(ring);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 10, 8), glowMat);
    marker.position.set(2.35 * scale, 0, 0);
    group.add(marker);
    ship.add(group);
    scannerRings.push({ group, speed });
  });

  let thrustIntensity = 1;
  ship.userData.setThrust = (intensity: number) => {
    thrustIntensity = THREE.MathUtils.clamp(intensity, 0, 1);
  };
  ship.userData.update = (t: number) => {
    const sh = chromeMat.userData.shader as THREE.WebGLProgramParametersWithUniforms | undefined;
    if (sh) sh.uniforms.uTime.value = t;
    flameMat.opacity = (0.17 + 0.05 * Math.sin(t * 9.0)) * (0.35 + 0.65 * thrustIntensity);
    scannerRings.forEach(({ group, speed }) => { group.rotation.y = t * speed; });
  };
  return ship;
}

export async function loadImperialExplorerGLB(url: string, length = 100, theme: ShipTheme = "gold"): Promise<ShipGLB> {
  const gltf = await new GLTFLoader().loadAsync(url);
  try {
    return buildShipFromScene(gltf.scene, length, theme);
  } finally {
    // buildShipFromScene clones the source geometry before applying its own materials.
    disposeObject(gltf.scene);
  }
}

export function disposeObject(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else if (mat) mat.dispose();
  });
}

/* ------------------------------------------------------------------ */
/* Lookdev: 柔らかい環境 + 帯状ライト + ライト + ブルーム                  */
/* ------------------------------------------------------------------ */
export function setupLookdev(renderer: THREE.WebGLRenderer, scene: THREE.Scene, intensity?: number, theme: ShipTheme = "gold") {
  const T = SHIP_THEMES[theme];
  const gold = T.mode === 1;
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: T.envBase, side: THREE.BackSide })));
  const strip = (w: number, h: number, color: number, k: number, pos: [number, number, number]) => {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false });
    m.color.multiplyScalar(k);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    mesh.position.set(...pos);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  if (gold) {
    // 金の鏡面プレートが面ごとにギラッと光るよう、コントラストの強い帯状ライトを多めに
    strip(40, 8, 0xffe9b8, 6, [0, 40, 10]);
    strip(8, 34, 0xffe2a8, 6, [-40, 5, 10]);
    strip(8, 34, 0xffe9b8, 5, [40, 5, -15]);
    strip(30, 6, 0xff9a40, 6, [0, -10, -40]);
    strip(26, 6, 0xffd080, 5, [30, 25, 30]);
    strip(10, 10, 0xfff0d0, 7, [-25, 30, -30]);
    strip(6, 24, 0xffb060, 5, [20, -5, 40]);
    strip(24, 4, 0xffd890, 5, [-20, -25, 25]);
  } else {
    strip(40, 6, 0xffffff, 9, [0, 40, 10]);
    strip(6, 30, 0xdfeaff, 6, [-40, 5, 10]);
    strip(6, 30, 0xffffff, 5, [40, 5, -15]);
    strip(30, 4, 0x8a7dff, 4, [0, -10, -40]);
    strip(30, 5, 0x6a86b8, 2.5, [0, -35, 20]);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, gold ? 0.01 : 0.02).texture;
  scene.environmentIntensity = intensity ?? T.envIntensity;
  pmrem.dispose();
  env.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    if (m.material) (m.material as THREE.Material).dispose();
  });
}

/** 主光 + 補助光 + リムライト */
export function addShipLights(scene: THREE.Scene, theme: ShipTheme = "gold") {
  const T = SHIP_THEMES[theme];
  const gold = T.mode === 1;
  scene.add(new THREE.HemisphereLight(gold ? 0xffe6bf : 0xdbe8ff, gold ? 0x3a2a14 : 0x6a7a96, gold ? 0.4 : 0.55));
  const key = new THREE.DirectionalLight(T.keyColor, gold ? 2.2 : 1.7);
  key.position.set(60, 90, 70);
  scene.add(key);
  const fill = new THREE.DirectionalLight(gold ? 0xffd9a0 : 0xbfd2ff, gold ? 0.7 : 0.6);
  fill.position.set(-70, 20, -50);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(T.rimColor, gold ? 1.6 : 0.9);
  rim.position.set(0, -40, -80);
  scene.add(rim);
}

/** 背景の星(金: 金と白の星屑) */
export function addStarfield(scene: THREE.Scene, theme: ShipTheme = "gold", count = 2500) {
  const gold = SHIP_THEMES[theme].mode === 1;
  const rnd = mulberry32(5);
  const pos = new Float32Array(count * 3);
  const colr = new Float32Array(count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = 700 + rnd() * 200;
    const k = Math.sqrt(1 - u * u);
    pos.set([r * k * Math.cos(a), r * u, r * k * Math.sin(a)], i * 3);
    c.set(gold ? (rnd() < 0.6 ? 0xffd27a : 0xffffff) : (rnd() < 0.6 ? 0xbcd0ff : 0xffffff)).multiplyScalar(0.4 + rnd() * 1.2);
    colr.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colr, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.4, vertexColors: true, sizeAttenuation: false, toneMapped: false }));
  scene.add(pts);
  return pts;
}

export function createComposer(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, w: number, h: number, theme: ShipTheme = "gold") {
  const T = SHIP_THEMES[theme];
  const composer = new EffectComposer(renderer);
  composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), T.bloom, 0.5, T.bloomThreshold));
  composer.addPass(new OutputPass());
  return composer;
}

/* ------------------------------------------------------------------ */
/* Standalone viewer                                                    */
/* ------------------------------------------------------------------ */
export default function ImperialExplorerGLBViewer({
  url = "/models/imperial-explorer.glb",
  theme = "gold",
  autoRotate = true,
  height = 520,
}: {
  url?: string;
  theme?: ShipTheme;
  autoRotate?: boolean;
  height?: number | string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = SHIP_THEMES[theme].exposure;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(SHIP_THEMES[theme].bg);
    setupLookdev(renderer, scene, undefined, theme);
    addShipLights(scene, theme);
    addStarfield(scene, theme);

    const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 2000);
    camera.position.set(110, 45, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.6;

    const composer = createComposer(renderer, scene, camera, host.clientWidth || 800, host.clientHeight || 520, theme);
    let ship: ShipGLB | null = null;
    loadImperialExplorerGLB(url, 100, theme)
      .then((s) => {
        if (disposed) return disposeObject(s);
        ship = s;
        scene.add(s);
      })
      .catch((e) => console.error("GLB load failed:", e));

    const resize = () => {
      const w = host.clientWidth || 800;
      const h = host.clientHeight || 520;
      renderer.setSize(w, h);
      composer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    const clock = new THREE.Clock();
    const loop = () => {
      raf = requestAnimationFrame(loop);
      ship?.userData.update(clock.getElapsedTime());
      controls.update();
      composer.render();
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      if (ship) disposeObject(ship);
      composer.dispose();
      renderer.dispose();
      host.removeChild(renderer.domElement);
    };
  }, [url, theme, autoRotate]);

  return <div ref={hostRef} style={{ width: "100%", height }} />;
}
