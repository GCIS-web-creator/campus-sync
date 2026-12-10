import * as THREE from 'three';
import { makeDockWorld } from '@/components/planet-world/dock-world';
import type { makeSurfaceWorld } from '@/components/planet-world/surface-world';
import { TUNNEL_ENTRY_KM, rampDrop, rampSlope, arrivalPath, berthOf, curveThrough, dockSpeedKmS, pathLength, taxiPath, walkPath, type Point2 } from '@/lib/planet-harbor';
import { CANAL, fromHarborFrame, toHarborFrame, mooredState, runwayCoordinates, type Airport, type FlightState } from '@/lib/planet-spaceport';
import { SHIPS, readSelectedShip, writeSelectedShip, type ShipId } from '@/lib/ship-selection';
import { floatClearance } from '@/components/planet-world/flotation';
import { makeVessel } from '@/components/planet-world/vessel-factory';
import { BERTH_SPACING_KM, HALL_LEVEL } from '@/lib/planet-harbor';

// Takes the floating ship from the waterway to its berth underground and back,
// without any piloting.

export type HarborPhase = 'taxi' | 'arrive' | 'parked' | 'depart' | 'exit' | 'walk';
export type HarborHud = {
  phase: HarborPhase; title: string; text: string;
  /** While walking: the vessel within reach, if any. */
  near?: { id: ShipId; name: string; own: boolean } | null;
};
export type HarborView = {
  mode: 'cockpit' | 'chase' | 'inspection';
  inspection: { yaw: number; pitch: number; distance: number };
  day: boolean;
  seconds: number;
  /** Keys currently held (lower case). */
  keys?: ReadonlySet<string>;
};

type Resources = Array<{ dispose: () => void }>;
/** Where the ship comes out onto the open waterway, heading east, ready to take off. */
const DEPARTURE_ALONG_KM = -10;
/** The chase camera sits this close right at the hand-over, so both worlds show the same tunnel. */
const HANDOVER_DISTANCE_KM = 0.7;
const CHASE_DISTANCE_KM = 1.75;
const handover = (travelledKm: number) => THREE.MathUtils.lerp(HANDOVER_DISTANCE_KM, CHASE_DISTANCE_KM, THREE.MathUtils.smoothstep(travelledKm, 0, 1.6));

export function makeHarbor(options: {
  renderer: THREE.WebGLRenderer;
  airport: Airport;
  craft: THREE.Group;
  clearance: number;
  surfaceCamera: THREE.PerspectiveCamera;
  compact: boolean;
  resources: Resources;
}) {
  const { renderer, airport, craft, surfaceCamera, compact, resources } = options;
  let clearance = options.clearance;
  let ship = readSelectedShip();
  let route = arrivalPath(ship);
  let routeLength = pathLength(route);
  let berth = berthOf(ship);
  let name = SHIPS.find(item => item.id === ship)?.name ?? '';
  const walker = { x: 0, z: -8.5, yaw: 0, bob: 0 };
  let near: { id: ShipId; name: string; own: boolean } | null = null;
  const camera = new THREE.PerspectiveCamera(72, 1, 0.002, 60);
  let dock: ReturnType<typeof makeDockWorld> | null = null;
  let dockedFor: ShipId | null = null;
  let surface: ReturnType<typeof makeSurfaceWorld> | null = null;
  let phase: HarborPhase = 'taxi';
  let path: Point2[] = [];
  let length = 0;
  let travelled = 0;
  let clock = 0;
  let exitPath: Point2[] = [];
  let snap = false;
  const heading = new THREE.Quaternion();
  const eye = new THREE.Vector3();
  const target = new THREE.Vector3();
  const smoothed = new THREE.Vector3();
  const at = new THREE.Vector3();

  const puffs = makePuffs();
  const toVector = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
  const goUnderground = () => {
    if (dock && dockedFor !== ship) dock = null;
    dock ??= makeDockWorld({ renderer, ship, compact, resources });
    dockedFor = ship;
    dock.scene.add(craft);
    phase = 'arrive';
    travelled = 0;
    craft.quaternion.identity();
  };

  /** Starts from a ship floating on the surface. `atPortal` skips the automatic taxi. */
  const enter = (state: FlightState, world: ReturnType<typeof makeSurfaceWorld>, atPortal: boolean) => {
    surface = world;
    clock = 0;
    travelled = 0;
    phase = 'taxi';
    const { along, across } = runwayCoordinates(airport, state.position);
    path = atPortal ? [[along, across], fromHarborFrame(CANAL.alongKm, CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM)] : taxiPath(along, across);
    length = pathLength(path);
    heading.copy(craft.quaternion);
  };

  /** Drives out of the tunnel, along the canal and to the western end of the water runway. */
  const comeOutside = () => {
    const inside = CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM;
    exitPath = curveThrough<Point2>([
      fromHarborFrame(CANAL.alongKm, inside), fromHarborFrame(CANAL.alongKm, -3), fromHarborFrame(CANAL.alongKm, 0), fromHarborFrame(CANAL.alongKm, 0.001), fromHarborFrame(CANAL.alongKm, 5), fromHarborFrame(CANAL.alongKm, 15),
    ].filter((point, index, list) => index === 0 || Math.hypot(point[0] - list[index - 1][0], point[1] - list[index - 1][1]) > 0.01) as Point2[]);
    path = exitPath;
    length = pathLength(path);
    travelled = 0;
    clock = 0;
    snap = true;
    phase = 'exit';
    if (surface) surface.scene.add(craft);
  };

  const depart = () => {
    if (phase !== 'parked') return;
    phase = 'depart';
    travelled = routeLength;
    clock = 0;
  };

  /** Steps out of the ship onto the pier beside it. */
  const startWalk = () => {
    if (phase !== 'parked') return;
    phase = 'walk';
    const pier = berth.x + BERTH_SPACING_KM / 2;
    walker.x = pier;
    walker.z = -8.55;
    walker.yaw = Math.PI / 2;
  };
  /** Back aboard the ship that is now yours. */
  const boardOwn = () => { if (phase === 'walk') { phase = 'parked'; clock = 0; } };
  /** Takes the controls of another vessel: it becomes the selected ship and the old one stays in its berth. */
  const boardOther = (id: ShipId) => {
    if (phase !== 'walk' || id === ship) return;
    const fresh = makeVessel(renderer, resources, id);
    while (craft.children.length) craft.remove(craft.children[0]);
    while (fresh.children.length) craft.add(fresh.children[0]);
    Object.assign(craft.userData, fresh.userData);
    writeSelectedShip(id);
    ship = id;
    route = arrivalPath(id);
    routeLength = pathLength(route);
    berth = berthOf(id);
    name = SHIPS.find(item => item.id === id)?.name ?? '';
    dock = makeDockWorld({ renderer, ship: id, compact, resources });
    dockedFor = id;
    dock.scene.add(craft);
    clearance = floatClearance(craft);
    craft.quaternion.identity();
    travelled = routeLength;
    phase = 'parked';
    clock = 0;
  };

  /** Moves and draws one frame. Returns the state to resume flying with once back outside. */
  const frame = (dt: number, view: HarborView): { done: FlightState | null; fade: number; hud: HarborHud } => {
    clock += dt;
    let done: FlightState | null = null;

    if ((phase === 'taxi' || phase === 'exit') && surface) {
      const remaining = length - travelled;
      const speed = phase === 'exit'
        ? Math.min(0.42 + clock * 0.9, 3.2)
        : Math.min(0.03 + clock * 0.25, 1.4, 9, 0.42 + Math.max(0, remaining - 1) * 0.5);
      travelled = Math.min(length, travelled + speed * dt);
      const here = walkPath(path, travelled);
      const [along, across] = here.position;
      const state = mooredState(airport, along, across, here.direction[0], here.direction[1], clearance);
      const up = toVector(state.position).normalize();
      // Past the gate the ship runs down the ramp: lower it and tip the nose.
      const depth = Math.max(0, (CANAL.portalAcrossKm - 0.4) - toHarborFrame(along, across)[1]);
      const nose = toVector(state.heading);
      const climb = phase === 'exit' ? THREE.MathUtils.smoothstep(travelled, length - 9, length) : 0;
      const slope = (depth > 0 ? rampSlope(depth) * (phase === 'exit' ? -1 : 1) : 0) - climb * 0.55;
      nose.addScaledVector(up, -slope).normalize();
      const lowered = rampDrop(depth) - climb * climb * 1.6;
      state.position = { x: state.position.x - up.x * lowered, y: state.position.y - up.y * lowered, z: state.position.z - up.z * lowered };
      const right = nose.clone().cross(up).normalize();
      const wanted = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nose.clone().negate()));
      if (snap) { heading.copy(wanted); snap = false; } else heading.slerp(wanted, 1 - Math.exp(-dt * 2.4));
      craft.quaternion.copy(heading);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(heading);
      at.copy(toVector(state.position));
      if (view.mode === 'cockpit') eye.copy(at).addScaledVector(up, 0.14).addScaledVector(forward, 0.52);
      else if (view.mode === 'inspection') orbit(view, heading);
      else if (phase === 'exit') {
        // Low beside the ship while it races up the lit passage, then swinging behind and below as it breaks out and climbs.
        const inside = THREE.MathUtils.clamp(depth / 0.4, 0, 1);
        eye.copy(at).addScaledVector(right, 0.5 * inside).addScaledVector(up, 0.1 + 0.35 * (1 - inside) + climb * 0.1)
          .addScaledVector(forward, -(0.75 + (1 - inside) * 1.1 + climb * 2.4));
      } else {
        eye.copy(at).addScaledVector(up, 0.5).addScaledVector(forward, -handover(length - travelled));
      }
      surfaceCamera.position.set(0, 0, 0);
      if (view.mode === 'cockpit') surfaceCamera.quaternion.copy(heading);
      else {
        surfaceCamera.up.copy(up);
        surfaceCamera.lookAt(view.mode === 'inspection' ? at.clone().sub(eye)
          : phase === 'exit' ? at.clone().addScaledVector(forward, 0.35).sub(eye)
          : at.clone().addScaledVector(forward, 1.5).addScaledVector(up, -0.15).sub(eye));
      }
      if (phase === 'exit') puffs.emit(at, up, dt, speed, depth, view.seconds);
      puffs.place(eye, dt);
      craft.visible = view.mode !== 'cockpit';
      craft.position.copy(at).sub(eye);
      craft.userData.setThrust(0.22);
      surface.update({
        camera: eye, day: view.day, seconds: view.seconds,
        ship: { along, across, east: here.direction[0], north: here.direction[1], wake: Math.min(1, speed * 5) },
      });
      renderer.render(surface.scene, surfaceCamera);
      if (travelled >= length - 1e-6) {
        if (phase === 'taxi') goUnderground();
        else {
          // Leaves the water already climbing, so flight resumes from the take-off without a pause.
          done = { ...state, pitch: 0.45, speed: 0.66, grounded: false };
          phase = 'taxi';
          puffs.clear();
        }
      }
    } else if (dock) {
      let speed = 0;
      if (phase === 'arrive') {
        speed = dockSpeedKmS(travelled, routeLength);
        travelled = Math.min(routeLength, travelled + speed * dt);
        if (routeLength - travelled < 0.003) { travelled = routeLength; phase = 'parked'; clock = 0; }
      } else if (phase === 'depart') {
        speed = Math.min(0.02 + clock * 0.1, 0.42, 0.05 + travelled * 0.25);
        travelled -= speed * dt;
        if (travelled <= 0.02) { travelled = 0; comeOutside(); }
      }
      const here = walkPath(route, travelled);
      const [x, y, z] = here.position;
      const forward = new THREE.Vector3(...here.direction);
      if (forward.lengthSq() < 0.5) forward.set(0, 0, -1);
      if (phase === 'depart') forward.negate();
      const wanted = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), forward.normalize());
      craft.quaternion.slerp(wanted, 1 - Math.exp(-dt * 5));
      const resting = phase === 'parked' || phase === 'walk';
      const bob = resting ? Math.sin(view.seconds * 0.7) * 0.004 : 0;
      at.set(x, y + clearance + bob, z);
      craft.position.copy(at);
      craft.userData.setThrust(resting ? 0.03 : 0.18);

      camera.aspect = surfaceCamera.aspect;
      camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      if (phase === 'walk') {
        const keys = view.keys ?? new Set<string>();
        const hold = (...names: string[]) => (names.some(key => keys.has(key)) ? 1 : 0);
        walker.yaw += (hold('a', 'arrowleft') - hold('d', 'arrowright')) * dt * 1.7;
        const ahead = hold('w', 'arrowup') - hold('s', 'arrowdown');
        const side = hold('e') - hold('q');
        const stride = 0.06 * dt;
        let nextX = walker.x - Math.sin(walker.yaw) * ahead * stride + Math.cos(walker.yaw) * side * stride;
        let nextZ = walker.z - Math.cos(walker.yaw) * ahead * stride - Math.sin(walker.yaw) * side * stride;
        // Only the piers and the rear walkway can be walked on.
        const onPier = (x: number, z: number) => z <= -8.3 && z >= -10.78 && SHIPS.some((_, index) => Math.abs(x - (index + 1 - SHIPS.length / 2) * BERTH_SPACING_KM) < 0.068);
        const onWalkway = (z: number) => z <= -10.36 && z >= -10.78;
        const walkable = (x: number, z: number) => Math.abs(x) < SHIPS.length * BERTH_SPACING_KM / 2 + 0.15 && (onPier(x, z) || onWalkway(z));
        if (!walkable(nextX, nextZ)) {
          if (walkable(nextX, walker.z)) nextZ = walker.z;
          else if (walkable(walker.x, nextZ)) nextX = walker.x;
          else { nextX = walker.x; nextZ = walker.z; }
        }
        if (Math.hypot(nextX - walker.x, nextZ - walker.z) > 1e-6) walker.bob += dt * 7;
        walker.x = nextX;
        walker.z = nextZ;
        const deck = HALL_LEVEL + 0.047;
        camera.near = 0.0004;
        camera.updateProjectionMatrix();
        camera.position.set(walker.x, deck + 0.0042 + Math.sin(walker.bob) * 0.00007, walker.z);
        camera.lookAt(walker.x - Math.sin(walker.yaw), deck + 0.0042 - 0.02, walker.z - Math.cos(walker.yaw));
        // Whichever vessel is within reach of the pier, mine included.
        near = null;
        let closest = 0.95;
        SHIPS.forEach(({ id, name: label }) => {
          const berthAt = berthOf(id);
          const distance = Math.hypot(walker.x - berthAt.x, walker.z - berthAt.z);
          if (distance < closest) { closest = distance; near = { id, name: label, own: id === ship }; }
        });
      } else if (view.mode === 'cockpit') {
        camera.position.copy(at).add(new THREE.Vector3(0, 0.14, -0.52).applyQuaternion(craft.quaternion));
        camera.quaternion.copy(craft.quaternion);
      } else if (view.mode === 'inspection') {
        orbit(view, new THREE.Quaternion());
        const side = SHIPS.length * BERTH_SPACING_KM / 2 + 0.1;
        eye.x = Math.max(-side, Math.min(side, eye.x));
        eye.y = Math.max(y + 0.08, Math.min(y + (z < -5.7 ? 1.7 : 0.72), eye.y));
        if (z >= -5.7) eye.x = Math.max(x - 0.6, Math.min(x + 0.6, eye.x));
        camera.position.copy(eye);
        camera.lookAt(at);
      } else {
        // Behind the ship along the passage, then drawing back to take in every berth.
        const gap = phase === 'depart' ? -handover(travelled) : handover(travelled);
        const behind = walkPath(route, travelled - gap);
        const lead = Math.max(0, gap - travelled) * (phase === 'depart' ? 0 : 1);
        eye.set(behind.position[0], behind.position[1] + clearance + 0.48, behind.position[2] + lead);
        target.set(x, y + 0.02, z - 0.9);
        const wide = phase === 'parked' ? 1 : phase === 'arrive' ? THREE.MathUtils.smoothstep(travelled, routeLength - 4, routeLength - 0.8)
          : THREE.MathUtils.smoothstep(travelled, routeLength - 1.6, routeLength);
        if (wide > 0) {
          const sweep = Math.sin(view.seconds * 0.11);
          eye.lerp(new THREE.Vector3(-berth.x * 0.45 + sweep * 1.7, y + 1.15, -6.15), wide);
          target.lerp(new THREE.Vector3(berth.x * 0.35 - sweep * 0.5, y + 0.05, -9.15), wide);
        }
        if (travelled < 0.05 && phase === 'arrive') smoothed.copy(eye);
        smoothed.lerp(eye, 1 - Math.exp(-dt * 5));
        camera.position.copy(smoothed);
        camera.lookAt(target);
      }
      craft.visible = phase === 'walk' || view.mode !== 'cockpit';
      if (phase !== 'walk') { camera.near = 0.002; camera.updateProjectionMatrix(); }
      dock.update(view.seconds, camera.position, {
        x, z, dx: forward.x, dz: forward.z, strength: Math.min(1, speed * 4),
      });
      renderer.render(dock.scene, camera);
    }

    const hud: HarborHud = phase === 'taxi'
      ? { phase, title: '入港中', text: '自動誘導で地下の入口へ向かっています' }
      : phase === 'arrive'
        ? { phase, title: '地下収容施設', text: travelled < 5.4 ? '地下通路を下っています' : '第' + berth.number + 'バースへ接岸します' }
        : phase === 'parked'
          ? { phase, title: '収容完了', text: name + 'は第' + berth.number + 'バースに停泊しました。ほか' + (SHIPS.length - 1) + '隻も停泊中です' }
          : phase === 'walk'
            ? { phase, title: '格納庫', text: near ? (near as { name: string }).name + 'の前にいます' : '桟橋を歩いて機体に近づくと乗り換えられます', near }
          : phase === 'exit'
            ? { phase, title: '出港中', text: '地下通路を抜けて水路から滑走位置へ向かっています' }
            : { phase, title: '出港中', text: 'バースを離れて地下通路を上っています' };
    return { done, fade: 0, hud };
  };

  function makePuffs() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.5, 'rgba(235,245,250,0.45)');
    grad.addColorStop(1, 'rgba(235,245,250,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    resources.push(texture);
    const list: Array<{ sprite: THREE.Sprite; world: THREE.Vector3; age: number; life: number; size: number }> = [];
    let added: THREE.Scene | null = null;
    let carry = 0;
    return {
      emit(position: THREE.Vector3, up: THREE.Vector3, dt: number, speed: number, depth: number, seconds: number) {
        if (!surface) return;
        if (added !== surface.scene) { this.clear(); added = surface.scene; }
        // A burst of mist as the ship breaks out of the passage, then a trail behind it.
        carry += dt * (depth > 0 ? 8 : 9) * Math.min(1, speed);
        while (carry >= 1 && list.length < 70) {
          carry -= 1;
          const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 });
          const sprite = new THREE.Sprite(material);
          resources.push(material);
          const jitter = new THREE.Vector3(Math.sin(seconds * 91 + list.length), Math.cos(seconds * 57 + list.length), Math.sin(seconds * 33)).multiplyScalar(0.08);
          surface.scene.add(sprite);
          list.push({ sprite, world: position.clone().addScaledVector(up, -0.02).add(jitter), age: 0, life: 2.6 + Math.random(), size: 0.4 + Math.random() * 0.3 });
        }
        carry = Math.min(carry, 3);
      },
      place(eyePosition: THREE.Vector3, dt: number) {
        for (let index = list.length - 1; index >= 0; index -= 1) {
          const puff = list[index];
          puff.age += dt;
          const t = puff.age / puff.life;
          if (t >= 1) { puff.sprite.removeFromParent(); (puff.sprite.material as THREE.Material).dispose(); list.splice(index, 1); continue; }
          puff.sprite.position.copy(puff.world).sub(eyePosition);
          puff.sprite.scale.setScalar(puff.size * (1 + t * 3.2));
          (puff.sprite.material as THREE.SpriteMaterial).opacity = 0.3 * (1 - t) * Math.min(1, t * 8);
        }
      },
      clear() {
        for (const puff of list) { puff.sprite.removeFromParent(); (puff.sprite.material as THREE.Material).dispose(); }
        list.length = 0;
      },
    };
  }

  function orbit(view: HarborView, attitude: THREE.Quaternion) {
    const { yaw, pitch, distance } = view.inspection;
    const horizontal = Math.cos(pitch);
    // The inspection distance is kept in orbit-view units of 1000 km.
    eye.set(Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal)
      .multiplyScalar(distance * 1_000).applyQuaternion(attitude).add(at);
  }

  return { enter, depart, startWalk, boardOwn, boardOther, frame, get phase() { return phase; } };
}
