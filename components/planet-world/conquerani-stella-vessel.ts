import * as THREE from 'three';
import {
  applyLiquidMetal, makeReflectionMap, skin, surfaceNormal, surfacePoint,
  type Resources, type Section,
} from '@/components/planet-world/cerberus-ogrea-vessel';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

// コンカラニステラ — original CampusSync design. A pale lance of a hull threaded
// through two turning halo rings that carry its guns, missiles and drives.
// Modelled in ship lengths, nose toward -Z, like the other vessels.

type Vec = [number, number, number];
const FULL = Math.PI * 2;
const ALONG = new THREE.Vector3(0, 0, 1);
/** Faceted cross-section: low values square the hull off. */
const FACET = 0.82;

export function makeConqueraniStella(renderer: THREE.WebGLRenderer, resources: Resources) {
  const ship = new THREE.Group();
  ship.name = 'CampusSync Conquerani Stella';
  const hull = new THREE.Group();
  hull.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(hull);

  const envMap = makeReflectionMap(renderer, resources, ['#5f9dff', '#8ad8ff']);
  const time = { value: 0 };
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const liquid = keep(new THREE.MeshStandardMaterial({
    color: '#dce6f4', metalness: 1, roughness: 0.05, envMap, envMapIntensity: 2.4, side: THREE.DoubleSide,
  }));
  applyLiquidMetal(liquid, time, { rim: '#bfe4ff', vein: '#1c8cff' });
  const metal = (color: string, metalness: number, roughness: number, selfLight: ShipSelfLight) => {
    const material = keep(new THREE.MeshStandardMaterial({
      color, metalness, roughness, envMap, envMapIntensity: 0.75, flatShading: true, side: THREE.DoubleSide,
    }));
    applyShipSelfLight(material, selfLight);
    return material;
  };
  const pale = metal('#b4bec8', 0.55, 0.34, { fill: 0.14, key: 0.5, rim: '#cfe6ff', rimStrength: 0.25 });
  const shade = metal('#6f7884', 0.7, 0.32, { fill: 0.15, key: 0.45, rim: '#9fc8ff', rimStrength: 0.25 });
  const dark = metal('#15181f', 0.9, 0.28, { fill: 0.25, key: 0.8, rim: '#6fb0ff', rimStrength: 0.2 });
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const azure = basic('#4fc3ff');
  const white = basic('#e8f8ff');
  const amber = basic('#ffb45c');
  const voidBlack = basic('#010308');

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, position: Vec = [0, 0, 0], parent: THREE.Object3D = hull) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, position: Vec, parent: THREE.Object3D = hull) =>
    add(new THREE.BoxGeometry(w, h, d), material, position, parent);
  const tube = (front: number, rear: number, depth: number, material: THREE.Material, position: Vec, sides = 12, parent: THREE.Object3D = hull) => {
    const geometry = new THREE.CylinderGeometry(rear, front, depth, sides);
    geometry.rotateX(Math.PI / 2);
    return add(geometry, material, position, parent);
  };
  const ring = (radius: number, thickness: number, material: THREE.Material, position: Vec, parent: THREE.Object3D = hull, sides = 8) =>
    add(new THREE.TorusGeometry(radius, thickness, sides, 96), material, position, parent);

  const glow = makeGlowFactory(resources);
  const halos: Array<{ material: THREE.SpriteMaterial; opacity: number }> = [];
  const halo = (color: string, diameter: number, opacity: number, position: Vec, parent: THREE.Object3D = hull, throttled = false) => {
    const sprite = glow(color, diameter, opacity);
    sprite.position.set(...position);
    parent.add(sprite);
    if (throttled) halos.push({ material: sprite.material, opacity });
  };

  // Gun ports, gathered per parent and instanced at the end.
  type Port = { position: THREE.Vector3; direction: THREE.Vector3; size: number };
  const portSets = new Map<THREE.Object3D, Port[]>();
  const port = (position: THREE.Vector3, direction: THREE.Vector3, size: number, parent: THREE.Object3D = hull) => {
    const list = portSets.get(parent) ?? [];
    list.push({ position, direction: direction.normalize(), size });
    portSets.set(parent, list);
  };

  // ---- the lance -------------------------------------------------------------
  const spine: Section[] = [
    [-0.43, 0, 0, 0.008, 0.007], [-0.34, 0, 0, 0.022, 0.019], [-0.2, 0, 0, 0.03, 0.028], [-0.04, 0, 0, 0.044, 0.038],
    [0.12, 0, 0, 0.038, 0.036], [0.28, 0, 0, 0.044, 0.038], [0.4, 0, 0, 0.032, 0.03],
  ];
  add(skin(spine, FACET, -0.43, 0.4, 0, FULL, 90, 16), pale);
  const strip = (z0: number, z1: number, angle: number, half: number, material: THREE.Material, lift: number) =>
    add(skin(spine, FACET, z0, z1, angle - half, angle + half, 16, 4, lift), material);
  for (const angle of [Math.PI / 2, -Math.PI / 2]) {
    strip(-0.36, -0.06, angle, 0.5, liquid, 0.0035);
    strip(0.02, 0.36, angle, 0.34, liquid, 0.003);
  }
  for (const angle of [0, Math.PI]) {
    strip(-0.33, 0.37, angle, 0.3, shade, 0.0025);
    strip(-0.31, 0.35, angle, 0.045, azure, 0.0042);
    for (let index = 0; index < 13; index += 1) {
      const z = -0.29 + index * 0.05;
      for (const tilt of [-0.62, 0.62]) {
        const normal = surfaceNormal(spine, z, angle + tilt, FACET);
        port(surfacePoint(spine, z, angle + tilt, FACET).addScaledVector(normal, 0.0014), normal.addScaledVector(ALONG, -0.35), 0.0052);
      }
    }
  }
  // Stepped armour collars.
  for (const z of [-0.2, -0.06, 0.06, 0.2, 0.33]) {
    add(skin(spine, FACET, z - 0.009, z + 0.009, 0, FULL, 2, 16, 0.007), dark);
    add(skin(spine, FACET, z - 0.0015, z + 0.0015, 0, FULL, 1, 16, 0.0078), azure);
  }

  // Bow: the main cannon between four converging blades.
  tube(0.0065, 0.0085, 0.09, dark, [0, 0, -0.45], 20);
  for (let index = 0; index < 5; index += 1) ring(0.0105, 0.0016, index % 2 ? azure : shade, [0, 0, -0.485 + index * 0.014]);
  add(new THREE.SphereGeometry(0.0058, 20, 14), white, [0, 0, -0.495]);
  halo('#5fc8ff', 0.07, 0.95, [0, 0, -0.5]);
  const blade = (points: Array<[number, number]>, thickness: number, material: THREE.Material, roll: number) => {
    // points are [z, radius] in the plane that contains the axis.
    const shape = new THREE.Shape(points.map(([z, radius]) => new THREE.Vector2(z, radius)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geometry.translate(0, 0, -thickness / 2);
    geometry.rotateY(-Math.PI / 2);
    const mesh = add(geometry, material);
    mesh.rotation.z = roll;
    return mesh;
  };
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const roll = Math.PI / 4 + quarter * Math.PI / 2;
    blade([[-0.5, 0.017], [-0.43, 0.034], [-0.31, 0.027], [-0.33, 0.015], [-0.44, 0.017]], 0.006, pale, roll);
    blade([[-0.47, 0.022], [-0.4, 0.03], [-0.37, 0.025], [-0.44, 0.021]], 0.0075, azure, roll);
    // Stern vanes.
    blade([[0.27, 0.035], [0.43, 0.1], [0.47, 0.1], [0.4, 0.03]], 0.005, pale, roll);
  }

  // ---- halo rings ------------------------------------------------------------
  const wheel = (z: number, radius: number, bulk: number) => {
    const group = new THREE.Group();
    group.position.z = z;
    hull.add(group);
    ring(radius, bulk, pale, [0, 0, 0], group, 6);
    ring(radius - bulk * 0.92, bulk * 0.42, liquid, [0, 0, 0], group, 14);
    ring(radius + bulk * 0.86, bulk * 0.16, dark, [0, 0, 0], group);
    for (const face of [-1, 1]) ring(radius, bulk * 0.09, azure, [0, 0, face * bulk * 0.98], group);
    return group;
  };
  const fore = wheel(0.04, 0.19, 0.015);
  const aft = wheel(0.25, 0.135, 0.012);

  for (let index = 0; index < 32; index += 1) {
    const angle = index / 32 * FULL;
    if (index % 8 === 0) continue; // the missile cells sit here
    port(new THREE.Vector3(Math.cos(angle) * 0.19, Math.sin(angle) * 0.19, -0.0155), new THREE.Vector3(0, 0, -1), 0.0058, fore);
    if (index % 2) port(new THREE.Vector3(Math.cos(angle) * 0.206, Math.sin(angle) * 0.206, 0), new THREE.Vector3(Math.cos(angle), Math.sin(angle), -0.2), 0.0048, fore);
  }
  for (let quarter = 0; quarter < 4; quarter += 1) {
    const angle = quarter * Math.PI / 2;
    // Spoke, then a six-cell missile block with the warheads showing.
    const arm = new THREE.Group();
    arm.rotation.z = angle;
    fore.add(arm);
    box(0.15, 0.007, 0.028, shade, [0.108, 0, 0], arm);
    box(0.15, 0.002, 0.006, azure, [0.108, 0.0045, -0.008], arm);
    box(0.036, 0.062, 0.07, shade, [0.202, 0, -0.008], arm);
    box(0.04, 0.056, 0.012, dark, [0.202, 0, -0.044], arm);
    for (const x of [0.192, 0.212]) {
      for (const y of [-0.019, 0, 0.019]) {
        ring(0.0074, 0.0014, pale, [x, y, -0.051], arm);
        tube(0.0004, 0.0058, 0.022, amber, [x, y, -0.056], 12, arm);
      }
    }
    halo('#ffa24a', 0.045, 0.55, [0.202, 0, -0.07], arm);

    // Rear ring: a drive nacelle at every quarter.
    const nacelle = new THREE.Group();
    nacelle.rotation.z = angle + Math.PI / 4;
    aft.add(nacelle);
    box(0.1, 0.006, 0.022, shade, [0.08, 0, 0], nacelle);
    tube(0.008, 0.024, 0.07, pale, [0.14, 0, -0.01], 10, nacelle);
    tube(0.024, 0.021, 0.06, shade, [0.14, 0, 0.055], 24, nacelle);
    for (const z of [0.03, 0.062, 0.087]) ring(0.0245, 0.0022, dark, [0.14, 0, z], nacelle);
    ring(0.017, 0.0025, azure, [0.14, 0, 0.088], nacelle);
    add(new THREE.CircleGeometry(0.0165, 28), white, [0.14, 0, 0.086], nacelle);
    halo('#4aa8ff', 0.075, 0.6, [0.14, 0, 0.098], nacelle, true);
  }

  // ---- main drive ------------------------------------------------------------
  tube(0.036, 0.046, 0.05, dark, [0, 0, 0.415], 24);
  ring(0.047, 0.004, pale, [0, 0, 0.44]);
  ring(0.034, 0.0035, azure, [0, 0, 0.442]);
  add(new THREE.CircleGeometry(0.032, 36), white, [0, 0, 0.441]);
  halo('#3f9bff', 0.17, 0.65, [0, 0, 0.455], hull, true);

  const thrust = { value: 1 };
  const plume = keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uThrust: thrust, uTime: time },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        vUv = uv;
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-view.xyz)));
        gl_Position = projectionMatrix * view;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uThrust;
      uniform float uTime;
      varying vec2 vUv;
      varying float vFacing;
      void main() {
        #include <logdepthbuf_fragment>
        float along = 1.0 - vUv.y;
        float fade = pow(1.0 - along, 2.4);
        float shock = 0.72 + 0.28 * pow(abs(cos(along * 24.0 - uTime * 10.0)), 3.0);
        vec3 color = mix(vec3(0.05, 0.25, 1.0), vec3(0.78, 0.97, 1.0), pow(fade, 1.5));
        gl_FragColor = vec4(color, fade * shock * pow(vFacing, 1.7) * 0.8 * uThrust);
      }`,
  }));
  const exhaust = (radius: number, depth: number, position: Vec, parent: THREE.Object3D) => {
    for (const [width, reach] of [[1, 1], [0.5, 0.65]]) {
      const geometry = new THREE.CylinderGeometry(radius * width, radius * width * 0.1, depth * reach, 28, 1, true);
      geometry.rotateX(-Math.PI / 2);
      add(geometry, plume, [position[0], position[1], position[2] + depth * reach / 2], parent);
    }
  };
  exhaust(0.029, 0.34, [0, 0, 0.443], hull);
  aft.children.filter(child => child instanceof THREE.Group).forEach(nacelle => exhaust(0.015, 0.17, [0.14, 0, 0.09], nacelle));

  // Instanced gun ports: socket, bezel, short barrel and a lit bore.
  const bezel = keep(new THREE.TorusGeometry(1, 0.28, 8, 20));
  const barrel = keep(new THREE.CylinderGeometry(0.52, 0.68, 1.5, 10, 1, true));
  barrel.rotateX(Math.PI / 2).translate(0, 0, 0.55);
  const bore = keep(new THREE.CircleGeometry(0.46, 16));
  bore.translate(0, 0, 1.28);
  const socket = keep(new THREE.CircleGeometry(0.98, 20));
  portSets.forEach((ports, parent) => {
    for (const [geometry, material] of [[socket, voidBlack], [bezel, shade], [barrel, dark], [bore, azure]] as const) {
      const instances = new THREE.InstancedMesh(geometry, material, ports.length);
      const matrix = new THREE.Matrix4();
      const orientation = new THREE.Quaternion();
      ports.forEach(({ position, direction, size }, index) => {
        orientation.setFromUnitVectors(ALONG, direction);
        instances.setMatrixAt(index, matrix.compose(position, orientation, new THREE.Vector3(size, size, size)));
      });
      instances.frustumCulled = false;
      parent.add(instances);
      resources.push(instances);
    }
  });

  // The skin flows and the rings turn against each other.
  const heart = add(new THREE.SphereGeometry(0.004, 8, 6), dark, [0, 0, 0]);
  heart.frustumCulled = false;
  heart.renderOrder = -1;
  heart.onBeforeRender = () => {
    const seconds = (performance.now() / 1_000) % 3_600;
    time.value = seconds;
    fore.rotation.z = seconds * 0.22;
    aft.rotation.z = seconds * -0.35;
  };

  // 1 is full thrust (the default); lower values dim the plumes and drive halos.
  ship.userData.setThrust = (intensity: number) => {
    thrust.value = intensity;
    halos.forEach(({ material, opacity }) => { material.opacity = opacity * (0.35 + 0.65 * intensity); });
  };

  return ship;
}
