import * as THREE from 'three';
import { floatClearance } from '@/components/planet-world/flotation';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { makeVessel } from '@/components/planet-world/vessel-factory';
import { BERTH_SPACING_KM, HALL_LEVEL, arrivalPath, berthOf, dockedShips, type Point3 } from '@/lib/planet-harbor';
import { SHIPS, type ShipId } from '@/lib/ship-selection';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

// The underground containment facility, in kilometres: a sloping passage full of
// liquid, then a hall with one berth for each type of vessel.

type Resources = Array<{ dispose: () => void }>;

// Wide enough for every vessel's berth.
const HALL = { front: -5.7, back: -10.8, half: (SHIPS.length * BERTH_SPACING_KM) / 2 + 0.3, height: 1.9 } as const;
const TUNNEL_RADIUS = 0.82;
/** The arch of the passage is centred this far above the liquid. */
const TUNNEL_LIFT = 0.14;

/** Armour panels with rows of lit windows, shared by the walls and the ceiling. */
function wallTexture(windows: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const g = canvas.getContext('2d')!;
  const glow = document.createElement('canvas');
  glow.width = 1024;
  glow.height = 512;
  const e = glow.getContext('2d')!;
  e.fillStyle = '#000';
  e.fillRect(0, 0, 1024, 512);
  let seed = 41;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = '#3b4654';
  g.fillRect(0, 0, 1024, 512);
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 1024;) {
      const width = 40 + Math.floor(random() * 5) * 24;
      const shade = 48 + random() * 38;
      g.fillStyle = `rgb(${shade},${shade + 9},${shade + 20})`;
      g.fillRect(x + 1, y + 1, width - 2, 62);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      if (random() < 0.35) for (let slot = 10; slot < 56; slot += 8) g.fillRect(x + 8, y + slot, width - 16, 3);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x + 1, y + 1, width - 2, 2);
      x += width;
    }
  }
  if (windows) {
    for (const y of [150, 284, 414]) {
      for (let x = 8; x < 1016; x += 13) {
        if (random() < 0.45) continue;
        e.fillStyle = random() < 0.75 ? '#bfe6ff' : '#ffcf8a';
        e.fillRect(x, y, 8, 7);
      }
      g.fillStyle = '#141a22';
      g.fillRect(0, y + 12, 1024, 5);
    }
    e.fillStyle = '#2ecbe8';
    e.fillRect(0, 486, 1024, 5);
  }
  const make = (source: HTMLCanvasElement) => {
    const texture = new THREE.CanvasTexture(source);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
  };
  return { map: make(canvas), glow: make(glow) };
}

function signTexture(number: number, name: string, own: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#04101a';
  g.fillRect(0, 0, 512, 192);
  g.strokeStyle = own ? '#ffc24a' : '#46dcff';
  g.lineWidth = 8;
  g.strokeRect(6, 6, 500, 180);
  g.fillStyle = own ? '#ffd27a' : '#aeefff';
  g.textAlign = 'center';
  g.font = '900 74px sans-serif';
  g.fillText('BERTH ' + String(number).padStart(2, '0'), 256, 90);
  g.font = '700 40px sans-serif';
  g.fillText(name, 256, 150, 470);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Still, dark liquid that mirrors the lamps above it. */
function dockLiquid(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vPlace;
      void main() {
        vPlace = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform vec4 uShip;
      uniform float uWake;
      uniform vec3 uEye;
      varying vec3 vPlace;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float ripple(vec2 p) {
        return noise(p * 11.0 + vec2(uTime * 0.35, uTime * 0.2)) * 0.6 + noise(p * 29.0 - vec2(uTime * 0.5, uTime * 0.6)) * 0.25 + noise(p * 3.0 + uTime * 0.08);
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = vPlace.xz;
        float pixel = max(length(fwidth(p)), 1e-5);
        vec2 from = p - uShip.xy;
        float behind = -dot(from, uShip.zw);
        float beside = abs(from.x * uShip.w - from.y * uShip.z);
        float spread = 0.16 + max(behind, 0.0) * 0.24;
        float arms = exp(-pow((beside - spread) / (0.02 + max(behind, 0.0) * 0.03), 2.0)) * smoothstep(-0.35, 0.1, behind) * exp(-max(behind, 0.0) / 1.2);
        float churn = exp(-pow(beside / 0.08, 2.0)) * smoothstep(0.3, 0.5, behind) * exp(-max(behind, 0.0) / 0.9);
        float centre = ripple(p);
        vec2 tilt = vec2(ripple(p + vec2(0.01, 0.0)) - centre, ripple(p + vec2(0.0, 0.01)) - centre) * 0.055 * (1.0 - smoothstep(0.01, 0.15, pixel));
        tilt += vec2(uShip.w, -uShip.z) * sin((beside - spread) * 130.0) * arms * uWake * 0.12;
        vec3 normal = normalize(vec3(-tilt.x, 1.0, -tilt.y));
        vec3 view = normalize(vPlace - uEye);
        vec3 mirrored = reflect(view, normal);
        float rise = max(mirrored.y, 0.02);
        // Where the reflected ray meets the lamps overhead.
        bool hall = vPlace.z < ${HALL.front.toFixed(2)};
        float height = hall ? ${(HALL.height - 0.05).toFixed(2)} : ${(TUNNEL_LIFT + TUNNEL_RADIUS * 0.92).toFixed(2)};
        vec2 above = p + mirrored.xz * (height / rise);
        float blur = 0.012 + pixel * 2.0;
        float strips = hall
          ? (1.0 - smoothstep(0.03, 0.03 + blur, abs(fract(above.x / ${BERTH_SPACING_KM.toFixed(3)}) - 0.5) * ${BERTH_SPACING_KM.toFixed(3)}))
            * step(${(HALL.back + 0.3).toFixed(2)}, above.y) * step(above.y, ${(HALL.front - 0.4).toFixed(2)}) * step(abs(above.x), ${(HALL.half - 0.8).toFixed(2)})
          : 1.0 - smoothstep(0.025, 0.025 + blur, abs(fract(above.y / 0.4) - 0.5) * 0.4);
        vec3 surround = mix(vec3(0.018, 0.035, 0.05), vec3(0.07, 0.1, 0.13), smoothstep(0.0, 0.5, rise));
        vec3 reflected = surround + (hall ? vec3(0.8, 0.93, 1.0) : vec3(0.25, 0.85, 1.0)) * strips * 1.1;
        float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(-view, normal), 0.0), 3.0);
        vec3 color = mix(vec3(0.003, 0.024, 0.032), reflected, clamp(fresnel * 1.2, 0.0, 1.0));
        // Lane lights under the surface.
        float lane = hall ? abs(fract(p.x / ${BERTH_SPACING_KM.toFixed(3)}) - 0.5) * ${BERTH_SPACING_KM.toFixed(3)} : 9.0;
        float guide = (1.0 - smoothstep(0.004, 0.004 + pixel, abs(lane - 0.36))) * step(fract(p.y / 0.18), 0.5)
          * step(p.y, ${(HALL.front - 1.8).toFixed(2)}) * step(abs(p.x), ${(HALL.half - 1.0).toFixed(2)});
        color += vec3(0.1, 0.7, 0.85) * guide * 0.6;
        color += vec3(0.35, 0.55, 0.62) * clamp((arms + churn) * uWake * (0.4 + noise(p * 55.0 + uTime)), 0.0, 1.0) * 0.55;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A strip of liquid following the floor of the passage. */
function passageFloor(path: Point3[], half: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  path.forEach(([x, y, z], index) => {
    positions.push(x - half, y, z, x + half, y, z);
    if (index) {
      const a = (index - 1) * 2;
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** The arched wall of the passage, swept along its floor. */
function passageShell(path: Point3[]) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const around = 28;
  let travelled = 0;
  path.forEach(([x, y, z], index) => {
    if (index) travelled += Math.hypot(x - path[index - 1][0], y - path[index - 1][1], z - path[index - 1][2]);
    for (let step = 0; step <= around; step += 1) {
      const angle = -0.22 + step / around * (Math.PI + 0.44);
      positions.push(x + Math.cos(angle) * TUNNEL_RADIUS, y + TUNNEL_LIFT + Math.sin(angle) * TUNNEL_RADIUS, z);
      uvs.push(travelled * 0.7, step / around * 2);
      if (index && step < around) {
        const a = (index - 1) * (around + 1) + step;
        const b = a + around + 1;
        indices.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function makeDockWorld(options: { renderer: THREE.WebGLRenderer; ship: ShipId; compact: boolean; resources: Resources }) {
  const { renderer, ship, resources } = options;
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#02060b');
  const level = HALL_LEVEL;
  const ceiling = level + HALL.height;

  const standard = (color: string, metalness = 0.5, roughness = 0.55, emissive = '#000000') =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive }));
  const steel = standard('#7d8a99', 0.7, 0.4, '#0b1017');
  const dark = standard('#222a35', 0.6, 0.55, '#05080c');
  const deck = standard('#4a535f', 0.3, 0.75, '#0a0d12');
  const hazard = standard('#d59a22', 0.4, 0.55, '#3a2604');
  const light = (color: string, strength = 1.7) =>
    keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), toneMapped: false }));
  const cyan = light('#4fe0ff', 1.5);
  const white = light('#e6f4ff', 1.5);
  const amber = light('#ffb43c', 1.6);

  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const put = (material: THREE.Material, x: number, y: number, z: number, width: number, height: number, depth: number) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(width, height, depth);
    scene.add(mesh);
    return mesh;
  };

  // ---- walls ------------------------------------------------------------------
  const plates = wallTexture(true);
  const ribbed = wallTexture(false);
  [plates.map, plates.glow, ribbed.map, ribbed.glow].forEach(texture => resources.push(texture));
  const wall = (width: number, height: number, repeat: number) => {
    const map = keep(plates.map.clone());
    const glow = keep(plates.glow.clone());
    map.repeat.set(repeat, 1);
    glow.repeat.set(repeat, 1);
    const material = keep(new THREE.MeshStandardMaterial({
      map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0.9, metalness: 0.45, roughness: 0.6, side: THREE.DoubleSide,
    }));
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(width, height)), material);
    scene.add(mesh);
    return mesh;
  };
  const depth = HALL.front - HALL.back;
  const base = level - 0.15;
  const tall = HALL.height + 0.15;
  wall(HALL.half * 2, tall, 3).position.set(0, base + tall / 2, HALL.back);
  for (const side of [-1, 1]) {
    const mesh = wall(depth, tall, 2.5);
    mesh.position.set(side * HALL.half, base + tall / 2, (HALL.front + HALL.back) / 2);
    mesh.rotation.y = -side * Math.PI / 2;
  }
  // The front wall, open where the passage arrives.
  const mouth = new THREE.Shape();
  mouth.moveTo(-HALL.half, base);
  mouth.lineTo(-TUNNEL_RADIUS, base);
  mouth.lineTo(-TUNNEL_RADIUS, level + TUNNEL_LIFT);
  mouth.absarc(0, level + TUNNEL_LIFT, TUNNEL_RADIUS, Math.PI, 0, true);
  mouth.lineTo(TUNNEL_RADIUS, base);
  mouth.lineTo(HALL.half, base);
  mouth.lineTo(HALL.half, ceiling);
  mouth.lineTo(-HALL.half, ceiling);
  mouth.closePath();
  const front = new THREE.Mesh(keep(new THREE.ShapeGeometry(mouth, 32)), keep(new THREE.MeshStandardMaterial({ color: '#2b333f', metalness: 0.5, roughness: 0.6, side: THREE.DoubleSide, emissive: '#070b11' })));
  front.position.z = HALL.front;
  scene.add(front);
  const roof = new THREE.Mesh(keep(new THREE.PlaneGeometry(HALL.half * 2, depth)), dark);
  roof.rotation.x = Math.PI / 2;
  roof.position.set(0, ceiling, (HALL.front + HALL.back) / 2);
  scene.add(roof);
  // Girders and lamp strips overhead, one strip above each berth.
  for (let z = HALL.front - 0.35; z > HALL.back; z -= 0.75) {
    put(steel, 0, ceiling - 0.05, z, HALL.half * 2, 0.07, 0.07);
    for (const side of [-1, 1]) {
      put(steel, side * (HALL.half - 0.05), base + tall / 2, z, 0.1, tall, 0.09);
      put(cyan, side * (HALL.half - 0.108), level + 0.5, z, 0.006, 0.55, 0.012);
    }
  }
  for (const { id } of SHIPS) put(white, berthOf(id).x, ceiling - 0.025, (HALL.front + HALL.back) / 2 - 0.05, 0.05, 0.012, depth - 0.8);

  // ---- passage ----------------------------------------------------------------
  const route = arrivalPath(ship);
  const passage: Point3[] = [[0, 0, 2.6], [0, 0, 1.3], ...route.filter(point => point[2] > HALL.front)];
  passage.push([0, level, HALL.front]);
  const shellMap = keep(ribbed.map.clone());
  const shell = new THREE.Mesh(keep(passageShell(passage)), keep(new THREE.MeshStandardMaterial({
    map: shellMap, metalness: 0.5, roughness: 0.55, emissive: '#081019', side: THREE.DoubleSide,
  })));
  scene.add(shell);
  const rib = keep(new THREE.TorusGeometry(TUNNEL_RADIUS - 0.012, 0.012, 6, 48, Math.PI + 0.4).rotateZ(-0.2));
  const ring = keep(new THREE.TorusGeometry(TUNNEL_RADIUS - 0.02, 0.028, 6, 48, Math.PI + 0.4).rotateZ(-0.2));
  let since = 0;
  let count = 0;
  passage.forEach((point, index) => {
    if (index) since += Math.hypot(...point.map((value, axis) => value - passage[index - 1][axis]));
    if (since < 0.2 && index) return;
    since = 0;
    count += 1;
    const mesh = new THREE.Mesh(count % 2 ? rib : ring, count % 2 ? (count % 8 === 1 ? amber : cyan) : steel);
    mesh.position.set(point[0], point[1] + TUNNEL_LIFT, point[2]);
    scene.add(mesh);
  });
  const entrance = new THREE.Mesh(ring, cyan);
  entrance.position.set(0, level + TUNNEL_LIFT, HALL.front - 0.02);
  entrance.scale.setScalar(1.04);
  scene.add(entrance);

  // ---- liquid -----------------------------------------------------------------
  const liquidUniforms = {
    uTime: { value: 0 }, uShip: { value: new THREE.Vector4(0, 0, 0, -1) }, uWake: { value: 0 }, uEye: { value: new THREE.Vector3() },
  };
  const liquid = keep(dockLiquid(liquidUniforms));
  scene.add(new THREE.Mesh(keep(passageFloor(passage, TUNNEL_RADIUS)), liquid));
  const basin = new THREE.Mesh(keep(new THREE.PlaneGeometry(HALL.half * 2, depth).rotateX(-Math.PI / 2).translate(0, level, (HALL.front + HALL.back) / 2)), liquid);
  scene.add(basin);

  // ---- berths -----------------------------------------------------------------
  const glow = makeGlowFactory(resources);
  const pierHead = -8.35;
  const pierLength = pierHead - HALL.back;
  for (let index = 0; index <= SHIPS.length; index += 1) {
    const x = (index - SHIPS.length / 2) * BERTH_SPACING_KM;
    const z = (pierHead + HALL.back) / 2;
    put(deck, x, level + 0.012, z, 0.15, 0.07, pierLength);
    for (const side of [-1, 1]) put(cyan, x + side * 0.076, level + 0.035, z, 0.004, 0.006, pierLength);
    put(hazard, x, level + 0.05, pierHead - 0.03, 0.15, 0.008, 0.05);
    for (let at = pierHead - 0.25; at > HALL.back + 0.2; at -= 0.42) {
      put(steel, x, level + 0.075, at, 0.05, 0.06, 0.07);
      put(amber, x, level + 0.11, at, 0.012, 0.012, 0.012);
    }
    // Gantry over the pier.
    for (const at of [-8.75, -10.2]) put(steel, x, level + HALL.height / 2, at, 0.04, HALL.height, 0.04);
    put(hazard, x, level + 0.78, -9.48, 0.055, 0.06, 1.5);
  }
  const walk = HALL.back + 0.22;
  put(deck, 0, level + 0.012, walk, HALL.half * 2, 0.07, 0.44);
  put(cyan, 0, level + 0.048, walk + 0.222, HALL.half * 2, 0.006, 0.004);
  const lamps = new Map<ShipId, THREE.MeshBasicMaterial>();
  const signGeometry = keep(new THREE.PlaneGeometry(0.8, 0.3));
  SHIPS.forEach(({ id, name }) => {
    const berth = berthOf(id);
    const own = id === ship;
    const map = keep(signTexture(berth.number, name, own));
    const sign = new THREE.Mesh(signGeometry, keep(new THREE.MeshBasicMaterial({ map, toneMapped: false })));
    sign.position.set(berth.x, level + 0.62, HALL.back + 0.012);
    scene.add(sign);
    const marker = light(own ? '#ffb43c' : '#4fe0ff', 1.6);
    lamps.set(id, marker);
    put(marker, berth.x, level + 0.4, HALL.back + 0.02, 0.82, 0.018, 0.006);
    // A cradle arm over each berth.
    put(steel, berth.x, level + 0.78, -10.15, BERTH_SPACING_KM, 0.05, 0.06);
    put(dark, berth.x, level + 0.66, -10.15, 0.09, 0.18, 0.09);
    const spot = glow(own ? '#ffb43c' : '#6fd8ff', 0.5, 0.35);
    spot.position.set(berth.x, level + HALL.height - 0.12, berth.z);
    scene.add(spot);
  });

  // The other three vessels, already in their berths.
  const idle = dockedShips(ship).map(({ id, x, z }) => {
    const vessel = makeVessel(renderer, resources, id, options.compact ? 384 : 512);
    vessel.scale.setScalar(1 / VOYAGE_SCALE.spacecraftLength);
    const afloat = floatClearance(vessel);
    vessel.position.set(x, level + afloat, z);
    vessel.userData.setThrust(0.03);
    scene.add(vessel);
    return { vessel, afloat };
  });

  // ---- light ------------------------------------------------------------------
  const sky = new THREE.HemisphereLight('#bcd9ff', '#16303a', 1.15);
  const key = new THREE.DirectionalLight('#f1f7ff', 1.5);
  key.position.set(-0.5, 1, 0.55);
  const rim = new THREE.DirectionalLight('#52cfff', 0.8);
  rim.position.set(0.8, 0.25, -0.6);
  scene.add(sky, key, rim);
  for (const [x, y, z, color, power] of [
    [-1.6, level + 1.4, -8.6, '#9fd6ff', 1.4], [1.6, level + 1.4, -8.6, '#9fd6ff', 1.4], [0, level + 1.3, -6.5, '#ffd9a8', 0.9], [0, 0.6, -1.4, '#5fd8ff', 0.6],
  ] as const) {
    const lamp = new THREE.PointLight(color, power, 6, 1.4);
    lamp.position.set(x, y, z);
    scene.add(lamp);
  }

  const update = (seconds: number, eye: THREE.Vector3, wake: { x: number; z: number; dx: number; dz: number; strength: number }) => {
    liquidUniforms.uTime.value = seconds;
    liquidUniforms.uEye.value.copy(eye);
    liquidUniforms.uShip.value.set(wake.x, wake.z, wake.dx, wake.dz);
    liquidUniforms.uWake.value = wake.strength;
    idle.forEach(({ vessel, afloat }, index) => { vessel.position.y = level + afloat + Math.sin(seconds * 0.7 + index * 2.1) * 0.004; });
    const own = lamps.get(ship);
    if (own) own.color.set('#ffb43c').multiplyScalar(seconds % 1.2 < 0.6 ? 1.9 : 0.5);
  };

  return { scene, update };
}
