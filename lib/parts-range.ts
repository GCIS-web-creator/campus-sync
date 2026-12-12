// The test bench of /game/parts: a flat range under the aircraft, a free choice of targets and a
// headless measurement of how often a weapon hits at each distance.
import {
  TARGET_SPECS, WEAPON_IDS, addTarget, createCombat, distance, launchEnemy, lockCandidates, predictImpact, shoot, stepCombat,
  type Combat, type Motion, type Ownship, type Report, type TargetKind, type Vec3, type WeaponId, type World,
} from './fighter-combat.ts';
import { WEAPON_KINDS, type Params } from './fighter-params.ts';
import type { FighterId } from './fighters.ts';
import type { Loadout } from './ship-loadout.ts';

export const BASE_RADIUS = 6371;
const DEG = Math.PI / 180;
/** Rounds of every store on the bench, whatever the aircraft carries in the game. */
export const BENCH_AMMO = 99;

export type RangeKind = TargetKind | 'missile';
export type MotionType = Motion['type'] | 'ai';
export const MOTION_NAMES: Record<MotionType, string> = {
  static: '静止', straight: '直進', turn: '旋回し続ける', weave: '蛇行', break: 'ミサイルが来たら急旋回で回避',
  vertical: '上下に波打つ', loop: '宙返り', approach: 'こちらへ向かってくる', flee: 'こちらから逃げる', ai: 'AI（索敵して反撃）',
};
export const FORMATION_NAMES = { single: '横一列', column: '縦一列', wedge: 'くさび形', scatter: 'ばらばら' } as const;
export type Formation = keyof typeof FORMATION_NAMES;
export const KIND_NAMES = {
  ...Object.fromEntries(Object.entries(TARGET_SPECS).map(([id, spec]) => [id, spec.name])), missile: '敵ミサイル（避ける練習）',
} as Record<RangeKind, string>;

/** The kinds of target, grouped for the pickers. */
export const KIND_GROUPS: Array<{ name: string; kinds: RangeKind[] }> = [
  { name: '空', kinds: ['balloon', 'airship', 'drone', 'fighter', 'stealth', 'bomber', 'transport', 'awacs', 'recon', 'heli', 'gunship', 'cruise'] },
  { name: '地上', kinds: ['truck', 'apc', 'tank', 'artillery', 'sam', 'aaa', 'radar', 'fuel', 'bunker'] },
  { name: '海上', kinds: ['boat', 'ship', 'carrier'] },
  { name: '避ける練習', kinds: ['missile'] },
];
export const groupOfKind = (kind: RangeKind) => KIND_GROUPS.find((group) => group.kinds.includes(kind))!.name;
export const isAirKind = (kind: RangeKind) => kind === 'missile' || TARGET_SPECS[kind].air;
/** Kinds that never move, and kinds that can fly their own tactics and shoot back. */
const STATIC_KINDS: RangeKind[] = ['balloon', 'bunker', 'sam', 'aaa', 'radar', 'fuel'];
const AI_KINDS: RangeKind[] = ['drone', 'fighter', 'stealth'];
const ROLLING: MotionType[] = ['static', 'straight', 'turn', 'weave'];
const FLYING: MotionType[] = [...ROLLING, 'break', 'vertical', 'approach', 'flee'];
/** Which ways of moving make sense for a kind of target. */
export function motionsFor(kind: RangeKind): MotionType[] {
  if (kind === 'missile' || STATIC_KINDS.includes(kind)) return ['static'];
  if (AI_KINDS.includes(kind)) return [...FLYING, 'loop', 'ai'];
  if (kind === 'airship') return ROLLING;
  return TARGET_SPECS[kind].air ? FLYING : ROLLING;
}
/** Targets that fly their own tactics when the motion is AI. */
export const hasAi = (kind: RangeKind) => AI_KINDS.includes(kind);
export const canShootBack = (kind: RangeKind) => AI_KINDS.includes(kind) || kind === 'sam' || kind === 'aaa';

export type Setup = {
  kind: RangeKind;
  motion: MotionType;
  count: number;
  formation: Formation;
  /** To the first target, km. */
  range: number;
  /** Where the targets start, degrees to the right of the nose. */
  bearing: number;
  /** Which way they go, degrees from our heading: 0 away, 90 across to the right, 180 head-on. */
  heading: number;
  /** Above (or below) our altitude, km; air targets only. */
  heightDiff: number;
  targetSpeed: number;
  /** Turn rate of manoeuvres, degrees per second. */
  targetTurn: number;
  /** Decoys each air target can drop against heat-seeking missiles. */
  flares: number;
  /** 1 when they shoot back. */
  armed: boolean;
  ownSpeed: number;
  altitude: number;
};

const base: Setup = {
  kind: 'drone', motion: 'straight', count: 1, formation: 'single', range: 4, bearing: 0, heading: 90, heightDiff: 0,
  targetSpeed: 0.26, targetTurn: 25, flares: 0, armed: false, ownSpeed: 0.35, altitude: 1,
};
const preset = (name: string, values: Partial<Setup>) => ({ name, setup: { ...base, ...values } });
const ground = (values: Partial<Setup>): Partial<Setup> => ({ motion: 'static', targetSpeed: 0, ...values });

export const PRESETS = {
  cross: preset('横切る無人機', { bearing: -17 }),
  headon: preset('正面から来る戦闘機', { kind: 'fighter', range: 10, heading: 180, targetSpeed: 0.35 }),
  chase: preset('後ろから追う', { kind: 'fighter', range: 3, heading: 0, targetSpeed: 0.3, ownSpeed: 0.4 }),
  turn: preset('旋回する無人機', { motion: 'turn', heading: 45 }),
  weave: preset('蛇行する戦闘機', { kind: 'fighter', motion: 'weave', heading: 0, targetTurn: 45 }),
  evade: preset('回避してフレアを出す戦闘機', { kind: 'fighter', motion: 'break', range: 5, heading: 30, targetTurn: 30, flares: 4 }),
  loop: preset('宙返りする戦闘機', { kind: 'fighter', motion: 'loop', range: 4, heading: 0, targetTurn: 30, heightDiff: 0.4 }),
  vertical: preset('上下に逃げる無人機', { motion: 'vertical', heading: 0, targetTurn: 35 }),
  approach: preset('こちらへ回り込む戦闘機', { kind: 'fighter', motion: 'approach', range: 6, heading: 90, targetTurn: 20 }),
  dogfight: preset('反撃する敵戦闘機', { kind: 'fighter', motion: 'ai', range: 5, heading: 180, armed: true }),
  formation: preset('無人機4機の編隊', { count: 4, formation: 'wedge', range: 6, heading: 135 }),
  swarm: preset('8機がばらばらに（フェニックス用）', { count: 8, formation: 'scatter', range: 12, heading: 180 }),
  bomber: preset('高い所の爆撃機3機', { kind: 'bomber', count: 3, formation: 'wedge', range: 14, heading: 180, heightDiff: 2, targetSpeed: 0.22 }),
  cruise: preset('低空の巡航ミサイル', { kind: 'cruise', range: 7, heading: 180, heightDiff: -0.8, targetSpeed: 0.35 }),
  heli: preset('止まっているヘリ', { kind: 'heli', motion: 'static', targetSpeed: 0, heightDiff: -0.6 }),
  balloon: preset('静止した気球', { kind: 'balloon', motion: 'static', targetSpeed: 0 }),
  convoy: preset('走る車列', ground({ kind: 'truck', motion: 'straight', count: 5, formation: 'column', targetSpeed: 0.03 })),
  tanks: preset('戦車部隊', ground({ kind: 'tank', motion: 'straight', count: 6, formation: 'wedge', range: 5, heading: 180, targetSpeed: 0.015 })),
  fleet: preset('艦隊', ground({ kind: 'ship', motion: 'straight', count: 3, formation: 'single', range: 8, targetSpeed: 0.015 })),
  sam: preset('地対空ミサイル陣地', ground({ kind: 'sam', count: 3, range: 5, armed: true })),
  aaa: preset('対空砲陣地', ground({ kind: 'aaa', count: 4, formation: 'scatter', range: 4, armed: true })),
  bunker: preset('目標施設', ground({ kind: 'bunker' })),
  transport: preset('輸送機の編隊', { kind: 'transport', count: 3, formation: 'column', range: 10, heading: 180, heightDiff: 1, targetSpeed: 0.2 }),
  awacs: preset('早期警戒機', { kind: 'awacs', motion: 'turn', range: 14, heading: 90, heightDiff: 2.5, targetSpeed: 0.18, targetTurn: 6 }),
  stealth: preset('ステルス機（見つけにくい）', { kind: 'stealth', motion: 'ai', range: 6, heading: 180, targetSpeed: 0.3, armed: true }),
  recon: preset('高高度の偵察機', { kind: 'recon', range: 16, heading: 180, heightDiff: 3, targetSpeed: 0.45 }),
  gunship: preset('攻撃ヘリ', { kind: 'gunship', motion: 'weave', range: 4, heading: 90, heightDiff: -0.6, targetSpeed: 0.1, targetTurn: 30 }),
  airship: preset('ゆっくり進む飛行船', { kind: 'airship', range: 8, heading: 90, heightDiff: 0.3, targetSpeed: 0.03 }),
  apc: preset('装甲車の列', ground({ kind: 'apc', motion: 'straight', count: 5, formation: 'column', range: 4, targetSpeed: 0.03 })),
  artillery: preset('自走砲の陣地', ground({ kind: 'artillery', count: 4, formation: 'scatter', range: 6 })),
  radar: preset('レーダー施設', ground({ kind: 'radar', count: 2, range: 6 })),
  fuel: preset('燃料タンク群', ground({ kind: 'fuel', count: 5, formation: 'scatter', range: 5 })),
  boat: preset('高速艇の群れ', ground({ kind: 'boat', motion: 'weave', count: 5, formation: 'scatter', range: 5, targetSpeed: 0.04, targetTurn: 25 })),
  carrier: preset('空母', ground({ kind: 'carrier', motion: 'straight', range: 12, heading: 90, targetSpeed: 0.01 })),
  incoming: preset('敵ミサイルを避ける', { kind: 'missile', motion: 'static', range: 5, bearing: 150 }),
} satisfies Record<string, { name: string; setup: Setup }>;
export type PresetId = keyof typeof PRESETS;
export const DEFAULT_SETUP: Setup = PRESETS.cross.setup;

export const flatWorld = (random: () => number = Math.random): World => ({ height: (p) => Math.hypot(p.x, p.y, p.z) - BASE_RADIUS, random });
/** A point at an exact height over the planet, east and ahead of the start. */
function point(east: number, altitude: number, ahead: number): Vec3 {
  const r = BASE_RADIUS + altitude;
  return { x: east, y: Math.sqrt(r * r - east * east - ahead * ahead), z: -ahead };
}

export type Pilot = { pos: Vec3; yaw: number; pitch: number; speed: number };
export function ownshipOf(pilot: Pilot): Ownship {
  const { yaw, pitch } = pilot;
  const forward = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const up = { x: Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
  return { pos: pilot.pos, forward, right, up, speed: pilot.speed, flying: true };
}

export const startPilot = (setup: Setup): Pilot => ({ pos: point(0, setup.altitude, 0), yaw: 0, pitch: 0, speed: setup.ownSpeed });

const SPACING: Partial<Record<TargetKind, number>> = {
  truck: 0.1, tank: 0.12, ship: 0.6, sam: 0.4, aaa: 0.25, bunker: 0.3, bomber: 0.5,
  transport: 0.5, awacs: 0.6, airship: 0.6, apc: 0.1, artillery: 0.12, radar: 0.3, fuel: 0.2, boat: 0.15, carrier: 1.2,
};
/** Kinds that sit on the sea rather than the land. */
const SEA_KINDS: TargetKind[] = ['ship', 'boat', 'carrier'];
/** A repeatable pseudo-random number in -1..1. */
const hash = (n: number) => { const v = Math.sin(n * 127.1 + 31.7) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };

/** Where each of a formation sits from the leader: [across, along] its heading, and height. */
function offsets(setup: Setup, spacing: number): Array<[number, number, number]> {
  return Array.from({ length: Math.max(1, Math.round(setup.count)) }, (_, i) => {
    const middle = i - (setup.count - 1) / 2;
    if (setup.formation === 'column') return [0, -i * spacing, 0];
    if (setup.formation === 'wedge') {
      const rank = Math.ceil(i / 2);
      return [(i % 2 ? -1 : 1) * rank * spacing, -rank * spacing, 0];
    }
    if (setup.formation === 'scatter') return i ? [hash(i) * spacing * 4, hash(i + 40) * spacing * 4, hash(i + 80) * 0.5] : [0, 0, 0];
    return [middle * spacing, 0, 0];
  });
}

/** Puts the chosen targets around the aircraft's starting point. */
export function populate(combat: Combat, setup: Setup, jitter: () => number = () => 0) {
  const kind = setup.kind;
  if (kind === 'missile') return;
  const air = TARGET_SPECS[kind].air;
  const motion = motionsFor(kind).includes(setup.motion) ? setup.motion : motionsFor(kind)[0];
  const bearing = setup.bearing * DEG;
  const heading = setup.heading * DEG;
  const along = { x: Math.sin(heading), z: -Math.cos(heading) };
  const speed = motion === 'static' ? 0 : setup.targetSpeed;
  const spacing = SPACING[kind] ?? 0.35;
  for (const [across, back, high] of offsets(setup, spacing)) {
    const x = setup.range * Math.sin(bearing) + along.x * back - along.z * across + jitter();
    const ahead = setup.range * Math.cos(bearing) - along.z * back - along.x * across + jitter();
    const height = air ? Math.max(0.08, setup.altitude + setup.heightDiff + high + jitter()) : SEA_KINDS.includes(kind) ? 0.012 : 0.006;
    const target = addTarget(combat, kind, point(x, height, ahead), { x: along.x * speed, y: 0, z: along.z * speed });
    if (motion !== 'ai') target.motion = { type: motion, rate: setup.targetTurn * DEG };
    target.flares = air ? Math.round(setup.flares) : 0;
    target.armed = setup.armed && canShootBack(kind);
  }
}

/** A combat with every store on board, so that any weapon can be tried from any aircraft. */
export function benchCombat(fighter: FighterId, loadout: Loadout, params: Params): Combat {
  const combat = createCombat(fighter, loadout, 'free', params);
  for (const id of WEAPON_IDS) if (id !== 'gun') combat.capacity[id] = BENCH_AMMO;
  combat.ammo = { ...combat.capacity };
  return combat;
}

export function buildRange(setup: Setup, fighter: FighterId, loadout: Loadout, params: Params): { combat: Combat; pilot: Pilot } {
  const combat = benchCombat(fighter, loadout, params);
  populate(combat, setup);
  return { combat, pilot: startPilot(setup) };
}

export type RangeTimer = { threat: number };
/** What happens between combat steps: the aircraft flies on, and incoming missiles are sent. */
export function driveRange(setup: Setup, combat: Combat, pilot: Pilot, dt: number, timer: RangeTimer) {
  const own = ownshipOf(pilot);
  pilot.pos = { x: own.pos.x + own.forward.x * pilot.speed * dt, y: own.pos.y + own.forward.y * pilot.speed * dt, z: own.pos.z + own.forward.z * pilot.speed * dt };
  if (setup.kind !== 'missile') return;
  timer.threat -= dt;
  if (timer.threat > 0) return;
  timer.threat = 8;
  const count = Math.max(1, Math.round(setup.count));
  for (let i = 0; i < count; i += 1) {
    const angle = pilot.yaw - (setup.bearing + (i - (count - 1) / 2) * 25) * DEG;
    const from = {
      x: pilot.pos.x - Math.sin(angle) * setup.range,
      y: pilot.pos.y + setup.heightDiff,
      z: pilot.pos.z - Math.cos(angle) * setup.range,
    };
    launchEnemy(combat, from, { x: pilot.pos.x - from.x, y: pilot.pos.y - from.y, z: pilot.pos.z - from.z }, pilot.speed);
  }
}

export function describeReport(report: Report): string {
  const name = WEAPON_KINDS[report.weapon].name;
  const time = `${report.age.toFixed(1)}秒`;
  if (report.killed) return `${name}：撃破${report.killed > 1 ? `×${report.killed}` : ''} ${time}`;
  if (report.hit) return `${name}：命中（耐久が残った） ${time}`;
  return report.closest === null ? `${name}：外れ` : `${name}：外れ 最接近 ${Math.round(report.closest * 1000)}m`;
}

/** Points the nose at a place. */
function aim(pilot: Pilot, at: Vec3) {
  const d = { x: at.x - pilot.pos.x, y: at.y - pilot.pos.y, z: at.z - pilot.pos.z };
  pilot.yaw = Math.atan2(-d.x, -d.z);
  pilot.pitch = Math.asin(d.y / Math.max(Math.hypot(d.x, d.y, d.z), 1e-9));
}

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Measured = { range: number; trials: number; hits: number; kills: number; time: number | null; closest: number | null; outOfReach: boolean };
export const MEASURE_RANGES = [1, 2, 4, 6, 8, 12, 16, 24];

/** One shot at the first target from a given distance, with the nose on it (bombs fly level instead). */
function trial(setup: Setup, fighter: FighterId, loadout: Loadout, params: Params, weapon: WeaponId, seed: number) {
  const random = seeded(seed);
  const world = flatWorld(random);
  const combat = benchCombat(fighter, loadout, params);
  populate(combat, { ...setup, armed: false }, () => (random() - 0.5) * 0.04);
  const pilot = startPilot(setup);
  const first = combat.targets[0];
  const dt = 0.02;
  const kind = WEAPON_KINDS[weapon];
  const level = weapon === 'bomb' || weapon === 'lgb';
  combat.selected = weapon;
  // The motion of a target depends on the clock, so each trial starts it at a different moment.
  combat.clock = random() * 6;
  // Unguided fire is aimed ahead of a moving target, and a little high to allow for the drop.
  const lead = (seconds: number): Vec3 => ({ x: first.pos.x + first.vel.x * seconds, y: first.pos.y + first.vel.y * seconds, z: first.pos.z + first.vel.z * seconds });
  const aimed = (): Vec3 => {
    if (kind.seeks) return first.pos;
    const seconds = distance(pilot.pos, first.pos) / (params.weapons[weapon].muzzle + pilot.speed);
    const at = lead(seconds);
    return kind.falls || weapon === 'gun' ? { ...at, y: at.y + (kind.falls ? params.systems.gravity * seconds * seconds / 2 : 0) } : at;
  };
  const fall = Math.sqrt(2 * setup.altitude / params.systems.gravity);
  const steerOver = () => aim(pilot, { ...lead(fall), y: pilot.pos.y });
  if (level) steerOver();
  else aim(pilot, aimed());

  if (level) {
    // Fly on until the reticle reaches the target.
    let best = Infinity;
    for (let t = 0; t < 120; t += 0.1) {
      const impact = predictImpact(ownshipOf(pilot), weapon, world.height, params);
      const gap = impact ? distance(impact, lead(fall)) : Infinity;
      // Already falling beyond the target at the start: too close to bomb it.
      if (t === 0 && weapon === 'bomb' && impact && gap > 0.5 && distance(impact, pilot.pos) > distance(first.pos, pilot.pos)) return { outOfReach: true, reports: [] as Report[], gun: false };
      if (gap > best + 0.001 || gap < 0.02) break;
      best = Math.min(best, gap);
      driveRange(setup, combat, pilot, 0.1, { threat: Infinity });
      stepCombat(combat, ownshipOf(pilot), 0.1, world);
      steerOver();
    }
    if (best === Infinity) return { outOfReach: true, reports: [] as Report[], gun: false };
  } else if (kind.seeks) {
    if (!lockCandidates(combat, ownshipOf(pilot), world.height).some((t) => t.id === first.id)) return { outOfReach: true, reports: [] as Report[], gun: false };
  }
  if (kind.seeks && lockCandidates(combat, ownshipOf(pilot), world.height).some((t) => t.id === first.id)) {
    combat.locked = first.id;
    combat.lockProgress = 1;
  }
  const gun = weapon === 'gun';
  if (!gun) shoot(combat, ownshipOf(pilot), { gun: false, fire: true }, true, random);
  for (let t = 0; t < 70; t += dt) {
    driveRange(setup, combat, pilot, dt, { threat: Infinity });
    if (gun && t < 1) {
      if (combat.targets.includes(first)) aim(pilot, aimed());
      shoot(combat, ownshipOf(pilot), { gun: true, fire: false }, false, random);
    }
    stepCombat(combat, ownshipOf(pilot), dt, world);
    if (t > 1 && !combat.shots.some((s) => !s.hostile)) break;
  }
  return { outOfReach: false, reports: combat.reports, gun: combat.gunHits > 0 };
}

/** How the weapon does against the current targets when released from each distance. */
export function measure(setup: Setup, fighter: FighterId, loadout: Loadout, params: Params, weapon: WeaponId, ranges = MEASURE_RANGES, trials = 6): Measured[] {
  if (setup.kind === 'missile' || weapon === 'enemy') return [];
  return ranges.map((range) => {
    const row: Measured = { range, trials, hits: 0, kills: 0, time: null, closest: null, outOfReach: false };
    const times: number[] = [];
    const misses: number[] = [];
    let unreachable = 0;
    for (let i = 0; i < trials; i += 1) {
      const result = trial({ ...setup, range }, fighter, loadout, params, weapon, 1000 + i * 97 + Math.round(range * 13));
      if (result.outOfReach) { unreachable += 1; continue; }
      const hit = result.reports.filter((r) => r.hit);
      if (hit.length || result.gun) row.hits += 1;
      if (result.reports.some((r) => r.killed)) row.kills += 1;
      if (hit.length) times.push(Math.min(...hit.map((r) => r.age)));
      else for (const r of result.reports) if (r.closest !== null) misses.push(r.closest);
    }
    const mean = (list: number[]) => list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
    row.time = mean(times);
    row.closest = mean(misses);
    row.outOfReach = unreachable === trials;
    return row;
  });
}
