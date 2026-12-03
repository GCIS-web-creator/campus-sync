import * as THREE from 'three';
import { makeDockWorld } from '@/components/planet-world/dock-world';
import type { makeSurfaceWorld } from '@/components/planet-world/surface-world';
import { TUNNEL_ENTRY_KM, rampDrop, rampSlope, arrivalPath, berthOf, curveThrough, dockSpeedKmS, pathLength, taxiPath, walkPath, type Point2 } from '@/lib/planet-harbor';
import { CANAL, mooredState, runwayCoordinates, type Airport, type FlightState } from '@/lib/planet-spaceport';
import { SHIPS, readSelectedShip } from '@/lib/ship-selection';

// Takes the floating ship from the waterway to its berth underground and back,
// without any piloting.

export type HarborPhase = 'taxi' | 'arrive' | 'parked' | 'depart' | 'exit';
export type HarborHud = { phase: HarborPhase; title: string; text: string };
export type HarborView = {
  mode: 'cockpit' | 'chase' | 'inspection';
  inspection: { yaw: number; pitch: number; distance: number };
  day: boolean;
  seconds: number;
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
  const { renderer, airport, craft, clearance, surfaceCamera, compact, resources } = options;
  const ship = readSelectedShip();
  const route = arrivalPath(ship);
  const routeLength = pathLength(route);
  const berth = berthOf(ship);
  const name = SHIPS.find(item => item.id === ship)?.name ?? '';
  const camera = new THREE.PerspectiveCamera(72, 1, 0.002, 60);
  let dock: ReturnType<typeof makeDockWorld> | null = null;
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

  const toVector = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
  const goUnderground = () => {
    dock ??= makeDockWorld({ renderer, ship, compact, resources });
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
    path = atPortal ? [[along, across], [CANAL.alongKm, CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM]] : taxiPath(along, across);
    length = pathLength(path);
    heading.copy(craft.quaternion);
  };

  /** Drives out of the tunnel, along the canal and to the western end of the water runway. */
  const comeOutside = () => {
    const inside = CANAL.portalAcrossKm - 0.4 - TUNNEL_ENTRY_KM;
    exitPath = curveThrough<Point2>([
      [CANAL.alongKm, inside], [CANAL.alongKm, -2.3], [CANAL.alongKm, -1.15], [CANAL.alongKm - 0.8, -0.2], [CANAL.alongKm - 2.4, 0], [DEPARTURE_ALONG_KM, 0],
    ]);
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

  /** Moves and draws one frame. Returns the state to resume flying with once back outside. */
  const frame = (dt: number, view: HarborView): { done: FlightState | null; fade: number; hud: HarborHud } => {
    clock += dt;
    let done: FlightState | null = null;

    if ((phase === 'taxi' || phase === 'exit') && surface) {
      const remaining = length - travelled;
      const speed = phase === 'exit'
        ? Math.min(0.05 + clock * 0.25, 1.3, 0.12 + Math.max(0, remaining) * 0.35)
        : Math.min(0.03 + clock * 0.12, 0.9, 0.16 + Math.max(0, remaining - 3.5) * 0.22);
      travelled = Math.min(length, travelled + speed * dt);
      const here = walkPath(path, travelled);
      const [along, across] = here.position;
      const state = mooredState(airport, along, across, here.direction[0], here.direction[1], clearance);
      const up = toVector(state.position).normalize();
      // Past the gate the ship runs down the ramp: lower it and tip the nose.
      const depth = Math.max(0, (CANAL.portalAcrossKm - 0.4) - across);
      const nose = toVector(state.heading);
      const slope = depth > 0 ? rampSlope(depth) * (phase === 'exit' ? -1 : 1) : 0;
      nose.addScaledVector(up, -slope).normalize();
      const lowered = rampDrop(depth);
      state.position = { x: state.position.x - up.x * lowered, y: state.position.y - up.y * lowered, z: state.position.z - up.z * lowered };
      const right = nose.clone().cross(up).normalize();
      const wanted = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nose.clone().negate()));
      if (snap) { heading.copy(wanted); snap = false; } else heading.slerp(wanted, 1 - Math.exp(-dt * 2.4));
      craft.quaternion.copy(heading);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(heading);
      at.copy(toVector(state.position));
      if (view.mode === 'cockpit') eye.copy(at).addScaledVector(up, 0.14).addScaledVector(forward, 0.52);
      else if (view.mode === 'inspection') orbit(view, heading);
      else {
        const distance = phase === 'exit' ? handover(travelled) : handover(length - travelled);
        eye.copy(at).addScaledVector(up, 0.5).addScaledVector(forward, -distance);
      }
      surfaceCamera.position.set(0, 0, 0);
      if (view.mode === 'cockpit') surfaceCamera.quaternion.copy(heading);
      else {
        surfaceCamera.up.copy(up);
        surfaceCamera.lookAt(view.mode === 'inspection' ? at.clone().sub(eye)
          : at.clone().addScaledVector(forward, 1.5).addScaledVector(up, -0.15).sub(eye));
      }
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
        else { done = mooredState(airport, DEPARTURE_ALONG_KM, 0, 1, 0, clearance); phase = 'taxi'; }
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
      const bob = phase === 'parked' ? Math.sin(view.seconds * 0.7) * 0.004 : 0;
      at.set(x, y + clearance + bob, z);
      craft.position.copy(at);
      craft.userData.setThrust(phase === 'parked' ? 0.03 : 0.18);

      camera.aspect = surfaceCamera.aspect;
      camera.updateProjectionMatrix();
      camera.up.set(0, 1, 0);
      if (view.mode === 'cockpit') {
        camera.position.copy(at).add(new THREE.Vector3(0, 0.14, -0.52).applyQuaternion(craft.quaternion));
        camera.quaternion.copy(craft.quaternion);
      } else if (view.mode === 'inspection') {
        orbit(view, new THREE.Quaternion());
        eye.x = Math.max(-2.9, Math.min(2.9, eye.x));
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
      craft.visible = view.mode !== 'cockpit';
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
          ? { phase, title: '収容完了', text: name + 'は第' + berth.number + 'バースに停泊しました。ほか3隻も停泊中です' }
          : phase === 'exit'
            ? { phase, title: '出港中', text: '地下通路を抜けて水路から滑走位置へ向かっています' }
            : { phase, title: '出港中', text: 'バースを離れて地下通路を上っています' };
    return { done, fade: 0, hud };
  };

  function orbit(view: HarborView, attitude: THREE.Quaternion) {
    const { yaw, pitch, distance } = view.inspection;
    const horizontal = Math.cos(pitch);
    // The inspection distance is kept in orbit-view units of 1000 km.
    eye.set(Math.sin(yaw) * horizontal, Math.sin(pitch), Math.cos(yaw) * horizontal)
      .multiplyScalar(distance * 1_000).applyQuaternion(attitude).add(at);
  }

  return { enter, depart, frame, get phase() { return phase; } };
}
