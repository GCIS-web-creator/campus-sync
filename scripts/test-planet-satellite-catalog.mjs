import assert from 'node:assert/strict';
import {
  ARTIFICIAL_SATELLITE_MAX_EXTENT_TO_PLANET_DIAMETER,
  ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII,
  getArtificialSatelliteOrbitRadius,
  getArtificialSatelliteTargetExtent,
  getUnlockedArtificialSatelliteCount,
} from '../lib/planet-satellite-catalog.ts';

assert.deepEqual(
  [0, 1, 2, 3, 4, 5].map(getUnlockedArtificialSatelliteCount),
  [2, 5, 8, 11, 13, 15],
  'Satellite models unlock in the 2/3/3/3/2/2 stage progression.',
);
assert.equal(getUnlockedArtificialSatelliteCount(-1), 2, 'Stages below zero clamp to the first stage.');
assert.equal(getUnlockedArtificialSatelliteCount(99), 15, 'Stages above the catalog clamp to all models.');

const planetRadius = 1.52;
const targetExtent = getArtificialSatelliteTargetExtent(planetRadius);
assert.ok(Math.abs(targetExtent / (planetRadius * 2) - ARTIFICIAL_SATELLITE_MAX_EXTENT_TO_PLANET_DIAMETER) < 1e-12);
assert.ok(targetExtent < planetRadius * 0.1, 'Artificial spacecraft remain much smaller than the planet.');
assert.equal(ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII.length, 5);
for (let track = 0; track < 5; track += 1) {
  const radius = getArtificialSatelliteOrbitRadius(track, planetRadius);
  assert.ok(radius > planetRadius * 1.2, 'Each artificial orbit must clear the planet atmosphere.');
  assert.ok(radius < 6.5, 'Artificial orbits stay inside the natural-moon orbit region.');
}
console.log('PASS: staged artificial satellite unlocks, planet-relative size, and separated orbital bands.');
