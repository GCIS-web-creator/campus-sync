import test from 'node:test';
import assert from 'node:assert/strict';
import { CITY_COUNT_BY_STAGE, getPlanetCivilizationMap, surfaceAngle } from '../lib/planet-cities.ts';
import { PLANET_CITY_SITES } from '../lib/planet-city-sites.ts';
import { getStarRadiusAtDistance } from '../lib/planet-apparent-size.ts';

const ids = Array.from({ length: 50 }, (_, index) => 'planet-' + String(index + 1).padStart(3, '0'));

test('every planet gets cities that sit on generated dry (or floating) sites', () => {
  for (const id of ids) {
    const map = getPlanetCivilizationMap(id, 'テスト', 5);
    assert.ok(map.cities.length > 0 && map.cities.length <= CITY_COUNT_BY_STAGE[5], id);
    const sites = PLANET_CITY_SITES[id];
    for (const city of map.cities) {
      const site = sites.find(([lat, lon]) => lat === city.lat && lon === city.lon);
      assert.ok(site, id + ' ' + city.name);
      assert.ok(city.radius <= site[2] + 1e-9, id + ' lights spill past the dry area');
    }
    assert.equal(new Set(map.cities.map((city) => city.name)).size, map.cities.length, id);
  }
});

test('each nation has exactly one capital, its largest city, and totals add up', () => {
  for (const id of ids) {
    for (let stage = 0; stage <= 5; stage += 1) {
      const map = getPlanetCivilizationMap(id, 'テスト', stage);
      if (stage === 0) assert.equal(map.cities.length, 0);
      for (const nation of map.nations) {
        const members = map.cities.filter((city) => city.nationId === nation.id);
        const capitals = members.filter((city) => city.capital);
        assert.equal(capitals.length, 1, id);
        assert.equal(capitals[0].name, nation.capitalName);
        assert.equal(capitals[0].population, Math.max(...members.map((city) => city.population)), id);
        assert.equal(nation.population, members.reduce((sum, city) => sum + city.population, 0));
      }
      assert.equal(map.population, map.cities.reduce((sum, city) => sum + city.population, 0));
    }
  }
});

test('city names stay the same as the civilization grows', () => {
  const early = getPlanetCivilizationMap('planet-006', 'ヴェルディア', 1);
  const late = getPlanetCivilizationMap('planet-006', 'ヴェルディア', 5);
  for (const city of early.cities) assert.equal(late.cities.find((item) => item.id === city.id)?.name, city.name);
});

test('angles and star sizes are physical', () => {
  assert.ok(Math.abs(surfaceAngle({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }) - 2) < 1e-6);
  const radius = getStarRadiusAtDistance('G', 1000);
  assert.ok(radius > 4 && radius < 5, String(radius));
});
