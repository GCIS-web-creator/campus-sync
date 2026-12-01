import * as THREE from 'three';
import { makeFacadeMaterial, type CityUniforms } from '@/components/planet-world/city-shaders';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { buildCityLayout, type CityShape } from '@/lib/planet-city';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM, type Vector3Km } from '@/lib/planet-free-flight-physics';
import {
  AIM_POINT_KM, GLIDE_ANGLE, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM, TERRAIN_SHAPE, TERRAIN_WAVES, type Airport,
} from '@/lib/planet-spaceport';

// Everything seen below the top of the atmosphere, drawn in kilometres around the
// camera: sky, curved ground, the spaceport and the city of the ground view.

type Resources = Array<{ dispose: () => void }>;
const R = FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM;
/** City blocks begin this far north of the runway. */
const CITY_NORTH_KM = 9;
const CITY_RADIUS_KM = 22;

const vector = (v: Vector3Km) => new THREE.Vector3(v.x, v.y, v.z);
const number = (value: number) => value.toFixed(5);

const NOISE = /* glsl */ `
  float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
  }
`;

// Air colour toward a direction, shared by the sky and by distance haze on the ground.
const AIR = /* glsl */ `
  uniform float uDay;
  uniform float uAltitude;
  uniform vec3 uSun;
  uniform vec3 uUp;
  uniform vec3 uAir;
  vec3 horizonColor(vec3 direction) {
    float toward = pow(max(dot(direction, uSun), 0.0), 5.0);
    vec3 day = mix(vec3(0.62, 0.76, 0.9), uAir, 0.28) + vec3(0.28, 0.18, 0.06) * toward;
    vec3 night = mix(vec3(0.016, 0.022, 0.055), uAir * 0.09, 0.4);
    return mix(night, day, uDay);
  }
`;

function terrainMaterial(uniforms: Record<string, THREE.IUniform>) {
  const waves = TERRAIN_WAVES.map(([x, y, z, phase]) =>
    `sum += sin(dot(point, vec3(${number(x)}, ${number(y)}, ${number(z)})) + ${number(phase)});`).join('\n        ');
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform vec3 uUp;
      uniform vec3 uTangent;
      uniform vec3 uBitangent;
      uniform vec3 uAirportUp;
      uniform float uAltitude;
      uniform float uMaxArc;
      varying vec3 vView;
      varying vec3 vDirection;
      varying float vHeight;
      float terrain(vec3 direction) {
        float distance_ = ${number(R)} * length(direction - uAirportUp);
        float reach = smoothstep(${number(TERRAIN_SHAPE.flatKm)}, ${number(TERRAIN_SHAPE.fullKm)}, distance_)
          * (1.0 - smoothstep(${number(TERRAIN_SHAPE.fadeStartKm)}, ${number(TERRAIN_SHAPE.fadeEndKm)}, distance_));
        if (reach <= 0.0) return 0.0;
        vec3 point = direction * ${number(R)};
        float sum = 0.0;
        ${waves}
        return pow(max(sum / ${number(TERRAIN_WAVES.length)}, 0.0), 1.5) * ${number(TERRAIN_SHAPE.heightKm * 2)} * reach;
      }
      void main() {
        // position.x is the angle around the point below the camera, position.y the reach.
        float arc = position.y * position.y * position.y * uMaxArc;
        vec3 side = uTangent * cos(position.x) + uBitangent * sin(position.x);
        vec3 direction = normalize(uUp * cos(arc) + side * sin(arc));
        float height = terrain(direction);
        float half_ = sin(arc * 0.5);
        // Written relative to the camera so that nearby ground does not jitter.
        vec3 relative = uUp * (-2.0 * half_ * half_ * ${number(R)} - uAltitude) + side * (sin(arc) * ${number(R)}) + direction * height;
        vView = relative;
        vDirection = direction;
        vHeight = height;
        gl_Position = projectionMatrix * viewMatrix * vec4(relative, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uSurface;
      uniform vec3 uAirportUp;
      uniform vec3 uAirportEast;
      uniform vec3 uAirportNorth;
      varying vec3 vView;
      varying vec3 vDirection;
      varying float vHeight;
      ${AIR}
      ${NOISE}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vDirection);
        vec2 uv = vec2(fract(atan(d.z, -d.x) / 6.2831853), 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265);
        vec3 base = texture2D(uSurface, uv).rgb;
        float water = smoothstep(0.0, 0.06, base.b - max(base.r, base.g));
        // Kilometres east and north of the spaceport.
        vec2 q = vec2(dot(d - uAirportUp, uAirportEast), dot(d - uAirportUp, uAirportNorth)) * ${number(R)};
        float range = length(q);
        float distance_ = length(vView);
        float pixel = max(length(fwidth(q)), 1e-5);
        float broad = sNoise(q * 0.08) * 0.6 + sNoise(q * 0.31) * 0.4;
        float fine = sNoise(q * 2.1) * 0.6 + sNoise(q * 9.0) * 0.4;
        float fineSeen = 1.0 - smoothstep(0.08, 0.4, pixel);
        // Irregular holdings: a bent, tilted grid whose cells are split unevenly, with hedges between.
        vec2 bent = q + vec2(sNoise(q * 0.23), sNoise(q * 0.19 + 5.0)) * 2.6;
        vec2 plot = mat2(0.86, 0.5, -0.5, 0.86) * bent / vec2(1.1, 0.75);
        plot.x += sHash(vec2(floor(plot.y), 2.0)) * 3.0;
        plot.x *= 1.0 + step(0.55, sHash(floor(plot) + 7.0));
        float plotSeen = 1.0 - smoothstep(0.15, 0.7, pixel);
        float crop = sHash(floor(plot));
        vec2 hedge = abs(fract(plot) - 0.5);
        float border = smoothstep(0.44, 0.49, max(hedge.x, hedge.y)) * plotSeen;
        // Close to the spaceport the coarse planet map gives way to open country.
        vec3 ground = mix(vec3(0.085, 0.13, 0.055), base, smoothstep(45.0, 160.0, range));
        float region = sNoise(q * 0.011 + 3.0) * 0.65 + sNoise(q * 0.034) * 0.35;
        ground *= mix(vec3(0.7, 0.82, 0.72), vec3(1.35, 1.18, 0.92), region);
        vec3 land = ground * (0.78 + broad * 0.45) * (1.0 + (fine - 0.5) * 0.35 * fineSeen);
        vec3 field = mix(vec3(0.075, 0.14, 0.045), vec3(0.2, 0.2, 0.085), crop);
        field *= 1.0 + sin(dot(plot, vec2(0.0, 55.0))) * 0.07 * (1.0 - smoothstep(0.008, 0.03, pixel));
        field = mix(field, vec3(0.03, 0.065, 0.025), border * 0.75);
        float farmed = smoothstep(80.0, 35.0, range) * smoothstep(0.2, 0.36, broad);
        land = mix(land, field * (0.85 + fine * 0.3), farmed * 0.7 * mix(0.5, 1.0, plotSeen));
        float forest = smoothstep(0.58, 0.7, sNoise(q * 0.55 + 31.0) + (fine - 0.5) * 0.28 + (sNoise(q * 3.7) - 0.5) * 0.16);
        land = mix(land, vec3(0.025, 0.07, 0.025) * (0.7 + fine * 0.6), forest * (1.0 - farmed) * smoothstep(500.0, 200.0, range));
        vec3 color = mix(land, base * 0.8, water * smoothstep(30.0, 120.0, range));

        // Rock and snow on the mountains.
        color = mix(color, vec3(0.2, 0.17, 0.15) * (0.7 + fine * 0.6), smoothstep(0.25, 0.9, vHeight));
        color = mix(color, vec3(0.82, 0.86, 0.92), smoothstep(1.5, 2.1, vHeight + broad * 0.4));

        // The city district and the paved ground of the spaceport.
        float town = smoothstep(${number(CITY_RADIUS_KM)}, ${number(CITY_RADIUS_KM * 0.35)}, length((q - vec2(0.0, ${number(CITY_NORTH_KM)})) * vec2(0.7, 1.0)) + broad * 7.0) * step(2.4, abs(q.y));
        vec2 block = q / 0.32;
        vec2 street = abs(fract(block) - 0.5);
        float blockSeen = 1.0 - smoothstep(0.04, 0.18, pixel);
        float road = max(smoothstep(0.38, 0.44, max(street.x, street.y)) * blockSeen, 0.18 * (1.0 - blockSeen));
        vec3 roofs = mix(vec3(0.12, 0.14, 0.17), vec3(0.4, 0.42, 0.44), mix(0.4, sHash(floor(block * 2.0)), blockSeen));
        color = mix(color, mix(roofs, vec3(0.045, 0.05, 0.06), road), town);
        float apron = step(abs(q.x), ${number(RUNWAY_LENGTH_KM / 2 + 2)}) * step(abs(q.y + 1.5), 4.0);
        color = mix(color, vec3(0.16, 0.17, 0.17) * (0.85 + fine * 0.3), apron);

        vec3 normal = normalize(cross(dFdx(vView), dFdy(vView)));
        if (dot(normal, uUp) < 0.0) normal = -normal;
        float sunlit = clamp(dot(normal, uSun), 0.0, 1.0);
        vec3 lit = color * mix(0.07, 0.35 + sunlit * 1.05, uDay);
        vec2 lamp = floor(q / 0.11);
        float lights = max(step(0.86, sHash(lamp)) * blockSeen, 0.09 * (1.0 - blockSeen)) * town;
        lit += mix(vec3(1.0, 0.62, 0.28), vec3(0.4, 0.75, 1.0), step(0.75, sHash(lamp + 9.0))) * (lights * 0.7 + road * town * 0.16) * (1.0 - uDay);

        // Haze thickens with distance and thins out as the camera climbs.
        float thickness = mix(0.0075, 0.0007, smoothstep(2.0, 90.0, uAltitude));
        float haze = 1.0 - exp(-distance_ * thickness);
        gl_FragColor = vec4(mix(lit, horizonColor(normalize(vView)), clamp(haze, 0.0, 0.96)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function skyMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position * 3000.0, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      varying vec3 vDirection;
      ${AIR}
      ${NOISE}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vDirection);
        float dip = -sqrt(max(0.0, 2.0 * uAltitude / ${number(R)}));
        float above = dot(d, uUp) - dip;
        float air = exp(-max(uAltitude, 0.0) / 38.0);
        float spread = mix(0.035, 0.5, air);
        float band = exp(-max(above, 0.0) / spread);
        vec3 zenith = mix(vec3(0.0015, 0.002, 0.007), mix(vec3(0.08, 0.28, 0.66), uAir * 0.6, 0.25), air * uDay);
        vec3 color = mix(zenith, horizonColor(d), clamp(band * mix(0.75, 1.0, air), 0.0, 1.0));
        vec3 cell = floor(d * 420.0);
        float star = step(0.9965, sHash(cell.xy + cell.z * 17.0)) * sHash(cell.yz);
        color += vec3(star) * (1.0 - air * uDay) * smoothstep(0.0, 0.08, above);
        float sun = max(dot(d, uSun), 0.0);
        color += vec3(1.0, 0.9, 0.72) * (smoothstep(0.99993, 0.99996, sun) * 8.0 + pow(sun, 300.0) * 0.5) * uDay * step(0.0, above);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A ring grid: x is the angle, y the 0–1 reach, finest under the camera. */
function groundGrid(rings: number, segments: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    for (let segment = 0; segment <= segments; segment += 1) positions.push(segment / segments * Math.PI * 2, ring / rings, 0);
  }
  for (let ring = 0; ring < rings; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const a = ring * (segments + 1) + segment;
      const b = a + segments + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** How far the round ground falls away from the flat airport plane, in km. */
const drop = (east: number, north: number) => (east * east + north * north) / (2 * R);

function runwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4096;
  canvas.height = 328;
  const g = canvas.getContext('2d')!;
  const x = (km: number) => (km / RUNWAY_LENGTH_KM + 0.5) * canvas.width;
  const y = (km: number) => (0.5 - km / RUNWAY_WIDTH_KM) * canvas.height;
  g.fillStyle = '#2b2e33';
  g.fillRect(0, 0, canvas.width, canvas.height);
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let index = 0; index < 5200; index += 1) {
    g.fillStyle = random() < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.05)';
    g.fillRect(random() * canvas.width, random() * canvas.height, 4 + random() * 60, 1 + random() * 4);
  }
  g.fillStyle = '#e9edf0';
  g.fillRect(0, y(0.93), canvas.width, 4);
  g.fillRect(0, y(-0.93) - 4, canvas.width, 4);
  for (let km = -11; km < 11; km += 0.6) g.fillRect(x(km), y(0.015), x(0.3) - x(0), 5);
  for (const side of [-1, 1]) {
    const edge = side * (RUNWAY_LENGTH_KM / 2 - 0.15);
    for (let bar = -0.78; bar <= 0.79; bar += 0.13) if (Math.abs(bar) > 0.08) g.fillRect(x(edge) - (side > 0 ? 100 : 0), y(bar) - 5, 100, 10);
    const aim = side * (RUNWAY_LENGTH_KM / 2 - AIM_POINT_KM);
    for (const across of [0.42, -0.42]) g.fillRect(x(aim) - 40, y(across) - 24, 80, 48);
    for (let mark = 1; mark <= 3; mark += 1) {
      for (const across of [0.36, -0.36]) g.fillRect(x(aim - side * mark * 0.8) - 22, y(across) - 7, 44, 14);
    }
    // Dark rubber where ships touch down.
    const rubber = g.createRadialGradient(x(aim), y(0), 0, x(aim), y(0), 260);
    rubber.addColorStop(0, 'rgba(8,8,10,0.55)');
    rubber.addColorStop(1, 'rgba(8,8,10,0)');
    g.fillStyle = rubber;
    g.fillRect(x(aim) - 260, y(0.5), 520, y(-0.5) - y(0.5));
    g.fillStyle = '#e9edf0';
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

function makeAirportModel(resources: Resources) {
  const group = new THREE.Group();
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const standard = (color: string, metalness = 0.4, roughness = 0.55, emissive = '#000000') =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive }));
  // A flat slab bent to follow the planet. x runs along the runway, -z is north.
  const slab = (east: number, north: number, width: number, depth: number, lift: number, material: THREE.Material) => {
    const geometry = keep(new THREE.PlaneGeometry(width, depth, Math.max(1, Math.ceil(width * 4)), 2).rotateX(-Math.PI / 2));
    const position = geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      const x = position.getX(index) + east;
      const z = position.getZ(index) - north;
      position.setXYZ(index, x, lift - drop(x, z), z);
    }
    geometry.computeVertexNormals();
    group.add(new THREE.Mesh(geometry, material));
  };
  const runwayMap = keep(runwayTexture());
  slab(0, 0, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM, 0.006, keep(new THREE.MeshStandardMaterial({ map: runwayMap, emissiveMap: runwayMap, emissive: '#2a2c30', roughness: 0.9 })));
  const taxi = standard('#33363b', 0.1, 0.9);
  slab(0, -2.1, RUNWAY_LENGTH_KM - 1, 0.5, 0.005, taxi);
  for (const east of [-11.8, -6, 0, 6, 11.8]) slab(east, -1.4, 0.45, 1.1, 0.0045, taxi);
  slab(0, -3.7, 12, 2.4, 0.004, standard('#43474d', 0.1, 0.85));
  const paint = keep(new THREE.MeshBasicMaterial({ color: '#d8a92a' }));
  slab(0, -2.1, RUNWAY_LENGTH_KM - 1.4, 0.02, 0.0075, paint);
  for (let east = -5; east <= 5; east += 2) slab(east, -3.7, 0.02, 2.2, 0.0065, paint);

  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, east: number, north: number, height: number, size: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(east, height - drop(east, north), -north);
    mesh.scale.set(...size);
    group.add(mesh);
    return mesh;
  };
  const hull = standard('#aeb8c4', 0.75, 0.35, '#0a0e14');
  const dark = standard('#161b24', 0.6, 0.5);
  const glass = standard('#2c5a78', 0.9, 0.12, '#0d3a52');
  const lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fe6ff').multiplyScalar(1.4), toneMapped: false }));
  // Hangars big enough to take a kilometre-long ship.
  const vault = keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 32, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2));
  for (const east of [-5.2, -3.4, 3.4, 5.2]) {
    put(vault, hull, east, -5.5, 0, [1.25, 0.9, 1.6]);
    put(box, dark, east, -4.69, 0.13, [1.0, 0.26, 0.03]);
    put(box, lamp, east, -4.67, 0.275, [1.05, 0.012, 0.012]);
  }
  // Terminal and control tower.
  put(box, hull, 0, -5.4, 0.11, [3.4, 0.22, 0.7]);
  put(box, glass, 0, -5.04, 0.12, [3.2, 0.13, 0.04]);
  const round = keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 24));
  const cone = keep(new THREE.CylinderGeometry(0.34, 0.5, 1, 24));
  put(cone, hull, 2.2, -4.6, 0.3, [0.22, 0.6, 0.22]);
  put(round, glass, 2.2, -4.6, 0.64, [0.3, 0.09, 0.3]);
  put(round, hull, 2.2, -4.6, 0.7, [0.34, 0.03, 0.34]);
  put(round, lamp, 2.2, -4.6, 0.78, [0.012, 0.14, 0.012]);
  for (let index = 0; index < 14; index += 1) {
    const east = -9 + index * 0.52 + (index > 6 ? 11.4 : 0);
    put(box, index % 3 ? hull : dark, east, -3.9 - (index % 2) * 0.8, 0.05 + (index % 4) * 0.015, [0.34, 0.1 + (index % 4) * 0.03, 0.4]);
  }
  for (const east of [-6.4, -1.9, 1.5, 6.4]) put(round, hull, east, -6.4, 0.09, [0.42, 0.18, 0.42]);

  // Runway, approach and threshold lights.
  const bulb = keep(new THREE.SphereGeometry(1, 6, 4));
  const lights = (color: string, radius: number, points: Array<[number, number]>) => {
    const material = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), toneMapped: false }));
    const mesh = keep(new THREE.InstancedMesh(bulb, material, points.length));
    const matrix = new THREE.Matrix4();
    points.forEach(([east, north], index) => mesh.setMatrixAt(index, matrix.makeScale(radius, radius, radius).setPosition(east, 0.012 - drop(east, north), -north)));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const half = RUNWAY_LENGTH_KM / 2;
  const edge: Array<[number, number]> = [];
  for (let east = -half; east <= half; east += 0.25) edge.push([east, RUNWAY_WIDTH_KM / 2 + 0.03], [east, -RUNWAY_WIDTH_KM / 2 - 0.03]);
  lights('#fff2c4', 0.012, edge);
  const ends: Array<[number, number]> = [];
  const approach: Array<[number, number]> = [];
  for (const side of [-1, 1]) {
    for (let north = -1; north <= 1.001; north += 0.1) ends.push([side * (half + 0.03), north]);
    for (let step = 1; step <= 24; step += 1) {
      const wide = step % 6 === 0 ? 5 : 1;
      for (let bar = -wide; bar <= wide; bar += 1) approach.push([side * (half + step * 0.25), bar * 0.09]);
    }
  }
  lights('#3dff8a', 0.016, ends);
  lights('#ffffff', 0.014, approach);

  // Four glide-path lamps beside each aiming point: two white and two red on the correct path.
  const glidePaths = [-1, 1].map((side) => {
    const east = side * (half - AIM_POINT_KM);
    const lamps = [0, 1, 2, 3].map((index) => {
      const material = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
      put(bulb, material, east, RUNWAY_WIDTH_KM / 2 + 0.16 + index * 0.09, 0.04, [0.022, 0.022, 0.022]);
      return material;
    });
    return { east, side, lamps };
  });
  return { group, glidePaths };
}

function makeCity(planetNumber: number, stage: number, uniforms: CityUniforms, viewer: THREE.IUniform<THREE.Vector3>, tiles: number, resources: Resources) {
  const group = new THREE.Group();
  // The street-view facade, retargeted to city-local metres and an airborne viewer.
  const facade = makeFacadeMaterial(uniforms);
  facade.uniforms = { ...facade.uniforms, uViewer: viewer };
  facade.vertexShader = '#include <common>\n#include <logdepthbuf_pars_vertex>\n' + facade.vertexShader.replace(
    /vec4 world = modelMatrix[\s\S]*gl_Position = projectionMatrix \* viewMatrix \* world;/,
    [
      'vec4 local = instanceMatrix * vec4(position, 1.0);',
      'vWorld = local.xyz;',
      'vNormalW = normalize(mat3(instanceMatrix) * (normal / (instanceSize * instanceSize)));',
      'gl_Position = projectionMatrix * modelViewMatrix * local;',
      '#include <logdepthbuf_vertex>',
    ].join('\n'));
  facade.fragmentShader = '#include <logdepthbuf_pars_fragment>\nuniform vec3 uViewer;\n' + facade.fragmentShader
    .replace('length(world - cameraPosition)', 'length(world - cameraPosition) * 0.012')
    .replaceAll('cameraPosition', 'uViewer')
    .replace(/void main\(\) \{/, 'void main() {\n#include <logdepthbuf_fragment>')
    .replace(/(gl_FragColor = vec4\(applyHaze\(color, vWorld\), 1\.0\);)/, '$1\ngl_FragColor.rgb *= mix(1.0, 0.5, uDay);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>');
  resources.push(facade);

  const layout = buildCityLayout(planetNumber, stage);
  const solids: Record<CityShape, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    round: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    taper: new THREE.CylinderGeometry(0.34, 0.5 * Math.SQRT2, 1, 4).rotateY(Math.PI / 4),
  };
  // Copies of the district, side by side; every other one is turned round.
  const places: Array<[number, number, boolean]> = [];
  for (let row = 0; row < tiles; row += 1) {
    for (let column = 0; column < tiles; column += 1) {
      places.push([(column - (tiles - 1) / 2) * 1_650, -row * 1_600, (row + column) % 2 === 1]);
    }
  }
  const dummy = new THREE.Object3D();
  (Object.keys(solids) as CityShape[]).forEach((shape) => {
    // Only one landmark spire; the other districts keep to ordinary towers.
    const list = places.flatMap(([x, z, turned], place) => layout.buildings
      .filter(building => building.shape === shape && (building.tier !== 'landmark' || place === Math.floor(places.length / 2)))
      .map(building => ({ ...building, x: x + (turned ? -building.x : building.x), z: z + (turned ? -900 - building.z : building.z), seed: (building.seed + place * 0.137) % 1 })));
    const geometry = solids[shape].translate(0, 0.5, 0);
    resources.push(geometry);
    if (!list.length) return;
    const size = new Float32Array(list.length * 3);
    const info = new Float32Array(list.length * 3);
    const mesh = new THREE.InstancedMesh(geometry, facade, list.length);
    list.forEach((building, index) => {
      dummy.position.set(building.x, building.y, building.z);
      dummy.scale.set(building.width, building.height, building.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      size.set([building.width, building.height, building.depth], index * 3);
      const tier = building.tier === 'frontage' ? 0 : building.tier === 'midtown' ? 1 : building.tier === 'tower' ? 2 : 3;
      info.set([building.seed, building.style, tier], index * 3);
    });
    geometry.setAttribute('instanceSize', new THREE.InstancedBufferAttribute(size, 3));
    geometry.setAttribute('instanceInfo', new THREE.InstancedBufferAttribute(info, 3));
    mesh.frustumCulled = false;
    group.add(mesh);
    resources.push(mesh);
  });
  return group;
}

export type SurfaceFrame = {
  camera: Vector3Km;
  day: boolean;
  seconds: number;
};

export function makeSurfaceWorld(options: {
  airport: Airport;
  surfaceUrl: string;
  atmosphereColor: string;
  planetNumber: number;
  stage: number;
  compact: boolean;
  resources: Resources;
}) {
  const { airport, resources } = options;
  const scene = new THREE.Scene();
  const up = vector(airport.up);
  const east = vector(airport.east);
  const north = vector(airport.north);
  const sunDirection = up.clone().multiplyScalar(0.62).addScaledVector(east, -0.45).addScaledVector(north, -0.64).normalize();

  const surface = new THREE.TextureLoader().load(options.surfaceUrl);
  surface.colorSpace = THREE.SRGBColorSpace;
  surface.wrapS = THREE.RepeatWrapping;
  surface.generateMipmaps = false;
  surface.minFilter = THREE.LinearFilter;
  resources.push(surface);

  const air = {
    uDay: { value: 1 },
    uAltitude: { value: 10 },
    uSun: { value: sunDirection },
    uUp: { value: up.clone() },
    uAir: { value: new THREE.Color(options.atmosphereColor) },
  };
  const ground = terrainMaterial({
    ...air,
    uSurface: { value: surface },
    uTangent: { value: east.clone() },
    uBitangent: { value: north.clone() },
    uAirportUp: { value: up },
    uAirportEast: { value: east },
    uAirportNorth: { value: north },
    uMaxArc: { value: 0.1 },
  });
  const groundGeometry = groundGrid(options.compact ? 170 : 240, options.compact ? 192 : 288);
  const groundMesh = new THREE.Mesh(groundGeometry, ground);
  groundMesh.frustumCulled = false;
  const skyGeometry = new THREE.SphereGeometry(1, 48, 32);
  const sky = new THREE.Mesh(skyGeometry, skyMaterial(air));
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky, groundMesh);
  resources.push(groundGeometry, ground, skyGeometry, sky.material as THREE.Material);

  const sunlight = new THREE.DirectionalLight('#fff1dc', 2.2);
  sunlight.position.copy(sunDirection);
  const fill = new THREE.HemisphereLight('#a9cdf0', '#39402f', 0.9);
  fill.position.copy(up);
  scene.add(sunlight, fill);

  // Local frame at a surface point: x east, y up, z south.
  const frameAt = (northKm: number) => {
    const direction = up.clone().addScaledVector(north, Math.tan(northKm / R)).normalize();
    const south = new THREE.Vector3().crossVectors(east, direction).normalize();
    return {
      origin: direction.clone().multiplyScalar(R),
      rotation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, direction, south)),
    };
  };
  const port = makeAirportModel(resources);
  const portFrame = frameAt(0);
  port.group.quaternion.copy(portFrame.rotation);
  scene.add(port.group);

  const color = (hex: string) => new THREE.Color(hex);
  const cityUniforms: CityUniforms = {
    uTime: { value: 0 }, uDay: air.uDay,
    uHaze: { value: color('#9cc8ea') }, uHazeLow: { value: color('#d4e8ee') },
    uSkyNightMid: { value: color('#0c1048') }, uSkyNightTop: { value: color('#02030f') },
    uSkyDayLow: { value: color('#9ed1f2') }, uSkyDayTop: { value: color('#1045b8') },
    uSunDirection: { value: new THREE.Vector3() },
    uAccentA: { value: color('#ff35d0') }, uAccentB: { value: color('#22d8ff') }, uAccentC: { value: color('#7a5cff') },
  };
  const viewer = { value: new THREE.Vector3() };
  const cityFrame = frameAt(CITY_NORTH_KM - 5.2);
  const city = makeCity(options.planetNumber, options.stage, cityUniforms, viewer, options.compact ? 3 : 5, resources);
  city.scale.setScalar(0.001);
  city.quaternion.copy(cityFrame.rotation);
  scene.add(city);
  const toCity = cityFrame.rotation.clone().invert();
  cityUniforms.uSunDirection.value.copy(sunDirection).applyQuaternion(toCity);

  const glow = makeGlowFactory(resources);
  const beacon = glow('#ff4638', 0.35, 0.9);
  scene.add(beacon);
  const beaconAt = new THREE.Vector3(2.2, 0.86, 4.6).applyQuaternion(portFrame.rotation).add(portFrame.origin);

  const camera = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const update = ({ camera: at, day, seconds }: SurfaceFrame) => {
    camera.set(at.x, at.y, at.z);
    const altitude = Math.max(0.002, camera.length() - R);
    const here = camera.clone().normalize();
    air.uAltitude.value = altitude;
    air.uUp.value.copy(here);
    air.uDay.value = day ? 1 : 0;
    const tangent = (ground.uniforms.uTangent.value as THREE.Vector3).crossVectors(north, here).normalize();
    (ground.uniforms.uBitangent.value as THREE.Vector3).crossVectors(here, tangent).normalize();
    // Reach a little beyond the horizon, so that mountains behind it still show.
    ground.uniforms.uMaxArc.value = (Math.sqrt(2 * R * altitude) + 230) / R;
    sunlight.intensity = day ? 2.4 : 0.18;
    fill.intensity = day ? 0.95 : 0.3;
    // Everything is placed relative to the camera, which stays at the origin.
    port.group.position.copy(portFrame.origin).sub(camera);
    city.position.copy(cityFrame.origin).sub(camera);
    viewer.value.copy(camera).sub(cityFrame.origin).applyQuaternion(toCity).multiplyScalar(1_000);
    cityUniforms.uTime.value = seconds;
    cityUniforms.uHaze.value.set(day ? '#7fa8c8' : '#10163a');
    cityUniforms.uHazeLow.value.set(day ? '#8fb2c4' : '#1d1440');
    beacon.position.copy(beaconAt).sub(camera);
    beacon.material.opacity = seconds % 1.4 < 0.15 ? 0.95 : 0.1;
    for (const path of port.glidePaths) {
      offset.copy(camera).sub(portFrame.origin).applyQuaternion(portFrame.rotation.clone().invert());
      const away = Math.max(0.05, (offset.x - path.east) * path.side);
      const angle = Math.atan2(offset.y + drop(offset.x, -offset.z), Math.hypot(away, offset.z));
      path.lamps.forEach((material, index) => {
        const white = angle > GLIDE_ANGLE + (index - 1.5) * 0.9 * Math.PI / 180;
        material.color.set(white ? '#ffffff' : '#ff1e14').multiplyScalar(2.2);
      });
    }
  };

  return { scene, update };
}
