// Which vessel this viewer flies: free flight, the star voyage and the warp film.
// Kept in the browser only; it changes looks, never prices or abilities.

export const SHIPS = [
  { id: 'crimson', name: 'クリムゾン探査船' },
  { id: 'cerberus', name: 'ケルベロス・オウガレア' },
  { id: 'stella', name: 'コンカラニステラ' },
  { id: 'chryso', name: 'クリソレビル' },
  { id: 'imperial', name: 'インペリアル級探査艦' },
  { id: 'zephyros', name: 'ゼフィロス（制空戦闘機）' },
  { id: 'kazekiri', name: '風切（多用途戦闘機）' },
  { id: 'boreas', name: 'ボレアス（重戦闘機）' },
] as const;

/** How quickly each ship turns, pitches and rolls compared with the others. */
export const SHIP_AGILITY: Record<string, number> = { zephyros: 3.6, kazekiri: 3.2, boreas: 3.8 };
export const shipAgility = (id: string) => SHIP_AGILITY[id] ?? 1;

export type ShipId = (typeof SHIPS)[number]['id'];
export const DEFAULT_SHIP_ID: ShipId = 'crimson';
const STORAGE_KEY = 'campus-sync:ship';
const listeners = new Set<() => void>();
let chosen: ShipId | null = null;

export function parseShipId(value: unknown): ShipId {
  return SHIPS.find((ship) => ship.id === value)?.id ?? DEFAULT_SHIP_ID;
}

export function readSelectedShip(): ShipId {
  if (chosen) return chosen;
  try {
    return parseShipId(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return DEFAULT_SHIP_ID;
  }
}

export function writeSelectedShip(id: ShipId) {
  chosen = id;
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private windows may refuse storage; the choice still holds until reload.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeSelectedShip(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
