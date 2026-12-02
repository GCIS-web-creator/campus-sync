import * as THREE from 'three';
import { makeDockWorld } from '@/components/planet-world/dock-world';
import type { makeSurfaceWorld } from '@/components/planet-world/surface-world';
import { arrivalPath, berthOf, dockSpeedKmS, pathLength, taxiPath, walkPath, type Point2 } from '@/lib/planet-harbor';
import { mooredState, runwayCoordinates, type Airport, type FlightState } from '@/lib/planet-spaceport';
import { SHIPS, readSelectedShip } from '@/lib/ship-selection';

// Takes the floating ship from the waterway to its berth underground and back,
// without any piloting.

export type HarborPhase = 'taxi' | 'arrive' | 'parked' | 'depart';
export type HarborHud = { phase: HarborPhase; title: string; text: string };
export type HarborView = {
  mode: 'cockpit' | 'chase' | 'inspection';
  inspection: { yaw: number; pitch: number; distance: number };
  day: boolean;
  seconds: number;
};

type Resources = Array<{ dispose: () => void }>;
/** How far the ship backs out before the view returns to the surface. */
const BACK_OUT_KM = 2.6;
/** Where the ship reappears on the waterway after leaving, heading east. */
const DEPARTURE_ALONG_KM = -10;
const FADE_SECONDS = 0.9;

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
  let fade = 0;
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
    fade = 0;
    phase = 'taxi';
    const { along, across } = runwayCoordinates(airport, state.position);
    path = atPortal ? [[along, across], [along, across - 0.5]] : taxiPath(along, across);
    length = pathLength(path);
    heading.copy(craft.quaternion);
  };

  /** Returns to open water, ready to take off. */
  const surfaceAgain = () => mooredState(airport, DEPARTURE_ALONG_KM, 0, 1, 0, clearance);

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

    if (phase === 'taxi' && surface) {
      const remaining = length - travelled;
      const speed = Math.min(0.03 + clock * 0.12, 0.9, 0.16 + Math.max(0, remaining - 3.5) * 0.22);
      travelled = Math.min(length, travelled + speed * dt);
      const here = walkPath(path, travelled);
      const [along, across] = here.position;
      const state = mooredState(airport, along, across, here.direction[0], here.direction[1], clearance);
      const up = toVector(state.position).normalize();
      const nose = toVector(state.heading);
      const right = nose.clone().cross(up).normalize();
      const wanted = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nose.clone().negate()));
      heading.slerp(wanted, 1 - Math.exp(-dt * 2.4));
      craft.quaternion.copy(heading);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(heading);
      at.copy(toVector(state.position));
      if (view.mode === 'cockpit') eye.copy(at).addScaledVector(up, 0.14).addScaledVector(forward, 0.52);
      else if (view.mode === 'inspection') orbit(view, heading);
      else eye.copy(at).addScaledVector(up, 0.62).addScaledVector(forward, -1.75);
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
      fade = Math.max(0, 1 - (length - travelled) / 0.35);
      if (travelled >= length - 1e-6) goUnderground();
    } else if (dock) {
      let speed = 0;
      if (phase === 'arrive') {
        speed = dockSpeedKmS(travelled, routeLength);
        travelled = Math.min(routeLength, travelled + speed * dt);
        fade = Math.max(0, fade - dt / FADE_SECONDS);
        if (routeLength - travelled < 0.003) { travelled = routeLength; phase = 'parked'; clock = 0; }
      } else if (phase === 'depart') {
        speed = Math.min(0.02 + clock * 0.06, 0.32);
        travelled -= speed * dt;
        const gone = routeLength - travelled;
        fade = Math.max(0, Math.min(1, (gone - (BACK_OUT_KM - 0.6)) / 0.6));
        if (gone >= BACK_OUT_KM) { done = surfaceAgain(); phase = 'taxi'; fade = 1; }
      } else {
        fade = 0;
      }
      const here = walkPath(route, travelled);
      const [x, y, z] = here.position;
      const forward = new THREE.Vector3(...here.direction);
      if (forward.lengthSq() < 0.5) forward.set(0, 0, -1);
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
        const behind = walkPath(route, travelled - 1.55);
        const lead = Math.max(0, 1.55 - travelled);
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
          ? { phase, title: '収容完了', text: name + 'は第' + berth.number + 'バースに停泊しました。ほか' + (SHIPS.length - 1) + '隻も停泊中です' }
          : { phase, title: '出港中', text: 'バースを離れて水路へ戻ります' };
    return { done, fade, hud };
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
