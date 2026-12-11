// Weapons, targets, drones, countermeasures and fuel for the fighters. Pure simulation in game units
// (world km, km/s, seconds) so it can be tested without a browser; combat-view.ts only draws it.
// Ranges and speeds are tuned for play, not real figures.
import type { Loadout } from './ship-loadout.ts';
import type { FighterId } from './fighters.ts';
import { DEFAULT_PARAMS, WEAPON_KINDS, type Params, type Weapon, type WeaponId } from './fighter-params.ts';
export type { WeaponId } from './fighter-params.ts';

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

const DEG = Math.PI / 180;
const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

export const WEAPON_IDS = Object.keys(WEAPON_KINDS).filter((id) => id !== 'enemy') as WeaponId[];
/** A weapon's fixed facts together with its tuned numbers. */
export const weaponOf = (params: Params, id: WeaponId) => ({ ...WEAPON_KINDS[id], ...params.weapons[id] });

const NOTES: Record<FighterId, string> = {
  zephyros: '万能型。被探知がやや低い', kazekiri: 'フレア・チャフが多い', boreas: '長距離レーダーと装甲', aardvark: '対地攻撃向き。爆弾を多く積める',
  falcon: '照準ポッドで対地ロックが遠くまで届く', thunderbolt: '30mm砲と厚い装甲', nighthawk: 'ステルス。機関砲はない', tomcat: 'フェニックスと最長のレーダー',
};
export const aircraftNote = (id: FighterId) => NOTES[id];
export const gunName = (id: FighterId) => id === 'thunderbolt' ? '30mmガトリング砲' : '20mm機関砲';

export function stores(fighter: FighterId, loadout: Loadout, params: Params = DEFAULT_PARAMS): Partial<Record<WeaponId, number>> {
  const result: Partial<Record<WeaponId, number>> = {};
  const rounds = params.aircraft[fighter].gunRounds;
  if (rounds > 0) result.gun = rounds;
  const count: Record<string, number> = { tip: 2, mid: 2, inner: 2, belly: 1 };
  const kind: Record<string, keyof Params['stations']> = { missile: 'aam', longmissile: 'lraam', phoenix: 'phoenix', agm: 'agm', rocket: 'rocket', bomb: 'bomb', lgb: 'lgb' };
  for (const [station, item] of Object.entries(loadout)) {
    const id = kind[item];
    if (id) result[id] = (result[id] ?? 0) + params.stations[id] * count[station] * (fighter === 'aardvark' && id === 'bomb' ? 2 : 1);
    if (item === 'gunpod' && result.gun !== undefined) result.gun += params.systems.gunpodRounds * count[station];
  }
  return result;
}

export const fuelCapacity = (loadout: Loadout, params: Params = DEFAULT_PARAMS) =>
  params.systems.fuelSeconds + Object.values(loadout).filter((item) => item === 'tank').length * params.systems.tankSeconds;
/** Fuel used per second: idle, military power, afterburner. */
export const fuelBurn = (throttle: number, afterburner: boolean) => afterburner ? 3 : throttle > 0 ? 1 : 0.5;

export type TargetKind = 'balloon' | 'truck' | 'tank' | 'bunker' | 'drone';
export type Target = {
  id: number; kind: TargetKind; air: boolean; pos: Vec3; vel: Vec3; hp: number; radius: number;
  home: Vec3; cooldown: number; gunCooldown: number; seed: number;
  /** Set on test targets: they fly a fixed turn (rad/s) in place of the drone's own tactics. */
  turn?: number;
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
  /** Where the target was last known, for a missile that has lost it from the launcher's radar. */
  last?: Vec3;
};
export type Decoy = { id: number; pos: Vec3; vel: Vec3; age: number };
export type Gate = { pos: Vec3; passed: boolean };
export type Mode = 'free' | 'range' | 'drone' | 'ground' | 'canyon';
export const MODE_NAMES: Record<Mode, string> = { free: '自由飛行', range: '射撃訓練場', drone: '無人機との空中戦', ground: '任務：対地攻撃', canyon: '任務：渓谷突入' };
export const TIME_LIMIT: Partial<Record<Mode, number>> = { ground: 240, canyon: 180 };

export type Combat = {
  fighter: FighterId; mode: Mode; params: Params;
  /** Seconds the locked target has been out of view. */
  lostFor: number;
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

export function createCombat(fighter: FighterId, loadout: Loadout, mode: Mode = 'free', params: Params = DEFAULT_PARAMS): Combat {
  const capacity = stores(fighter, loadout, params);
  const selected = WEAPON_IDS.find((id) => id !== 'gun' && capacity[id]) ?? null;
  return {
    fighter, mode, params, lostFor: 0, capacity, ammo: { ...capacity }, reload: {}, selected, cooldown: 0, gunCooldown: 0,
    targets: [], shots: [], decoys: [], gates: [], locked: null, lockProgress: 0,
    hp: 100, flares: params.aircraft[fighter].flares, ecm: Object.values(loadout).includes('ecm'), pod: Object.values(loadout).includes('pod'),
    score: 0, time: 0, result: null, message: '', messageUntil: 0, nextId: 1, clock: 0,
  };
}

export function addTarget(combat: Combat, kind: TargetKind, pos: Vec3, vel: Vec3 = { x: 0, y: 0, z: 0 }): Target {
  const id = combat.nextId++;
  const target: Target = { id, kind, air: kind === 'balloon' || kind === 'drone', pos, vel, hp: kind === 'drone' ? combat.params.drone.hp : TARGET_SPECS[kind].hp, radius: TARGET_SPECS[kind].radius, home: pos, cooldown: 6 + (id % 5), gunCooldown: 0, seed: id * 1.7 };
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

const podBoost = (combat: Combat, id: WeaponId) => combat.pod && WEAPON_KINDS[id].seeks === 'ground';
export const lockRangeOf = (combat: Combat, id: WeaponId) =>
  combat.params.weapons[id].lockRange * (podBoost(combat, id) ? combat.params.systems.podRange : 1);

/** Whether terrain or buildings stand between the aircraft and the target. */
export function inSight(from: Vec3, to: Vec3, height?: World['height']) {
  if (!height) return true;
  for (let t = 0.1; t < 0.86; t += 0.15) if (height(add(from, scale(sub(to, from), t))) < -0.005) return false;
  return true;
}

/** Whether the selected seeker can see a target within the given half angle. */
function sees(combat: Combat, own: Ownship, target: Target, id: WeaponId, coneDeg: number, rangeFactor: number, height?: World['height']) {
  if ((target.air ? 'air' : 'ground') !== WEAPON_KINDS[id].seeks) return false;
  const cone = coneDeg * DEG * (podBoost(combat, id) ? combat.params.systems.podCone : 1);
  return distance(target.pos, own.pos) <= lockRangeOf(combat, id) * rangeFactor
    && angleBetween(sub(target.pos, own.pos), own.forward) <= cone && inSight(own.pos, target.pos, height);
}

/** Targets the selected seeker can pick up, best (closest to the nose) first. */
export function lockCandidates(combat: Combat, own: Ownship, height?: World['height']): Target[] {
  const id = combat.selected;
  if (!id || !WEAPON_KINDS[id].seeks) return [];
  return combat.targets
    .filter((t) => sees(combat, own, t, id, combat.params.weapons[id].lockConeDeg, 1, height))
    .sort((a, b) => angleBetween(sub(a.pos, own.pos), own.forward) - angleBetween(sub(b.pos, own.pos), own.forward));
}

const dropLock = (combat: Combat) => { combat.locked = null; combat.lockProgress = 0; combat.lostFor = 0; };

export function cycleWeapon(combat: Combat) {
  const list = WEAPON_IDS.filter((id) => id !== 'gun' && combat.capacity[id]);
  if (!list.length) return;
  combat.selected = list[(list.indexOf(combat.selected as WeaponId) + 1) % list.length];
  dropLock(combat);
}

export function cycleLock(combat: Combat, own: Ownship, height?: World['height']) {
  const list = lockCandidates(combat, own, height);
  if (!list.length) return;
  const next = list[(list.findIndex((t) => t.id === combat.locked) + 1) % list.length].id;
  dropLock(combat);
  combat.locked = next;
}

export const isLocked = (combat: Combat) => combat.locked !== null && combat.lockProgress >= 1;

/**
 * The seeker takes time to settle on a target near the nose, keeps it through a wider angle once
 * locked, and only lets go after the target has been out of view for a moment.
 */
function updateLock(combat: Combat, own: Ownship, dt: number, height: World['height']) {
  const id = combat.selected;
  if (!id || !WEAPON_KINDS[id].seeks || !own.flying) { dropLock(combat); return; }
  const weapon = combat.params.weapons[id];
  const target = combat.targets.find((t) => t.id === combat.locked);
  if (!target) {
    dropLock(combat);
    combat.locked = lockCandidates(combat, own, height)[0]?.id ?? null;
    return;
  }
  const near = sees(combat, own, target, id, weapon.lockConeDeg, 1, height);
  const held = combat.lockProgress >= 1 && sees(combat, own, target, id, weapon.trackConeDeg, 1.15, height);
  const step = dt / Math.max(weapon.lockTime, 0.02) * (podBoost(combat, id) ? combat.params.systems.podLockSpeed : 1);
  if (near || held) {
    combat.lostFor = 0;
    combat.lockProgress = Math.min(1, combat.lockProgress + step);
  } else {
    combat.lostFor += dt;
    if (combat.lockProgress < 1) combat.lockProgress = Math.max(0, combat.lockProgress - step);
    if (combat.lostFor > combat.params.systems.lockHold) dropLock(combat);
  }
}

const aimVelocity = (own: Ownship, muzzle: number): Vec3 => scale(own.forward, own.speed + muzzle);

/** One integration step: motor, top speed, drag after burn-out and gravity. */
function advance(weapon: Weapon & { falls: boolean }, gravity: number, pos: Vec3, vel: Vec3, age: number, dt: number): { pos: Vec3; vel: Vec3 } {
  let next = vel;
  if (!weapon.falls) {
    let speed = length(vel);
    if (age < weapon.burn) speed = Math.max(speed, Math.min(weapon.maxSpeed, speed + weapon.boost * dt));
    else speed *= Math.max(0, 1 - weapon.drag * dt);
    next = scale(unit(vel), speed);
  } else {
    if (age < weapon.burn) next = add(next, scale(unit(next), weapon.boost * dt));
    next = add(next, scale(unit(pos), -gravity * dt));
  }
  return { pos: add(pos, scale(next, dt)), vel: next };
}

/** Proportional navigation: turn the velocity at a rate set by how fast the line of sight swings. */
export function steer(vel: Vec3, pos: Vec3, aim: Vec3, aimVel: Vec3, nav: number, maxTurn: number, dt: number): Vec3 {
  const r = sub(aim, pos);
  const range = Math.max(length(r), 1e-6);
  const relative = sub(aimVel, vel);
  const swing = scale(cross(r, relative), 1 / (range * range));
  const speed = length(vel);
  const closing = Math.max(-dot(r, relative) / range, speed * 0.5);
  const demand = scale(cross(swing, scale(r, 1 / range)), nav * closing);
  const heading = unit(vel);
  const lateral = sub(demand, scale(heading, dot(demand, heading)));
  const rate = Math.min(length(lateral) / Math.max(speed, 1e-6), maxTurn);
  if (rate < 1e-9) return vel;
  return scale(add(scale(heading, Math.cos(rate * dt)), scale(unit(lateral), Math.sin(rate * dt))), speed);
}

/** Where an unguided store released now would hit the ground, or null if it never does. */
export function predictImpact(own: Ownship, id: WeaponId, height: World['height'], params: Params = DEFAULT_PARAMS): Vec3 | null {
  const spec = weaponOf(params, id);
  let pos = own.pos;
  let vel = aimVelocity(own, spec.muzzle);
  for (let age = 0; age < spec.life; age += 0.1) {
    const next = advance(spec, params.systems.gravity, pos, vel, age, 0.1);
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
  combat.shots.push({ id: combat.nextId++, weapon, hostile: false, pos: add(own.pos, offset), vel: add(aimVelocity(own, combat.params.weapons[weapon].muzzle), spread), age: 0, target, damage });
}

export type Triggers = { gun: boolean; fire: boolean };

/** Fires what the triggers ask for; `fire` acts on the press for guided stores and repeats for rockets and bombs. */
export function shoot(combat: Combat, own: Ownship, triggers: Triggers, pressedFire: boolean, random: () => number) {
  if (!own.flying || combat.result === 'down') return;
  const plane = combat.params.aircraft[combat.fighter];
  const hasGun = plane.gunRounds > 0;
  if (triggers.gun && hasGun && combat.gunCooldown <= 0 && (combat.ammo.gun ?? 0) > 0) {
    const jitter = () => (random() - 0.5) * combat.params.systems.gunSpread;
    spawnShot(combat, 'gun', own, null, 0, plane.gunDamage, { x: jitter(), y: jitter(), z: jitter() });
    combat.ammo.gun = combat.ammo.gun! - 1;
    combat.gunCooldown = plane.gunInterval;
  } else if (triggers.gun && !hasGun && combat.clock > combat.messageUntil) say(combat, 'この機体に機関砲はありません');
  const id = combat.selected;
  if (!id || !triggers.fire || combat.cooldown > 0) return;
  const weapon = weaponOf(combat.params, id);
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
  const { ecmChance, flareChance, flareRange } = combat.params.systems;
  const chance = combat.ecm ? ecmChance : flareChance;
  for (const shot of combat.shots) {
    if (shot.hostile && shot.target === 'own' && distance(shot.pos, own.pos) < flareRange && random() < chance) shot.target = ids[Math.floor(random() * ids.length)];
  }
  return true;
}

function damageOwn(combat: Combat, amount: number) {
  if (combat.result === 'down') return;
  combat.hp = Math.max(0, combat.hp - amount * combat.params.aircraft[combat.fighter].armor);
  if (combat.hp <= 0) { combat.result = 'down'; say(combat, '撃墜されました', 999); }
  else say(combat, '被弾！', 1.5);
}

export type Blast = { pos: Vec3; size: number };

function destroy(combat: Combat, target: Target) {
  combat.targets = combat.targets.filter((t) => t !== target);
  combat.score += TARGET_SPECS[target.kind].score;
  if (combat.locked === target.id) dropLock(combat);
  say(combat, TARGET_SPECS[target.kind].name + 'を撃破', 2);
}

function hurt(combat: Combat, target: Target, damage: number) {
  target.hp -= damage;
  if (target.hp <= 0) { destroy(combat, target); return true; }
  return false;
}

export function launchEnemy(combat: Combat, pos: Vec3, direction: Vec3, speed: number) {
  combat.shots.push({ id: combat.nextId++, weapon: 'enemy', hostile: true, pos, vel: scale(unit(direction), speed + 0.08), age: 0, target: 'own', damage: combat.params.weapons.enemy.damage });
}

/** Drones circle their patch until they see the aircraft, then chase it, and break away when it gets behind them. */
function flyDrone(combat: Combat, drone: Target, own: Ownship, dt: number, world: World) {
  const up = unit(drone.pos);
  const stats = combat.params.drone;
  if (drone.turn !== undefined) {
    // A test target: fixed turn, no tactics.
    drone.vel = add(scale(drone.vel, Math.cos(drone.turn * dt)), scale(cross(up, drone.vel), Math.sin(drone.turn * dt)));
    drone.pos = scale(unit(add(drone.pos, scale(drone.vel, dt))), length(drone.pos));
    return;
  }
  const toOwn = sub(own.pos, drone.pos);
  const range = length(toOwn);
  const heading = unit(length(drone.vel) > 1e-6 ? drone.vel : cross(up, { x: 0, y: 1, z: 0 }));
  const seen = own.flying && range < stats.detectRange * combat.params.aircraft[combat.fighter].signature && combat.result !== 'down';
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
  const direction = turnToward(heading, wanted, (threatened ? stats.evadeTurnDeg : stats.turnDeg) * DEG * dt);
  drone.vel = scale(direction, stats.speed);
  drone.pos = add(drone.pos, scale(drone.vel, dt));
  drone.cooldown = Math.max(0, drone.cooldown - dt);
  drone.gunCooldown = Math.max(0, drone.gunCooldown - dt);
  if (!seen) return;
  const off = angleBetween(direction, toOwn);
  if (drone.cooldown <= 0 && range > 0.6 && range < stats.missileRange && off < 0.45) {
    drone.cooldown = stats.missileCooldown;
    launchEnemy(combat, drone.pos, direction, stats.speed);
  }
  if (drone.gunCooldown <= 0 && range < stats.gunRange && off < 0.12) {
    drone.gunCooldown = 0.35;
    combat.shots.push({ id: combat.nextId++, weapon: 'gun', hostile: true, pos: drone.pos, vel: scale(turnToward(direction, toOwn, 0.1), stats.speed + 1), age: 0, target: null, damage: stats.gunDamage });
  }
}

/** Advances shots, decoys and drones; returns the explosions to draw. */
export function stepCombat(combat: Combat, own: Ownship, dt: number, world: World): Blast[] {
  const blasts: Blast[] = [];
  combat.clock += dt;
  const { systems } = combat.params;
  if (combat.mode !== 'free' && !combat.result && own.flying) combat.time += dt;
  combat.cooldown = Math.max(0, combat.cooldown - dt);
  combat.gunCooldown = Math.max(0, combat.gunCooldown - dt);
  // Slow resupply, so training never stalls; stopping on the strip rearms at once.
  for (const id of Object.keys(combat.capacity) as WeaponId[]) {
    if ((combat.ammo[id] ?? 0) >= combat.capacity[id]!) { combat.reload[id] = 0; continue; }
    const wait = id === 'gun' ? 0.1 : id === 'rocket' ? 0.6 : systems.resupply;
    combat.reload[id] = (combat.reload[id] ?? 0) + dt;
    if (combat.reload[id]! >= wait) { combat.reload[id] = 0; combat.ammo[id]! += 1; }
  }

  for (const decoy of combat.decoys) {
    decoy.age += dt;
    decoy.vel = add(scale(decoy.vel, Math.max(0, 1 - 0.8 * dt)), scale(unit(decoy.pos), -systems.gravity * dt));
    decoy.pos = add(decoy.pos, scale(decoy.vel, dt));
  }
  combat.decoys = combat.decoys.filter((d) => d.age < systems.flareLife);

  for (const target of combat.targets) if (target.kind === 'drone') flyDrone(combat, target, own, dt, world);

  updateLock(combat, own, dt, world.height);

  const spent = new Set<Shot>();
  for (const shot of combat.shots) {
    const weapon = weaponOf(combat.params, shot.weapon);
    shot.age += dt;
    let aim: Vec3 | null = null;
    let aimVel: Vec3 = ZERO;
    if (shot.target === 'own') { aim = own.pos; aimVel = scale(own.forward, own.speed); }
    else if (typeof shot.target === 'number') {
      const found = shot.target < 0 ? combat.decoys.find((d) => d.id === shot.target) : combat.targets.find((t) => t.id === shot.target);
      aim = found?.pos ?? null;
      aimVel = found?.vel ?? ZERO;
    }
    if (aim && weapon.falls) {
      // Falling guided stores only steer sideways and down on to the mark once it is below them.
      shot.vel = scale(turnToward(shot.vel, add(sub(aim, shot.pos), scale(unit(shot.pos), 0.05)), weapon.turnDeg * DEG * dt), length(shot.vel));
    } else if (aim && shot.age > weapon.armTime) {
      // Radar missiles fly to where the launcher last saw the target until their own radar is close enough.
      const supported = !weapon.radar || shot.hostile || distance(aim, shot.pos) <= weapon.activeRange
        || weapon.activeRange <= 0 || (combat.locked === shot.target && isLocked(combat)) || shot.weapon === 'phoenix';
      if (supported) shot.last = aim;
      const mark = supported ? aim : shot.last ?? aim;
      if (angleBetween(shot.vel, sub(mark, shot.pos)) > weapon.seekerFovDeg / 2 * DEG) {
        // Out of the seeker's view: the missile flies on blind.
        shot.target = null;
        if (!shot.hostile && combat.clock > combat.messageUntil) say(combat, weapon.name + 'が目標を見失った', 1.5);
      } else {
        shot.vel = steer(shot.vel, shot.pos, mark, supported ? aimVel : ZERO, weapon.nav, weapon.turnDeg * DEG, dt);
      }
    }
    const before = shot.pos;
    const next = advance(weapon, systems.gravity, shot.pos, shot.vel, shot.age, dt);
    shot.pos = next.pos;
    shot.vel = next.vel;
    const burst = (size: number) => { blasts.push({ pos: shot.pos, size }); spent.add(shot); };
    const stalled = !weapon.falls && shot.age > weapon.burn && length(shot.vel) < weapon.minSpeed;

    if (shot.hostile) {
      if (own.flying && segmentDistance(own.pos, before, shot.pos) < (shot.weapon === 'gun' ? 0.015 : weapon.proximity)) { damageOwn(combat, shot.damage); burst(0.02); }
      else if (typeof shot.target === 'number' && aim && segmentDistance(aim, before, shot.pos) < 0.03) burst(0.02);
      else if (shot.age > weapon.life || stalled || world.height(shot.pos) <= 0) spent.add(shot);
      continue;
    }
    const fuse = shot.weapon === 'gun' ? weapon.blast : weapon.falls ? weapon.blast * 0.5 : weapon.proximity;
    const direct = combat.targets.find((t) => segmentDistance(t.pos, before, shot.pos) < t.radius + fuse);
    const landed = world.height(shot.pos) <= 0;
    if (direct || landed || stalled || shot.age > weapon.life) {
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
  combat.flares = combat.params.aircraft[combat.fighter].flares;
  if (combat.result !== 'down') combat.hp = 100;
}

/** The refuelling aircraft flies level and straight; sit just behind it to take on fuel. */
export type Tanker = { pos: Vec3; dir: Vec3 };
export function callTanker(own: Ownship): Tanker {
  const up = unit(own.pos);
  const dir = unit(sub(own.forward, scale(up, dot(own.forward, up))));
  return { pos: add(own.pos, add(scale(dir, 0.5), scale(up, 0.04))), dir };
}
export function stepTanker(tanker: Tanker, dt: number, speed: number = DEFAULT_PARAMS.systems.tankerSpeed): Tanker {
  const radius = length(tanker.pos);
  const pos = scale(unit(add(tanker.pos, scale(tanker.dir, speed * dt))), radius);
  const up = unit(pos);
  return { pos, dir: unit(sub(tanker.dir, scale(up, dot(tanker.dir, up)))) };
}
export const isRefuelling = (tanker: Tanker, own: Ownship, reach: number = DEFAULT_PARAMS.systems.tankerReach) => distance(tanker.pos, own.pos) <= reach;
