// Weapons, targets, drones, countermeasures and fuel for the fighters. Pure simulation in game units
// (world km, km/s, seconds) so it can be tested without a browser; combat-view.ts only draws it.
// Ranges and speeds are tuned for play, not real figures.
import type { Loadout } from './ship-loadout.ts';
import type { FighterId } from './fighters.ts';

export type Vec3 = { x: number; y: number; z: number };

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const length = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
export const unit = (a: Vec3) => scale(a, 1 / Math.max(length(a), 1e-12));
export const distance = (a: Vec3, b: Vec3) => length(sub(a, b));
const angleBetween = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b)))));
/** Distance from a point to the segment a-b, so fast shots do not tunnel through targets. */
export function segmentDistance(point: Vec3, a: Vec3, b: Vec3) {
  const ab = sub(b, a);
  const t = Math.max(0, Math.min(1, dot(sub(point, a), ab) / Math.max(dot(ab, ab), 1e-12)));
  return distance(point, add(a, scale(ab, t)));
}
/** Turns a direction toward another by at most maxAngle radians. */
export function turnToward(from: Vec3, to: Vec3, maxAngle: number): Vec3 {
  const a = unit(from);
  const b = unit(to);
  const angle = angleBetween(a, b);
  if (angle <= maxAngle) return b;
  let side = sub(b, scale(a, dot(a, b)));
  if (length(side) < 1e-9) side = cross(a, Math.abs(a.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 });
  return unit(add(scale(a, Math.cos(maxAngle)), scale(unit(side), Math.sin(maxAngle))));
}

export const COMBAT_GRAVITY = 0.025;

export type WeaponId = 'gun' | 'aam' | 'lraam' | 'phoenix' | 'agm' | 'rocket' | 'bomb' | 'lgb';
export type Weapon = {
  name: string;
  /** Launch speed added to the aircraft's, motor acceleration and burn time. */
  muzzle: number; boost: number; burn: number;
  life: number; interval: number; damage: number;
  /** Kill radius added to the target's own size, km. */
  blast: number;
  falls: boolean;
  /** What the seeker can track, and how hard it can turn (rad/s). */
  seeks: 'air' | 'ground' | null; turn: number; lockRange: number;
};
export const WEAPONS: Record<WeaponId, Weapon> = {
  gun: { name: '機関砲', muzzle: 1.2, boost: 0, burn: 0, life: 1.8, interval: 0.07, damage: 6, blast: 0.006, falls: false, seeks: null, turn: 0, lockRange: 0 },
  aam: { name: '短距離ミサイル', muzzle: 0.08, boost: 0.7, burn: 4, life: 10, interval: 0.6, damage: 100, blast: 0.04, falls: false, seeks: 'air', turn: 2.4, lockRange: 7 },
  lraam: { name: '長距離ミサイル', muzzle: 0.08, boost: 0.5, burn: 8, life: 26, interval: 1, damage: 100, blast: 0.05, falls: false, seeks: 'air', turn: 1.1, lockRange: 22 },
  phoenix: { name: 'フェニックス（4目標同時）', muzzle: 0.08, boost: 0.6, burn: 9, life: 30, interval: 3, damage: 120, blast: 0.08, falls: false, seeks: 'air', turn: 1.2, lockRange: 34 },
  agm: { name: '対地ミサイル', muzzle: 0.06, boost: 0.45, burn: 6, life: 18, interval: 1, damage: 200, blast: 0.09, falls: false, seeks: 'ground', turn: 1.4, lockRange: 10 },
  rocket: { name: 'ロケット弾', muzzle: 0.7, boost: 0.3, burn: 1, life: 6, interval: 0.12, damage: 45, blast: 0.06, falls: true, seeks: null, turn: 0, lockRange: 0 },
  bomb: { name: '爆弾', muzzle: 0, boost: 0, burn: 0, life: 40, interval: 0.35, damage: 220, blast: 0.16, falls: true, seeks: null, turn: 0, lockRange: 0 },
  lgb: { name: '誘導爆弾', muzzle: 0, boost: 0, burn: 0, life: 40, interval: 1, damage: 260, blast: 0.12, falls: true, seeks: 'ground', turn: 0.5, lockRange: 9 },
};

export type FighterTrait = {
  /** Cannon rounds and damage per round; null for aircraft without a gun. */
  gun: { rounds: number; damage: number; interval: number; name: string } | null;
  /** Damage taken is multiplied by this. */
  armor: number;
  /** How far away drones notice the aircraft, as a multiple of normal. */
  signature: number;
  flares: number;
  radarKm: number;
  note: string;
};
const GUN = { rounds: 500, damage: 6, interval: 0.07, name: '20mm機関砲' };
export const TRAITS: Record<FighterId, FighterTrait> = {
  zephyros: { gun: GUN, armor: 1, signature: 0.8, flares: 8, radarKm: 24, note: '万能型。被探知がやや低い' },
  kazekiri: { gun: GUN, armor: 1, signature: 1, flares: 14, radarKm: 24, note: 'フレア・チャフが多い' },
  boreas: { gun: GUN, armor: 0.8, signature: 1.1, flares: 8, radarKm: 34, note: '長距離レーダーと装甲' },
  aardvark: { gun: { ...GUN, rounds: 350 }, armor: 0.9, signature: 1, flares: 8, radarKm: 24, note: '対地攻撃向き。爆弾を多く積める' },
  falcon: { gun: GUN, armor: 1, signature: 0.85, flares: 8, radarKm: 24, note: '照準ポッドで対地ロックが遠くまで届く' },
  thunderbolt: { gun: { rounds: 800, damage: 18, interval: 0.05, name: '30mmガトリング砲' }, armor: 0.45, signature: 1.1, flares: 12, radarKm: 14, note: '30mm砲と厚い装甲' },
  nighthawk: { gun: null, armor: 1.1, signature: 0.35, flares: 6, radarKm: 14, note: 'ステルス。機関砲はない' },
  tomcat: { gun: GUN, armor: 0.9, signature: 1.1, flares: 8, radarKm: 40, note: 'フェニックスと最長のレーダー' },
};

/** Rounds each hardpoint item holds on one station. */
const PER_STATION: Partial<Record<string, [WeaponId, number]>> = {
  missile: ['aam', 2], longmissile: ['lraam', 1], phoenix: ['phoenix', 2], agm: ['agm', 2],
  rocket: ['rocket', 14], bomb: ['bomb', 3], lgb: ['lgb', 1],
};
const STATION_COUNT: Record<string, number> = { tip: 2, mid: 2, inner: 2, belly: 1 };

export function stores(fighter: FighterId, loadout: Loadout): Partial<Record<WeaponId, number>> {
  const result: Partial<Record<WeaponId, number>> = {};
  const trait = TRAITS[fighter];
  if (trait.gun) result.gun = trait.gun.rounds;
  for (const [station, item] of Object.entries(loadout)) {
    const entry = PER_STATION[item];
    if (entry) result[entry[0]] = (result[entry[0]] ?? 0) + entry[1] * STATION_COUNT[station] * (fighter === 'aardvark' && entry[0] === 'bomb' ? 2 : 1);
    if (item === 'gunpod' && result.gun !== undefined) result.gun += 200 * STATION_COUNT[station];
  }
  return result;
}

export const FUEL_SECONDS = 600;
export const fuelCapacity = (loadout: Loadout) => FUEL_SECONDS + Object.values(loadout).filter((item) => item === 'tank').length * 240;
/** Fuel used per second: idle, military power, afterburner. */
export const fuelBurn = (throttle: number, afterburner: boolean) => afterburner ? 3 : throttle > 0 ? 1 : 0.5;

export type TargetKind = 'balloon' | 'truck' | 'tank' | 'bunker' | 'drone';
export type Target = {
  id: number; kind: TargetKind; air: boolean; pos: Vec3; vel: Vec3; hp: number; radius: number;
  home: Vec3; cooldown: number; gunCooldown: number; seed: number;
};
export const TARGET_SPECS: Record<TargetKind, { hp: number; radius: number; score: number; name: string }> = {
  balloon: { hp: 6, radius: 0.03, score: 100, name: '気球' },
  truck: { hp: 40, radius: 0.014, score: 150, name: '車両' },
  tank: { hp: 120, radius: 0.012, score: 250, name: '戦車' },
  bunker: { hp: 200, radius: 0.04, score: 1000, name: '目標施設' },
  drone: { hp: 24, radius: 0.016, score: 500, name: '無人機' },
};

export type Shot = {
  id: number; weapon: WeaponId; hostile: boolean; pos: Vec3; vel: Vec3; age: number;
  /** Seeker's target: a target id, a decoy id (negative), 'own', or nothing. */
  target: number | 'own' | null;
  damage: number;
};
export type Decoy = { id: number; pos: Vec3; vel: Vec3; age: number };
export type Gate = { pos: Vec3; passed: boolean };
export type Mode = 'free' | 'range' | 'drone' | 'ground' | 'canyon';
export const MODE_NAMES: Record<Mode, string> = { free: '自由飛行', range: '射撃訓練場', drone: '無人機との空中戦', ground: '任務：対地攻撃', canyon: '任務：渓谷突入' };
export const TIME_LIMIT: Partial<Record<Mode, number>> = { ground: 240, canyon: 180 };

export type Combat = {
  fighter: FighterId; mode: Mode;
  capacity: Partial<Record<WeaponId, number>>; ammo: Partial<Record<WeaponId, number>>;
  reload: Partial<Record<WeaponId, number>>;
  selected: WeaponId | null;
  cooldown: number; gunCooldown: number;
  targets: Target[]; shots: Shot[]; decoys: Decoy[]; gates: Gate[];
  locked: number | null; lockProgress: number;
  hp: number; flares: number; ecm: boolean; pod: boolean;
  score: number; time: number; result: 'success' | 'failed' | 'down' | null;
  message: string; messageUntil: number;
  nextId: number; clock: number;
};

export function createCombat(fighter: FighterId, loadout: Loadout, mode: Mode = 'free'): Combat {
  const capacity = stores(fighter, loadout);
  const selected = (Object.keys(WEAPONS) as WeaponId[]).find((id) => id !== 'gun' && capacity[id]) ?? null;
  return {
    fighter, mode, capacity, ammo: { ...capacity }, reload: {}, selected, cooldown: 0, gunCooldown: 0,
    targets: [], shots: [], decoys: [], gates: [], locked: null, lockProgress: 0,
    hp: 100, flares: TRAITS[fighter].flares, ecm: Object.values(loadout).includes('ecm'), pod: Object.values(loadout).includes('pod'),
    score: 0, time: 0, result: null, message: '', messageUntil: 0, nextId: 1, clock: 0,
  };
}

export function addTarget(combat: Combat, kind: TargetKind, pos: Vec3, vel: Vec3 = { x: 0, y: 0, z: 0 }): Target {
  const id = combat.nextId++;
  const target: Target = { id, kind, air: kind === 'balloon' || kind === 'drone', pos, vel, hp: TARGET_SPECS[kind].hp, radius: TARGET_SPECS[kind].radius, home: pos, cooldown: 6 + (id % 5), gunCooldown: 0, seed: id * 1.7 };
  combat.targets.push(target);
  return target;
}

export const say = (combat: Combat, message: string, seconds = 3) => { combat.message = message; combat.messageUntil = combat.clock + seconds; };

export type Ownship = { pos: Vec3; forward: Vec3; up: Vec3; right: Vec3; speed: number; flying: boolean };
export type World = {
  /** Height of a point above the ground, km. */
  height: (point: Vec3) => number;
  random: () => number;
};

export const lockRangeOf = (combat: Combat, weapon: WeaponId) => WEAPONS[weapon].lockRange * (combat.pod && WEAPONS[weapon].seeks === 'ground' ? 1.8 : 1);

/** Targets the selected seeker can see, best (closest to the nose) first. */
export function lockCandidates(combat: Combat, own: Ownship): Target[] {
  const id = combat.selected;
  if (!id || !WEAPONS[id].seeks) return [];
  const seeks = WEAPONS[id].seeks;
  const range = lockRangeOf(combat, id);
  const cone = combat.pod && seeks === 'ground' ? 1 : 0.6;
  return combat.targets
    .filter((t) => (t.air ? 'air' : 'ground') === seeks && distance(t.pos, own.pos) <= range && angleBetween(sub(t.pos, own.pos), own.forward) <= cone)
    .sort((a, b) => angleBetween(sub(a.pos, own.pos), own.forward) - angleBetween(sub(b.pos, own.pos), own.forward));
}

export function cycleWeapon(combat: Combat) {
  const list = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => id !== 'gun' && combat.capacity[id]);
  if (!list.length) return;
  combat.selected = list[(list.indexOf(combat.selected as WeaponId) + 1) % list.length];
  combat.locked = null;
  combat.lockProgress = 0;
}

export function cycleLock(combat: Combat, own: Ownship) {
  const list = lockCandidates(combat, own);
  if (!list.length) return;
  combat.locked = list[(list.findIndex((t) => t.id === combat.locked) + 1) % list.length].id;
  combat.lockProgress = 0;
}

export const isLocked = (combat: Combat) => combat.locked !== null && combat.lockProgress >= 1;

const aimVelocity = (own: Ownship, weapon: WeaponId): Vec3 => scale(own.forward, own.speed + WEAPONS[weapon].muzzle);

/** One integration step of an unguided or motor-driven projectile. */
function advance(weapon: Weapon, pos: Vec3, vel: Vec3, age: number, dt: number): { pos: Vec3; vel: Vec3 } {
  let next = vel;
  if (age < weapon.burn) next = add(next, scale(unit(next), weapon.boost * dt));
  if (weapon.falls) next = add(next, scale(unit(pos), -COMBAT_GRAVITY * dt));
  return { pos: add(pos, scale(next, dt)), vel: next };
}

/** Where an unguided store released now would hit the ground, or null if it never does. */
export function predictImpact(own: Ownship, weapon: WeaponId, height: World['height']): Vec3 | null {
  const spec = WEAPONS[weapon];
  let pos = own.pos;
  let vel = aimVelocity(own, weapon);
  for (let age = 0; age < spec.life; age += 0.1) {
    const next = advance(spec, pos, vel, age, 0.1);
    const above = height(next.pos);
    if (above <= 0) {
      const before = Math.max(0, height(pos));
      return add(pos, scale(sub(next.pos, pos), before / Math.max(before - above, 1e-9)));
    }
    pos = next.pos;
    vel = next.vel;
  }
  return null;
}

function spawnShot(combat: Combat, weapon: WeaponId, own: Ownship, target: Shot['target'], side: number, damage: number, spread: Vec3) {
  const offset = add(add(scale(own.right, 0.006 * side), scale(own.up, -0.002)), scale(own.forward, 0.012));
  combat.shots.push({ id: combat.nextId++, weapon, hostile: false, pos: add(own.pos, offset), vel: add(aimVelocity(own, weapon), spread), age: 0, target, damage });
}

export type Triggers = { gun: boolean; fire: boolean };

/** Fires what the triggers ask for; `fire` acts on the press for guided stores and repeats for rockets and bombs. */
export function shoot(combat: Combat, own: Ownship, triggers: Triggers, pressedFire: boolean, random: () => number) {
  if (!own.flying || combat.result === 'down') return;
  const trait = TRAITS[combat.fighter];
  if (triggers.gun && trait.gun && combat.gunCooldown <= 0 && (combat.ammo.gun ?? 0) > 0) {
    const jitter = () => (random() - 0.5) * 0.006;
    spawnShot(combat, 'gun', own, null, 0, trait.gun.damage, { x: jitter(), y: jitter(), z: jitter() });
    combat.ammo.gun = combat.ammo.gun! - 1;
    combat.gunCooldown = trait.gun.interval;
  } else if (triggers.gun && !trait.gun && combat.clock > combat.messageUntil) say(combat, 'この機体に機関砲はありません');
  const id = combat.selected;
  if (!id || !triggers.fire || combat.cooldown > 0) return;
  const weapon = WEAPONS[id];
  const salvo = id === 'rocket' || id === 'bomb';
  if (!salvo && !pressedFire) return;
  if ((combat.ammo[id] ?? 0) <= 0) { say(combat, weapon.name + '：残弾なし'); combat.cooldown = 0.5; return; }
  let targets: Array<number | null> = [isLocked(combat) ? combat.locked : null];
  // A seeker without a lock still leaves the rail and flies straight, except the multi-target missile.
  if (id === 'phoenix') {
    targets = lockCandidates(combat, own).slice(0, Math.min(4, combat.ammo[id]!)).map((t) => t.id);
    if (!targets.length) { say(combat, 'ロックできる目標がありません'); combat.cooldown = 0.5; return; }
  }
  targets.forEach((target, index) => {
    spawnShot(combat, id, own, target, (combat.ammo[id]! % 2 ? 1 : -1) * (1 + index * 0.4), weapon.damage, { x: 0, y: 0, z: 0 });
    combat.ammo[id] = combat.ammo[id]! - 1;
  });
  combat.cooldown = weapon.interval;
}

/** Throws out flares and chaff; each missile homing on us may go after them instead. */
export function dropFlares(combat: Combat, own: Ownship, random: () => number): boolean {
  if (!own.flying || combat.flares <= 0) return false;
  combat.flares -= 1;
  const ids: number[] = [];
  for (const side of [-1, 1]) {
    const id = -(combat.nextId++);
    const vel = add(scale(own.forward, own.speed * 0.5), add(scale(own.right, 0.07 * side), scale(own.up, -0.05)));
    combat.decoys.push({ id, pos: own.pos, vel, age: 0 });
    ids.push(id);
  }
  const chance = combat.ecm ? 0.9 : 0.72;
  for (const shot of combat.shots) {
    if (shot.hostile && shot.target === 'own' && distance(shot.pos, own.pos) < 3 && random() < chance) shot.target = ids[Math.floor(random() * ids.length)];
  }
  return true;
}

function damageOwn(combat: Combat, amount: number) {
  if (combat.result === 'down') return;
  combat.hp = Math.max(0, combat.hp - amount * TRAITS[combat.fighter].armor);
  if (combat.hp <= 0) { combat.result = 'down'; say(combat, '撃墜されました', 999); }
  else say(combat, '被弾！', 1.5);
}

export type Blast = { pos: Vec3; size: number };

function destroy(combat: Combat, target: Target) {
  combat.targets = combat.targets.filter((t) => t !== target);
  combat.score += TARGET_SPECS[target.kind].score;
  if (combat.locked === target.id) { combat.locked = null; combat.lockProgress = 0; }
  say(combat, TARGET_SPECS[target.kind].name + 'を撃破', 2);
}

function hurt(combat: Combat, target: Target, damage: number) {
  target.hp -= damage;
  if (target.hp <= 0) { destroy(combat, target); return true; }
  return false;
}

const DRONE_SPEED = 0.26;

/** Drones circle their patch until they see the aircraft, then chase it, and break away when it gets behind them. */
function flyDrone(combat: Combat, drone: Target, own: Ownship, dt: number, world: World) {
  const up = unit(drone.pos);
  const toOwn = sub(own.pos, drone.pos);
  const range = length(toOwn);
  const heading = unit(length(drone.vel) > 1e-6 ? drone.vel : cross(up, { x: 0, y: 1, z: 0 }));
  const seen = own.flying && range < 6 * TRAITS[combat.fighter].signature && combat.result !== 'down';
  // We are behind it and pointing at it.
  const threatened = seen && range < 2.5 && dot(heading, toOwn) < 0 && angleBetween(own.forward, scale(toOwn, -1)) < 0.4;
  let wanted: Vec3;
  if (threatened) {
    const side = unit(cross(up, heading));
    const jink = Math.sin(combat.clock * 1.3 + drone.seed);
    wanted = add(scale(side, jink > 0 ? 1 : -1), add(scale(up, Math.sin(combat.clock * 2.1 + drone.seed) * 0.7), scale(heading, 0.4)));
  } else if (seen) {
    wanted = range < 0.35 ? add(scale(toOwn, -1), scale(up, 0.4)) : add(toOwn, scale(own.forward, own.speed * range));
  } else {
    const toHome = sub(drone.home, drone.pos);
    wanted = add(unit(toHome), scale(unit(cross(up, toHome)), 1.2));
  }
  const above = world.height(drone.pos);
  if (above < 0.5) wanted = add(unit(wanted), scale(up, (0.5 - above) * 6));
  if (above > 4) wanted = add(unit(wanted), scale(up, -(above - 4)));
  const direction = turnToward(heading, wanted, (threatened ? 0.9 : 0.7) * dt);
  drone.vel = scale(direction, DRONE_SPEED);
  drone.pos = add(drone.pos, scale(drone.vel, dt));
  drone.cooldown = Math.max(0, drone.cooldown - dt);
  drone.gunCooldown = Math.max(0, drone.gunCooldown - dt);
  if (!seen) return;
  const off = angleBetween(direction, toOwn);
  if (drone.cooldown <= 0 && range > 0.6 && range < 4.5 && off < 0.45) {
    drone.cooldown = 11;
    combat.shots.push({ id: combat.nextId++, weapon: 'aam', hostile: true, pos: drone.pos, vel: scale(direction, DRONE_SPEED + 0.08), age: 0, target: 'own', damage: 28 });
  }
  if (drone.gunCooldown <= 0 && range < 1.1 && off < 0.12) {
    drone.gunCooldown = 0.35;
    combat.shots.push({ id: combat.nextId++, weapon: 'gun', hostile: true, pos: drone.pos, vel: scale(turnToward(direction, toOwn, 0.1), DRONE_SPEED + 1), age: 0, target: null, damage: 3 });
  }
}

/** Advances shots, decoys and drones; returns the explosions to draw. */
export function stepCombat(combat: Combat, own: Ownship, dt: number, world: World): Blast[] {
  const blasts: Blast[] = [];
  combat.clock += dt;
  if (combat.mode !== 'free' && !combat.result && own.flying) combat.time += dt;
  combat.cooldown = Math.max(0, combat.cooldown - dt);
  combat.gunCooldown = Math.max(0, combat.gunCooldown - dt);
  // Slow resupply, so training never stalls; stopping on the strip rearms at once.
  for (const id of Object.keys(combat.capacity) as WeaponId[]) {
    if ((combat.ammo[id] ?? 0) >= combat.capacity[id]!) { combat.reload[id] = 0; continue; }
    const wait = id === 'gun' ? 0.1 : id === 'rocket' ? 0.6 : 8;
    combat.reload[id] = (combat.reload[id] ?? 0) + dt;
    if (combat.reload[id]! >= wait) { combat.reload[id] = 0; combat.ammo[id]! += 1; }
  }

  for (const decoy of combat.decoys) {
    decoy.age += dt;
    decoy.vel = add(scale(decoy.vel, Math.max(0, 1 - 0.8 * dt)), scale(unit(decoy.pos), -COMBAT_GRAVITY * dt));
    decoy.pos = add(decoy.pos, scale(decoy.vel, dt));
  }
  combat.decoys = combat.decoys.filter((d) => d.age < 4);

  for (const target of combat.targets) if (target.kind === 'drone') flyDrone(combat, target, own, dt, world);

  // Lock keeps while the target stays in view, and builds up over a second.
  const candidates = lockCandidates(combat, own);
  if (!candidates.some((t) => t.id === combat.locked)) { combat.locked = candidates[0]?.id ?? null; combat.lockProgress = 0; }
  else combat.lockProgress = Math.min(1, combat.lockProgress + dt * (combat.pod ? 1.8 : 1));

  const spent = new Set<Shot>();
  for (const shot of combat.shots) {
    const weapon = WEAPONS[shot.weapon];
    shot.age += dt;
    let aim: Vec3 | null = null;
    if (shot.target === 'own') aim = own.pos;
    else if (typeof shot.target === 'number') {
      aim = (shot.target < 0 ? combat.decoys.find((d) => d.id === shot.target) : combat.targets.find((t) => t.id === shot.target))?.pos ?? null;
    }
    if (aim && shot.age > 0.2) {
      const turn = (shot.hostile ? 0.8 : weapon.turn) * dt;
      // Falling guided stores only steer sideways and down on to the mark once it is below them.
      const want = weapon.falls ? add(sub(aim, shot.pos), scale(unit(shot.pos), 0.05)) : sub(aim, shot.pos);
      shot.vel = scale(turnToward(shot.vel, want, turn), length(shot.vel));
    }
    const before = shot.pos;
    const next = advance(weapon, shot.pos, shot.vel, shot.age, dt);
    shot.pos = next.pos;
    shot.vel = next.vel;
    const burst = (size: number) => { blasts.push({ pos: shot.pos, size }); spent.add(shot); };

    if (shot.hostile) {
      if (own.flying && segmentDistance(own.pos, before, shot.pos) < (shot.weapon === 'gun' ? 0.015 : 0.035)) { damageOwn(combat, shot.damage); burst(0.02); }
      else if (typeof shot.target === 'number' && aim && segmentDistance(aim, before, shot.pos) < 0.03) burst(0.02);
      else if (shot.age > weapon.life || world.height(shot.pos) <= 0) spent.add(shot);
      continue;
    }
    const direct = combat.targets.find((t) => segmentDistance(t.pos, before, shot.pos) < t.radius + (shot.weapon === 'gun' ? weapon.blast : weapon.blast * 0.5));
    const landed = world.height(shot.pos) <= 0;
    if (direct || landed || shot.age > weapon.life) {
      if (shot.weapon === 'gun') {
        if (direct) { burst(hurt(combat, direct, shot.damage) ? 0.05 : 0.008); }
        else spent.add(shot);
        continue;
      }
      if (!direct && !landed) { burst(0.03); continue; }
      for (const target of [...combat.targets]) {
        if (target === direct || distance(target.pos, shot.pos) < weapon.blast + target.radius) hurt(combat, target, shot.damage);
      }
      burst(weapon.falls ? weapon.blast * 0.9 : 0.05);
    }
  }
  combat.shots = combat.shots.filter((shot) => !spent.has(shot));

  for (const gate of combat.gates) {
    if (!gate.passed && distance(gate.pos, own.pos) < 0.4) { gate.passed = true; combat.score += 100; say(combat, 'ゲート通過 +100', 1.5); }
  }
  judge(combat);
  return blasts;
}

function judge(combat: Combat) {
  if (combat.result || combat.mode === 'free') return;
  const left = (kind: TargetKind) => combat.targets.filter((t) => t.kind === kind).length;
  const done = combat.mode === 'canyon' ? left('bunker') === 0 : combat.targets.length === 0;
  if (done) {
    const limit = TIME_LIMIT[combat.mode] ?? 180;
    combat.score += Math.max(0, Math.round(limit - combat.time)) * 5;
    combat.result = 'success';
    say(combat, '成功！ スコア ' + combat.score, 999);
  } else if (TIME_LIMIT[combat.mode] && combat.time > TIME_LIMIT[combat.mode]!) {
    combat.result = 'failed';
    say(combat, '時間切れ。やり直せます', 999);
  }
}

/** Full ammunition, flares and airframe again, as after stopping on the strip. */
export function rearm(combat: Combat) {
  combat.ammo = { ...combat.capacity };
  combat.flares = TRAITS[combat.fighter].flares;
  if (combat.result !== 'down') combat.hp = 100;
}

/** The refuelling aircraft flies level and straight; sit just behind it to take on fuel. */
export type Tanker = { pos: Vec3; dir: Vec3 };
export const TANKER_SPEED = 0.3;
export const TANKER_REACH_KM = 0.25;
export const REFUEL_PER_SECOND = 60;
export function callTanker(own: Ownship): Tanker {
  const up = unit(own.pos);
  const dir = unit(sub(own.forward, scale(up, dot(own.forward, up))));
  return { pos: add(own.pos, add(scale(dir, 0.5), scale(up, 0.04))), dir };
}
export function stepTanker(tanker: Tanker, dt: number): Tanker {
  const radius = length(tanker.pos);
  const pos = scale(unit(add(tanker.pos, scale(tanker.dir, TANKER_SPEED * dt))), radius);
  const up = unit(pos);
  return { pos, dir: unit(sub(tanker.dir, scale(up, dot(tanker.dir, up)))) };
}
export const isRefuelling = (tanker: Tanker, own: Ownship) => distance(tanker.pos, own.pos) <= TANKER_REACH_KM;
