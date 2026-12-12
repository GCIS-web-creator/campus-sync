// Equipment hung under a fighter's wings and belly. Kept in the browser, one choice per ship and station.

export const LOADOUT_ITEMS = [
  { id: 'none', name: 'なし' },
  { id: 'missile', name: 'ミサイル' },
  { id: 'tank', name: '増槽' },
  { id: 'gunpod', name: 'ガンポッド' },
  { id: 'ecm', name: '電子戦ポッド' },
  { id: 'bomb', name: '爆弾' },
  { id: 'longmissile', name: '長距離ミサイル' },
  { id: 'agm', name: '対地ミサイル' },
  { id: 'rocket', name: 'ロケット弾' },
  { id: 'lgb', name: '誘導爆弾' },
  { id: 'phoenix', name: 'フェニックス' },
  { id: 'pod', name: '照準ポッド' },
  { id: 'viper', name: 'ヴァイパー' },
  { id: 'swarm', name: 'スウォーム' },
  { id: 'hawk', name: 'ホークアイ' },
  { id: 'diver', name: 'ダイバー' },
  { id: 'skimmer', name: 'スキマー' },
  { id: 'bloom', name: 'ブルーム' },
] as const;
export type LoadoutItemId = (typeof LOADOUT_ITEMS)[number]['id'];

export const LOADOUT_STATIONS = [
  { id: 'tip', name: '翼端', items: ['none', 'missile', 'viper', 'ecm'] },
  { id: 'mid', name: '中翼', items: ['none', 'missile', 'viper', 'swarm', 'longmissile', 'hawk', 'agm', 'diver', 'skimmer', 'bloom', 'rocket', 'bomb', 'lgb', 'phoenix', 'gunpod', 'ecm'] },
  { id: 'inner', name: '内翼', items: ['none', 'missile', 'viper', 'swarm', 'longmissile', 'hawk', 'agm', 'diver', 'skimmer', 'bloom', 'rocket', 'bomb', 'lgb', 'phoenix', 'tank', 'gunpod'] },
  { id: 'belly', name: '胴体下', items: ['none', 'missile', 'viper', 'longmissile', 'hawk', 'agm', 'diver', 'skimmer', 'bloom', 'bomb', 'lgb', 'phoenix', 'pod', 'tank', 'ecm'] },
] as const;
export type LoadoutStationId = (typeof LOADOUT_STATIONS)[number]['id'];
export type Loadout = Record<LoadoutStationId, LoadoutItemId>;

export const DEFAULT_LOADOUT: Loadout = { tip: 'missile', mid: 'missile', inner: 'tank', belly: 'none' };

/** Equipment only some aircraft carry. */
const EXCLUSIVE: Partial<Record<LoadoutItemId, readonly string[]>> = {
  phoenix: ['tomcat'],
  hawk: ['zephyros', 'boreas', 'tomcat'],
  skimmer: ['aardvark', 'falcon', 'nighthawk', 'thunderbolt'],
  pod: ['falcon'],
  lgb: ['nighthawk', 'aardvark', 'falcon'],
  rocket: ['thunderbolt', 'aardvark', 'falcon', 'kazekiri', 'boreas'],
  gunpod: ['zephyros', 'kazekiri', 'boreas', 'aardvark', 'falcon', 'thunderbolt', 'tomcat'],
};
/** What each aircraft carries until the pilot changes it. */
const OWN_DEFAULTS: Record<string, Loadout> = {
  zephyros: { tip: 'missile', mid: 'longmissile', inner: 'tank', belly: 'agm' },
  kazekiri: { tip: 'missile', mid: 'agm', inner: 'rocket', belly: 'tank' },
  boreas: { tip: 'missile', mid: 'longmissile', inner: 'bomb', belly: 'tank' },
  aardvark: { tip: 'missile', mid: 'bomb', inner: 'bomb', belly: 'lgb' },
  falcon: { tip: 'missile', mid: 'agm', inner: 'lgb', belly: 'pod' },
  thunderbolt: { tip: 'missile', mid: 'agm', inner: 'rocket', belly: 'bomb' },
  nighthawk: { tip: 'none', mid: 'lgb', inner: 'bomb', belly: 'lgb' },
  tomcat: { tip: 'missile', mid: 'phoenix', inner: 'tank', belly: 'longmissile' },
};
export const defaultLoadout = (ship: string): Loadout => ({ ...(OWN_DEFAULTS[ship] ?? DEFAULT_LOADOUT) });
export function allowedItems(ship: string, station: LoadoutStationId): LoadoutItemId[] {
  const items: readonly LoadoutItemId[] = LOADOUT_STATIONS.find((s) => s.id === station)!.items;
  return items.filter((item) => !EXCLUSIVE[item] || EXCLUSIVE[item]!.includes(ship));
}
const KEY = (ship: string) => 'campus-sync:loadout:' + ship;
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

/** Keeps only choices this aircraft's station can actually carry. */
export function parseLoadout(value: unknown, ship = ''): Loadout {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const result = defaultLoadout(ship);
  for (const station of LOADOUT_STATIONS) {
    const item = source[station.id];
    if (typeof item === 'string' && (allowedItems(ship, station.id) as string[]).includes(item)) result[station.id] = item as LoadoutItemId;
  }
  return result;
}

export function readLoadoutRaw(ship: string): string {
  const cached = memory.get(ship);
  if (cached) return cached;
  try { return window.localStorage.getItem(KEY(ship)) ?? ''; } catch { return ''; }
}

export function readLoadout(ship: string): Loadout {
  try { return parseLoadout(JSON.parse(readLoadoutRaw(ship) || '{}'), ship); } catch { return defaultLoadout(ship); }
}

export function writeLoadout(ship: string, loadout: Loadout) {
  const raw = JSON.stringify(parseLoadout(loadout, ship));
  memory.set(ship, raw);
  try { window.localStorage.setItem(KEY(ship), raw); } catch { /* private windows keep it until reload */ }
  listeners.forEach((listener) => listener());
}

export function subscribeLoadout(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
