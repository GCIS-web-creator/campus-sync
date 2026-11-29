import * as THREE from 'three';
import { NOISE_GLSL } from '../ground/kit';
import { addPlumes, cellHash, fractal, noise, smooth, type Frontier, type Land, type Point } from './shared';

/** Rock and soil with painted-on grain, relief, strata, polygon joints and glowing cracks. */
export function groundMaterial(frontier: Frontier, options: { strata?: number; cells?: number; roughness?: number; metalness?: number; veins?: string } = {}) {
  const { kit, world, updates } = frontier;
  const uniforms = {
    uTime: { value: 0 },
    uStrata: { value: options.strata ?? 0 },
    uCells: { value: options.cells ?? 0 },
    uVeinPower: { value: world.landform === 'cavern' ? 0.75 : 2.2 },
    uVein: { value: new THREE.Color(options.veins ?? world.veins ?? '#000000') },
    uBand: { value: new THREE.Color(world.ground[2]) },
  };
  const material = kit.keep(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: options.roughness ?? 0.92, metalness: options.metalness ?? 0, envMapIntensity: 0.45, side: THREE.DoubleSide,
  }));
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uStrata, uCells, uVeinPower; uniform vec3 uVein, uBand; varying vec3 vGround;
        ${NOISE_GLSL}
        float relief(vec3 p) { return fbm(p.xz * 0.55) * 0.5 + fbm(vec2(p.x + p.z, p.y * 1.7) * 0.4) * 0.5 + noise21(p.xz * 5.0 + p.y * 3.0) * 0.12; }
        float joints(vec2 p) {
          vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(float(x), float(y)); vec2 o = vec2(hash21(i + g), hash21(i + g + 17.0));
            float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) { b = d; }
          }
          return b - a;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grain = relief(vGround);
        diffuseColor.rgb *= 0.62 + grain * 0.78;
        if (uStrata > 0.0) {
          float layer = noise21(vec2(vGround.y * 0.32 + fbm(vGround.xz * 0.02) * 4.0, 1.0)) * 0.65 + noise21(vec2(vGround.y * 1.1, 8.0)) * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, uBand * (0.35 + grain * 0.7), smoothstep(0.5, 0.78, layer) * uStrata);
          diffuseColor.rgb *= 1.0 - smoothstep(0.46, 0.2, layer) * 0.45 * uStrata;
        }
        if (uCells > 0.0) {
          float edge = 1.0 - smoothstep(0.015, 0.075, joints(vGround.xz * 0.16));
          diffuseColor.rgb = mix(diffuseColor.rgb, uBand, edge * uCells);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float h = relief(vGround) * 0.7;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          normal = normalize(abs(det) * normal - slope + normal * 1e-6);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float course = fbm(vGround.xz * 0.045 + fbm(vGround.xz * 0.11) * 1.4 + vGround.y * 0.02);
          float line = 1.0 - smoothstep(0.004, 0.018, abs(course - 0.5));
          float pulse = 0.75 + 0.25 * sin(uTime * 1.2 + vGround.x * 0.08 + vGround.z * 0.05);
          totalEmissiveRadiance += uVein * line * pulse * uVeinPower * smoothstep(0.32, 0.6, noise21(vGround.xz * 0.025));
        }`);
  };
  material.customProgramCacheKey = () => 'campus-frontier-ground';
  updates.push((time) => { uniforms.uTime.value = time; });
  return material;
}

function addLiquid(frontier: Frontier, toSun: THREE.Vector3, haze: THREE.Color) {
  const { context, kit, world, updates } = frontier;
  const liquid = world.liquid;
  if (!liquid || liquid.kind === 'cloud') return;
  const molten = liquid.kind === 'lava' || liquid.kind === 'sulfur';
  const material = kit.keep(new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color(liquid.deep) }, uBright: { value: new THREE.Color(liquid.bright) },
      uSky: { value: new THREE.Color(world.sky[1]) }, uSun: { value: toSun }, uSunColor: { value: new THREE.Color(world.sun.color) },
      uHaze: { value: haze }, uMolten: { value: molten ? 1 : 0 }, uBoil: { value: liquid.kind === 'boil' ? 1 : 0 },
      uClear: { value: context.planetNumber === 33 || context.planetNumber === 24 ? 0.42 : 0 },
      uDensity: { value: 0.0006 + world.fog * 0.0028 },
    },
    transparent: true,
    vertexShader: 'varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uMolten, uBoil, uClear, uDensity; uniform vec3 uDeep, uBright, uSky, uSun, uSunColor, uHaze;
      varying vec3 vWorld;
      ${NOISE_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        vec3 view = normalize(cameraPosition - vWorld);
        float distance_ = length(cameraPosition - vWorld);
        vec3 color; float alpha = 1.0;
        if (uMolten > 0.5) {
          vec2 warp = vec2(fbm(p * 0.035 + uTime * 0.025), fbm(p * 0.035 + 8.0 - uTime * 0.02));
          float crust = fbm(p * 0.055 + warp * 2.6);
          float seam = pow(1.0 - clamp(abs(fbm(p * 0.09 + warp * 3.2 - uTime * 0.015) - 0.5) * 5.0, 0.0, 1.0), 2.0);
          float hot = clamp(smoothstep(0.46, 0.72, crust) + seam, 0.0, 1.4);
          color = mix(uDeep, uBright * 1.9, hot) + vec3(1.0, 0.82, 0.4) * pow(max(seam, 0.0), 3.0) * 1.2;
        } else {
          vec2 flow = p * 0.22 + vec2(uTime * 0.12, uTime * 0.07);
          float a = fbm(flow), b = fbm(flow * 2.3 - uTime * 0.15);
          vec3 normal = normalize(vec3((a - 0.5) * 0.7, 1.0, (b - 0.5) * 0.7));
          float fresnel = pow(1.0 - max(dot(view, normal), 0.0), 3.0);
          color = mix(mix(uDeep, uBright, smoothstep(0.45, 0.85, fbm(p * 0.03)) * 0.6), uSky, clamp(fresnel * 0.68 + 0.03, 0.0, 1.0));
          color += uSunColor * pow(max(dot(reflect(-uSun, normal), view), 0.0), 90.0) * 1.4;
          if (uBoil > 0.5) color = mix(color, vec3(0.92, 1.0, 0.98), smoothstep(0.72, 0.86, noise21(p * 0.9 + vec2(0.0, uTime * 1.4)) * 0.6 + fbm(p * 0.08 - uTime * 0.05) * 0.5));
          alpha = 1.0 - uClear * (1.0 - fresnel);
        }
        float fog = 1.0 - exp(-pow(distance_ * uDensity * (uMolten > 0.5 ? 0.6 : 1.0), 2.0));
        gl_FragColor = vec4(mix(color, uHaze, fog), max(alpha, fog));
      }`,
  }));
  const surface = new THREE.Mesh(kit.keep(new THREE.PlaneGeometry(2_800, 2_800).rotateX(-Math.PI / 2)), material);
  surface.position.set(0, liquid.level, -300);
  context.scene.add(surface);
  updates.push((time) => { material.uniforms.uTime.value = time; });
}

/** Layered rolling cloud, used under floating worlds and as a sea of cloud. */
function addCloudDeck(frontier: Frontier, haze: THREE.Color) {
  const { context, kit, world, updates } = frontier;
  const liquid = world.liquid;
  if (!liquid || liquid.kind !== 'cloud') return;
  const layers = context.compact ? 4 : 6;
  const geometry = kit.keep(new THREE.PlaneGeometry(2_800, 2_800).rotateX(-Math.PI / 2));
  for (let index = 0; index < layers; index += 1) {
    const material = kit.keep(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uDeep: { value: new THREE.Color(liquid.deep) }, uBright: { value: new THREE.Color(liquid.bright) },
        uHaze: { value: haze }, uLayer: { value: index / (layers - 1) }, uBase: { value: index === 0 ? 1 : 0 },
      },
      transparent: index > 0,
      depthWrite: index === 0,
      vertexShader: 'varying vec3 vWorld; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uLayer, uBase; uniform vec3 uDeep, uBright, uHaze; varying vec3 vWorld;
        ${NOISE_GLSL}
        void main() {
          vec2 p = vWorld.xz * (0.011 + uLayer * 0.006) + vec2(uTime * (0.012 + uLayer * 0.014), uLayer * 7.0);
          float warp = fbm(p * 0.7);
          float density = fbm(p + warp * 1.8);
          float top = fbm(p + warp * 1.8 + vec2(0.16, 0.22));
          vec3 color = mix(uDeep, uBright, clamp(0.35 + uLayer * 0.4 + (density - top) * 3.2, 0.0, 1.0));
          float alpha = mix(smoothstep(0.48 + uLayer * 0.06, 0.74 + uLayer * 0.06, density), 1.0, uBase);
          float distance_ = length(cameraPosition - vWorld);
          color = mix(color, uHaze, smoothstep(150.0, 900.0, distance_));
          alpha *= mix(1.0, smoothstep(12.0, 45.0, distance_), 1.0 - uBase);
          gl_FragColor = vec4(color, alpha);
        }`,
    }));
    const layer = new THREE.Mesh(geometry, material);
    layer.position.set(0, liquid.level + index * (world.landform === 'cloudsea' ? 1.5 : 3.4), -300);
    layer.renderOrder = index;
    context.scene.add(layer);
    updates.push((time) => { material.uniforms.uTime.value = time; });
  }
  if (world.landform !== 'cloudsea') return;
  const map = kit.glowMap();
  const { between } = kit;
  const banks = Array.from({ length: context.compact ? 46 : 70 }, () => {
    const material = kit.keep(new THREE.SpriteMaterial({ map, color: liquid.bright, transparent: true, opacity: between(0.16, 0.38), depthWrite: false }));
    const sprite = new THREE.Sprite(material);
    const z = -between(30, 300), width = between(40, 110);
    sprite.position.set(between(-220, 220), between(-14, 9), z);
    sprite.scale.set(width, width * between(0.18, 0.32), 1);
    context.scene.add(sprite);
    return { sprite, x: sprite.position.x, speed: between(1.2, 4) };
  });
  updates.push((time) => banks.forEach(({ sprite, x, speed }) => { sprite.position.x = ((x + time * speed + 260) % 520) - 260; }));
}

type Disc = { x: number; z: number; r: number; top: number };

/** Height field for every landform that has ground. */
function heightFor(frontier: Frontier): (x: number, z: number) => number {
  const { world, kit, context } = frontier;
  const { between, random } = kit;
  const seed = context.planetNumber * 13.7;
  const rolling = (x: number, z: number, scale: number) => (fractal(x * scale + seed, z * scale) - 0.5) * 2;
  /** 0 beside the viewer, 1 farther away. */
  const away = (x: number, z: number) => smooth(18, 70, Math.hypot(x * 0.8, z - 14));
  const river = (x: number, z: number, h: number, depth = -2.6) => {
    const course = 8 + Math.sin(z * 0.035 + seed) * 17;
    const cut = 1 - smooth(4, 10, Math.abs(x - course));
    return h * (1 - cut) + depth * cut;
  };
  const discs: Disc[] = [];
  const discHeight = (x: number, z: number, base: number, edge: number) => {
    let h = base + rolling(x, z, 0.03) * 1.5;
    for (const disc of discs) {
      const d = Math.hypot(x - disc.x, z - disc.z) / disc.r + (noise(x * 0.07, z * 0.07) - 0.5) * 0.35;
      if (d < 1 + edge) h = Math.max(h, base + (disc.top - base) * (1 - smooth(1 - edge, 1 + edge, d)) + rolling(x, z, 0.08) * 0.7);
    }
    return h;
  };

  switch (world.landform) {
    case 'islands': {
      const shallow = context.planetNumber === 33;
      discs.push({ x: -3, z: 14, r: 30, top: 3 }, { x: -26, z: -34, r: 20, top: 3.4 }, { x: 28, z: -46, r: 19, top: 3 }, { x: -2, z: -82, r: 17, top: 2.4 });
      for (let i = 0; i < 46; i += 1) discs.push({ x: between(-210, 210), z: between(-330, -45), r: between(8, 24), top: between(1.4, shallow ? 2.2 : 5) });
      const peaks = shallow ? [] : [[-150, -330, 90, 70], [120, -390, 110, 95], [230, -230, 60, 44]];
      return (x, z) => {
        let h = discHeight(x, z, shallow ? -1 : -9, shallow ? 0.28 : 0.3);
        if (shallow) h += Math.max(0, noise(x * 0.14, z * 0.14) - 0.62) * 2.2;
        for (const [px, pz, r, top] of peaks) {
          const d = Math.hypot(x - px, z - pz) / r;
          if (d < 1) h = Math.max(h, top * (1 - d) ** 1.5 * (1 + rolling(x, z, 0.05) * 0.2) - 2);
        }
        return h;
      };
    }
    case 'plateau': {
      discs.push({ x: -4, z: 4, r: 36, top: 0 }, { x: -70, z: -68, r: 28, top: -5 }, { x: 50, z: -90, r: 28, top: -17 }, { x: 0, z: 90, r: 55, top: 4 });
      for (let i = 0; i < 26; i += 1) discs.push({ x: between(-260, 260), z: between(-400, -110), r: between(16, 44), top: between(-46, -12) });
      return (x, z) => discHeight(x, z, -62, 0.09);
    }
    case 'cloudsea': {
      discs.push({ x: 0, z: 4, r: 36, top: 1 }, { x: -48, z: -60, r: 26, top: 7 }, { x: 42, z: -78, r: 24, top: 4 });
      for (let i = 0; i < 22; i += 1) discs.push({ x: between(-230, 230), z: between(-340, -50), r: between(10, 30), top: between(-4, 24) });
      return (x, z) => discHeight(x, z, -34, 0.55);
    }
    case 'rift':
      return (x, z) => river(x, z, rolling(x, z, 0.02) * 2.5 + smooth(30, 70, Math.abs(x)) * 12, -4.5);
    case 'faults':
      return (x, z) => {
        const size = 42;
        const wx = x + (noise(x * 0.03, z * 0.03) - 0.5) * 22, wz = z + (noise(z * 0.03, x * 0.03) - 0.5) * 22;
        const cx = Math.floor((wx + 21) / size), cz = Math.floor(wz / size);
        const fx = (wx + 21) / size - cx, fz = wz / size - cz;
        const gap = 1 - smooth(0.025, 0.07, Math.min(fx, 1 - fx, fz, 1 - fz));
        const home = cx === 0 && (cz === 0 || cz === -1);
        const lift = home ? (cz === 0 ? 0 : -5) : (cellHash(cx + seed, cz) - 0.42) * 34;
        const tilt = home ? 0 : (fx - 0.5) * (cellHash(cx, cz + 9) - 0.5) * 14;
        return lift + tilt + rolling(x, z, 0.06) - gap * 40;
      };
    case 'rings':
      return (x, z) => {
        const r = Math.hypot(x, z + 230);
        const ridge = Math.pow(Math.max(0, Math.sin(r * 0.095)), 3) * (7 + smooth(90, 260, r) * 8);
        return ridge * away(x, z) + Math.exp(-((r / 52) ** 2)) * 62 + rolling(x, z, 0.05) * 0.8;
      };
    case 'gravity': {
      const stretch = context.planetNumber === 45;
      return (x, z) => {
        const n = fractal(x * (stretch ? 0.006 : 0.022) + seed, z * (stretch ? 0.05 : 0.022));
        let h = Math.pow(1 - Math.abs(n - 0.5) * 2, 4) * 11 * away(x, z) + rolling(x, z, 0.09) * 0.7 + smooth(190, 380, -z) * 12 * n;
        const trench = 1 - smooth(5, 17, Math.abs(z + 105 + Math.sin(x * 0.03) * 18));
        if (context.planetNumber === 16) h -= trench * 26;
        return h;
      };
    }
    case 'dunes':
      return (x, z) => {
        const wave = (x * 0.55 + z) * 0.075 + fractal(x * 0.012 + seed, z * 0.012) * 7;
        const crest = Math.pow(1 - Math.abs(Math.sin(wave)), 1.6);
        return crest * (2 + 9 * away(x, z) + smooth(120, 360, -z) * 10) * (0.5 + fractal(x * 0.02, z * 0.02)) - 1.5;
      };
    case 'flats': {
      if (context.planetNumber === 15) return (x, z) => Math.floor(fractal(x * 0.02 + seed, z * 0.02) * 7) * 1.5 * away(x, z) - 3 * away(x, z);
      return (x, z) => rolling(x, z, 0.05) * 0.18 - smooth(0.56, 0.66, fractal(x * 0.035, z * 0.035)) * 1.3 + smooth(240, 420, -z) * 9;
    }
    case 'moon':
    case 'basalt':
    case 'basin': {
      const craters = Array.from({ length: world.landform === 'basalt' ? 0 : 55 }, () => {
        const r = between(5, 26) * (random() < 0.12 ? 2.2 : 1);
        return { x: between(-280, 280), z: between(-420, 0), r };
      }).filter((c) => Math.hypot(c.x, c.z - 10) > c.r * 1.6 + 8);
      return (x, z) => {
        let h = rolling(x, z, 0.025) * 2.2;
        for (const c of craters) {
          const d = Math.hypot(x - c.x, z - c.z) / c.r;
          if (d < 1.7) h += (d < 1 ? (d * d - 1) * c.r * 0.2 : 0) + Math.exp(-(((d - 1.05) / 0.22) ** 2)) * c.r * 0.1;
        }
        if (world.landform === 'basin') {
          // A great crater rim closes every horizon around the viewer.
          const r = Math.hypot(x, z + 25);
          const jag = 0.7 + fractal(x * 0.025, z * 0.025) * 0.7;
          h += Math.exp(-(((r - 205) / 46) ** 2)) * 88 * jag + Math.exp(-(((r - 128) / 14) ** 2)) * 9 * away(x, z) + smooth(205, 250, r) * 44 * jag;
        }
        if (world.landform === 'basalt') h += Math.floor(fractal(x * 0.018 + seed, z * 0.018) * 6) * 3.4 * away(x, z) - 6 * away(x, z);
        return h;
      };
    }
    case 'cavern':
      return (x, z) => rolling(x, z, 0.035) * 3 * away(x, z) + smooth(75, 150, Math.hypot(x, z + 90) ) * 26 * fractal(x * 0.04, z * 0.04);
    case 'glow':
      return (x, z) => river(x, z, rolling(x, z, 0.022) * 4 * away(x, z) + smooth(48, 130, Math.abs(x)) * 34 * fractal(x * 0.025, z * 0.025));
    case 'ice':
      return (x, z) => {
        let h = rolling(x, z, 0.022) * 2.4 * away(x, z) + Math.pow(1 - Math.abs(fractal(x * 0.03, z * 0.045 + seed) - 0.5) * 2, 6) * 5 * away(x, z) + smooth(200, 380, -z) * 22 * fractal(x * 0.012, z * 0.012);
        if (world.liquid) h = river(x, z, h + 0.2);
        return h;
      };
    default: {
      const water = Boolean(world.liquid);
      return (x, z) => {
        const h = rolling(x, z, 0.018) * 3.4 * away(x, z) + smooth(120, 360, -z) * 16 * fractal(x * 0.012 + seed, z * 0.012) + smooth(60, 200, Math.abs(x)) * 12;
        return water ? river(x, z, h) : h;
      };
    }
  }
}

function addHeightField(frontier: Frontier, height: (x: number, z: number) => number) {
  const { context, kit, world } = frontier;
  const segments = context.compact ? 240 : 340;
  const geometry = new THREE.PlaneGeometry(900, 1_000, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, -190);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) position.setY(index, height(position.getX(index), position.getZ(index)));
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  const [low, high, accent] = world.ground.map((color) => new THREE.Color(color));
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  const sea = world.liquid?.level ?? -3;
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
    const steep = 1 - normal.getY(index);
    const patch = fractal(x * 0.04 + 3, z * 0.04);
    color.copy(low).lerp(high, smooth(0.34, 0.66, patch));
    switch (world.landform) {
      case 'islands': color.copy(low).lerp(high, smooth(sea + 0.9, sea + 2.4, y + patch)).lerp(accent, smooth(0.62, 0.75, fractal(x * 0.1, z * 0.1)) * smooth(sea + 2, sea + 3, y)); break;
      case 'plateau': color.copy(high).lerp(low, smooth(0.08, 0.3, steep) + smooth(-30, -58, y)); break;
      case 'twilight': color.copy(low).lerp(high, smooth(-14, -52, x + (patch - 0.5) * 30)).lerp(accent, smooth(18, 56, x + (patch - 0.5) * 30)); break;
      case 'ice': color.copy(high).lerp(low, smooth(0.04, 0.3, steep) + smooth(0.55, 0.72, patch) * 0.6).lerp(accent, smooth(0.28, 0.55, steep)); break;
      case 'dunes': color.copy(low).lerp(high, smooth(0, 9, y)).lerp(accent, smooth(0.66, 0.8, patch) * 0.6); break;
      case 'flats': color.copy(high).lerp(low, smooth(0.45, 0.62, patch)).lerp(accent, smooth(-0.15, -0.7, y)); break;
      default: color.lerp(accent, smooth(0.68, 0.84, fractal(x * 0.09, z * 0.09)) * 0.7).lerp(low, smooth(0.2, 0.5, steep) * 0.6);
    }
    colors.set([color.r, color.g, color.b], index * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const strata = ({ plateau: 0.85, faults: 0.9, rift: 0.5, rings: 0.75 } as Partial<Record<string, number>>)[world.landform] ?? 0;
  const cells = world.landform === 'flats' ? 0.75 : world.landform === 'basalt' ? 0.5 : 0;
  const metal = world.habitat === 'heavy' && world.landform === 'flats';
  const glossy = world.habitat === 'glass' || world.landform === 'ice';
  const mesh = new THREE.Mesh(kit.keep(geometry), groundMaterial(frontier, { strata, cells, metalness: metal ? 0.8 : 0, roughness: metal ? 0.48 : glossy ? 0.5 : 0.92 }));
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  context.scene.add(mesh);
}

/** Distant ranges that close the horizon. */
function addBackdrop(frontier: Frontier, haze: THREE.Color) {
  const { context, kit, world } = frontier;
  if (['flats', 'basin', 'floating', 'skydeck', 'cavern', 'cloudsea', 'rift', 'islands', 'plateau'].includes(world.landform)) return;
  for (const [radius, height, blend] of [[520, 70, 0.45], [720, 140, 0.7]]) {
    const geometry = new THREE.CylinderGeometry(radius, radius, 1, 220, 1, true);
    const position = geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      const angle = Math.atan2(position.getZ(index), position.getX(index));
      const peak = fractal(Math.cos(angle) * 6 + radius, Math.sin(angle) * 6) ** 2 * height * 1.7;
      position.setY(index, position.getY(index) > 0 ? peak : -40);
    }
    const color = new THREE.Color(world.ground[0]).lerp(haze, blend);
    context.scene.add(new THREE.Mesh(kit.keep(geometry), kit.keep(new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false }))));
  }
}

/** The walls of a rift more than 15 km deep: only a ribbon of sky remains. */
function addRiftWalls(frontier: Frontier, haze: THREE.Color) {
  const { context, kit, world, updates } = frontier;
  const material = groundMaterial(frontier, { strata: 1 });
  const base = new THREE.Color(world.ground[0]), high = new THREE.Color(world.ground[1]);
  const wall = (side: number, offset: number, height: number, near: number, far: number, tint: number) => {
    const geometry = new THREE.PlaneGeometry(near - far, height, 300, 150);
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const color = new THREE.Color();
    for (let index = 0; index < position.count; index += 1) {
      const z = near - (position.getX(index) + (near - far) / 2);
      const y = position.getY(index) + height / 2 - 12;
      const buttress = (fractal(z * 0.022 + side * 9, y * 0.006) - 0.5) * 58 + (fractal(z * 0.09, y * 0.035 + side) - 0.5) * 15;
      const ledge = Math.floor(y / 34 + fractal(z * 0.015, side) * 2) * 5.5;
      position.setXYZ(index, side * (offset + buttress + ledge + Math.max(0, 22 - y) * 0.9), y, z);
      color.copy(base).lerp(high, smooth(0.35, 0.65, fractal(z * 0.03, y * 0.03))).lerp(haze, tint + smooth(120, 430, y) * 0.35);
      colors.set([color.r, color.g, color.b], index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(kit.keep(geometry), material);
    mesh.receiveShadow = true;
    context.scene.add(mesh);
  };
  wall(-1, 82, 470, 320, -620, 0);
  wall(1, 96, 520, 320, -620, 0);
  wall(-1, 170, 640, -300, -900, 0.35);
  wall(1, 150, 600, -360, -900, 0.35);
  // Waterfalls pouring from the rim show the depth.
  const falls = kit.keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; varying vec2 vUv; ${NOISE_GLSL} void main(){ float s = fbm(vec2(vUv.x * 9.0, vUv.y * 26.0 + uTime * 2.2)); float a = (1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.25, 0.75, s); gl_FragColor = vec4(vec3(0.85, 0.94, 1.0), a * 0.85); }`,
  }));
  for (const [x, z, h] of [[-48, -150, 190], [58, -250, 240], [-52, -330, 150]]) {
    const fall = new THREE.Mesh(kit.keep(new THREE.PlaneGeometry(7, h)), falls);
    fall.position.set(x, h / 2 - 4, z);
    context.scene.add(fall);
  }
  updates.push((time) => { falls.uniforms.uTime.value = time; });
}

/** Roof, stalactites, pillars and lamps of an underground world. */
function addCavern(frontier: Frontier, height: (x: number, z: number) => number) {
  const { context, kit, world } = frontier;
  const { between, random } = kit;
  const roofAt = (x: number, z: number) => {
    const r = Math.hypot(x, z + 90) / 200;
    return 118 * Math.sqrt(Math.max(0, 1 - r * r)) + (fractal(x * 0.045, z * 0.045) - 0.5) * 34 + (fractal(x * 0.15, z * 0.15) - 0.5) * 8 - 6;
  };
  const geometry = new THREE.PlaneGeometry(430, 430, 220, 220);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -90);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const dark = new THREE.Color(world.ground[0]), light = new THREE.Color(world.ground[1]), color = new THREE.Color();
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index), z = position.getZ(index);
    position.setY(index, roofAt(x, z));
    color.copy(dark).lerp(light, smooth(0.35, 0.7, fractal(x * 0.06 + 4, z * 0.06)));
    colors.set([color.r, color.g, color.b], index * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const material = groundMaterial(frontier, { strata: 0.35, roughness: world.habitat === 'carbon' ? 0.45 : 0.8, metalness: world.habitat === 'carbon' ? 0.45 : 0 });
  context.scene.add(new THREE.Mesh(kit.keep(geometry), material));

  const spike = new THREE.ConeGeometry(1, 1, 9, 4).toNonIndexed();
  const tint = new Float32Array(spike.getAttribute('position').count * 3);
  for (let index = 0; index < tint.length; index += 3) tint.set([dark.r * 1.5, dark.g * 1.5, dark.b * 1.5], index);
  spike.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  for (let index = 0; index < 190; index += 1) {
    const x = between(-150, 150), z = between(-250, 20), length = between(5, 28) * (random() < 0.08 ? 2 : 1);
    const top = roofAt(x, z) + 1.5;
    if (top - length < 22) continue;
    kit.put(spike, material, [x, top - length / 2, z], [length * 0.17, length, length * 0.17], [Math.PI, random() * 3, 0]);
  }
  for (let index = 0; index < 16; index += 1) {
    const side = index % 2 ? 1 : -1, x = side * between(46, 125), z = between(-240, -35);
    const floor = height(x, z), top = roofAt(x, z), middle = (floor + top) / 2, radius = between(3, 8);
    kit.put(spike, material, [x, floor + (top - floor) * 0.33, z], [radius, (top - floor) * 0.72, radius]);
    kit.put(spike, material, [x, top - (top - floor) * 0.33, z], [radius, (top - floor) * 0.72, radius], [Math.PI, 0, 0]);
    kit.put(spike, material, [x, middle, z], [radius * 0.35, top - floor, radius * 0.35]);
  }
  spike.dispose();
  for (const [x, y, z, which, power] of [[-30, 22, -35, 0, 1500], [34, 30, -70, 1, 2200], [0, 62, -125, 0, 4200], [-65, 18, -110, 1, 1800], [60, 14, -22, 0, 900]]) {
    const light = new THREE.PointLight(world.life[which], power, 150, 1.65);
    light.position.set(x, y, z);
    context.scene.add(light);
  }
}

/** Rock islands or buoyant platforms hanging in the air. */
function addIslands(frontier: Frontier): Disc[] {
  const { context, kit, world, updates } = frontier;
  const { between, random, put, strut, keep } = kit;
  const sky = world.landform === 'skydeck';
  const many = context.planetNumber === 26;
  const islands: Disc[] = [
    { x: 0, z: -4, r: 25, top: 0 }, { x: -34, z: -48, r: 17, top: 3 }, { x: 31, z: -60, r: 19, top: 8 }, { x: -6, z: -100, r: 24, top: -5 },
    { x: -72, z: -98, r: 18, top: 20 }, { x: 74, z: -122, r: 23, top: -2 },
  ];
  const wanted = many ? 72 : 26;
  for (let tries = 0; islands.length < wanted && tries < 900; tries += 1) {
    const far = tries % 3 !== 0;
    const disc = { x: between(-230, 230), z: between(far ? -420 : -190, -45), r: between(5, many ? 19 : 22), top: between(-14, many ? 95 : 42) };
    if (tries % 5 === 4) disc.z = between(62, 260);
    if (islands.every((other) => Math.hypot(disc.x - other.x, disc.z - other.z) > disc.r + other.r + 3 || Math.abs(disc.top - other.top) > 28) && (Math.abs(disc.x) > 24 || disc.z < -135 || disc.z > 60)) islands.push(disc);
  }
  if (sky) {
    const deck = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(world.ground[1]).lerp(new THREE.Color('#d8dce4'), 0.5), metalness: 0.65, roughness: 0.42, map: kit.texture(256, (g, size) => {
      g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, size, size);
      g.strokeStyle = '#6a6a6a'; g.lineWidth = 2;
      for (let i = 0; i <= size; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.moveTo(0, i); g.lineTo(size, i); g.stroke(); }
    }, [4, 4]) }));
    const frame = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(world.ground[0]).multiplyScalar(0.75), metalness: 0.75, roughness: 0.38 }));
    const envelope = keep(new THREE.MeshStandardMaterial({ color: world.life[1], metalness: 0.15, roughness: 0.5 }));
    const lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(world.life[0]).multiplyScalar(2.4) }));
    const disc = keep(new THREE.CylinderGeometry(1, 0.94, 1, 40));
    const bowl = keep(new THREE.CylinderGeometry(0.93, 0.18, 1, 24));
    const ball = keep(new THREE.SphereGeometry(1, 28, 20));
    const ring = keep(new THREE.TorusGeometry(1, 0.018, 6, 64).rotateX(Math.PI / 2));
    const pole = keep(new THREE.CylinderGeometry(1, 1, 1, 8));
    for (const island of islands) {
      const { x, z, r, top } = island;
      put(disc, deck, [x, top - 0.8, z], [r, 1.6, r]);
      put(bowl, frame, [x, top - 1.6 - r * 0.2, z], [r, r * 0.4, r]);
      put(ring, frame, [x, top + 1.1, z], [r * 0.97, r * 0.6, r * 0.97]);
      put(ring, lamp, [x, top - 1.5, z], [r * 1.0, r * 0.5, r * 1.0]);
      put(pole, frame, [x, top - r * 0.75, z], [r * 0.05, r * 0.9, r * 0.05]);
      put(ball, lamp, [x, top - r * 1.22, z], [r * 0.07, r * 0.07, r * 0.07]);
      const floats = island === islands[0] ? 0 : 3;
      for (let i = 0; i < floats; i += 1) {
        const angle = i / floats * Math.PI * 2 + x, bx = x + Math.cos(angle) * r * 1.15, bz = z + Math.sin(angle) * r * 1.15;
        put(ball, envelope, [bx, top - r * 0.28, bz], [r * 0.3, r * 0.42, r * 0.3]);
        put(ring, frame, [bx, top - r * 0.28, bz], [r * 0.305, r * 0.3, r * 0.305]);
        strut(pole, frame, new THREE.Vector3(bx, top - r * 0.28, bz), new THREE.Vector3(x, top - 1, z), r * 0.022);
      }
    }
  } else {
    const material = groundMaterial(frontier, { strata: 0.55 });
    const low = new THREE.Color(world.ground[0]), high = new THREE.Color(world.ground[1]), accent = new THREE.Color(world.ground[2]);
    for (const island of islands) {
      const { x, z, r, top } = island;
      const depth = r * between(1.1, 1.9);
      const geometry = new THREE.CylinderGeometry(1, 0.04, 1, 48, 16);
      const position = geometry.getAttribute('position');
      const colors = new Float32Array(position.count * 3);
      const color = new THREE.Color();
      for (let index = 0; index < position.count; index += 1) {
        const px = position.getX(index), py = position.getY(index), pz = position.getZ(index);
        const level = py + 0.5;
        const angle = Math.atan2(pz, px);
        const jag = 1 + (fractal(angle * 3 + x, level * 5) - 0.5) * 0.62 * (level > 0.99 ? 0.45 : 1);
        const hang = level < 0.98 ? (fractal(angle * 5, level * 9 + z) - 0.5) * 0.22 : 0;
        position.setXYZ(index, px * r * jag, (py - 0.5 + hang) * depth, pz * r * jag);
        color.copy(low).lerp(high, level > 0.97 ? smooth(0.3, 0.7, fractal(px * 4 + x, pz * 4)) : level * 0.4).lerp(accent, level < 0.3 ? 0.35 : 0);
        colors.set([color.r, color.g, color.b], index * 3);
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(keep(geometry), material);
      mesh.position.set(x, top, z);
      mesh.castShadow = mesh.receiveShadow = true;
      context.scene.add(mesh);
    }
    // Loose boulders drifting between the islands.
    const boulder = keep(new THREE.DodecahedronGeometry(1, 1));
    const rocks = new THREE.InstancedMesh(boulder, keep(new THREE.MeshStandardMaterial({ color: low.clone().lerp(high, 0.3), roughness: 0.9, flatShading: true })), 150);
    const dummy = new THREE.Object3D();
    for (let index = 0; index < 150; index += 1) {
      dummy.position.set((random() < 0.5 ? -1 : 1) * between(26, 190), between(-24, 60), between(-330, 200));
      dummy.scale.set(between(0.4, 2.4), between(0.3, 1.7), between(0.4, 2.4));
      dummy.rotation.set(random() * 3, random() * 3, random() * 3);
      dummy.updateMatrix();
      rocks.setMatrixAt(index, dummy.matrix);
    }
    context.scene.add(rocks);
    keep(rocks);
    updates.push((time) => { rocks.position.y = Math.sin(time * 0.35) * 0.9; });
    if (many) addPlumes(frontier, islands.slice(1, 9).map((d) => ({ x: d.x + d.r * 0.8, y: d.top - 22, z: d.z })), '#bfe8ff', 6, 16);
  }
  return islands;
}

export function buildLand(frontier: Frontier, toSun: THREE.Vector3, haze: THREE.Color): Land {
  const { kit, world } = frontier;
  const { between, random } = kit;
  const form = world.landform;
  addLiquid(frontier, toSun, haze);
  addCloudDeck(frontier, haze);

  if (form === 'floating' || form === 'skydeck') {
    const islands = addIslands(frontier);
    const on = (disc: Disc): Point => {
      const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * disc.r * 0.7;
      return { x: disc.x + Math.cos(angle) * r, y: disc.top, z: disc.z + Math.sin(angle) * r };
    };
    const buildable = islands.filter((disc) => disc.top < 36 && disc.z > -290 && disc.z < 20);
    return {
      sample: (near) => {
        const disc = near && random() < 0.55 ? islands[Math.floor(random() * 4)] : buildable[Math.floor(random() * buildable.length)];
        const point = on(disc);
        return disc === islands[0] && Math.abs(point.x) < 8 && point.z > -26 ? null : point;
      },
      at: (x, z) => {
        const disc = islands.find((d) => Math.hypot(x - d.x, z - d.z) < d.r * 0.86);
        return disc ? { x, y: disc.top, z } : null;
      },
      camera: { position: [0, 8.5, 27], pitch: 3, portraitPitch: 7, fov: 62 },
    };
  }

  const height = heightFor(frontier);
  addHeightField(frontier, height);
  addBackdrop(frontier, haze);
  if (form === 'rift') addRiftWalls(frontier, haze);
  if (form === 'cavern') addCavern(frontier, height);

  const sea = world.liquid && world.liquid.kind !== 'cloud' ? world.liquid.level : form === 'cloudsea' ? -6 : -1_000;
  const flatEnough = (x: number, z: number, y: number, reach: number, limit: number) =>
    [[reach, 0], [-reach, 0], [0, reach], [0, -reach]].every(([dx, dz]) => Math.abs(height(x + dx, z + dz) - y) < limit);
  const at = (x: number, z: number): Point | null => {
    const y = height(x, z);
    if (y < sea + 0.45 || !flatEnough(x, z, y, 3, 2.6)) return null;
    if (form === 'faults' && y < -22) return null;
    return { x, y, z };
  };
  if (form === 'basalt') {
    const column = kit.keep(new THREE.CylinderGeometry(1, 1, 1, 6));
    const list: Array<{ p: [number, number, number]; s: [number, number, number] }> = [];
    for (let cluster = 0; cluster < 90; cluster += 1) {
      const cx = (random() < 0.5 ? -1 : 1) * between(12, 150), cz = between(-260, 4), tall = between(3, 17);
      for (let q = -3; q <= 3; q += 1) for (let r = -3; r <= 3; r += 1) {
        const d = Math.hypot(q + r * 0.5, r * 0.87);
        if (d > 3 || random() < 0.12) continue;
        const x = cx + (q + r * 0.5) * 1.75, z = cz + r * 1.52, h = Math.max(0.8, tall * (1 - d * 0.22) + between(-0.8, 0.8));
        list.push({ p: [x, height(x, z) + h / 2 - 0.5, z], s: [1, h, 1] });
      }
    }
    kit.instances(column, kit.keep(new THREE.MeshStandardMaterial({ color: world.ground[1], roughness: 0.62, metalness: 0.15, flatShading: true })), list, true);
  }
  const eye = Math.max(height(0, 22), height(0, 14), sea) + (form === 'plateau' ? 17 : form === 'cavern' ? 8 : form === 'faults' ? 11 : 7.5);
  return {
    sample: (near) => {
      const z = near ? between(-62, 8) : -between(30, form === 'cavern' ? 170 : form === 'basin' ? 190 : 250);
      const spread = form === 'rift' || form === 'glow' ? 48 : near ? 48 : 60 - z * 0.45;
      const x = between(-spread, spread);
      if (Math.abs(x) < 5.5 && z > -30) return null;
      return at(x, z);
    },
    at,
    camera: {
      position: [0, eye, 23],
      pitch: form === 'plateau' ? -11 : form === 'rift' ? 19 : form === 'cavern' ? 9 : world.ring || world.aurora ? 12 : form === 'basin' || form === 'rings' ? 4 : -1,
      portraitPitch: form === 'plateau' ? -7 : form === 'rift' ? 30 : form === 'cavern' ? 14 : world.ring ? 17 : 3,
      fov: form === 'rift' ? 68 : 60,
    },
  };
}
