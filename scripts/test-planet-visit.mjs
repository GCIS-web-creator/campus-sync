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

test('the warp lasts about seventeen seconds and covers the distance implied by its speed', () => {
  assert.ok(Math.abs(WARP_TOTAL_SECONDS - 20.2) < 0.5);
  assert.ok(Math.abs(WARP_DISTANCE_LIGHT_YEARS - 142.6) < 0.1);
  assert.equal(getWarpPhaseLabel(0), '空間歪曲リング展開');
  assert.equal(getWarpPhaseLabel(10), '8次元空間を航行中');
  assert.equal(getWarpPhaseLabel(14), '出口の空間が裂ける');
  assert.equal(getWarpPhaseLabel(17), '目的地を捕捉');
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
  assert.ok(!/update\s+public\.campus_planets\s+set\s+is_public\s*=\s*true/i.test(sql), 'migration must not publish existing planets in bulk');
});

test('the visit API never reads real names', () => {
  const route = readFileSync(new URL('../app/api/planet-visits/route.ts', import.meta.url), 'utf8');
  assert.ok(!/student_name|student_id|user_class/.test(route));
});


test('planet visit API reads only explicitly public profile display names from the existing customization table', () => {
  const route = readFileSync(new URL('../app/api/planet-visits/route.ts', import.meta.url), 'utf8');
  assert.ok(route.includes("from('student_profile_customizations')"));
  assert.ok(route.includes(".select('user_id,display_name')"));
  assert.ok(route.includes(".eq('is_public', true)"));
  assert.doesNotMatch(route, /chat_display_name/);
  assert.doesNotMatch(route, /select\(['"]student_name/);
});

test('planet visits keep one 3D panel in place from departure through arrival', () => {
  const screen = readFileSync(new URL('../components/planet-world/PlanetVisit.tsx', import.meta.url), 'utf8');
  const panel = readFileSync(new URL('../components/Planet3DPanel.tsx', import.meta.url), 'utf8');
  const civilization = readFileSync(new URL('../components/PlanetCivilization.tsx', import.meta.url), 'utf8');
  assert.ok(screen.includes('data-testid="planet-visit-shared-view"'));
  assert.ok(screen.includes('data-testid="planet-visit-planet-panel"'));
  assert.ok(civilization.includes('myPlanetStage={stage}'));
  assert.ok(screen.includes('planetAssetId={viewingDestination?.planetAssetId ?? myPlanetAssetId}'));
  assert.ok(screen.includes('stage={viewingDestination?.stage ?? myPlanetStage}'));
  assert.ok(screen.includes('arrival={panelArrival}'));
  assert.ok(screen.includes('originAssetId={myPlanetAssetId}'), 'the warp film must show the home planet as its origin');
  assert.doesNotMatch(screen, /key={journey\.destination\.planetId}/, 'the destination must reuse the existing 3D panel');
  assert.match(screen, /visitKey={viewingDestination\?\.planetId \?\? ''}/, 'a destination that looks like home must still redraw and play its arrival');
  assert.doesNotMatch(screen, /scrollIntoView/, 'arrival must not jump to a separate destination screen');
  assert.ok(panel.includes('arrivalRef.current = arrival;'), 'the reused panel must receive a new arrival callback');
  assert.ok(civilization.includes('myPlanetStage={stage}'));
});


test('the removed 360 degree Planet Kit view is not part of the production panel or build', () => {
  const panel = readFileSync(new URL('../components/Planet3DPanel.tsx', import.meta.url), 'utf8');
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(panel, /PlanetKitCanvas|360°惑星ビュー|planet-kit/);
  assert.doesNotMatch(packageJson.scripts.build, /prepare-planet-kit/);
  assert.doesNotMatch(packageJson.scripts['precloudflare:build'], /prepare-planet-kit/);
});

test('Auroria is a private-record sample NPC and is clearly labelled in planet visits', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261130024427_campus_planet_sample_npc.sql', import.meta.url), 'utf8');
  const route = readFileSync(new URL('../app/api/planet-visits/route.ts', import.meta.url), 'utf8');
  const screen = readFileSync(new URL('../components/planet-world/PlanetVisit.tsx', import.meta.url), 'utf8');
  assert.ok(migration.includes('private.campus_planet_sample_npcs'));
  assert.ok(migration.includes("'オーロリア案内BOT'"));
  assert.ok(migration.includes("'オーロリア'"));
  assert.ok(migration.includes("'planet-026'"));
  assert.ok(migration.includes('campus_list_planet_sample_npcs'));
  assert.ok(!/auth\.users|public\.profiles|student_id/.test(migration), 'the sample NPC must not create a fake student or Auth account');
  assert.ok(route.includes('campus_list_planet_sample_npcs'));
  assert.ok(route.includes('isSampleBot: true'));
  assert.ok(screen.includes('サンプルBOT'));
});
