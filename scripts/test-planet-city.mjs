import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CITY_STREET_HALF_WIDTH, CITY_VIEWPOINT, buildCityLayout } from '../lib/planet-city.ts';
import { GROUND_STAGES, getGroundStage } from '../lib/planet-ground-stage.ts';
import { getGroundClimate, getPlanetSky } from '../lib/planet-ground-climate.ts';
import { FRONTIER_WORLDS } from '../lib/planet-frontier.ts';

test('every planet gets a very dense city that keeps the street clear', () => {
  for (let planet = 1; planet <= 50; planet += 1) {
    const { buildings } = buildCityLayout(planet, 1);
    assert.ok(buildings.length > 2_000, 'planet ' + planet + ' has ' + buildings.length);
    for (const b of buildings) {
      assert.ok(b.height > 0 && b.width > 0 && b.depth > 0);
      if (b.z > -480) assert.ok(Math.abs(b.x) - b.width / 2 >= CITY_STREET_HALF_WIDTH - 1e-9, 'planet ' + planet + ' blocks the street');
    }
    assert.ok(Math.abs(CITY_VIEWPOINT.x) < CITY_STREET_HALF_WIDTH);
  }
});

test('city layouts are repeatable, differ per planet and rise toward a landmark', () => {
  assert.deepEqual(buildCityLayout(7, 2), buildCityLayout(7, 2));
  assert.notDeepEqual(buildCityLayout(7, 2).buildings[0], buildCityLayout(8, 2).buildings[0]);
  const { buildings, landmarkHeight } = buildCityLayout(1, 3);
  assert.equal(Math.max(...buildings.map((b) => b.y + b.height)) <= landmarkHeight + 1, true);
});

test('each civilization stage has its own ground view and the cyber city is stage 4', () => {
  assert.deepEqual(GROUND_STAGES.map((item) => item.kind), ['wilderness', 'village', 'town', 'industry', 'cyber', 'stellar']);
  assert.deepEqual(GROUND_STAGES.map((item) => item.name), ['原始惑星', '集落時代', '都市形成期', '産業・研究時代', '高度文明', '惑星文明']);
  assert.equal(getGroundStage(-3).stage, 0);
  assert.equal(getGroundStage(99).kind, 'stellar');
  assert.equal(getGroundStage(Number.NaN).kind, 'wilderness');
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const panel = read('../components/Planet3DPanel.tsx');
  const dispatch = read('../components/planet-world/StageGroundView.tsx');
  const scenes = read('../components/planet-world/ground/SceneGroundView.tsx');
  assert.match(panel, /viewMode==='ground' && <StageGroundView/);
  assert.match(dispatch, /info\.kind === 'cyber'\) return <CityGroundView/);
  for (const kind of ['wilderness', 'village', 'town', 'industry', 'stellar']) assert.match(scenes, new RegExp('\\b' + kind + ':'));
  assert.equal(CITY_VIEWPOINT.y, 1.65);
});

test('only temperate planets get stage views, each under its own sky', () => {
  const ids = Array.from({ length: 50 }, (_, index) => 'planet-' + String(index + 1).padStart(3, '0'));
  const temperate = ids.filter((id) => getGroundClimate(id) === 'temperate');
  assert.deepEqual(temperate, ['planet-001', 'planet-002', 'planet-006', 'planet-041', 'planet-049', 'planet-050']);
  assert.equal(new Set(temperate.map((id) => JSON.stringify(getPlanetSky(id)))).size, temperate.length);
  for (const id of ['planet-003', 'planet-004', 'planet-005', 'planet-007', 'planet-010']) assert.equal(getGroundClimate(id), 'unsuitable');
  const dispatch = readFileSync(new URL('../components/planet-world/StageGroundView.tsx', import.meta.url), 'utf8');
  assert.match(dispatch, /kind="frontier"/);
  const others = ids.filter((id) => getGroundClimate(id) !== 'temperate');
  assert.deepEqual(Object.keys(FRONTIER_WORLDS).sort(), others);
  const of = (number) => FRONTIER_WORLDS['planet-' + String(number).padStart(3, '0')];
  for (const id of [5, 18, 19, 20, 21]) assert.deepEqual([of(id).landform, of(id).habitat], ['floating', 'heatpod']);
  for (const id of [4, 13, 14, 25, 32, 39, 43, 47]) assert.equal(of(id).habitat, 'thermopod');
  for (const id of [7, 8, 17, 22, 29, 35, 36]) assert.equal(of(id).landform, 'skydeck');
  for (const id of [7, 8, 34, 36]) assert.ok(of(id).ring);
  for (const id of [9, 12]) assert.equal(of(id).landform, 'cavern');
  for (const id of [16, 45]) assert.equal(of(id).habitat, 'heavy');
  assert.deepEqual([23, 28, 37, 40, 48, 30, 38].map((id) => of(id).landform), ['plateau', 'islands', 'rift', 'faults', 'basin', 'cloudsea', 'glow']);
  assert.ok(of(26).aurora && of(26).landform === 'floating');
});
