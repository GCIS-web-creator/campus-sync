export const ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE = [2, 3, 3, 3, 2, 2] as const;

export const ARTIFICIAL_SATELLITE_MODEL_UNIT_SCALE = 0.024;
export const ARTIFICIAL_SATELLITE_REFERENCE_PLANET_RADIUS = 1.52;

export function getArtificialSatelliteWorldScale(planetRadius: number): number {
  return ARTIFICIAL_SATELLITE_MODEL_UNIT_SCALE * Math.max(0, Number(planetRadius) || 0) / ARTIFICIAL_SATELLITE_REFERENCE_PLANET_RADIUS;
}

export function getArtificialSatelliteDisplayDiameterRatio(modelMaxDimension: number, planetRadius: number): number {
  const diameter = Math.max(0, Number(planetRadius) || 0) * 2;
  return diameter > 0
    ? Math.max(0, Number(modelMaxDimension) || 0) * getArtificialSatelliteWorldScale(planetRadius) / diameter
    : 0;
}

export const ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII = [1.36, 1.57, 1.78, 1.99, 2.20] as const;

export function getUnlockedArtificialSatelliteCount(stage: number): number {
  const safeStage = Math.max(0, Math.min(ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE.length - 1, Math.floor(Number(stage) || 0)));
  return ARTIFICIAL_SATELLITE_UNLOCKS_PER_STAGE.slice(0, safeStage + 1).reduce((total, count) => total + count, 0);
}

export function getArtificialSatelliteTargetExtent(planetRadius: number): number {
  return Math.max(0, Number(planetRadius) || 0) * 2 * ARTIFICIAL_SATELLITE_MAX_EXTENT_TO_PLANET_DIAMETER;
}

export function getArtificialSatelliteOrbitRadius(trackIndex: number, planetRadius: number): number {
  const index = Math.max(0, Math.min(ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII.length - 1, Math.floor(trackIndex)));
  return Math.max(0, Number(planetRadius) || 0) * ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII[index];
}

export function getArtificialSatelliteOrbitSpeed(trackIndex: number): number {
  const index = Math.max(0, Math.floor(trackIndex));
  return (index % 2 === 0 ? 1 : -1) * 0.22 / (1 + index * 0.18);
}
