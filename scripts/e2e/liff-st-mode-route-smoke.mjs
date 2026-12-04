import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const baseUrl = process.env.CAMPUSSYNC_SMOKE_BASE_URL || 'http://127.0.0.1:8787';
const routes = ['/liff/st-mode', '/liff/production/st-mode'];

for (const route of routes) {
  const response = await fetch(new URL(route, baseUrl), {
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  const html = await response.text();

  assert.equal(response.status, 200, `${route} should return HTTP 200, got ${response.status}: ${html.slice(0, 300)}`);
  assert.match(html, /OKINAWA ST/, `${route} should render the Okinawa ST page`);
}

const weatherPayload = {
  location: '沖縄県那覇市周辺',
  updatedAt: '2026-11-30T03:00:00.000Z',
  source: 'Open-Meteo',
  days: [
    { date: '2026-12-04', weatherCode: 0, description: '快晴', highC: 24, lowC: 19, precipitationProbabilityMax: 10, precipitationTotalMm: 0, windMaxKmh: 14, hours: [{ time: '09:00', temperatureC: 21, precipitationProbability: 0, rainMm: 0 }] },
    { date: '2026-12-05', weatherCode: 2, description: '晴れ時々くもり', highC: 23, lowC: 18, precipitationProbabilityMax: 20, precipitationTotalMm: 0.2, windMaxKmh: 18, hours: [{ time: '12:00', temperatureC: 22, precipitationProbability: 10, rainMm: 0 }] },
    { date: '2026-12-06', weatherCode: 61, description: '雨', highC: 22, lowC: 18, precipitationProbabilityMax: 70, precipitationTotalMm: 8.5, windMaxKmh: 24, hours: [{ time: '15:00', temperatureC: 20, precipitationProbability: 70, rainMm: 3 }] },
    { date: '2026-12-07', weatherCode: 3, description: 'くもり', highC: 23, lowC: 18, precipitationProbabilityMax: 30, precipitationTotalMm: 1.2, windMaxKmh: 20, hours: [{ time: '18:00', temperatureC: 20, precipitationProbability: 20, rainMm: 0 }] },
  ],
};

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    locale: 'ja-JP',
    reducedMotion: 'reduce',
  });
  // The fixtures describe a fixed trip week; pin the browser clock so the smoke test does not depend on today's date.
  await page.clock.setFixedTime(new Date('2026-11-30T03:00:00.000Z'));
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({
    status: 200,
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ2cAAAAASUVORK5CYII=', 'base64'),
  }));
  await page.route('**/api/st-mode/weather', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(weatherPayload),
  }));

  await page.goto(new URL('/liff/st-mode', baseUrl).toString(), { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'OKINAWA ST' }).waitFor({ state: 'visible', timeout: 30000 });
  await page.getByRole('tab', { name: /ホーム/ }).waitFor({ state: 'visible' });

  const mapZoomGroup = page.getByRole('group', { name: '地図の拡大縮小' });
  await mapZoomGroup.waitFor({ state: 'visible' });
  const mapLayer = page.locator('[data-map-tile-layer]');
  await mapLayer.waitFor({ state: 'visible' });
  assert.ok(await mapLayer.locator('img').count() > 0, 'the map should render individual OSM raster tiles');
  const initialMapBounds = await mapLayer.getAttribute('data-map-bounds');
  assert.match(await mapZoomGroup.locator('span').textContent(), /100%/);
  await mapZoomGroup.getByRole('button', { name: '地図を拡大' }).click();
  await page.waitForFunction((previousBounds) => {
    return document.querySelector('[data-map-tile-layer]')?.getAttribute('data-map-bounds') !== previousBounds;
  }, initialMapBounds);
  await mapZoomGroup.getByText('170%', { exact: true }).waitFor({ state: 'visible' });
  await mapZoomGroup.getByRole('button', { name: '地図を縮小' }).click();
  await mapZoomGroup.getByText('100%', { exact: true }).waitFor({ state: 'visible' });
  for (let step = 0; step < 7; step += 1) {
    await mapZoomGroup.getByRole('button', { name: '地図を拡大' }).click();
  }
  await mapZoomGroup.getByText('4000%', { exact: true }).waitFor({ state: 'visible' });
  assert.equal(await mapZoomGroup.getByRole('button', { name: '地図を拡大' }).isDisabled(), true, 'maximum zoom must be reachable');
  const maxMapBounds = await mapLayer.getAttribute('data-map-bounds');
  const initialBbox = initialMapBounds.split(',').map(Number);
  const maxBbox = maxMapBounds.split(',').map(Number);
  assert.ok((maxBbox[2] - maxBbox[0]) < (initialBbox[2] - initialBbox[0]) / 30, 'maximum zoom should materially narrow the real map viewport');
  const mapPin = page.getByRole('button', { name: /地図上の1番目/ });
  const pinBox = await mapPin.boundingBox();
  assert.ok(pinBox && pinBox.width <= 34 && pinBox.height <= 34, 'map pins should remain visually small');
  await mapZoomGroup.getByRole('button', { name: '地図の拡大率をリセット' }).click();
  await mapZoomGroup.getByText('100%', { exact: true }).waitFor({ state: 'visible' });

  assert.equal(await page.getByRole('heading', { name: '沖縄の4日間の天気' }).count(), 0, 'Weather details must not crowd the home screen');

  await page.getByRole('tab', { name: /天気/ }).click();
  await page.getByRole('heading', { name: '沖縄の4日間の天気' }).waitFor({ state: 'visible' });
  const sunnyIcon = page.locator('img[src="/weather-icons/sunny.svg"]').first();
  await sunnyIcon.waitFor({ state: 'visible' });
  assert.equal(await sunnyIcon.getAttribute('alt'), '', 'Weather SVGs are decorative and should not duplicate the weather label');
  assert.equal(await page.locator('img[src^="/weather-icons/"]').count() >= 4, true, 'The forecast should use the existing weather SVG set');

  await page.getByRole('tab', { name: /日程/ }).click();
  // The schedule opens on the current trip day, so pick DAY 1 explicitly instead of depending on today's date.
  await page.getByRole('button', { name: /DAY 1/ }).click();
  await page.getByRole('heading', { name: '平和学習・那覇へ' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /DAY 2/ }).click();
  await page.getByRole('heading', { name: '体験学習' }).waitFor({ state: 'visible' });
  await page.getByText('班別・号車別の詳しい行程と当日の注意').click();
  await page.getByText('号車別コース（自分の号車を確認）').waitFor({ state: 'visible' });

  await page.getByRole('tab', { name: /準備/ }).click();
  await page.getByRole('heading', { name: '出発前の準備・持ち物' }).waitFor({ state: 'visible' });
    await page.getByRole('tab', { name: '服装' }).click();
  await page.getByRole('heading', { name: '服装ガイド' }).waitFor({ state: 'visible' });
  await page.locator('[data-outfit="sunny"][data-recommended="true"]').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: /12\/06 DAY 3/ }).click();
  await page.locator('[data-outfit="rainy"][data-recommended="true"]').waitFor({ state: 'visible' });
  await page.locator('svg[aria-label="雨の日の服装イラスト"]').waitFor({ state: 'visible' });

await page.getByRole('tab', { name: '空港・手荷物' }).click();
  await page.getByText('手荷物・別送荷物に入れられるもの').click();
  await page.getByText('モバイルバッテリーは必ず手荷物へ！').waitFor({ state: 'visible' });

  await page.getByRole('tab', { name: /ホテル・リンク/ }).click();
  await page.getByRole('heading', { name: 'ホテル・行動の注意' }).waitFor({ state: 'visible' });
  await page.getByRole('tab', { name: 'リンク集' }).click();
  await page.getByRole('link', { name: /リンク集を開く/ }).waitFor({ state: 'visible' });

  const hasHorizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert.equal(hasHorizontalOverflow, false, 'The mobile layout must not overflow horizontally');

  console.log('Okinawa ST tab navigation, weather SVGs, and mobile layout: OK');
} finally {
  await browser.close();
}

console.log('LIFF Okinawa ST routes: OK');
