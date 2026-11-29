import assert from 'node:assert/strict';
import {
  ARTIFICIAL_SATELLITE_LENGTH_METERS,
  ARTIFICIAL_SATELLITE_TRACK_RADII_IN_PLANET_RADII,
  ARTIFICIAL_SATELLITE_RINGED_TRACK_RADII_IN_PLANET_RADII,
  PLANET_DIAMETER_METERS,
  formatSatelliteLength,
  formatSatelliteRatio,
  getArtificialSatelliteOrbitRadius,
  getUnlockedArtificialSatelliteCount,
} from '../lib/planet-satellite-catalog.ts';

assert.deepEqual(
  [0, 1, 2, 3, 4, 5].map(getUnlockedArtificialSatelliteCount),
  [2, 5, 8, 11, 13, 15],
  'Satellite models unlock in the 2/3/3/3/2/2 stage progression.',
);
assert.equal(getUnlockedArtificialSatelliteCount(-1), 2, 'Stages below zero clamp to the first stage.');
assert.equal(getUnlockedArtificialSatelliteCount(99), 15, 'Stages above the catalog clamp to all models.');

assert.equal(ARTIFICIAL_SATELLITE_LENGTH_METERS.length, 15, 'Every model has a real-world size.');
assert.ok(Math.max(...ARTIFICIAL_SATELLITE_LENGTH_METERS) / PLANET_DIAMETER_METERS < 1e-4, 'At true scale no spacecraft is visible beside the planet.');
assert.equal(formatSatelliteLength(0.34), '約34 cm');
assert.equal(formatSatelliteRatio(109), '約120,000分の1');

const planetRadius = 1.52;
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
console.log('PASS: staged artificial satellite unlocks, true size, and separated orbital bands.');
