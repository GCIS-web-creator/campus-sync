import * as THREE from 'three';
import type { CombatHudData, RadarContact } from '@/components/planet-world/CombatHud';
import { makeCombatView } from '@/components/planet-world/combat-view';
import {
  MODE_NAMES, TIME_LIMIT, gunName, weaponOf,
  callTanker, cycleLock, cycleWeapon, dropFlares, fuelBurn, fuelCapacity, distance, isLocked, isRefuelling, lockRangeOf, predictImpact, rearm, say, shoot, stepCombat, stepTanker,
  type Mode, type Ownship, type Tanker, type Vec3,
} from '@/lib/fighter-combat';
import { startScenario } from '@/lib/fighter-scenarios';
import type { FighterId } from '@/lib/fighters';
import { heightAboveGroundKm, type Airport, type FlightState } from '@/lib/planet-spaceport';
import type { Loadout } from '@/lib/ship-loadout';

// Joins the pilot's keys to the combat simulation, its drawing and its readouts.

export type SensorMode = 'normal' | 'night' | 'infrared';
export const SENSOR_FILTERS: Record<SensorMode, string> = {
  normal: '',
  night: 'grayscale(1) brightness(1.05) sepia(1) hue-rotate(65deg) saturate(3) contrast(1.15)',
  infrared: 'grayscale(1) contrast(1.7) brightness(1.1)',
};

export type SystemsFrame = {
  keys: Set<string>;
  scene: THREE.Object3D;
  state: FlightState;
  eye: THREE.Vector3;
  forward: THREE.Vector3; up: THREE.Vector3; right: THREE.Vector3;
  onStrip: boolean;
  /** What the throttle is doing, -1 to 1. */
  throttle: number;
};

export function makeFighterSystems(options: {
  fighter: FighterId; loadout: Loadout; airport: Airport; canBurn: boolean;
  resources: Array<{ dispose: () => void }>;
  blocked: (point: Vec3) => boolean;
}) {
  const { fighter, loadout, airport, canBurn, resources, blocked } = options;
  const capacity = fuelCapacity(loadout);
  let { combat } = startScenario(airport, fighter, loadout, 'free');
  let fuel = capacity;
  let tanker: Tanker | null = null;
  let chute = false;
  let sensor: SensorMode = 'normal';
  let view: ReturnType<typeof makeCombatView> | null = null;
  let viewIn: THREE.Object3D | null = null;
  const held = new Set<string>();
  const height = (point: Vec3) => blocked(point) ? -0.001 : heightAboveGroundKm(airport, point);
  const world = { height, random: Math.random };
  let impact: Vec3 | null = null;
  let own: Ownship | null = null;

  return {
    /** Restarts the chosen mode; returns where the aircraft should be put. */
    start(mode: Mode): FlightState {
      const next = startScenario(airport, fighter, loadout, mode);
      combat = next.combat;
      fuel = capacity;
      tanker = null;
      chute = false;
      view?.dispose();
      view = null;
      viewIn = null;
      return next.state;
    },
    get down() { return combat.result === 'down'; },
    get sensor() { return sensor; },
    get chute() { return chute; },
    get chuteDecel() { return combat.params.systems; },
    /** The engines only answer while there is fuel. */
    engine(throttle: number, afterburner: boolean) {
      return fuel > 0 ? { throttle, afterburner: afterburner && canBurn } : { throttle: Math.min(0, throttle), afterburner: false };
    },
    update(dt: number, frame: SystemsFrame) {
      const { keys, state } = frame;
      const pressed = (key: string) => {
        const down = keys.has(key);
        const first = down && !held.has(key);
        if (down) held.add(key); else held.delete(key);
        return first;
      };
      const flying = !state.grounded && !state.failure;
      own = { pos: state.position, forward: frame.forward, up: frame.up, right: frame.right, speed: state.speed, flying };

      const engine = this.engine(frame.throttle, keys.has('b'));
      if (!state.failure) fuel = Math.max(0, fuel - fuelBurn(engine.throttle, engine.afterburner && !state.grounded) * dt);
      if (state.grounded && frame.onStrip && state.speed < 0.005) {
        rearm(combat);
        fuel = capacity;
        chute = false;
      }

      if (pressed('x')) cycleWeapon(combat);
      if (pressed('t')) cycleLock(combat, own, height);
      if (pressed('n')) sensor = sensor === 'normal' ? 'night' : sensor === 'night' ? 'infrared' : 'normal';
      if (pressed('c') && !dropFlares(combat, own, Math.random) && flying) say(combat, 'フレア残量なし', 1.5);
      if (pressed('h')) {
        chute = !chute && state.speed < 0.45;
        if (!chute) say(combat, 'ドラッグシュートは1,600km/h未満で開けます', 2);
        else say(combat, 'ドラッグシュート展開', 2);
      }
      if (chute && state.speed >= 0.5) { chute = false; say(combat, 'ドラッグシュートが切れました', 2); }
      if (pressed('u')) {
        tanker = tanker || !flying ? null : callTanker(own);
        say(combat, tanker ? '空中給油機が前方に到着。後ろにつけて給油' : '空中給油機が離脱', 3);
      }
      if (tanker) {
        tanker = stepTanker(tanker, dt, combat.params.systems.tankerSpeed);
        if (isRefuelling(tanker, own, combat.params.systems.tankerReach) && fuel < capacity) {
          fuel = Math.min(capacity, fuel + combat.params.systems.refuelPerSecond * dt);
          say(combat, '給油中 ' + Math.round(fuel / capacity * 100) + '%', 0.4);
        }
      }

      shoot(combat, own, { gun: keys.has('m'), fire: keys.has('j') }, pressed('j'), Math.random);
      const exploded = stepCombat(combat, own, dt, world);

      const weapon = combat.selected;
      impact = flying && weapon && weaponOf(combat.params, weapon).falls && (combat.ammo[weapon] ?? 0) > 0 ? predictImpact(own, weapon, height, combat.params) : null;
      if (viewIn !== frame.scene) { view?.dispose(); view = makeCombatView(frame.scene, resources); viewIn = frame.scene; }
      view!.update(dt, combat, exploded, {
        eye: frame.eye, ship: new THREE.Vector3(state.position.x, state.position.y, state.position.z), forward: frame.forward,
        infrared: sensor === 'infrared', impact, tanker, chute,
      });
    },
    hud(): CombatHudData {
      const plane = combat.params.aircraft[fighter];
      const contacts: RadarContact[] = [];
      const warnings: string[] = [];
      if (own) {
        const origin = new THREE.Vector3(own.pos.x, own.pos.y, own.pos.z);
        const up = origin.clone().normalize();
        const ahead = new THREE.Vector3(own.forward.x, own.forward.y, own.forward.z).projectOnPlane(up).normalize();
        const side = new THREE.Vector3().crossVectors(ahead, up);
        const plot = (pos: Vec3, kind: RadarContact['kind'], locked: boolean) => {
          const offset = new THREE.Vector3(pos.x, pos.y, pos.z).sub(origin).projectOnPlane(up);
          const distance = offset.length();
          if (distance <= plane.radarKm) contacts.push({ bearing: Math.atan2(offset.dot(side), offset.dot(ahead)), range: Math.sqrt(distance / plane.radarKm), kind, locked });
        };
        combat.targets.forEach((t) => plot(t.pos, t.air ? 'air' : 'ground', t.id === combat.locked));
        combat.shots.filter((s) => s.hostile && s.weapon !== 'gun').forEach((s) => plot(s.pos, 'missile', false));
        combat.gates.filter((g) => !g.passed).forEach((g) => plot(g.pos, 'gate', false));
      }
      if (combat.shots.some((s) => s.hostile && s.target === 'own')) warnings.push('MISSILE — C でフレア');
      if (fuel <= 0) warnings.push('燃料切れ');
      else if (fuel < capacity * 0.2) warnings.push('BINGO FUEL — U で空中給油');
      const weapon = combat.selected;
      const spec = weapon ? weaponOf(combat.params, weapon) : null;
      let lock = '';
      const target = combat.targets.find((t) => t.id === combat.locked);
      if (spec?.seeks && target && own && weapon) {
        const range = distance(target.pos, own.pos);
        lock = (isLocked(combat) ? 'LOCK ON ' : 'ロック中 ' + Math.round(combat.lockProgress * 100) + '% ') + range.toFixed(1) + 'km' + (range > lockRangeOf(combat, weapon) ? ' 射程外' : '');
      }
      return {
        mode: combat.mode === 'free' ? '' : MODE_NAMES[combat.mode],
        weapon: spec?.name ?? '武装なし',
        ammo: weapon ? (combat.ammo[weapon] ?? 0) + '/' + combat.capacity[weapon] : '',
        gun: plane.gunRounds > 0 ? gunName(fighter) + ' ' + (combat.ammo.gun ?? 0) : '機関砲なし',
        flares: combat.flares, hp: combat.hp, fuel: fuel / capacity,
        score: combat.score, time: combat.time, timeLimit: TIME_LIMIT[combat.mode] ?? null, remaining: combat.targets.length,
        lock,
        radarKm: plane.radarKm, contacts, warnings,
        message: combat.clock < combat.messageUntil ? combat.message : '',
      };
    },
    dispose() { view?.dispose(); view = null; },
  };
}
