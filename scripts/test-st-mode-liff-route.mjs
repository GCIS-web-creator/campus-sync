import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ST_MODE_LIFF_URL } from '../lib/st-mode/okinawa-st.ts';
import { makeMapBounds, makeOsmTiles, mercatorX, mercatorY, pointOnMap } from '../lib/st-mode/okinawa-map-projection.ts';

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

test('Okinawa ST public map contains only broad reference locations, not class/vehicle movement routes', async () => {
  const map = await readFile(new URL('../components/st-mode/OkinawaItineraryMap.tsx', import.meta.url), 'utf8');
  for (const value of [
    "day: 1", "day: 2", "day: 3", "day: 4",
    'ひめゆり平和祈念資料館', '平和祈念公園', '御菓子御殿 恩納店',
    '沖縄美ら海水族館', 'マリンピアザ オキナワ／もとぶ元気村',
    '恩納村周辺の研修エリア', '道の駅かでな', '国際通り',
    '那覇空港（国内線ターミナル）',
    'REFERENCE LOCATIONS',
    '班・号車別の訪問先、移動順、時刻、宿泊場所は掲載していません',
  ]) {
    assert.ok(map.includes(value), 'public reference map is missing: ' + value);
  }
  for (const privateRouteLabel of ['7組・A班', '8組・B班', '1〜3号車', '4号車', '5〜8号車']) {
    assert.ok(!map.includes(privateRouteLabel), 'public map must not expose class or bus-course splits');
  }
  assert.match(map, /aria-label="地図の日付を選択"/);
  assert.match(map, /aria-pressed=\{selectedDay === item.day\}/);
  assert.ok(!map.includes('ROUTE ORDER'));
});

test('verified map locations use the expected coordinates or an explicit area-approximation flag', async () => {
  const map = await readFile(new URL('../components/st-mode/OkinawaItineraryMap.tsx', import.meta.url), 'utf8');
  for (const expected of [
    "nahaAirport: { id: 'naha-airport', name: '那覇空港（国内線ターミナル）', lat: 26.206281, lon: 127.650589 }",
    "himeyuri: { id: 'himeyuri', name: 'ひめゆり平和祈念資料館', lat: 26.0964576, lon: 127.6903934 }",
    "churaumi: { id: 'churaumi', name: '沖縄美ら海水族館', lat: 26.694369, lon: 127.878038 }",
    "okashiOnna: { id: 'okashi-onna', name: '御菓子御殿 恩納店', lat: 26.506178, lon: 127.878268 }",
    "kadena: { id: 'kadena', name: '道の駅かでな', lat: 26.36794, lon: 127.77419 }",
    "peacePark: { id: 'peace-park', name: '平和祈念公園', lat: 26.094945361602, lon: 127.72328020643, approximate: true }",
    "motobuGenki: { id: 'motobu-genki', name: 'マリンピアザ オキナワ／もとぶ元気村', lat: 26.67724871, lon: 127.88623311, approximate: true }",
    "trainingCenter: { id: 'training-center', name: '恩納村周辺の研修エリア', lat: 26.462751, lon: 127.822551, approximate: true }",
    "kokusai: { id: 'kokusai', name: '国際通り（県庁前側エリア）', lat: 26.214479, lon: 127.682809, approximate: true }",
  ]) {
    assert.ok(map.includes(expected), 'location coordinate or approximation label changed: ' + expected);
  }
});

test('Web Mercator bounds keep every marker tied to the same world coordinate through maximum zoom', () => {
  const stops = [
    { id: 'himeyuri', lat: 26.0964576, lon: 127.6903934 },
    { id: 'peace-park', lat: 26.094945361602, lon: 127.72328020643 },
  ];
  const base = makeMapBounds(stops, 1);
  const zoomed = makeMapBounds(stops, 40, 'himeyuri');
  const baseSpan = base.maxX - base.minX;
  const zoomSpan = zoomed.maxX - zoomed.minX;
  assert.ok(Math.abs(baseSpan / zoomSpan - 40) < 1e-6, 'maximum zoom must narrow the viewport by 40x');

  const focused = pointOnMap(stops[0], zoomed);
  assert.ok(Math.abs(focused.x - 500) < 1e-6);
  assert.ok(Math.abs(focused.y - 300) < 1e-6);

  for (const stop of stops) {
    const point = pointOnMap(stop, zoomed);
    const recoveredX = zoomed.minX + (point.x / 1000) * (zoomed.maxX - zoomed.minX);
    const recoveredY = zoomed.maxY - (point.y / 600) * (zoomed.maxY - zoomed.minY);
    assert.ok(Math.abs(recoveredX - mercatorX(stop.lon)) < 1e-10, stop.id + ' longitude moved during zoom');
    assert.ok(Math.abs(recoveredY - mercatorY(stop.lat)) < 1e-10, stop.id + ' latitude moved during zoom');
  }
});

test('OSM raster tiles and pins use the same exact world-pixel transform', () => {
  const stops = [
    { id: 'himeyuri', lat: 26.0964576, lon: 127.6903934 },
    { id: 'peace-park', lat: 26.094945361602, lon: 127.72328020643 },
  ];
  const bounds = makeMapBounds(stops, 1);
  const layer = makeOsmTiles(bounds);
  assert.ok(layer.tiles.length >= 4, 'the visible map should be covered by raster tiles');
  assert.ok(layer.zoom >= 0 && layer.zoom <= 19);
  assert.ok(layer.tiles.every((tile) => tile.src === `https://tile.openstreetmap.org/${tile.zoom}/${tile.x}/${tile.y}.png`));

  const worldPixels = 256 * 2 ** layer.zoom;
  const westPixel = ((bounds.minX + Math.PI) / (Math.PI * 2)) * worldPixels;
  const northPixel = ((Math.PI - bounds.maxY) / (Math.PI * 2)) * worldPixels;
  const spanPixelX = ((bounds.maxX - bounds.minX) / (Math.PI * 2)) * worldPixels;
  const spanPixelY = ((bounds.maxY - bounds.minY) / (Math.PI * 2)) * worldPixels;
  assert.ok(Math.abs(spanPixelX * layer.scale - 1000) < 1e-6);
  assert.ok(Math.abs(spanPixelY * layer.scale - 600) < 1e-6);

  for (const stop of stops) {
    const marker = pointOnMap(stop, bounds);
    const worldX = ((stop.lon + 180) / 360) * worldPixels;
    const worldY = ((Math.PI - mercatorY(stop.lat)) / (Math.PI * 2)) * worldPixels;
    const tileLayerPoint = {
      x: (worldX - westPixel) * layer.scale,
      y: (worldY - northPixel) * layer.scale,
    };
    assert.ok(Math.abs(tileLayerPoint.x - marker.x) < 1e-6, stop.id + ' pin must match the tile longitude');
    assert.ok(Math.abs(tileLayerPoint.y - marker.y) < 1e-6, stop.id + ' pin must match the tile latitude');
  }

  const left = Math.min(...layer.tiles.map((tile) => tile.left));
  const top = Math.min(...layer.tiles.map((tile) => tile.top));
  const right = Math.max(...layer.tiles.map((tile) => tile.left + tile.size));
  const bottom = Math.max(...layer.tiles.map((tile) => tile.top + tile.size));
  assert.ok(left <= 0 && top <= 0 && right >= 1000 && bottom >= 600, 'tiles must fully cover the map viewport');
});

test('Okinawa reference map uses the shared projection helper and small selectable pins', async () => {
  const map = await readFile(new URL('../components/st-mode/OkinawaItineraryMap.tsx', import.meta.url), 'utf8');

  assert.match(map, /import \{ makeMapBounds, makeOsmTiles, pointOnMap \} from ['"]@\/lib\/st-mode\/okinawa-map-projection['"]/);
  assert.ok(map.includes('makeMapBounds(route.stops, zoomFactor, selectedStopId)'));
  assert.ok(map.includes('makeOsmTiles(bounds)'));
  assert.ok(map.includes('data-map-tile-layer'));
  assert.ok(!map.includes('<iframe'), 'the OSM iframe must not independently rescale the map beneath pins');
  assert.ok(map.includes('pointOnMap(stop, bounds)'));
  assert.ok(map.includes('onClick={() => setSelectedStopId(stop.id)}'));
  assert.ok(map.includes('地図上で選択中'));
  assert.ok(map.includes('h-8 w-8'));
  assert.ok(map.includes('h-4 w-4'));
  assert.ok(map.includes('地図を拡大'));
  assert.ok(map.includes('地図を縮小'));
  assert.ok(map.includes('maxZoom = 40'));
  assert.ok(!map.includes('points.slice(0, -1)'), 'the public reference map must not draw a movement route');
  assert.ok(!map.includes('南西観光ホテル'));
  assert.ok(!map.includes('ロイヤルビューホテル美ら海'));
  assert.ok(!map.includes('ホテルマハイナ'));
  assert.ok(!map.includes("time: '"));
  assert.ok(!map.includes('地図 ↗'));
});
