import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ST_MODE_LIFF_URL } from '../lib/st-mode/okinawa-st.ts';

test('Okinawa ST LIFF deep link has a matching route for both public endpoint bases', async () => {
  const standardRoute = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');
  const productionAlias = await readFile(new URL('../app/liff/production/st-mode/page.tsx', import.meta.url), 'utf8');

  assert.match(ST_MODE_LIFF_URL, /^https:\/\/liff\.line\.me\/2012791695-OIyf4BUb\/st-mode$/);
  assert.match(standardRoute, /OkinawaStudyTourPage/);
  assert.match(productionAlias, /from ['"]\.\.\/\.\.\/st-mode\/page['"]/);
});

test('Okinawa ST page separates information into focused tabs', async () => {
  const page = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');

  for (const tab of ["'home'", "'schedule'", "'weather'", "'prepare'", "'stay'"]) {
    assert.ok(page.includes(tab), `Missing main page tab: ${tab}`);
  }
  assert.match(page, /role="tablist"/);
  assert.match(page, /班別・号車別の詳しい行程と当日の注意/);
  assert.match(page, /PREPARATION MENU/);
  assert.match(page, /STAY & MATERIALS/);
});

test('Okinawa ST outfit guide provides illustrated weather-based recommendations', async () => {
  const page = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');

  assert.match(page, /服装ガイド/);
  assert.ok(page.includes("type OutfitVariant"));
  assert.match(page, /function OutfitIllustration/);
  assert.match(page, /outfitForecast/);
  assert.match(page, /!!outfitForecast && recommendedOutfit === option.key/);
  assert.match(page, /outfitNeedsLayer/);
  assert.match(page, /撥水スニーカー・折りたたみ傘/);
});

test('Okinawa forecast uses CampusSync weather SVG assets, not emoji weather icons', async () => {
  const page = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');

  assert.match(page, /function WeatherIcon/);
  assert.match(page, /\/weather-icons\//);
  assert.match(page, /weatherIconName\(forecast\.weatherCode\)/);
  assert.doesNotMatch(page, /weatherEmoji/);
  assert.doesNotMatch(page, /\{weatherEmoji\(/);
});

test('Okinawa hero uses the island-specific color and illustration treatment', async () => {
  const page = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');

  assert.match(page, /ISLAND EDITION/);
  assert.match(page, /RYUKYU BLUE/);
  assert.match(page, /OKINAWA <span/);
  assert.match(page, /okinawa-sea/);
});

test('Okinawa ST home puts the four-day itinerary map before the home overview cards', async () => {
  const page = await readFile(new URL('../app/liff/st-mode/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /import OkinawaItineraryMap from ['"]@\/components\/st-mode\/OkinawaItineraryMap['"]/);
  const mapIndex = page.indexOf('<OkinawaItineraryMap today={today} \/>');
  const overviewIndex = page.indexOf('ISLAND TRIP GUIDE');
  assert.ok(mapIndex >= 0 && overviewIndex > mapIndex, 'the route map must appear first on the home tab');
});

test('Okinawa ST itinerary map includes four selectable days, class/course routes, and safe route labels', async () => {
  const map = await readFile(new URL('../components/st-mode/OkinawaItineraryMap.tsx', import.meta.url), 'utf8');
  for (const value of [
    "day: 1", "day: 2", "day: 3", "day: 4",
    '7組・A班', '8組・B班', '1〜3号車', '4号車', '5〜8号車',
    '恩納村周辺の研修エリア', '道の駅かでな', '国際通り周辺',
    'openstreetmap.org/export/embed.html',
    '実際の道路・バス走行ルートではありません',
    '班別研修の訪問先・時刻は公開マップには表示していません',
  ]) {
    assert.ok(map.includes(value), 'itinerary map is missing: ' + value);
  }
  assert.match(map, /aria-label="地図の日付を選択"/);
  assert.match(map, /aria-pressed=\{selectedDay === item.day\}/);
});


test('Okinawa route map keeps Web Mercator coordinates consistent and links list cards to in-page pins', async () => {
  const map = await readFile(new URL('../components/st-mode/OkinawaItineraryMap.tsx', import.meta.url), 'utf8');

  assert.ok(map.includes('function mercatorX(longitude: number)'));
  assert.ok(map.includes('const xs = stops.map((stop) => mercatorX(stop.lon));'));
  assert.ok(map.includes('mercatorX(stop.lon) - bounds.minX'));
  assert.ok(map.includes('onClick={() => setSelectedStopId(stop.id)}'));
  assert.ok(map.includes('aria-pressed={selectedStopId === stop.id}'));
  assert.ok(map.includes('地図上で選択中'));
  assert.ok(map.includes('地図を拡大'));
  assert.ok(map.includes('地図を縮小'));
  assert.ok(map.includes('2本指でピンチ'));
  assert.ok(map.includes('touch-pan-y'));
  assert.ok(map.includes('onTouchStart={(event) =>'));
  assert.ok(map.includes('onTouchMove={(event) =>'));
  assert.ok(map.includes('makeMapBounds(route.stops, zoomFactor, selectedStopId)'));
  assert.ok(map.includes('pointer-events-none absolute inset-0 h-full w-full'));
  assert.ok(map.includes('御菓子御殿 恩納店'));
  assert.ok(map.includes('沖縄美ら海水族館'));
  assert.ok(map.includes('那覇市内エリア（出発・到着）'));
  assert.ok(map.includes('本部町周辺エリア（出発・到着）'));
  assert.ok(!map.includes('南西観光ホテル'));
  assert.ok(!map.includes('ロイヤルビューホテル美ら海'));
  assert.ok(!map.includes('ホテルマハイナ'));
  assert.ok(!map.includes("time: '"));
  assert.ok(!map.includes('地図 ↗'));
});
