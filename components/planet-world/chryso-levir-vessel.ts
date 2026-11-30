import * as THREE from 'three';
import {
  applyLiquidMetal, makeReflectionMap, sectionAt, skin, surfaceNormal, surfacePoint,
  type Resources, type Section,
} from '@/components/planet-world/cerberus-ogrea-vessel';
import { applyShipSelfLight, makeGlowFactory, type ShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';

// クリソレビル — original CampusSync design. A twin-hulled warship in mirror-bright
// gold over black machinery, with hexagonal lamps and amber drives.
// Modelled in ship lengths, nose toward -Z, like the other vessels.

type Vec = [number, number, number];
const FULL = Math.PI * 2;
const ALONG = new THREE.Vector3(0, 0, 1);
/** Faceted cross-section: low values square the hull off. */
const FACET = 0.7;
/** Distance of each hull from the keel line. */
const BEAM = 0.074;

export function makeChrysoLevir(renderer: THREE.WebGLRenderer, resources: Resources) {
  const ship = new THREE.Group();
  ship.name = 'CampusSync Chryso Levir';
  const hull = new THREE.Group();
  hull.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(hull);

  const envMap = makeReflectionMap(renderer, resources, ['#ffb02a', '#ffe6a8']);
  const time = { value: 0 };
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const liquid = keep(new THREE.MeshStandardMaterial({
    color: '#ffd069', metalness: 1, roughness: 0.05, envMap, envMapIntensity: 2.4, side: THREE.DoubleSide,
  }));
  applyLiquidMetal(liquid, time, { rim: '#ffd98a', vein: '#ff8a00' });
  const metal = (color: string, metalness: number, roughness: number, selfLight: ShipSelfLight) => {
    const material = keep(new THREE.MeshStandardMaterial({
      color, metalness, roughness, envMap, envMapIntensity: 2.1, flatShading: true, side: THREE.DoubleSide,
    }));
    applyShipSelfLight(material, selfLight);
    return material;
  };
  const pale = metal('#ffbe3d', 1, 0.17, { fill: 0.11, key: 0.5, rim: '#ffe2a0', rimStrength: 0.35 });
  const shade = metal('#7a5a22', 0.95, 0.28, { fill: 0.12, key: 0.45, rim: '#ffc864', rimStrength: 0.25 });
  const dark = metal('#100d09', 0.9, 0.24, { fill: 0.25, key: 0.8, rim: '#ffb040', rimStrength: 0.18 });
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color, toneMapped: false }));
  const azure = basic('#ffb02e');
  const white = basic('#fff0cc');
  const amber = basic('#ff6a2a');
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
  const ring = (radius: number, thickness: number, material: THREE.Material, position: Vec, parent: THREE.Object3D = hull, segments = 48) =>
    add(new THREE.TorusGeometry(radius, thickness, 6, segments), material, position, parent);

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

  // Repeatable scatter, so the machinery looks the same on every visit.
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  type Block = { position: THREE.Vector3; scale: THREE.Vector3 };
  const blocks = new Map<THREE.Material, Block[]>();
  const greeble = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const list = blocks.get(material) ?? [];
    list.push({ position: new THREE.Vector3(x, y, z), scale: new THREE.Vector3(w, h, d) });
    blocks.set(material, list);
  };

  const engines: Array<[x: number, y: number, radius: number]> = [];
  // ---- the twin hulls --------------------------------------------------------
  for (const side of [-1, 1]) {
    const x = side * BEAM;
    const blade: Section[] = [
      [-0.5, side * 0.05, 0, 0.0008, 0.0008], [-0.41, side * 0.062, 0, 0.012, 0.012], [-0.27, x, 0, 0.022, 0.023],
      [-0.08, x, 0, 0.028, 0.031], [0.12, x, 0, 0.026, 0.033], [0.3, x, 0, 0.029, 0.031], [0.42, x, 0, 0.022, 0.025],
    ];
    add(skin(blade, FACET, -0.5, 0.42, 0, FULL, 96, 12), dark);
    const outer = side > 0 ? 0 : Math.PI;
    const plate = (z0: number, z1: number, angle: number, half: number, material: THREE.Material, lift: number) =>
      add(skin(blade, FACET, z0, z1, angle - half, angle + half, 6, 3, lift), material);
    // Armour in overlapping segments with dark seams and uneven steps.
    for (const [angle, half] of [[Math.PI / 2, 0.55], [-Math.PI / 2, 0.5], [outer, 0.34]]) {
      for (let z = -0.485, index = 0; z < 0.39; index += 1) {
        const span = Math.min(0.4 - z, 0.045 + random() * 0.06);
        const lift = 0.0022 + (index % 3) * 0.0016;
        plate(z, z + span, angle, half, random() < 0.2 ? shade : pale, lift);
        if (random() < 0.65 && span > 0.055) plate(z + 0.012, z + span - 0.012, angle, half * 0.45, pale, lift + 0.003);
        z += span + 0.004;
      }
    }
    for (const angle of [outer + 0.72, outer - 0.72, Math.PI - outer]) {
      for (let z = -0.36; z < 0.38; z += 0.0105) {
        const point = surfacePoint(blade, z, angle + (random() - 0.5) * 0.28, FACET, 0.001);
        greeble(random() < 0.3 ? pale : random() < 0.6 ? shade : dark, point.x, point.y, point.z,
          0.003 + random() * 0.008, 0.003 + random() * 0.007, 0.005 + random() * 0.014);
        // Rows of small lit windows between the machinery.
        if (random() < 0.4) {
          const lamp = surfacePoint(blade, z + 0.004, angle - 0.16, FACET, 0.0032);
          greeble(random() < 0.75 ? azure : white, lamp.x, lamp.y, lamp.z, 0.0015, 0.0015, 0.0042);
        }
      }
    }
    // Hexagonal lamps set into the flanks.
    for (const [z, radius] of [[-0.19, 0.0105], [0.02, 0.015], [0.24, 0.012]]) {
      const at = surfacePoint(blade, z, outer, FACET, 0.0105);
      for (const [scale, material] of [[1, azure], [0.55, pale]] as const) {
        const lamp = ring(radius * scale, 0.0014, material, [at.x, at.y, at.z], hull, 6);
        lamp.rotation.y = Math.PI / 2;
        lamp.scale.x = 1.5; // stretched along the hull
      }
      halo('#ffa51c', radius * 4.2, 0.6, [at.x + side * 0.003, at.y, at.z]);
    }
    // Long running lights along the prow and flank.
    for (const [z0, z1] of [[-0.45, -0.3], [-0.14, -0.04], [0.16, 0.28]]) plate(z0, z1, outer - 0.45, 0.035, azure, 0.0048);
    // Quicksilver pooled along the top of each prow.
    plate(-0.43, -0.17, Math.PI / 2, 0.3, liquid, 0.0095);
    // Flank guns.
    for (let index = 0; index < 11; index += 1) {
      const z = -0.25 + index * 0.054;
      for (const tilt of [0.2, -0.22]) {
        const normal = surfaceNormal(blade, z, outer + tilt * side, FACET);
        port(surfacePoint(blade, z, outer + tilt * side, FACET).addScaledVector(normal, 0.007), normal.addScaledVector(ALONG, -0.45), 0.0049);
      }
    }
    // Deck turrets with twin barrels.
    for (const z of [-0.13, 0.0, 0.2]) {
      const top = sectionAt(blade, z)[4] + 0.011;
      tube(0.008, 0.011, 0.026, shade, [x, top, z], 6);
      for (const offset of [-0.0042, 0.0042]) {
        tube(0.0017, 0.0022, 0.045, dark, [x + offset, top + 0.003, z - 0.032], 8);
        add(new THREE.SphereGeometry(0.0018, 8, 6), azure, [x + offset, top + 0.003, z - 0.056]);
      }
    }
    // Missile cells set into an outboard sponson.
    const rack = side * (BEAM + 0.043);
    box(0.027, 0.026, 0.13, shade, [rack, -0.004, 0.09]);
    box(0.031, 0.006, 0.105, pale, [rack, 0.012, 0.095]);
    box(0.029, 0.03, 0.008, dark, [rack, -0.004, 0.023]);
    for (const column of [-0.0068, 0.0068]) {
      for (const row of [-0.0105, 0.0025]) {
        ring(0.0048, 0.001, pale, [rack + column, row, 0.0185], hull);
        tube(0.0003, 0.0038, 0.015, amber, [rack + column, row, 0.015], 10);
      }
    }
    // Sensor masts and swept fins above and below the stern.
    tube(0.0004, 0.0013, 0.12, shade, [x, 0.062, 0.2], 6);
    for (const [y, lean] of [[1, 0.42], [-1, 0.55]]) {
      const fin = box(0.005, 0.062, 0.05, pale, [x + side * 0.014, y * 0.055, 0.355]);
      fin.rotation.set(y * 0.65, 0, -side * y * lean);
    }
    engines.push([x, 0.014, 0.017], [x, -0.016, 0.013]);
  }

  // ---- bridges and spinal cannon ---------------------------------------------
  for (const [z, depth] of [[-0.09, 0.05], [0.12, 0.075], [0.31, 0.06]]) {
    box(BEAM * 2 - 0.03, 0.012, depth, dark, [0, 0, z]);
    box(BEAM * 2 - 0.052, 0.006, depth * 0.72, pale, [0, 0.01, z]);
    box(BEAM * 2 - 0.07, 0.006, depth * 0.55, shade, [0, -0.01, z]);
    box(BEAM * 2 - 0.06, 0.0018, 0.0025, azure, [0, 0.0135, z - depth * 0.28]);
    for (let index = 0; index < 26; index += 1) {
      greeble(random() < 0.5 ? shade : dark, (random() - 0.5) * 0.09, (random() < 0.5 ? 1 : -1) * 0.015, z + (random() - 0.5) * depth * 0.8,
        0.004 + random() * 0.01, 0.003 + random() * 0.006, 0.004 + random() * 0.012);
    }
  }
  // Raised command tower on the middle bridge.
  box(0.044, 0.02, 0.055, shade, [0, 0.024, 0.13]);
  box(0.028, 0.016, 0.034, pale, [0, 0.04, 0.138]);
  box(0.03, 0.0025, 0.002, white, [0, 0.042, 0.12]);
  tube(0.0003, 0.0012, 0.09, shade, [0, 0.064, 0.14], 6);
  box(0.05, 0.004, 0.2, liquid, [0, 0.0145, 0.22]);

  tube(0.0085, 0.013, 0.3, shade, [0, 0, -0.19], 16);
  tube(0.016, 0.018, 0.085, dark, [0, 0, -0.045], 8);
  for (let index = 0; index < 9; index += 1) {
    const z = -0.325 + index * 0.027;
    ring(0.0145, 0.0021, pale, [0, 0, z]);
    ring(0.0132, 0.0009, azure, [0, 0, z + 0.008]);
  }
  tube(0.016, 0.012, 0.026, dark, [0, 0, -0.35], 8);
  add(new THREE.SphereGeometry(0.0085, 20, 14), white, [0, 0, -0.364]);
  halo('#ffab30', 0.085, 0.95, [0, 0, -0.372]);

  const cube = keep(new THREE.BoxGeometry(1, 1, 1));
  blocks.forEach((list, material) => {
    const instances = new THREE.InstancedMesh(cube, material, list.length);
    const matrix = new THREE.Matrix4();
    const upright = new THREE.Quaternion();
    list.forEach(({ position, scale }, index) => instances.setMatrixAt(index, matrix.compose(position, upright, scale)));
    instances.frustumCulled = false;
    hull.add(instances);
    resources.push(instances);
  });

  // ---- drives ----------------------------------------------------------------
  engines.push([0, 0, 0.019]);
  for (const [x, y, radius] of engines) {
    const start = x ? 0.415 : 0.345;
    tube(radius * 0.72, radius, 0.032, dark, [x, y, start], 20);
    tube(radius, radius * 0.88, 0.04, shade, [x, y, start + 0.034], 20);
    for (const offset of [0.016, 0.052]) ring(radius, radius * 0.11, pale, [x, y, start + offset]);
    ring(radius * 0.7, radius * 0.12, azure, [x, y, start + 0.056]);
    add(new THREE.CircleGeometry(radius * 0.66, 24), white, [x, y, start + 0.055]);
    halo('#ff9a1e', radius * 3.8, 0.6, [x, y, start + 0.068], hull, true);
  }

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
        vec3 color = mix(vec3(1.0, 0.36, 0.02), vec3(1.0, 0.92, 0.7), pow(fade, 1.5));
        gl_FragColor = vec4(color, fade * shock * pow(vFacing, 1.7) * 0.8 * uThrust);
      }`,
  }));
  const exhaust = (radius: number, depth: number, position: Vec) => {
    for (const [width, reach] of [[1, 1], [0.5, 0.65]]) {
      const geometry = new THREE.CylinderGeometry(radius * width, radius * width * 0.1, depth * reach, 28, 1, true);
      geometry.rotateX(-Math.PI / 2);
      add(geometry, plume, [position[0], position[1], position[2] + depth * reach / 2]);
    }
  };
  engines.forEach(([x, y, radius]) => exhaust(radius * 0.85, radius * 13, [x, y, (x ? 0.415 : 0.345) + 0.058]));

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

  // The quicksilver flows whichever scene owns the ship.
  const heart = add(new THREE.SphereGeometry(0.003, 8, 6), dark);
  heart.frustumCulled = false;
  heart.renderOrder = -1;
  heart.onBeforeRender = () => { time.value = (performance.now() / 1_000) % 3_600; };

  // 1 is full thrust (the default); lower values dim the plumes and drive halos.
  ship.userData.setThrust = (intensity: number) => {
    thrust.value = intensity;
    halos.forEach(({ material, opacity }) => { material.opacity = opacity * (0.35 + 0.65 * intensity); });
  };

  return ship;
}
