import * as THREE from 'three';
import { applyShipSelfLight } from '@/components/planet-world/ship-self-lighting';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { createImperialExplorerHullGeometry } from '@/components/planet-world/imperial-explorer-mesh-data';

type Resources = Array<{ dispose: () => void }>;
type Vec3 = [number, number, number];

function makeGoldReflectionMap(renderer: THREE.WebGLRenderer, resources: Resources) {
  const room = new THREE.Scene();
  room.background = new THREE.Color('#03050b');
  const owned: THREE.Object3D[] = [];
  const strip = (width: number, height: number, color: string, intensity: number, position: Vec3) => {
    const geometry = new THREE.PlaneGeometry(width, height);
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
    owned.push(mesh);
  };
  strip(5.5, 0.8, '#fff0c8', 4.2, [0, 4, 1]);
  strip(0.7, 5, '#ffdb91', 3.1, [-4, 1, 1]);
  strip(0.7, 5, '#ffffff', 2.8, [4, 0, -1]);
  strip(4.5, 0.55, '#ffad40', 2.4, [0, -2.7, -3]);
  strip(3.5, 0.35, '#8edfff', 2.2, [2, 2.2, 3]);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.02);
  generator.dispose();
  owned.forEach((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  });
  resources.push(target);
  return target.texture;
}

function smoothstep01(value: number) {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Fifth vessel: gold, non-armed long-range survey and exploration craft. */
export function makeImperialExplorerVessel(renderer: THREE.WebGLRenderer, resources: Resources) {
  const ship = new THREE.Group();
  ship.name = 'CampusSync Imperial Survey Explorer';
  const hullRoot = new THREE.Group();
  hullRoot.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(hullRoot);

  const envMap = makeGoldReflectionMap(renderer, resources);
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const gold = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, metalness: 0.94, roughness: 0.23, clearcoat: 0.35, clearcoatRoughness: 0.18, envMap, envMapIntensity: 1.9, flatShading: true, side: THREE.DoubleSide }));
  applyShipSelfLight(gold, { fill: 0.12, key: 0.55, rim: '#ffe0a0', rimStrength: 0.42 });
  const bronze = keep(new THREE.MeshStandardMaterial({ color: '#a7772d', metalness: 0.94, roughness: 0.25, envMap, envMapIntensity: 1.7, flatShading: true, side: THREE.DoubleSide }));
  applyShipSelfLight(bronze, { fill: 0.1, key: 0.5, rim: '#e4b85e', rimStrength: 0.28 });
  const dark = keep(new THREE.MeshStandardMaterial({ color: '#101722', metalness: 0.86, roughness: 0.36, envMap, envMapIntensity: 1.25, flatShading: true, side: THREE.DoubleSide }));
  applyShipSelfLight(dark, { fill: 0.18, key: 0.45, rim: '#9eb9d8', rimStrength: 0.16 });
  const solar = keep(new THREE.MeshPhysicalMaterial({ color: '#173c50', metalness: 0.68, roughness: 0.36, emissive: '#062a3a', emissiveIntensity: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.22, side: THREE.DoubleSide }));
  const cyan = keep(new THREE.MeshBasicMaterial({ color: '#72e7ff', toneMapped: false }));
  const cyanSoft = keep(new THREE.MeshBasicMaterial({ color: '#2babc9', toneMapped: false }));
  const amber = keep(new THREE.MeshBasicMaterial({ color: '#ffcf75', toneMapped: false }));
  const glass = keep(new THREE.MeshPhysicalMaterial({ color: '#83d9ef', metalness: 0.25, roughness: 0.12, transparent: true, opacity: 0.88, clearcoat: 1, side: THREE.DoubleSide }));

  const hullGeometry = createImperialExplorerHullGeometry();
  const position = hullGeometry.getAttribute('position') as THREE.BufferAttribute;
  const vertexColors = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const upper = smoothstep01((position.getY(index) + 0.2) / 0.38);
    const foreAft = 0.96 + 0.06 * Math.cos((position.getZ(index) + 0.5) * Math.PI * 2);
    const color = new THREE.Color('#78551f').lerp(new THREE.Color('#ffd36b'), upper).multiplyScalar(foreAft);
    vertexColors.set([color.r, color.g, color.b], index * 3);
  }
  hullGeometry.setAttribute('color', new THREE.BufferAttribute(vertexColors, 3));
  const hullMesh = new THREE.Mesh(hullGeometry, gold);
  hullMesh.castShadow = true;
  hullMesh.receiveShadow = true;
  hullRoot.add(hullMesh);
  keep(hullGeometry);

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, at: Vec3, rotation: Vec3 = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(keep(geometry), material);
    mesh.position.set(...at);
    mesh.rotation.set(...rotation);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hullRoot.add(mesh);
    return mesh;
  };
  const addBox = (size: Vec3, material: THREE.Material, at: Vec3, rotation: Vec3 = [0, 0, 0]) => add(new THREE.BoxGeometry(...size), material, at, rotation);
  const addCylinderBetween = (from: THREE.Vector3, to: THREE.Vector3, radius: number, material: THREE.Material) => {
    const direction = new THREE.Vector3().subVectors(to, from);
    const mesh = add(new THREE.CylinderGeometry(radius * 0.82, radius, direction.length(), 8), material, [0, 0, 0]);
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    return mesh;
  };

  // Observation bridge and glazed canopy.
  addBox([0.13, 0.035, 0.17], dark, [0, 0.145, -0.075]);
  add(new THREE.SphereGeometry(0.073, 16, 10), bronze, [0, 0.17, -0.075]);
  add(new THREE.SphereGeometry(0.054, 16, 10), glass, [0, 0.177, -0.077]);
  add(new THREE.TorusGeometry(0.077, 0.006, 6, 28), amber, [0, 0.172, -0.075]);

  // Twin solar collector wings with individual cell divisions.
  for (const side of [-1, 1] as const) {
    const x = side * 0.285;
    addBox([0.19, 0.009, 0.29], solar, [x, 0.027, 0.105], [0, 0, side * 0.035]);
    for (const edge of [-1, 1] as const) addBox([0.004, 0.012, 0.30], bronze, [x + edge * 0.094, 0.034, 0.105]);
    for (let cell = -2; cell <= 2; cell += 1) addBox([0.18, 0.003, 0.0035], cyanSoft, [x, 0.034, 0.105 + cell * 0.048]);
    addBox([0.20, 0.018, 0.018], bronze, [side * 0.205, 0.025, 0.105]);
    add(new THREE.SphereGeometry(0.009, 8, 6), side < 0 ? amber : cyan, [side * 0.39, 0.045, 0.105]);
  }

  // Deep-space receiver dish and three support struts.
  const dishCenter = new THREE.Vector3(0, 0.245, 0.235);
  const dishBase = new THREE.Vector3(0, 0.155, 0.235);
  addCylinderBetween(dishBase, dishCenter, 0.008, bronze);
  add(new THREE.SphereGeometry(0.052, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), bronze, [0, 0.245, 0.235]);
  add(new THREE.SphereGeometry(0.012, 12, 8), cyan, [0, 0.263, 0.235]);
  for (const angle of [0, Math.PI * 2 / 3, Math.PI * 4 / 3]) {
    const support = new THREE.Vector3(Math.cos(angle) * 0.044, 0.195, 0.235 + Math.sin(angle) * 0.044);
    addCylinderBetween(support, dishCenter, 0.0026, dark);
  }

  // Science instrument package and optical mapping lenses.
  addBox([0.12, 0.045, 0.095], dark, [0, 0.12, 0.285]);
  addBox([0.105, 0.018, 0.075], bronze, [0, 0.148, 0.285]);
  add(new THREE.SphereGeometry(0.022, 12, 8), cyan, [0, 0.163, 0.285]);
  for (const side of [-1, 1] as const) {
    add(new THREE.TorusGeometry(0.018, 0.004, 6, 16), cyan, [side * 0.115, 0.115, -0.32]);
    add(new THREE.SphereGeometry(0.012, 10, 8), glass, [side * 0.115, 0.115, -0.32]);
  }

  // Docking collar and blue propulsion illumination (no weapons or turrets).
  add(new THREE.TorusGeometry(0.064, 0.008, 8, 32), bronze, [0, 0.005, 0.463]);
  add(new THREE.TorusGeometry(0.048, 0.0035, 6, 24), cyanSoft, [0, 0.005, 0.468]);
  for (const x of [-0.105, 0, 0.105]) {
    add(new THREE.TorusGeometry(0.027, 0.004, 6, 18), cyan, [x, -0.035, 0.465]);
    add(new THREE.CircleGeometry(0.022, 16), cyanSoft, [x, -0.035, 0.468]);
  }
  for (const z of [-0.23, -0.12, 0.02, 0.31]) addBox([0.052, 0.004, 0.028], bronze, [0, 0.16, z]);

  ship.userData.vesselType = 'non-armed-exploration';
  return ship;
}
