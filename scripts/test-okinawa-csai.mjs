import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const [guide, webhook, itinerary, weatherRoute, stConfig] = await Promise.all([
  read('lib/st-mode/okinawa-csai.ts'),
  read('app/api/line-webhook/route.ts'),
  read('lib/st-mode/okinawa-st.ts'),
  read('app/api/st-mode/weather/route.ts'),
  read('lib/st-mode/okinawa-st.ts'),
]);

test('CSAI Okinawa mode requires the explicit CSAI prefix and accepts the compact Okinawa command', () => {
  const triggerLine = webhook.split(String.fromCharCode(10)).find(line => line.includes('const hasTrigger ='));
  assert.ok(triggerLine?.includes('沖縄'));
  assert.ok(triggerLine?.startsWith('    const hasTrigger = /^CSAI'));
  assert.match(webhook, /if \(!hasTrigger\) return;/);
  assert.match(webhook, /getOkinawaCsaiReply\(question, new Date\(\), getCampusSyncBaseUrl\(\)\)/);
});

test('the guide covers the core Okinawa trip needs and its quick replies keep the CSAI prefix', () => {
  for (const keyword of [
    'buildMenu', 'buildDayAnswer', 'buildPackingAnswer', 'buildFlightAnswer',
    'buildHotelAnswer', 'buildMealAnswer', 'buildWeatherAnswer',
    'buildEmergencyAnswer', 'buildTransportAnswer', 'buildLostItemAnswer',
    'buildSafetyEtiquetteAnswer', 'buildMoneyAnswer', 'buildActivityAnswer',
  ]) {
    assert.ok(guide.includes(keyword), 'missing Okinawa guidance category: ' + keyword);
  }
  assert.match(guide, /text: 'CSAI 沖縄/);
  assert.match(guide, /CSAI 沖縄 4日間の予定/);
});

test('the school itinerary contains the four trip dates, 7/8 class split, and public bus-course groups', () => {
  for (const value of [
    '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07',
    '7組', '8組', 'A班', 'B班', '1〜3号車', '4号車', '5〜8号車',
  ]) {
    assert.ok(itinerary.includes(value), 'shared itinerary is missing: ' + value);
  }
  assert.match(guide, /個人の号車割当は推測しません/);
  assert.match(guide, /個別ルートを推測しません|個人・班ごとの訪問先/);
});

test('the guide reuses the existing cached Naha weather endpoint rather than making a new external forecast request', () => {
  assert.match(guide, /new URL\('\/api\/st-mode\/weather', baseUrl\)/);
  assert.match(weatherRoute, /s-maxage=1800/);
  assert.match(weatherRoute, /api\.open-meteo\.com/);
});

test('packing, flight, hotel, meal, and emergency guidance preserve critical school and public safety rules', () => {
  assert.match(guide, /モバイルバッテリーは手荷物のみ/);
  assert.match(guide, /160Wh以下/);
  assert.match(guide, /JAL公式/);
  assert.match(guide, /ホテルからの外出は禁止/);
  assert.match(guide, /アレルギー/);
  assert.match(guide, /119/);
  assert.match(guide, /110/);
  assert.match(guide, /118/);
  assert.match(guide, /先生・添乗員/);
  assert.match(stConfig, /csaiIncluded: true/);
});

