import * as THREE from 'three';
import { addSpaceBackdrop } from '@/components/planet-world/space-reflection';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

// ケルベロス・オウガレア — original CampusSync design. A slender, horned warship with
// ogre horns, a flowing liquid-metal skin under obsidian armour, gun ports on
// every face, a red gravity drive held in four claws and eight thrusters.
// Everything is modelled in ship lengths (nose at z = -0.5, tail at z = +0.5,
// nose toward -Z) inside a group that is scaled to the voyage spacecraft length.

export type Resources = Array<{ dispose: () => void }>;
type Vec = [number, number, number];
/** One cross-section of a hull part: [z, centre x, centre y, half width, half height]. */
export type Section = [number, number, number, number, number];

const FORWARD = new THREE.Vector3(0, 0, -1);
const SLIM = 0.62;

// Dark surroundings crossed by bright strips: this is what the liquid metal mirrors.
export function makeReflectionMap(renderer: THREE.WebGLRenderer, resources: Resources, accent = ['#ff2a1c', '#ff5038']) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#05060b');
  const owned: Resources = [];
  addSpaceBackdrop(room, owned, accent[1]);
  const panel = (color: string, intensity: number, w: number, h: number, x: number, y: number, z: number) => {
    const geometry = new THREE.PlaneGeometry(w, h);
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
    owned.push(geometry, material);
  };
  panel('#ffffff', 3.2, 10, 0.7, 0, 8, -1);
  panel('#cfe0ff', 1.8, 8, 0.35, 2, 6, 5);
  panel('#9dbbff', 3, 0.8, 11, 8, 1, 1);
  panel('#ffffff', 2.2, 0.35, 9, -8, 3, -3);
  panel(accent[0], 1.5, 0.8, 8, -7, -2, 4);
  panel('#e8f0ff', 2.4, 0.5, 10, -8, 0, 0);
  panel('#6f86b0', 0.45, 12, 1.2, 0, 3, -8);
  // Thin hoops of light: they become the running streaks on the mercury.
  for (const [color, x, y, z] of [['#dbe8ff', -5, 5, 5], ['#aac6ff', 6, 5, -4], ['#ffffff', 4, -5, -6], ['#8fa8d8', -6, -4, -4]] as const) {
    panel(color, 2.6, 0.16, 9, x, y, z);
    panel(color, 1.4, 7, 0.12, z, x, y);
  }
  panel(accent[1], 1.0, 11, 0.5, 0, -6, 4);
  panel('#8ea4c8', 0.8, 9, 0.9, 0, -7, -3);
  panel('#ffffff', 1.5, 7, 0.45, 0, 1.5, -9);
  panel('#7a5cff', 1.3, 6, 1.2, 3, -2, 8);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.015);
  generator.dispose();
  owned.forEach(resource => resource.dispose());
  resources.push(target);
  return target.texture;
}

const NOISE = /* glsl */ `
  float cHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float cNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

// Mercury-like skin: slow ripples bend the reflections and red veins run below.
export function applyLiquidMetal(material: THREE.MeshStandardMaterial, time: { value: number }, accent = { rim: '#9cc4ff', vein: '#ff0804' }) {
  const vein = new THREE.Color(accent.vein);
  applyShipSelfLight(material, { fill: 0.04, key: 0.17, rim: accent.rim, rimStrength: 0.35 });
  const selfLight = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    selfLight.call(material, shader, renderer);
    shader.uniforms.uFlow = time;
    shader.uniforms.uVein = { value: vein };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLiquid;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiquid = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uFlow;',
        'uniform vec3 uVein;',
        'uniform mat3 normalMatrix;',
        'varying vec3 vLiquid;',
        NOISE,
        'float cFlow(vec3 p) {',
        '  vec3 q = p * vec3(30.0, 30.0, 15.0) + vec3(0.0, 0.0, -uFlow * 0.55);',
        '  float bend = cNoise(q * 0.55 + uFlow * 0.13);',
        '  return cNoise(q + bend * 2.4) + 0.35 * cNoise(q * 2.3 - bend * 1.5 + uFlow * 0.31);',
        '}',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        '#include <normal_fragment_maps>',
        'float flowHere = cFlow(vLiquid);',
        'vec2 flowStep = vec2(0.0035, 0.0);',
        'vec3 flowSlope = vec3(cFlow(vLiquid + flowStep.xyy), cFlow(vLiquid + flowStep.yxy), cFlow(vLiquid + flowStep.yyx)) - flowHere;',
        'vec3 flowBend = normalMatrix * flowSlope / max(length(normalMatrix[0]), 1e-12);',
        'flowBend -= normal * dot(flowBend, normal);',
        'normal = normalize(normal - flowBend * 1.5);',
      ].join('\n'))
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float vein = pow(1.0 - abs(cNoise(vLiquid * vec3(46.0, 46.0, 21.0) + vec3(0.0, 0.0, -uFlow * 0.7) + cNoise(vLiquid * 18.0) * 3.0) * 2.0 - 1.0), 22.0);',
        'float pulse = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(vLiquid.z * 24.0 + uFlow * 2.6), 3.0);',
        'totalEmissiveRadiance += uVein * vein * pulse * 0.9;',
      ].join('\n'));
  };
  material.customProgramCacheKey = () => 'campus-sync-cerberus-liquid';
}

const catmull = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

// Smoothly interpolated cross-section at z (sections are ordered nose to tail).
export function sectionAt(sections: Section[], z: number): Section {
  let index = 0;
  while (index < sections.length - 2 && z > sections[index + 1][0]) index += 1;
  const [a, b, c, d] = [-1, 0, 1, 2].map(offset => sections[Math.max(0, Math.min(sections.length - 1, index + offset))]);
  const t = Math.max(0, Math.min(1, (z - b[0]) / (c[0] - b[0])));
  return [z, catmull(a[1], b[1], c[1], d[1], t), catmull(a[2], b[2], c[2], d[2], t),
    Math.max(0.0004, catmull(a[3], b[3], c[3], d[3], t)), Math.max(0.0004, catmull(a[4], b[4], c[4], d[4], t))];
}

// A point of the hull surface. `power` below 1 squares the section off into facets.
export function surfacePoint(sections: Section[], z: number, angle: number, power: number, lift = 0) {
  const [, cx, cy, w, h] = sectionAt(sections, z);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return new THREE.Vector3(
    cx + (w + lift) * Math.sign(cos) * Math.abs(cos) ** power,
    cy + (h + lift) * Math.sign(sin) * Math.abs(sin) ** power,
    z,
  );
}

export function surfaceNormal(sections: Section[], z: number, angle: number, power: number) {
  const along = surfacePoint(sections, z + 0.004, angle, power).sub(surfacePoint(sections, z - 0.004, angle, power));
  const around = surfacePoint(sections, z, angle + 0.03, power).sub(surfacePoint(sections, z, angle - 0.03, power));
  const normal = around.cross(along).normalize();
  const [, cx, cy] = sectionAt(sections, z);
  const outward = surfacePoint(sections, z, angle, power).sub(new THREE.Vector3(cx, cy, z));
  return normal.dot(outward) < 0 ? normal.negate() : normal;
}

// Grid surface over [z0, z1] x [a0, a1]. A full turn is welded so it has no seam.
export function skin(sections: Section[], power: number, z0: number, z1: number, a0: number, a1: number, rows: number, columns: number, lift = 0) {
  const closed = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6;
  const stride = closed ? columns : columns + 1;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    const z = z0 + (z1 - z0) * row / rows;
    for (let column = 0; column < stride; column += 1) {
      const point = surfacePoint(sections, z, a0 + (a1 - a0) * column / columns, power, lift);
      positions.push(point.x, point.y, point.z);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const next = closed ? (column + 1) % columns : column + 1;
      const a = row * stride + column;
      const b = row * stride + next;
      indices.push(a, b, a + stride, b, b + stride, a + stride);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A curved, tapering horn or blade along a spline.
function hornGeometry(points: Vec[], radius: number, flatten = 1, sides = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point)));
  const steps = 36;
  const frames = curve.computeFrenetFrames(steps, false);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps;
    const centre = curve.getPointAt(t);
    const width = radius * Math.pow(1 - t, 0.85) + 0.0002;
    for (let side = 0; side < sides; side += 1) {
      const angle = side / sides * Math.PI * 2;
      const point = centre.clone()
        .addScaledVector(frames.normals[step], Math.cos(angle) * width)
        .addScaledVector(frames.binormals[step], Math.sin(angle) * width * flatten);
      positions.push(point.x, point.y, point.z);
    }
  }
  for (let step = 0; step < steps; step += 1) {
    for (let side = 0; side < sides; side += 1) {
      const a = step * sides + side;
      const b = step * sides + (side + 1) % sides;
      indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, curve };
}

export function makeCerberusOgrea(renderer: THREE.WebGLRenderer, resources: Resources) {
  const ship = new THREE.Group();
  ship.name = 'CampusSync Cerberus Ogrea';
  const hull = new THREE.Group();
  // Narrower than it is modelled: the whole warship is drawn in toward its keel.
  hull.scale.set(VOYAGE_SCALE.spacecraftLength * SLIM, VOYAGE_SCALE.spacecraftLength * 0.9, VOYAGE_SCALE.spacecraftLength);
  ship.add(hull);

  const envMap = makeReflectionMap(renderer, resources);
  const time = { value: 0 };
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };

  const liquid = keep(new THREE.MeshStandardMaterial({
    color: '#d4dcec', metalness: 1, roughness: 0.05, envMap, envMapIntensity: 2.45, side: THREE.DoubleSide,
  }));
  applyLiquidMetal(liquid, time);

  const metal = (color: string, roughness: number, selfLight: ShipSelfLight, glow = '#000000') => {
    const material = keep(new THREE.MeshStandardMaterial({
      color, metalness: 0.9, roughness, emissive: glow, envMap, envMapIntensity: 0.6, flatShading: true, side: THREE.DoubleSide,
    }));
    applyShipSelfLight(material, selfLight);
    return material;
  };
  const obsidian = metal('#0b0b10', 0.2, { fill: 0.22, key: 0.9, rim: '#8aa8e0', rimStrength: 0.12 });
  const crimson = metal('#4a030c', 0.24, { fill: 0.2, key: 0.6, rim: '#ff4a38', rimStrength: 0.2 }, '#0e0002');
  const steel = metal('#6a707e', 0.3, { fill: 0.18, key: 0.55, rim: '#9fbcff', rimStrength: 0.25 });
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const ember = basic('#ff2a16');
  const white = basic('#ffd9c2');
  const voidBlack = basic('#050003');

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, position: Vec = [0, 0, 0], parent: THREE.Object3D = hull) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, position: Vec) => add(new THREE.BoxGeometry(w, h, d), material, position);
  // Cylinder or cone laid along the flight axis; `front` is the radius toward the nose.
  const tube = (front: number, rear: number, depth: number, material: THREE.Material, position: Vec, sides = 12) => {
    const geometry = new THREE.CylinderGeometry(rear, front, depth, sides);
    geometry.rotateX(Math.PI / 2);
    return add(geometry, material, position);
  };
  const ring = (radius: number, thickness: number, material: THREE.Material, position: Vec, parent: THREE.Object3D = hull) =>
    add(new THREE.TorusGeometry(radius, thickness, 8, 48), material, position, parent);

  const glow = makeGlowFactory(resources);
  const halos: Array<{ material: THREE.SpriteMaterial; opacity: number }> = [];
  const halo = (color: string, diameter: number, opacity: number, position: Vec, throttled = false) => {
    const sprite = glow(color, diameter, opacity);
    sprite.position.set(...position);
    sprite.scale.set(diameter / SLIM * 0.8, diameter * 0.9, 1); // stays round in the narrowed hull
    hull.add(sprite);
    if (throttled) halos.push({ material: sprite.material, opacity });
    return sprite;
  };

  const horn = (points: Vec[], radius: number, material: THREE.Material = obsidian, flatten = 0.6) => {
    const { geometry, curve } = hornGeometry(points, radius, flatten);
    add(geometry, material);
    // A burning seam along the outer part of the horn.
    const seam = new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, index) => curve.getPointAt(0.45 + 0.55 * index / 15)));
    add(new THREE.TubeGeometry(seam, 32, radius * 0.1, 5, false), ember);
    for (const t of [0.08, 0.2, 0.32]) {
      const collar = ring(radius * (1 - t) * 0.92, radius * 0.09, steel, curve.getPointAt(t).toArray() as Vec);
      collar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), curve.getTangentAt(t));
    }
    const tip = curve.getPointAt(1);
    halo('#ff3418', radius * 1.9, 0.75, [tip.x, tip.y, tip.z]);
  };

  // ---- gun ports -------------------------------------------------------------
  const ports: Array<{ position: THREE.Vector3; direction: THREE.Vector3; size: number }> = [];
  const portsOn = (sections: Section[], power: number, zs: number[], angles: number[], size: number, forward = 0.35) => {
    for (const z of zs) {
      for (const angle of angles) {
        const normal = surfaceNormal(sections, z, angle, power);
        ports.push({
          position: surfacePoint(sections, z, angle, power).addScaledVector(normal, size * 0.25),
          direction: normal.addScaledVector(FORWARD, forward).normalize(),
          size,
        });
      }
    }
  };
  const mirrorAngles = (angles: number[]) => angles.flatMap(angle => [angle, Math.PI - angle]);

  const full = Math.PI * 2;
  // Liquid body, obsidian armour floating just above it, and a lit edge on each plate.
  const part = (sections: Section[], power: number) => add(skin(sections, power, sections[0][0], sections[sections.length - 1][0], 0, full, 90, 56), liquid);
  const armour = (sections: Section[], power: number, z0: number, z1: number, a0: number, a1: number, material: THREE.Material = obsidian, lift = 0.0045) => {
    add(skin(sections, power, z0, z1, a0, a1, 10, 5, lift), material);
    for (const angle of [a0, a1]) {
      const edge = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, index) => surfacePoint(sections, z0 + (z1 - z0) * index / 11, angle, power, lift + 0.0006)));
      add(new THREE.TubeGeometry(edge, 24, 0.0009, 5, false), material === obsidian ? ember : steel);
    }
  };

  // ---- central body ----------------------------------------------------------
  const body: Section[] = [
    [-0.2, 0, 0.004, 0.028, 0.022], [-0.12, 0, 0.006, 0.055, 0.04], [-0.02, 0, 0.004, 0.098, 0.056],
    [0.08, 0, 0, 0.118, 0.064], [0.18, 0, 0, 0.095, 0.056], [0.27, 0, 0, 0.07, 0.05], [0.315, 0, 0, 0.02, 0.016],
  ];
  part(body, 0.75);
  for (const side of [0, 1]) {
    const flip = (angle: number) => (side ? Math.PI - angle : angle);
    const span = (z0: number, z1: number, a0: number, a1: number, material?: THREE.Material, lift?: number) =>
      armour(body, 0.75, z0, z1, Math.min(flip(a0), flip(a1)), Math.max(flip(a0), flip(a1)), material, lift);
    span(-0.14, 0.02, 0.62, 1.25);
    span(0.035, 0.17, 0.5, 1.12);
    span(0.185, 0.285, 0.55, 1.2);
    span(0.0, 0.15, -0.28, 0.2, obsidian, 0.006);
    span(-0.08, 0.1, -1.2, -0.62);
    span(0.12, 0.27, -1.15, -0.7, crimson);
  }
  armour(body, 0.75, -0.06, 0.25, Math.PI / 2 - 0.16, Math.PI / 2 + 0.16, crimson, 0.008);
  portsOn(body, 0.75, [-0.1, -0.065, -0.03], mirrorAngles([0.18, -0.25]), 0.0062, 0.8);
  portsOn(body, 0.75, [0.005, 0.04, 0.075, 0.11, 0.145], mirrorAngles([-0.04]), 0.0072);
  portsOn(body, 0.75, [0.02, 0.07, 0.12, 0.17], mirrorAngles([0.34, -0.45]), 0.0055);
  portsOn(body, 0.75, [0.06, 0.1, 0.14, 0.2, 0.24], mirrorAngles([1.3, -1.35]), 0.0046);

  // Dorsal blades, tallest amidships, like a mane.
  [[-0.1, 0.045], [-0.045, 0.07], [0.02, 0.095], [0.09, 0.12], [0.165, 0.095]].forEach(([z, height]) => {
    const base = surfacePoint(body, z, Math.PI / 2, 0.75).y - 0.004;
    horn([[0, base, z], [0, base + height * 0.55, z + 0.035], [0, base + height, z + 0.12]], 0.014, obsidian, 0.24);
  });
  // Ventral keel.
  horn([[0, -0.05, -0.04], [0, -0.095, 0.05], [0, -0.115, 0.17]], 0.02, crimson, 0.22);

  // ---- the three heads -------------------------------------------------------
  const head = (centre: Section[], scale: number, tipZ: number, x: number, y: number) => {
    part(centre, 0.72);
    const length = 0.17 * scale;
    const back = tipZ + length;
    // Skull and hanging lower jaw, with an open maw between them.
    const jaw = (rows: Array<[number, number, number, number]>): Section[] =>
      rows.map(([at, rise, w, h]) => [tipZ + at * length, x, y + rise * scale, w * scale, h * scale]);
    const upper = jaw([[0, 0.016, 0.001, 0.001], [0.14, 0.019, 0.014, 0.009], [0.4, 0.022, 0.027, 0.015], [0.7, 0.024, 0.047, 0.027], [0.9, 0.018, 0.04, 0.03], [1.08, 0.006, 0.018, 0.016]]);
    const lower = jaw([[0.12, -0.021, 0.001, 0.001], [0.26, -0.022, 0.012, 0.006], [0.52, -0.023, 0.023, 0.01], [0.78, -0.02, 0.034, 0.015], [1.0, -0.008, 0.012, 0.009]]);
    part(upper, 0.62);
    part(lower, 0.62);
    for (const side of [0, 1]) {
      const flip = (angle: number) => (side ? Math.PI - angle : angle);
      const plate = (sections: Section[], z0: number, z1: number, a0: number, a1: number, material?: THREE.Material) =>
        armour(sections, 0.62, tipZ + z0 * length, tipZ + z1 * length, Math.min(flip(a0), flip(a1)), Math.max(flip(a0), flip(a1)), material, 0.0032 * scale);
      plate(upper, 0.08, 0.6, 0.55, 1.35);
      plate(upper, 0.5, 0.92, 0.05, 0.5);
      plate(upper, 0.66, 1.0, 0.75, 1.42);
      plate(lower, 0.3, 0.86, -1.2, -0.35);
    }
    // Slanted burning eyes beneath heavy brows.
    for (const side of [-1, 1]) {
      const angle = side > 0 ? 0.5 : Math.PI - 0.5;
      const eyeZ = tipZ + length * 0.5;
      const eye = surfacePoint(upper, eyeZ, angle, 0.62, 0.0052 * scale);
      const slit = box(0.004 * scale, 0.0045 * scale, 0.032 * scale, white, eye.toArray() as Vec);
      slit.rotation.set(-0.24, side * 0.27, 0);
      halo('#ff1c0a', 0.034 * scale, 0.95, eye.toArray() as Vec);
      const brow = surfacePoint(upper, eyeZ, side > 0 ? 0.78 : Math.PI - 0.78, 0.62, 0.007 * scale);
      horn([brow.toArray() as Vec,
        [brow.x + side * 0.012 * scale, brow.y + 0.012 * scale, brow.z + 0.035 * scale],
        [brow.x + side * 0.022 * scale, brow.y + 0.018 * scale, brow.z + 0.075 * scale]], 0.0075 * scale);
    }
    // Fangs along both jaws.
    for (const [sections, direction, angle] of [[upper, -1, -0.55], [lower, 1, 0.55]] as const) {
      for (const [at, size] of [[0.22, 1.5], [0.34, 0.8], [0.45, 1], [0.56, 0.7], [0.67, 0.9]]) {
        for (const a of [angle, Math.PI - angle]) {
          const root = surfacePoint(sections, tipZ + at * length, a, 0.62, -0.001);
          const fang = add(new THREE.ConeGeometry(0.0026 * scale * size, 0.017 * scale * size, 5), steel,
            [root.x, root.y + direction * 0.0072 * scale * size, root.z]);
          fang.rotation.x = direction > 0 ? -0.2 : Math.PI + 0.2;
        }
      }
    }
    // Mouth cannon: coils around a barrel and a charged muzzle.
    const mouth = tipZ + length * 0.3;
    tube(0.0075 * scale, 0.011 * scale, length * 0.62, steel, [x, y - 0.001 * scale, mouth + length * 0.3], 16);
    for (let index = 0; index < 5; index += 1) {
      ring(0.0112 * scale, 0.0017 * scale, index % 2 ? steel : ember, [x, y - 0.001 * scale, mouth + index * length * 0.09]);
    }
    add(new THREE.SphereGeometry(0.0072 * scale, 20, 14), white, [x, y - 0.001 * scale, mouth]);
    halo('#ff2a0c', 0.075 * scale, 0.9, [x, y - 0.001 * scale, mouth - 0.006]);
    // The great ogre horns.
    for (const side of [-1, 1]) {
      const root = surfacePoint(upper, tipZ + length * 0.76, side > 0 ? 1.0 : Math.PI - 1.0, 0.62, -0.004 * scale);
      const at = (dx: number, dy: number, dz: number): Vec => [root.x + side * dx * scale, root.y + dy * scale, root.z + dz * scale];
      horn([root.toArray() as Vec, at(0.026, 0.034, 0.012), at(0.045, 0.074, -0.012), at(0.043, 0.104, -0.07)], 0.0145 * scale);
    }
    portsOn(upper, 0.62, [tipZ + length * 0.72, tipZ + length * 0.86], mirrorAngles([0.02]), 0.0046 * scale, 0.9);
  };

  const neck: Section[] = [
    [-0.37, 0, 0.026, 0.017, 0.014], [-0.31, 0, 0.027, 0.021, 0.021], [-0.24, 0, 0.018, 0.023, 0.025],
    [-0.16, 0, 0.01, 0.034, 0.032], [-0.08, 0, 0.006, 0.05, 0.038],
  ];
  head(neck, 1.18, -0.5, 0, 0.028);
  armour(neck, 0.72, -0.33, -0.25, 0.7, 2.44);
  armour(neck, 0.72, -0.235, -0.14, 0.6, 2.54);
  armour(neck, 0.72, -0.3, -0.12, -2.25, -0.89, crimson);
  portsOn(neck, 0.72, [-0.31, -0.28, -0.25, -0.22, -0.19, -0.16, -0.13], mirrorAngles([0.05, -0.65]), 0.0054);
  // A spinal ridge of small blades running down the long neck.
  for (const [z, height] of [[-0.29, 0.024], [-0.235, 0.032], [-0.18, 0.04]]) {
    const base = surfacePoint(neck, z, Math.PI / 2, 0.72).y - 0.002;
    horn([[0, base, z], [0, base + height * 0.6, z + 0.025], [0, base + height, z + 0.07]], 0.008, obsidian, 0.24);
  }

  // ---- shoulders, wings and heavy guns ---------------------------------------
  for (const side of [-1, 1]) {
    const pod: Section[] = [
      [-0.07, side * 0.128, 0.004, 0.003, 0.003], [-0.02, side * 0.132, 0.006, 0.027, 0.028], [0.08, side * 0.14, 0.006, 0.038, 0.04],
      [0.17, side * 0.136, 0.004, 0.028, 0.03], [0.22, side * 0.12, 0, 0.004, 0.004],
    ];
    part(pod, 0.7);
    armour(pod, 0.7, -0.015, 0.15, Math.PI / 2 - 0.62, Math.PI / 2 + 0.62);
    armour(pod, 0.7, 0.01, 0.13, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55, crimson);
    const outer = side > 0 ? 0 : Math.PI;
    portsOn(pod, 0.7, [-0.005, 0.03, 0.065, 0.1, 0.135], [outer, outer + 0.52, outer - 0.52], 0.0062);

    // Siege cannons slung beneath each shoulder.
    for (const [x, y, from] of [[0.128, -0.043, -0.2], [0.158, -0.026, -0.14]]) {
      tube(0.0052, 0.0075, 0.2, steel, [side * x, y, from + 0.1]);
      tube(0.011, 0.012, 0.06, obsidian, [side * x, y, from + 0.19], 8);
      tube(0.0085, 0.0075, 0.02, obsidian, [side * x, y, from + 0.008], 8);
      for (let index = 0; index < 6; index += 1) ring(0.0082, 0.0013, index % 2 ? ember : steel, [side * x, y, from + 0.04 + index * 0.02]);
      add(new THREE.SphereGeometry(0.0046, 14, 10), white, [side * x, y, from - 0.003]);
      halo('#ff3a14', 0.032, 0.8, [side * x, y, from - 0.006]);
    }

    // Shoulder horns sweeping out and forward.
    horn([[side * 0.15, 0.025, 0.12], [side * 0.225, 0.062, 0.075], [side * 0.255, 0.082, -0.035], [side * 0.228, 0.086, -0.15]], 0.024);
    // Scythe wings swept to the stern, with a second blade below.
    horn([[side * 0.15, 0.004, 0.09], [side * 0.23, -0.004, 0.17], [side * 0.285, 0.01, 0.29], [side * 0.27, 0.035, 0.45]], 0.038, liquid, 0.16);
    horn([[side * 0.155, 0.012, 0.07], [side * 0.245, 0.006, 0.15], [side * 0.305, 0.02, 0.27], [side * 0.3, 0.048, 0.39]], 0.014, obsidian, 0.35);
    horn([[side * 0.13, -0.025, 0.13], [side * 0.19, -0.07, 0.23], [side * 0.2, -0.1, 0.37]], 0.026, crimson, 0.2);
    for (let index = 0; index < 6; index += 1) {
      const t = index / 5;
      ports.push({
        position: new THREE.Vector3(side * (0.185 + 0.087 * t), 0.012 + 0.006 * t, 0.12 + 0.15 * t),
        direction: new THREE.Vector3(side * 0.25, 0.9, -0.35).normalize(),
        size: 0.0055 - t * 0.0018,
      });
    }

    // ---- propulsion thrusters: four on each side ------------------------------
    for (const [x, y, radius] of [[0.082, 0.038, 0.024], [0.082, -0.038, 0.024], [0.135, 0.002, 0.021], [0.044, -0.062, 0.015]]) {
      const exit = 0.45;
      tube(radius * 0.62, radius, 0.1, obsidian, [side * x, y, 0.28], 10);
      tube(radius, radius * 0.9, 0.075, steel, [side * x, y, 0.367], 24);
      tube(radius * 0.72, radius, 0.045, obsidian, [side * x, y, exit - 0.025], 24);
      const bell = new THREE.CylinderGeometry(radius * 1.05, radius * 0.72, 0.03, 32, 1, true);
      bell.rotateX(Math.PI / 2);
      add(bell, steel, [side * x, y, exit - 0.003]);
      for (const z of [0.34, 0.39, exit + 0.011]) ring(radius * 1.04, radius * 0.07, z > 0.43 ? obsidian : steel, [side * x, y, z]);
      ring(radius * 0.82, radius * 0.09, ember, [side * x, y, exit + 0.004]);
      add(new THREE.CircleGeometry(radius * 0.7, 28), basic('#8fd0ff'), [side * x, y, exit - 0.001]);
      halo('#6fb4ff', radius * 3.0, 0.5, [side * x, y, exit + 0.012], true);
    }
    // Struts tying the thruster cluster to the body.
    for (const y of [-0.03, 0.024]) box(0.09, 0.007, 0.07, obsidian, [side * 0.082, y, 0.3]);
  }

  // Instanced gun ports: bezel, short barrel and a smouldering bore.
  const bezel = keep(new THREE.TorusGeometry(1, 0.28, 8, 20));
  const barrel = keep(new THREE.CylinderGeometry(0.52, 0.68, 1.5, 10, 1, true));
  barrel.rotateX(Math.PI / 2).translate(0, 0, 0.55);
  const bore = keep(new THREE.CircleGeometry(0.46, 16));
  bore.translate(0, 0, 1.28);
  const socket = keep(new THREE.CircleGeometry(0.98, 20));
  for (const [geometry, material] of [[socket, voidBlack], [bezel, steel], [barrel, obsidian], [bore, ember]] as const) {
    const instances = new THREE.InstancedMesh(geometry, material, ports.length);
    const matrix = new THREE.Matrix4();
    const orientation = new THREE.Quaternion();
    ports.forEach(({ position, direction, size }, index) => {
      orientation.setFromUnitVectors(new THREE.Vector3(0, 0, 1), direction);
      instances.setMatrixAt(index, matrix.compose(position, orientation, new THREE.Vector3(size, size, size)));
    });
    instances.frustumCulled = false;
    hull.add(instances);
    resources.push(instances);
  }

  // ---- red gravity drive -----------------------------------------------------
  const DRIVE: Vec = [0, 0, 0.405];
  const drivePower = { value: 1 };
  const driveRoot = new THREE.Group();
  driveRoot.position.set(...DRIVE);
  driveRoot.scale.set(0.74 / SLIM, 0.74 / 0.9, 0.74);
  hull.add(driveRoot);
  const energy = (fragment: string) => keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: time, uPower: drivePower },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying vec3 vLocal;
      varying float vFacing;
      void main() {
        vUv = uv;
        vLocal = position;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: [
      '#include <logdepthbuf_pars_fragment>',
      'uniform float uTime;', 'uniform float uPower;', 'varying vec2 vUv;', 'varying vec3 vLocal;', 'varying float vFacing;',
      NOISE,
      'void main() {', '#include <logdepthbuf_fragment>', fragment, '}',
    ].join('\n'),
  }));
  // Event horizon, the churning shell around it and the disk that feeds it.
  add(new THREE.SphereGeometry(0.027, 40, 28), voidBlack, [0, 0, 0], driveRoot);
  add(new THREE.SphereGeometry(0.037, 56, 40), energy(/* glsl */ `
    vec3 p = vLocal * 95.0;
    float swirl = cNoise(p + vec3(0.0, uTime * 1.4, 0.0));
    float veins = pow(1.0 - abs(cNoise(p * 1.7 + swirl * 3.0 - uTime * 0.9) * 2.0 - 1.0), 6.0);
    float rim = pow(1.0 - vFacing, 1.6);
    vec3 color = vec3(1.0, 0.04, 0.02) * (rim * 1.5 + veins * 1.1) + vec3(1.0, 0.55, 0.35) * pow(veins, 3.0) * 0.8;
    gl_FragColor = vec4(color * uPower, 1.0);`), [0, 0, 0], driveRoot);
  const disk = add(new THREE.RingGeometry(0.03, 0.088, 96, 4), energy(/* glsl */ `
    float r = length(vLocal.xy);
    float t = clamp((r - 0.03) / 0.058, 0.0, 1.0);
    float angle = atan(vLocal.y, vLocal.x) + uTime * 1.8 + t * 5.0;
    float lanes = cNoise(vec3(cos(angle) * 3.0, sin(angle) * 3.0, t * 14.0));
    float glowing = pow(1.0 - t, 1.7) * (0.35 + 1.5 * lanes * lanes) * smoothstep(0.0, 0.08, t);
    vec3 color = mix(vec3(1.0, 0.02, 0.03), vec3(1.0, 0.6, 0.4), pow(1.0 - t, 4.0));
    gl_FragColor = vec4(color * glowing * uPower, 1.0);`), [0, 0, 0], driveRoot);
  disk.rotation.set(-0.28, 0.12, 0);
  const gimbals = [0.049, 0.06, 0.073].map((radius, index) => {
    const gimbal = new THREE.Group();
    driveRoot.add(gimbal);
    ring(radius, 0.0034 - index * 0.0004, index === 1 ? crimson : obsidian, [0, 0, 0], gimbal);
    ring(radius, 0.0008, ember, [0, 0, 0.0036], gimbal);
    for (let node = 0; node < 6; node += 1) {
      const angle = node / 6 * Math.PI * 2;
      add(new THREE.OctahedronGeometry(0.0062 - index * 0.0008), steel, [Math.cos(angle) * radius, Math.sin(angle) * radius, 0], gimbal);
    }
    return gimbal;
  });
  // Four claws cradle the drive.
  for (const quarter of [0, 1, 2, 3]) {
    const angle = Math.PI / 4 + quarter * Math.PI / 2;
    const at = (radius: number, z: number): Vec => [Math.cos(angle) * radius, Math.sin(angle) * radius, z];
    horn([at(0.045, 0.25), at(0.092, 0.33), at(0.098, 0.42), at(0.052, 0.5)], 0.018, obsidian, 0.55);
  }
  halo('#ff1208', 0.27, 0.62, DRIVE, true);
  halo('#ff6a48', 0.105, 0.5, DRIVE, true);
  halo('#ff2410', 0.1, 0.5, [0, 0.04, -0.01]);

  // Thruster plumes: blue-white at the throat, turning violet as they thin out.
  const plume = energy(/* glsl */ `
    float along = 1.0 - vUv.y;
    float fade = pow(1.0 - along, 2.4);
    float shock = 0.72 + 0.28 * pow(abs(cos(along * 26.0 - uTime * 9.0)), 3.0);
    vec3 color = mix(vec3(0.35, 0.12, 1.0), vec3(0.75, 0.93, 1.0), pow(fade, 1.6));
    gl_FragColor = vec4(color, fade * shock * pow(vFacing, 1.7) * 0.8 * uPower);`);
  const thrust = { value: 1 };
  plume.uniforms.uPower = thrust;
  for (const side of [-1, 1]) {
    for (const [x, y, radius] of [[0.082, 0.038, 0.024], [0.082, -0.038, 0.024], [0.135, 0.002, 0.021], [0.044, -0.062, 0.015]]) {
      for (const [width, depth] of [[0.86, radius * 8], [0.42, radius * 5]]) {
        const geometry = new THREE.CylinderGeometry(radius * width, radius * width * 0.1, depth, 28, 1, true);
        geometry.rotateX(-Math.PI / 2);
        add(geometry, plume, [side * x, y, 0.452 + depth / 2]);
      }
    }
  }

  // The skin flows and the drive turns on their own, whichever scene owns the ship.
  const heart = add(new THREE.SphereGeometry(0.004, 8, 6), ember, DRIVE);
  heart.frustumCulled = false;
  heart.onBeforeRender = () => {
    const seconds = (performance.now() / 1_000) % 3_600;
    time.value = seconds;
    gimbals[0].rotation.set(seconds * 0.9, 0.35, 0);
    gimbals[1].rotation.set(0.5, seconds * -0.65, seconds * 0.2);
    gimbals[2].rotation.set(Math.sin(seconds * 0.4) * 0.35, Math.cos(seconds * 0.4) * 0.35, seconds * 0.5);
  };
  // The void sphere hides the heart, so draw it first to keep the clock running.
  heart.renderOrder = -1;

  // 1 is full thrust (the default); lower values dim the plumes, drive and halos.
  ship.userData.setThrust = (intensity: number) => {
    thrust.value = intensity;
    drivePower.value = 0.6 + 0.4 * intensity;
    halos.forEach(({ material, opacity }) => { material.opacity = opacity * (0.35 + 0.65 * intensity); });
  };

  return ship;
}
