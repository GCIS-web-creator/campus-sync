export const ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE = [2, 3, 3, 3, 2, 2] as const;

/** Every planet is treated as Earth-sized, as in free flight. */
export const PLANET_DIAMETER_METERS = 12_742_000;

/** Largest dimension of each model in metres, in catalog order, after comparable real spacecraft. */
export const ARTIFICIAL_SATELLITE_LENGTH_METERS = [0.34, 2.9, 8, 30, 15, 13, 11, 4, 10, 13, 10, 17, 8, 109, 20] as const;

export function getArtificialSatelliteLengthMeters(index: number): number {
  return ARTIFICIAL_SATELLITE_LENGTH_METERS[Math.max(0, Math.min(ARTIFICIAL_SATELLITE_LENGTH_METERS.length - 1, Math.floor(index)))];
}

export function formatSatelliteLength(meters: number): string {
  return meters < 1 ? '約' + Math.round(meters * 100) + ' cm' : '約' + meters.toLocaleString('ja-JP') + ' m';
}

export function formatSatelliteRatio(meters: number): string {
  const times = PLANET_DIAMETER_METERS / Math.max(0.01, meters);
  const rounded = Number(times.toPrecision(2));
  return '約' + rounded.toLocaleString('ja-JP') + '分の1';
}

export const ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII = [1.36, 1.57, 1.78, 1.99, 2.20] as const;
export const ARTIFICIAL_SATELLITE_RINGED_TRACK_RADII_IN_PLANET_RADII = [2.62, 2.78, 2.94, 3.10, 3.26] as const;

export function getUnlockedArtificialSatelliteCount(stage: number): number {
  const safeStage = Math.max(0, Math.min(ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE.length - 1, Math.floor(Number(stage) || 0)));
  return ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE.slice(0, safeStage + 1).reduce((total, count) => total + count, 0);
}

export function getArtificialSatelliteOrbitRadius(trackIndex: number, planetRadius: number, hasRings = false): number {
  const radii = hasRings ? ARTIFICIAL_SATELLITE_RINGED_TRACK_RADII_IN_PLANET_RADII : ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII;
  const index = Math.max(0, Math.min(radii.length - 1, Math.floor(trackIndex)));
  return Math.max(0, Number(planetRadius) || 0) * radii[index];
}

export function getArtificialSatelliteOrbitSpeed(trackIndex: number): number {
  const index = Math.max(0, Math.floor(trackIndex));
  return (index % 2 === 0 ? 1 : -1) * 0.22 / (1 + index * 0.18);
}
