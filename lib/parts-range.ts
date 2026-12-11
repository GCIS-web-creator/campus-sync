// The test bench of /game/parts: a flat range under the aircraft and a few repeatable situations.
import { addTarget, createCombat, distance, launchEnemy, type Combat, type Ownship, type Vec3, type World } from './fighter-combat.ts';
import type { Params } from './fighter-params.ts';
import type { FighterId } from './fighters.ts';
import type { Loadout } from './ship-loadout.ts';

export const BASE_RADIUS = 6371;
export const SCENARIOS = {
  still: '静止した気球', cross: '横切る無人機', turn: '旋回して逃げる無人機', ai: '反撃する無人機',
  four: '4機同時（フェニックス用）', ground: '地上の車両', convoy: '走る車列', threat: '敵ミサイルを避ける',
} as const;
export type Scenario = keyof typeof SCENARIOS;

export type Setup = {
  scenario: Scenario;
  /** How far ahead the targets start, km. */
  range: number;
  targetSpeed: number;
  /** Turn of the evading drone, degrees per second. */
  targetTurn: number;
  ownSpeed: number;
  altitude: number;
};
export const DEFAULT_SETUP: Setup = { scenario: 'cross', range: 4, targetSpeed: 0.26, targetTurn: 25, ownSpeed: 0.35, altitude: 1 };

export const flatWorld = (random: () => number = Math.random): World => ({ height: (p) => Math.hypot(p.x, p.y, p.z) - BASE_RADIUS, random });
const point = (east: number, altitude: number, ahead: number): Vec3 => ({ x: east, y: BASE_RADIUS + altitude, z: -ahead });

export type Pilot = { pos: Vec3; yaw: number; pitch: number; speed: number };
export function ownshipOf(pilot: Pilot): Ownship {
  const { yaw, pitch } = pilot;
  const forward = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = { x: Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
  return { pos: pilot.pos, forward, right, up, speed: pilot.speed, flying: true };
}

export const startPilot = (setup: Setup): Pilot => ({ pos: point(0, setup.altitude, 0), yaw: 0, pitch: 0, speed: setup.ownSpeed });

/** Puts the targets of the chosen situation in front of the aircraft's starting point. */
export function populate(combat: Combat, setup: Setup) {
  const { range, altitude, targetSpeed, scenario } = setup;
  const drone = (east: number, height: number, ahead: number, velocity: Vec3, turn?: number) => {
    const target = addTarget(combat, 'drone', point(east, height, ahead), velocity);
    target.turn = turn;
  };
  if (scenario === 'still') addTarget(combat, 'balloon', point(0.3, altitude, range));
  if (scenario === 'cross') drone(-range * 0.3, altitude, range, { x: targetSpeed, y: 0, z: 0 }, 0);
  if (scenario === 'turn') drone(0, altitude, range, { x: targetSpeed * 0.7, y: 0, z: -targetSpeed * 0.7 }, setup.targetTurn * Math.PI / 180);
  if (scenario === 'ai') drone(0, altitude + 0.2, range, { x: 0, y: 0, z: targetSpeed });
  if (scenario === 'four') for (let i = 0; i < 4; i += 1) drone((i - 1.5) * 1.2, altitude + (i % 2) * 0.4, range + i * 0.8, { x: (i % 2 ? -1 : 1) * targetSpeed * 0.6, y: 0, z: 0 }, 0);
  if (scenario === 'ground') ['truck', 'tank', 'truck'].forEach((kind, i) => addTarget(combat, kind as 'truck' | 'tank', point((i - 1) * 0.25, 0.006, range)));
  if (scenario === 'convoy') for (let i = 0; i < 5; i += 1) addTarget(combat, i === 2 ? 'tank' : 'truck', point(-1 + i * 0.12, 0.006, range), { x: targetSpeed * 0.2, y: 0, z: 0 });
}

export function buildRange(setup: Setup, fighter: FighterId, loadout: Loadout, params: Params): { combat: Combat; pilot: Pilot } {
  const combat = createCombat(fighter, loadout, 'free', params);
  populate(combat, setup);
  return { combat, pilot: startPilot(setup) };
}

/** What the scripted parts of a situation do between combat steps. */
export function driveRange(setup: Setup, combat: Combat, pilot: Pilot, dt: number, timer: { threat: number }) {
  const own = ownshipOf(pilot);
  pilot.pos = { x: own.pos.x + own.forward.x * pilot.speed * dt, y: own.pos.y + own.forward.y * pilot.speed * dt, z: own.pos.z + own.forward.z * pilot.speed * dt };
  for (const target of combat.targets) {
    if (!target.air) target.pos = { x: target.pos.x + target.vel.x * dt, y: target.pos.y + target.vel.y * dt, z: target.pos.z + target.vel.z * dt };
  }
  if (setup.scenario !== 'threat') return;
  timer.threat -= dt;
  if (timer.threat > 0) return;
  timer.threat = 8;
  const behind = ownshipOf({ ...pilot, pos: { x: pilot.pos.x - own.forward.x * setup.range + own.right.x, y: pilot.pos.y + 0.1, z: pilot.pos.z - own.forward.z * setup.range + own.right.z } }).pos;
  launchEnemy(combat, behind, { x: pilot.pos.x - behind.x, y: pilot.pos.y - behind.y, z: pilot.pos.z - behind.z }, pilot.speed);
}

export type ShotLog = { id: number; target: number; closest: number; age: number };

/** Follows each guided or aimed store to report whether it hit, and if not, by how much it missed. */
export function trackShots(combat: Combat, log: Map<number, ShotLog>): string[] {
  const reports: string[] = [];
  const flying = new Set<number>();
  for (const shot of combat.shots) {
    if (shot.hostile || shot.weapon === 'gun') continue;
    flying.add(shot.id);
    let entry = log.get(shot.id);
    if (!entry) {
      if (typeof shot.target !== 'number') continue;
      entry = { id: shot.id, target: shot.target, closest: Infinity, age: 0 };
      log.set(shot.id, entry);
    }
    entry.age = shot.age;
    const target = combat.targets.find((t) => t.id === entry!.target);
    if (target) entry.closest = Math.min(entry.closest, distance(shot.pos, target.pos));
  }
  for (const [id, entry] of log) {
    if (flying.has(id)) continue;
    log.delete(id);
    if (!combat.targets.some((t) => t.id === entry.target)) reports.push(`撃破 ${entry.age.toFixed(1)}秒`);
    else reports.push(`外れ 最接近 ${Math.round(entry.closest * 1000)}m`);
  }
  return reports;
}
