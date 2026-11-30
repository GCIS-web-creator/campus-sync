import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getWarpPhaseLabel,
  normalizePlanetName,
  VISIT_MIN_STAGE,
  VISIT_PRICE_MP,
  WARP_DISTANCE_LIGHT_YEARS,
  WARP_TOTAL_SECONDS,
} from '../lib/planet-visit.ts';

test('the warp lasts about fifteen seconds and covers the distance implied by its speed', () => {
  assert.ok(Math.abs(WARP_TOTAL_SECONDS - 15) < 0.5);
  assert.ok(Math.abs(WARP_DISTANCE_LIGHT_YEARS - 142.6) < 0.1);
  assert.equal(getWarpPhaseLabel(0), '空間歪曲リング展開');
  assert.equal(getWarpPhaseLabel(8), '8次元空間を航行中');
  assert.equal(getWarpPhaseLabel(12.8), '通常空間へ復帰');
});

test('planet names are trimmed, bounded and free of invisible characters', () => {
  assert.equal(normalizePlanetName('  青い‮  星 \n'), '青い 星');
  assert.equal(normalizePlanetName('​  '), null);
  assert.equal(normalizePlanetName('あ'.repeat(25)), null);
  assert.equal(normalizePlanetName('🪐'.repeat(24)), '🪐'.repeat(24));
  assert.equal(normalizePlanetName(7), null);
});

test('the database charges the same price and requires the same stage as the screen', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261130100000_campus_planet_visits.sql', import.meta.url), 'utf8');
  assert.ok(sql.includes('-' + VISIT_PRICE_MP + ", 'travel_spend'"));
  assert.ok(sql.includes('civilization_stage < ' + VISIT_MIN_STAGE));
  assert.ok(sql.includes('not v_target.is_public'));
  assert.ok(sql.includes('alter column is_public set default false'), 'new planets remain private until their owner opts in');
  assert.ok(!/update\\s+public\\.campus_planets\\s+set\\s+is_public\\s*=\\s*true/i.test(sql), 'migration must not publish existing planets in bulk');
});

test('the visit API never reads real names', () => {
  const route = readFileSync(new URL('../app/api/planet-visits/route.ts', import.meta.url), 'utf8');
  assert.ok(!/student_name|student_id|user_class/.test(route));
});
