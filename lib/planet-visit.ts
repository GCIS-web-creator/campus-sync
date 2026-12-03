// Rules and numbers shared by the planet visit API, screen and warp sequence.

export const VISIT_PRICE_MP = 30;
/** 高度文明 and above can warp to other planets. */
export const VISIT_MIN_STAGE = 4;
export const PLANET_NAME_MAX_LENGTH = 24;

/** The warp film, then the destination planet rushing into view. */
export const WARP_FILM_SECONDS = 14.7;
export const WARP_ARRIVAL_SECONDS = 2.2;
export const WARP_TOTAL_SECONDS = WARP_FILM_SECONDS + WARP_ARRIVAL_SECONDS;

/** Effective speed: space is folded so that entrance and exit nearly meet. */
export const WARP_LIGHT_SPEED_MULTIPLE = 300_000_000;
const SECONDS_PER_YEAR = 31_557_600;
export const WARP_DISTANCE_LIGHT_YEARS = WARP_LIGHT_SPEED_MULTIPLE * 15 / SECONDS_PER_YEAR;

export const WARP_PHASES = [
  { from: 0, label: '空間歪曲リング展開' },
  { from: 2.3, label: '入口と出口を接続' },
  { from: 8.5, label: '8次元空間を航行中' },
  { from: 9.9, label: '出口の空間が裂ける' },
  { from: 11.9, label: '通常空間へ突入' },
  { from: 13.2, label: '目的地を捕捉' },
] as const;

export function getWarpPhaseLabel(seconds: number) {
  return [...WARP_PHASES].reverse().find((phase) => seconds >= phase.from)?.label ?? WARP_PHASES[0].label;
}

export type VisitDestination = {
  planetId: string;
  planetName: string;
  ownerName: string;
  stage: number;
  planetAssetId: string;
  /** True only for the clearly labelled, non-account sample NPC destination. */
  isSampleBot?: boolean;
};

/** Returns the cleaned planet name, or null when it cannot be used. */
export function normalizePlanetName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Control, zero-width and direction-override characters could disguise a name.
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const length = [...name].length;
  return length >= 1 && length <= PLANET_NAME_MAX_LENGTH ? name : null;
}
