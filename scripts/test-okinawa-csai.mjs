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

test('CSAI prefix accepts contiguous Japanese questions while remaining explicit', () => {
  const triggerLine = webhook.split(String.fromCharCode(10)).find(line => line.includes('const hasTrigger ='));
  assert.ok(triggerLine, 'missing CSAI trigger matcher');
  const literal = triggerLine.match(/const hasTrigger = (\/.+\/[a-z]+)\.test/);
  assert.ok(literal, 'could not read the actual trigger expression from the webhook');
  const parsed = literal[1].match(/^\/(.*)\/([a-z]+)$/);
  assert.ok(parsed, 'invalid trigger expression');
  const trigger = new RegExp(parsed[1], parsed[2]);
  const matches = message => trigger.test(message.normalize('NFKC').trim());

  assert.equal(matches('CSAI今日の学食'), true);
  assert.equal(matches('CSAI 今日の学食'), true);
  assert.equal(matches('CSAI：今日の学食'), true);
  assert.equal(matches('CSAI、今日の学食'), true);
  assert.equal(matches('CSAI沖縄の予定'), true);
  assert.equal(matches('CSAI'), true);
  assert.equal(matches('CSAIplease'), false);
  assert.equal(matches('今日の学食'), false);

  const compactQuestion = 'CSAI今日の学食'
    .replace(/^CSAI/iu, '')
    .replace(/^[\sへ:：,、-]+/u, '')
    .trim();
  assert.equal(compactQuestion, '今日の学食');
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


test('schedule intent is evaluated before generic hotel, meal, and etiquette topics', () => {
  const scheduleIndex = guide.indexOf('const asksSchedule =');
  const hotelIndex = guide.indexOf("if (/ホテル|宿泊|部屋|点呼");
  const mealIndex = guide.indexOf("if (/食事|夕食|朝食");
  const etiquetteIndex = guide.indexOf("if (/文化|マナー");
  assert.ok(scheduleIndex >= 0, 'missing schedule intent classifier');
  assert.ok(hotelIndex > scheduleIndex, 'hotel category is checked before schedule questions');
  assert.ok(mealIndex > scheduleIndex, 'meal category is checked before schedule questions');
  assert.ok(etiquetteIndex > scheduleIndex, 'etiquette category is checked before schedule questions');
  assert.match(guide, /function buildFourDayOverview/);
  assert.match(guide, /function buildDayOneClassAnswer/);
  assert.match(guide, /function buildFlightAnswer\(question: string\)/);
  assert.match(guide, /平和学習|ひめゆり/);
});

test('Okinawa questions use Flex Message replies and preserve follow-up buttons', () => {
  assert.match(webhook, /function buildOkinawaCsaiFlexMessage/);
  assert.match(webhook, /function replyOkinawaFlex/);
  assert.match(webhook, /kind: 'campus_ai_okinawa_flex'/);
  assert.ok(webhook.includes('const messages = applyCampusSyncFlexFooters([message]);'));
  const handlerStart = webhook.indexOf('const okinawaReply = await getOkinawaCsaiReply');
  const handlerEnd = webhook.indexOf('// 「CSAI ミニアプリ」', handlerStart);
  const handler = webhook.slice(handlerStart, handlerEnd);
  assert.match(handler, /await replyOkinawaFlex\(/);
  assert.doesNotMatch(handler, /await replyPlain\(/);
});

test('CSAI feature commands are not intercepted by assignment input sessions', () => {
  assert.match(webhook, /const isAnotherCsaiCommand =/);
  assert.match(webhook, /if \(isAnotherCsaiCommand && !isStartCommand\) return false;/);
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



test('four-day itinerary requests are not mistaken for Okinawa mode startup', () => {
  const dispatchStart = guide.indexOf('export async function getOkinawaCsaiReply');
  const dispatch = guide.slice(dispatchStart);
  const fourDay = dispatch.indexOf('if (/4日間|全日程|全行程|全体行程|4日分/.test(q)) return buildFourDayOverview();');
  const menu = dispatch.indexOf('return buildMenu();');
  assert.ok(fourDay >= 0, 'missing four-day itinerary intent');
  assert.ok(menu > fourDay, 'four-day intent must take precedence over the mode menu');
  assert.doesNotMatch(dispatch, /全部教えて.*buildMenu|buildMenu.*全部教えて/);
  assert.match(dispatch, /buildNextActionAnswer\(now\)/);
  assert.match(guide, /flexPages: ST_DAYS\.flatMap\(day => createDayFlexPages\(day\)\)/);
  assert.match(guide, /function createDayFlexPages/);
});

test('today and tomorrow are resolved from the Tokyo calendar date and explicit dates route to Okinawa schedules', () => {
  assert.match(guide, /function tokyoDateKey/);
  assert.match(guide, /addDays\(current, 1\)/);
  assert.match(guide, /relativeTripSchedule/);
  assert.match(guide, /12\[-\/\]\[4-7\]/);
  assert.match(guide, /flexPages: createDayFlexPages\(day\)/);
});

test('next itinerary shows only the nearest future todo from the current JST time', () => {
  assert.match(guide, /function getTokyoClockMinutes/);
  assert.match(guide, /function buildNextActionAnswer/);
  assert.match(guide, /total <= currentMinutes/);
  assert.match(guide, /const next = candidates\[0\]/);
  assert.match(guide, /最も近い次の予定を1件だけ表示/);
  assert.match(guide, /sections: \[\{ title: 'NEXT TODO', items: \[\{ time: next\.time, title: next\.title/);
});

test('Okinawa schedule Flex replies use colorful structured timeline bubbles and a multi-day carousel', () => {
  assert.match(webhook, /function buildOkinawaFlexBubble/);
  assert.match(webhook, /type: 'carousel'/);
  assert.match(webhook, /backgroundColor: accent/);
  assert.match(webhook, /NEXT TODO|item\.time/);
  assert.match(webhook, /flexPages\?: OkinawaFlexPage\[\]/);
});
