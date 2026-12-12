// Every number that decides how the fighters' equipment behaves. /game/parts edits a copy of this,
// exports it as a file, and the values that work are brought back into the defaults here.
// Distances are km, speeds km/s, times seconds, angles degrees, all tuned for play.
import type { FighterId } from './fighters.ts';

export type WeaponId = 'gun' | 'aam' | 'viper' | 'swarm' | 'lraam' | 'hawk' | 'phoenix' | 'agm' | 'diver' | 'skimmer' | 'bloom' | 'rocket' | 'bomb' | 'lgb' | 'enemy';

export type Weapon = {
  muzzle: number; boost: number; burn: number; maxSpeed: number; drag: number; minSpeed: number;
  life: number; interval: number; damage: number; blast: number; proximity: number;
  turnDeg: number; nav: number; seekerFovDeg: number; armTime: number;
  lockRange: number; lockTime: number; lockConeDeg: number; trackConeDeg: number; activeRange: number;
  /** Behaviour choices; the numbers index the lists in FIELDS. */
  guidance: number; path: number; loftHeight: number; terminalRange: number; reacquire: number; fuze: number;
  dropTime: number; sustain: number; sustainTime: number; salvo: number; spreadDeg: number; cluster: number; weaveDeg: number; flareResist: number;
};

/** Fixed facts about each weapon; these are not tuned. */
export const WEAPON_KINDS: Record<WeaponId, { name: string; falls: boolean; seeks: 'air' | 'ground' | null; radar: boolean }> = {
  gun: { name: '機関砲', falls: false, seeks: null, radar: false },
  aam: { name: '短距離ミサイル', falls: false, seeks: 'air', radar: false },
  viper: { name: 'ヴァイパー（格闘戦ミサイル）', falls: false, seeks: 'air', radar: false },
  swarm: { name: 'スウォーム（4連射ミサイル）', falls: false, seeks: 'air', radar: false },
  lraam: { name: '長距離ミサイル', falls: false, seeks: 'air', radar: true },
  hawk: { name: 'ホークアイ（山なり長距離）', falls: false, seeks: 'air', radar: true },
  phoenix: { name: 'フェニックス（4目標同時）', falls: false, seeks: 'air', radar: true },
  agm: { name: '対地ミサイル', falls: false, seeks: 'ground', radar: false },
  diver: { name: 'ダイバー（真上から急降下）', falls: false, seeks: 'ground', radar: false },
  skimmer: { name: 'スキマー（地面すれすれ）', falls: false, seeks: 'ground', radar: false },
  bloom: { name: 'ブルーム（子弾を散らす）', falls: false, seeks: 'ground', radar: false },
  rocket: { name: 'ロケット弾', falls: true, seeks: null, radar: false },
  bomb: { name: '爆弾', falls: true, seeks: null, radar: false },
  lgb: { name: '誘導爆弾', falls: true, seeks: 'ground', radar: false },
  enemy: { name: '敵ミサイル', falls: false, seeks: null, radar: false },
};

const weapon = (values: Partial<Weapon>): Weapon => ({
  muzzle: 0, boost: 0, burn: 0, maxSpeed: 3, drag: 0, minSpeed: 0, life: 10, interval: 1, damage: 0, blast: 0, proximity: 0,
  turnDeg: 0, nav: 0, seekerFovDeg: 0, armTime: 0, lockRange: 0, lockTime: 0, lockConeDeg: 0, trackConeDeg: 0, activeRange: 0,
  guidance: 2, path: 0, loftHeight: 1.5, terminalRange: 2, reacquire: 0, fuze: 0,
  dropTime: 0, sustain: 0, sustainTime: 0, salvo: 1, spreadDeg: 0, cluster: 0, weaveDeg: 0, flareResist: 0.6,
  ...values,
});

export type Aircraft = {
  gunRounds: number; gunDamage: number; gunInterval: number;
  armor: number; signature: number; flares: number; radarKm: number;
};
const plane = (values: Partial<Aircraft>): Aircraft => ({ gunRounds: 500, gunDamage: 6, gunInterval: 0.07, armor: 1, signature: 1, flares: 8, radarKm: 24, ...values });

export const DEFAULT_PARAMS = {
  weapons: {
    gun: weapon({ muzzle: 1.2, life: 1.8, blast: 0.006 }),
    aam: weapon({ muzzle: 0.08, boost: 0.5, burn: 4, maxSpeed: 1.4, drag: 0.06, minSpeed: 0.35, life: 12, interval: 0.6, damage: 100, blast: 0.04, proximity: 0.025, turnDeg: 130, nav: 4, seekerFovDeg: 120, armTime: 0.25, lockRange: 7, lockTime: 0.8, lockConeDeg: 30, trackConeDeg: 50 }),
    lraam: weapon({ muzzle: 0.08, boost: 0.3, burn: 8, maxSpeed: 1.6, drag: 0.03, minSpeed: 0.35, life: 30, interval: 1, damage: 100, blast: 0.05, proximity: 0.03, turnDeg: 60, nav: 4, seekerFovDeg: 100, armTime: 0.4, lockRange: 22, lockTime: 1.6, lockConeDeg: 25, trackConeDeg: 45, activeRange: 6 }),
    phoenix: weapon({ muzzle: 0.08, boost: 0.35, burn: 9, maxSpeed: 1.8, drag: 0.02, minSpeed: 0.35, life: 36, interval: 3, damage: 120, blast: 0.08, proximity: 0.05, turnDeg: 65, nav: 4, seekerFovDeg: 100, armTime: 0.5, lockRange: 34, lockTime: 2, lockConeDeg: 35, trackConeDeg: 55, activeRange: 8 }),
    agm: weapon({ muzzle: 0.06, boost: 0.25, burn: 6, maxSpeed: 1, drag: 0.04, minSpeed: 0.25, life: 22, interval: 1, damage: 200, blast: 0.09, proximity: 0.02, turnDeg: 75, nav: 3, seekerFovDeg: 100, armTime: 0.4, lockRange: 10, lockTime: 1.2, lockConeDeg: 35, trackConeDeg: 55 }),
    viper: weapon({ muzzle: 0.08, boost: 0.7, burn: 3, maxSpeed: 1.3, drag: 0.08, minSpeed: 0.3, life: 8, interval: 0.5, damage: 80, blast: 0.035, proximity: 0.02, turnDeg: 230, nav: 5, seekerFovDeg: 170, armTime: 0.15, lockRange: 4.5, lockTime: 0.4, lockConeDeg: 55, trackConeDeg: 80, reacquire: 1, flareResist: 0.35 }),
    swarm: weapon({ muzzle: 0.08, boost: 0.6, burn: 3, maxSpeed: 1.2, drag: 0.06, minSpeed: 0.3, life: 9, interval: 1.5, damage: 38, blast: 0.03, proximity: 0.02, turnDeg: 110, nav: 4, seekerFovDeg: 120, armTime: 0.25, lockRange: 8, lockTime: 1, lockConeDeg: 30, trackConeDeg: 50, salvo: 4, spreadDeg: 24, weaveDeg: 35 }),
    hawk: weapon({ muzzle: 0.08, boost: 0.3, burn: 9, maxSpeed: 1.7, drag: 0.025, minSpeed: 0.35, life: 34, interval: 1.2, damage: 115, blast: 0.05, proximity: 0.03, turnDeg: 55, nav: 4, seekerFovDeg: 100, armTime: 0.5, lockRange: 26, lockTime: 1.8, lockConeDeg: 25, trackConeDeg: 45, activeRange: 7, guidance: 3, path: 1, loftHeight: 2.5, terminalRange: 3, flareResist: 0.7 }),
    diver: weapon({ muzzle: 0.06, boost: 0.25, burn: 7, maxSpeed: 1.05, drag: 0.04, minSpeed: 0.25, life: 24, interval: 1.2, damage: 280, blast: 0.1, proximity: 0.02, turnDeg: 80, nav: 3, seekerFovDeg: 100, armTime: 0.4, lockRange: 12, lockTime: 1.4, lockConeDeg: 35, trackConeDeg: 55, path: 2, loftHeight: 2, terminalRange: 2 }),
    skimmer: weapon({ muzzle: 0.06, boost: 0.2, burn: 10, maxSpeed: 0.95, drag: 0.03, minSpeed: 0.25, life: 30, interval: 1.5, damage: 340, blast: 0.12, proximity: 0.015, turnDeg: 55, nav: 3, seekerFovDeg: 90, armTime: 0.5, lockRange: 16, lockTime: 1.6, lockConeDeg: 30, trackConeDeg: 50, path: 3, terminalRange: 2.5 }),
    bloom: weapon({ muzzle: 0.06, boost: 0.25, burn: 6, maxSpeed: 1, drag: 0.04, minSpeed: 0.25, life: 22, interval: 1.3, damage: 150, blast: 0.06, proximity: 0.02, turnDeg: 70, nav: 3, seekerFovDeg: 100, armTime: 0.4, lockRange: 9, lockTime: 1.2, lockConeDeg: 35, trackConeDeg: 55, cluster: 10 }),
    rocket: weapon({ muzzle: 0.7, boost: 0.3, burn: 1, life: 6, interval: 0.15, damage: 55, blast: 0.07, salvo: 2, spreadDeg: 4 }),
    bomb: weapon({ life: 40, interval: 0.35, damage: 220, blast: 0.16 }),
    lgb: weapon({ life: 40, interval: 1, damage: 260, blast: 0.12, turnDeg: 30, lockRange: 9, lockTime: 1.2, lockConeDeg: 35, trackConeDeg: 70 }),
    enemy: weapon({ boost: 0.15, burn: 6, maxSpeed: 0.9, drag: 0.05, minSpeed: 0.28, life: 14, damage: 28, proximity: 0.035, turnDeg: 45, nav: 3, seekerFovDeg: 120, armTime: 0.4 }),
  } as Record<WeaponId, Weapon>,
  aircraft: {
    zephyros: plane({ signature: 0.8 }),
    kazekiri: plane({ flares: 14 }),
    boreas: plane({ armor: 0.8, signature: 1.1, radarKm: 34 }),
    aardvark: plane({ gunRounds: 350, armor: 0.9 }),
    falcon: plane({ signature: 0.85 }),
    thunderbolt: plane({ gunRounds: 800, gunDamage: 18, gunInterval: 0.05, armor: 0.45, signature: 1.1, flares: 12, radarKm: 14 }),
    nighthawk: plane({ gunRounds: 0, armor: 1.1, signature: 0.35, flares: 6, radarKm: 14 }),
    tomcat: plane({ armor: 0.9, signature: 1.1, radarKm: 40 }),
  } as Record<FighterId, Aircraft>,
  /** Rounds carried on one hardpoint. */
  stations: { aam: 2, viper: 2, swarm: 2, lraam: 1, hawk: 1, phoenix: 2, agm: 2, diver: 2, skimmer: 1, bloom: 2, rocket: 20, bomb: 3, lgb: 1 },
  systems: {
    gravity: 0.025, gunSpread: 0.006, lockHold: 0.7,
    flareChance: 0.55, ecmChance: 0.8, flareRange: 2, flareLife: 4,
    fuelSeconds: 600, tankSeconds: 240, refuelPerSecond: 60, tankerSpeed: 0.3, tankerReach: 0.25,
    chuteAirDecel: 0.035, chuteGroundDecel: 0.15,
    podRange: 1.8, podCone: 1.6, podLockSpeed: 1.8, gunpodRounds: 200, resupply: 8,
  },
  drone: {
    speed: 0.26, turnDeg: 40, evadeTurnDeg: 52, detectRange: 6, missileCooldown: 11, missileRange: 4.5,
    gunRange: 1.1, gunDamage: 3, hp: 24,
  },
};

export type Params = typeof DEFAULT_PARAMS;
export type Section = keyof Params;

export const cloneParams = (params: Params = DEFAULT_PARAMS): Params => JSON.parse(JSON.stringify(params));

type Field = { label: string; min: number; max: number; step: number; options?: string[]; help?: string };
const f = (label: string, min: number, max: number, step: number, help?: string): Field => ({ label, min, max, step, help });
const choice = (label: string, options: string[], help?: string): Field => ({ label, min: 0, max: options.length - 1, step: 1, options, help });

export const FIELDS: Record<string, Field> = {
  guidance: choice('誘導方式', ['追尾（今いる位置を追う）', '見越し（未来位置へ先回り）', '比例航法', '拡張比例航法（相手の回避も読む）']),
  path: choice('飛び方', ['まっすぐ', '打ち上げ（山なりに飛ぶ）', '上から襲う（トップアタック）', '地面すれすれを飛ぶ'], '最後は「終末誘導に移る距離」から誘導方式どおりに飛びます'),
  loftHeight: f('山なり・上昇の高さ km', 0.2, 8, 0.1, '打ち上げ・トップアタックのときだけ使います'),
  terminalRange: f('終末誘導に移る距離 km', 0.3, 8, 0.1),
  reacquire: choice('見失ったとき', ['そのまま直進', '探し直して追う']),
  fuze: choice('信管', ['近接信管（近くで爆発）', '直撃のみ']),
  dropTime: f('投下してから点火まで s', 0, 3, 0.05, '0ならレールから直接発射'),
  sustain: f('第2段の加速 km/s²', 0, 1, 0.01), sustainTime: f('第2段の燃焼時間 s', 0, 30, 0.5),
  salvo: f('1回で撃つ本数', 1, 8, 1), spreadDeg: f('発射の広がり °', 0, 60, 1),
  cluster: f('子弾の数（0=分裂しない）', 0, 24, 1, '目標の手前や地面の上で分かれます'),
  weaveDeg: f('蛇行の強さ °/s', 0, 120, 5), flareResist: f('敵フレアに騙されない率', 0, 1, 0.05, '赤外線誘導だけが影響を受けます'),
  muzzle: f('発射初速 km/s', 0, 3, 0.01), boost: f('加速 km/s²', 0, 2, 0.01), burn: f('燃焼時間 s', 0, 20, 0.1),
  maxSpeed: f('最高速度 km/s', 0.2, 5, 0.05), drag: f('燃焼後の減速', 0, 0.5, 0.005), minSpeed: f('失速して自爆する速度', 0, 1, 0.01),
  life: f('寿命 s', 0.5, 60, 0.5), interval: f('発射間隔 s', 0.02, 5, 0.01), damage: f('威力', 0, 500, 1),
  blast: f('爆発半径 km', 0, 0.5, 0.002), proximity: f('近接信管 km', 0, 0.2, 0.001),
  turnDeg: f('最大旋回 °/s', 0, 360, 1), nav: f('比例航法の定数', 0, 8, 0.1), seekerFovDeg: f('シーカー視野 °', 10, 360, 5), armTime: f('誘導開始まで s', 0, 3, 0.05),
  lockRange: f('ロック距離 km', 0, 60, 0.5), lockTime: f('ロックにかかる時間 s', 0, 6, 0.1),
  lockConeDeg: f('捕捉できる角度（半角）°', 1, 90, 1), trackConeDeg: f('維持できる角度（半角）°', 1, 120, 1), activeRange: f('自律誘導に切替 km（0=撃ちっ放し）', 0, 30, 0.5),

  gunRounds: f('機関砲の弾数', 0, 3000, 10), gunDamage: f('機関砲の威力', 0, 100, 1), gunInterval: f('機関砲の間隔 s', 0.01, 0.5, 0.005),
  armor: f('被ダメージ倍率', 0.1, 2, 0.05), signature: f('敵に見つかる距離の倍率', 0.1, 2, 0.05), flares: f('フレア数', 0, 60, 1), radarKm: f('レーダー距離 km', 5, 60, 1),

  aam: f('短距離ミサイル', 0, 8, 1), viper: f('ヴァイパー', 0, 8, 1), swarm: f('スウォーム', 0, 8, 1), hawk: f('ホークアイ', 0, 6, 1), diver: f('ダイバー', 0, 8, 1), skimmer: f('スキマー', 0, 6, 1), bloom: f('ブルーム', 0, 8, 1), lraam: f('長距離ミサイル', 0, 6, 1), phoenix: f('フェニックス', 0, 6, 1), agm: f('対地ミサイル', 0, 8, 1),
  rocket: f('ロケット弾', 0, 40, 1), bomb: f('爆弾', 0, 12, 1), lgb: f('誘導爆弾', 0, 6, 1),

  gravity: f('重力 km/s²', 0.005, 0.1, 0.001), gunSpread: f('機関砲のばらつき', 0, 0.05, 0.001), lockHold: f('ロックを失うまで s', 0, 3, 0.1),
  flareChance: f('フレア成功率（ミサイルに対して真横を向いたとき。正面・真後ろでは下がる）', 0, 1, 0.01), ecmChance: f('ECM装備時の成功率', 0, 1, 0.01), flareRange: f('フレアが効く距離 km', 0.5, 8, 0.1), flareLife: f('フレアの燃焼 s', 1, 10, 0.5),
  fuelSeconds: f('機内燃料', 100, 2000, 10), tankSeconds: f('増槽1つの燃料', 0, 1000, 10), refuelPerSecond: f('給油の速さ', 5, 300, 5), tankerSpeed: f('給油機の速度 km/s', 0.1, 0.8, 0.01), tankerReach: f('給油できる距離 km', 0.05, 1, 0.01),
  chuteAirDecel: f('シュート減速（空中）', 0, 0.3, 0.005), chuteGroundDecel: f('シュート減速（地上）', 0, 0.5, 0.005),
  podRange: f('照準ポッドの距離倍率', 1, 3, 0.1), podCone: f('照準ポッドの角度倍率', 1, 3, 0.1), podLockSpeed: f('照準ポッドのロック速度倍率', 1, 4, 0.1), gunpodRounds: f('ガンポッド1つの弾数', 0, 1000, 10), resupply: f('空中での弾薬補充 s', 1, 60, 1),

  speed: f('速度 km/s', 0.05, 1, 0.01), evadeTurnDeg: f('回避中の旋回 °/s', 5, 180, 1), detectRange: f('こちらに気づく距離 km', 1, 30, 0.5), missileCooldown: f('ミサイル間隔 s', 2, 60, 1), missileRange: f('ミサイル射程 km', 1, 15, 0.5), gunRange: f('機銃射程 km', 0.2, 4, 0.1), hp: f('耐久', 1, 300, 1),
};

const FLIGHT: Array<keyof Weapon> = ['guidance', 'path', 'loftHeight', 'terminalRange', 'reacquire', 'weaveDeg', 'fuze', 'dropTime'];
const HOMING: Array<keyof Weapon> = [...FLIGHT, 'salvo', 'spreadDeg', 'cluster', 'flareResist', 'muzzle', 'boost', 'burn', 'sustain', 'sustainTime', 'maxSpeed', 'drag', 'minSpeed', 'life', 'interval', 'damage', 'blast', 'proximity', 'turnDeg', 'nav', 'seekerFovDeg', 'armTime', 'lockRange', 'lockTime', 'lockConeDeg', 'trackConeDeg'];
/** Which numbers matter for each weapon. */
export const WEAPON_FIELDS: Record<WeaponId, Array<keyof Weapon>> = {
  gun: ['muzzle', 'life', 'blast'],
  aam: HOMING,
  viper: HOMING,
  swarm: HOMING,
  hawk: [...HOMING, 'activeRange'],
  diver: HOMING,
  skimmer: HOMING,
  bloom: HOMING,
  lraam: [...HOMING, 'activeRange'],
  phoenix: [...HOMING, 'activeRange'],
  agm: HOMING,
  rocket: ['salvo', 'spreadDeg', 'cluster', 'muzzle', 'boost', 'burn', 'life', 'interval', 'damage', 'blast'],
  bomb: ['salvo', 'spreadDeg', 'cluster', 'life', 'interval', 'damage', 'blast'],
  lgb: ['cluster', 'life', 'interval', 'damage', 'blast', 'turnDeg', 'lockRange', 'lockTime', 'lockConeDeg', 'trackConeDeg'],
  enemy: [...FLIGHT, 'boost', 'burn', 'sustain', 'sustainTime', 'maxSpeed', 'drag', 'minSpeed', 'life', 'damage', 'proximity', 'turnDeg', 'nav', 'seekerFovDeg', 'armTime'],
};

export const PARAMS_FORMAT = 'campussync-fighter-params';

/** Takes only known, finite numbers from a file or storage, clamped to the editable range. */
export function parseParams(value: unknown): Params {
  const result = cloneParams();
  const root = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const merge = (target: Record<string, unknown>, source: unknown) => {
    if (!source || typeof source !== 'object') return;
    for (const [key, current] of Object.entries(target)) {
      const next = (source as Record<string, unknown>)[key];
      if (typeof current === 'number') {
        const field = FIELDS[key];
        if (typeof next === 'number' && Number.isFinite(next) && next !== current) target[key] = field ? Math.max(field.min, Math.min(field.max, next)) : next;
      } else merge(current as Record<string, unknown>, next);
    }
  };
  merge(result as unknown as Record<string, unknown>, root.params ?? root);
  return result;
}

/** The values that differ from the defaults, as "section.name": [default, new]. */
export function changedParams(params: Params): Record<string, [number, number]> {
  const changes: Record<string, [number, number]> = {};
  const walk = (a: unknown, b: unknown, path: string) => {
    if (typeof a === 'number') { if (a !== b) changes[path] = [a, b as number]; return; }
    for (const [key, value] of Object.entries(a as Record<string, unknown>)) walk(value, (b as Record<string, unknown>)[key], path ? path + '.' + key : key);
  };
  walk(DEFAULT_PARAMS, params, '');
  return changes;
}

/** Only the edited values, nested like Params, so that later changes to the defaults still arrive. */
export function paramsPatch(params: Params): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [path, [, value]] of Object.entries(changedParams(params))) {
    const names = path.split('.');
    let node = patch;
    for (const name of names.slice(0, -1)) node = (node[name] ??= {}) as Record<string, unknown>;
    node[names[names.length - 1]] = value;
  }
  return patch;
}

/** The file sent back to be built into the game. `context` carries the notes and test results. */
export const exportParams = (params: Params, now: Date, context: Record<string, unknown> = {}) =>
  JSON.stringify({ format: PARAMS_FORMAT, version: 2, exportedAt: now.toISOString(), ...context, changed: changedParams(params), patch: paramsPatch(params), params }, null, 2);

/** Reads an exported file; null if it is something else. */
export function importParams(value: unknown): Params | null {
  const file = value as { format?: unknown; patch?: unknown; params?: unknown } | null;
  if (!file || file.format !== PARAMS_FORMAT) return null;
  return parseParams(file.patch ?? file.params);
}
