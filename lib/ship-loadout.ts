// Equipment hung under a fighter's wings and belly. Kept in the browser, one choice per ship and station.

export const LOADOUT_ITEMS = [
  { id: 'none', name: 'なし' },
  { id: 'missile', name: 'ミサイル' },
  { id: 'tank', name: '増槽' },
  { id: 'gunpod', name: 'ガンポッド' },
  { id: 'ecm', name: '電子戦ポッド' },
  { id: 'bomb', name: '爆弾' },
] as const;
export type LoadoutItemId = (typeof LOADOUT_ITEMS)[number]['id'];

export const LOADOUT_STATIONS = [
  { id: 'tip', name: '翼端', items: ['none', 'missile', 'ecm'] },
  { id: 'mid', name: '中翼', items: ['none', 'missile', 'gunpod', 'ecm', 'bomb'] },
  { id: 'inner', name: '内翼', items: ['none', 'missile', 'tank', 'gunpod', 'bomb'] },
  { id: 'belly', name: '胴体下', items: ['none', 'missile', 'tank', 'ecm', 'bomb'] },
] as const;
export type LoadoutStationId = (typeof LOADOUT_STATIONS)[number]['id'];
export type Loadout = Record<LoadoutStationId, LoadoutItemId>;

export const DEFAULT_LOADOUT: Loadout = { tip: 'missile', mid: 'missile', inner: 'tank', belly: 'none' };
const KEY = (ship: string) => 'campus-sync:loadout:' + ship;
const listeners = new Set<() => void>();
const memory = new Map<string, string>();

/** Keeps only choices the station can actually carry. */
export function parseLoadout(value: unknown): Loadout {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const result = { ...DEFAULT_LOADOUT };
  for (const station of LOADOUT_STATIONS) {
    const item = source[station.id];
    if (typeof item === 'string' && (station.items as readonly string[]).includes(item)) result[station.id] = item as LoadoutItemId;
  }
  return result;
}

export function readLoadoutRaw(ship: string): string {
  const cached = memory.get(ship);
  if (cached) return cached;
  try { return window.localStorage.getItem(KEY(ship)) ?? ''; } catch { return ''; }
}

export function readLoadout(ship: string): Loadout {
  try { return parseLoadout(JSON.parse(readLoadoutRaw(ship) || '{}')); } catch { return { ...DEFAULT_LOADOUT }; }
}

export function writeLoadout(ship: string, loadout: Loadout) {
  const raw = JSON.stringify(parseLoadout(loadout));
  memory.set(ship, raw);
  try { window.localStorage.setItem(KEY(ship), raw); } catch { /* private windows keep it until reload */ }
  listeners.forEach((listener) => listener());
}

export function subscribeLoadout(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
