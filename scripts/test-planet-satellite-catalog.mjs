import assert from 'node:assert/strict';
import {
  getArtificialSatelliteDisplayDiameterRatio,
  ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII,
  ARTIFICIAL_SATELLITE_RINGED_TRACK_RADII_IN_PLANET_RADII,
  getArtificialSatelliteOrbitRadius,
  getArtificialSatelliteWorldScale,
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
const compactSatExtent = 2.2 * getArtificialSatelliteWorldScale(planetRadius);
const largeSatExtent = 5 * getArtificialSatelliteWorldScale(planetRadius);
const compactRatio = getArtificialSatelliteDisplayDiameterRatio(2.2, planetRadius);
const largeRatio = getArtificialSatelliteDisplayDiameterRatio(5, planetRadius);
assert.ok(compactSatExtent < largeSatExtent, 'Authored small satellites must remain smaller than large satellite models.');
assert.ok(compactRatio < largeRatio, 'Display size ratios must preserve authored model size differences.');
assert.ok(largeRatio < 0.05, 'Even the largest spacecraft remains below five percent of the planet diameter.');
assert.ok(largeSatExtent < planetRadius * 0.1, 'Artificial spacecraft remain much smaller than the planet.');
assert.ok(Math.abs(getArtificialSatelliteDisplayDiameterRatio(5, 3.04) - largeRatio) < 1e-12, 'Satellite proportions remain stable if the planet radius changes.');
assert.equal(ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII.length, 5);
assert.equal(ARTIFICIAL_SATELLITE_RINGED_TRACK_RADII_IN_PLANET_RADII.length, 5);
for (let track = 0; track < 5; track += 1) {
  const radius = getArtificialSatelliteOrbitRadius(track, planetRadius);
  const ringedRadius = getArtificialSatelliteOrbitRadius(track, planetRadius, true);
  assert.ok(radius > planetRadius * 1.2, 'Each artificial orbit must clear the planet atmosphere.');
  assert.ok(radius < 6.5, 'Artificial orbits stay inside the natural-moon orbit region.');
  assert.ok(ringedRadius > planetRadius * 2.45, 'Ringed planets move artificial orbits outside the ring band.');
  assert.ok(ringedRadius < 6.5, 'Ringed-planet artificial orbits remain inside the natural-moon orbit region.');
}
console.log('PASS: staged artificial satellite unlocks, planet-relative size, and separated orbital bands.');
