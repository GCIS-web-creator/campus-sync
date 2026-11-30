import type { StarClass } from './planet-system-catalog';

/**
 * Angular radius, in degrees, of each kind of star seen from a planet in its habitable zone.
 * A Sun-like star is about 0.27 degrees (half a degree across), as the Sun is from Earth.
 */
export const STAR_APPARENT_RADIUS_DEGREES: Record<StarClass, number> = { M: 0.68, K: 0.38, G: 0.267, F: 0.21, A: 0.15, B: 0.1, DA: 0.06 };

export function getStarRadiusAtDistance(starClass: StarClass, distance: number) {
  return Math.tan(STAR_APPARENT_RADIUS_DEGREES[starClass] * Math.PI / 180) * distance;
}
