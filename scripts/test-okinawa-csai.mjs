import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { getOkinawaCsaiReply } from '../lib/st-mode/okinawa-csai.ts';
import { buildOkinawaCsaiFlexMessages } from '../lib/st-mode/okinawa-flex.ts';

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
  assert.match(webhook, /buildOkinawaCsaiFlexMessages/);
  assert.match(webhook, /function replyOkinawaFlex/);
  assert.match(webhook, /kind: 'campus_ai_okinawa_flex'/);
  assert.match(webhook, /const messages = buildOkinawaCsaiFlexMessages\(question, reply\)/);
  assert.match(webhook, /isAnotherCsaiCommand.*mini.test/);
  const handlerStart = webhook.indexOf('const okinawaReply = await getOkinawaCsaiReply');
  const handlerEnd = webhook.indexOf('// 「CSAI ミニアプリ」', handlerStart);
  const handler = webhook.slice(handlerStart, handlerEnd);
  assert.match(handler, /await replyOkinawaFlex\(/);
  assert.doesNotMatch(handler, /await replyPlain\(/);
});

test('CSAI feature commands are not intercepted by assignment input sessions', () => {
  assert.match(webhook, /const isAnotherCsaiCommand =/);
  assert.match(webhook, /if \(isAnotherCsaiCommand && !isStartCommand\) return false;/);
  const miniStart = webhook.indexOf('async function handleLineMiniTestRegistration');
  const miniEnd = webhook.indexOf('async function handleLineAssignmentContribution', miniStart);
  assert.match(webhook.slice(miniStart, miniEnd), /isAnotherCsaiCommand/);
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
  assert.match(webhook, /buildOkinawaCsaiFlexMessages/);
  assert.match(webhook, /kind: 'campus_ai_okinawa_flex'/);
  assert.match(webhook, /await replyOkinawaFlex/);
  assert.match(guide, /flexPages: ST_DAYS\\.flatMap/);

});


const PRE_TRIP = new Date('2026-12-03T08:00:00.000Z'); // 17:00 JST on Dec 3
const DAY_1 = new Date('2026-12-04T01:00:00.000Z'); // 10:00 JST on Dec 4
const DAY_2 = new Date('2026-12-05T01:00:00.000Z'); // 10:00 JST on Dec 5
const DAY_3 = new Date('2026-12-06T01:00:00.000Z'); // 10:00 JST on Dec 6
const DAY_4 = new Date('2026-12-07T01:00:00.000Z'); // 10:00 JST on Dec 7

async function answer(question, now = PRE_TRIP) {
  const result = await getOkinawaCsaiReply(question, now);
  assert.ok(result, 'question was not routed to Okinawa CSAI: ' + question);
  return result;
}

test('focused first-day event questions return only the requested school event', async () => {
  const reply = await answer('那覇国際高校との交流は何時？');
  assert.match(reply.text, /15:20〜16:30/);
  assert.match(reply.text, /14:10〜15:20/);
  assert.match(reply.text, /那覇国際高校/);
  assert.doesNotMatch(reply.text, /08:00|09:40|室長会|夕食/);
  assert.equal(reply.flexPages?.length, 2);
  for (const page of reply.flexPages || []) {
    const serialized = JSON.stringify(page);
    assert.match(serialized, /那覇国際高校/);
    assert.doesNotMatch(serialized, /ひめゆりの塔|南西観光ホテル着|夕食/);
  }
});

test('class difference questions return both classes and never invent the reason for the rotation', async () => {
  const reply = await answer('7組と8組で平和学習の順番が違うのはなぜ？');
  assert.match(reply.text, /7組/);
  assert.match(reply.text, /8組/);
  assert.match(reply.text, /14:00〜15:10/);
  assert.match(reply.text, /14:10〜15:20/);
  assert.match(reply.text, /具体的な理由までは、行程表に記載されていません/);
  assert.doesNotMatch(reply.text, /移動時間を調整|混雑を避けるため|バスの都合/);
  assert.equal(reply.flexPages?.length, 2);
});

test('hotel arrival with no class named displays both 7組 and 8組 arrival times', async () => {
  const reply = await answer('ホテルには何時に到着する？');
  assert.match(reply.text, /7組/);
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /8組/);
  assert.match(reply.text, /17:40/);
});

test('hotel arrival difference returns both classes but only hotel-arrival events', async () => {
  const reply = await answer('7組と8組のホテル到着時刻の違いは？');
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /17:40/);
  assert.doesNotMatch(reply.text, /ひめゆり|那覇国際高校|夕食|室長会/);
});

test('first-day dinner comparison includes start/end, floor, and class-specific times', async () => {
  const comparison = await answer('7組と8組の夕食時刻の違いを教えて');
  assert.match(comparison.text, /18:30〜19:20/);
  assert.match(comparison.text, /19:30〜20:20/);
  assert.match(comparison.text, /11階/);
  assert.doesNotMatch(comparison.text, /17:30|17:40|平和祈念公園/);

  const oneClass = await answer('7組の夕食は何時から？何階？');
  assert.match(oneClass.text, /18:30〜19:20/);
  assert.match(oneClass.text, /11階/);
  assert.doesNotMatch(oneClass.text, /19:30〜20:20|8組/);
});

test('room leader meeting is scoped to the requested/current date, not a different day', async () => {
  const day1 = await answer('室長会は何時？', PRE_TRIP);
  assert.match(day1.text, /12月4日/);
  assert.match(day1.text, /20:30/);
  assert.doesNotMatch(day1.text, /20:40|20:00/);

  const explicitDay1FromDay2 = await answer('12/4の室長会は何時？', DAY_2);
  assert.match(explicitDay1FromDay2.text, /20:30/);
  assert.doesNotMatch(explicitDay1FromDay2.text, /20:40|20:00/);

  const day2 = await answer('室長会は何時？', DAY_2);
  assert.match(day2.text, /12月5日/);
  assert.match(day2.text, /20:40/);
  assert.doesNotMatch(day2.text, /20:30|20:00/);

  const day3 = await answer('室長会は何時？', DAY_3);
  assert.match(day3.text, /12月6日/);
  assert.match(day3.text, /20:00/);
  assert.doesNotMatch(day3.text, /20:30|20:40/);

  const day4 = await answer('室長会は何時？', DAY_4);
  assert.match(day4.text, /12月7日/);
  assert.match(day4.text, /この日の共通行程表には、この予定の時刻は記載されていません/);
  assert.doesNotMatch(day4.text, /20:30|20:40|20:00/);
});

test('other room timeline items are expanded and filtered for the selected day only', async () => {
  const day1 = await answer('12月4日の部屋会議は何時？', DAY_2);
  assert.match(day1.text, /22:15/);
  assert.doesNotMatch(day1.text, /22:30|23:00|22:15.*翌日/);

  const day2 = await answer('部屋会議は何時？', DAY_2);
  assert.match(day2.text, /12月5日/);
  assert.match(day2.text, /22:15/);

  const day3 = await answer('点呼は何時？', DAY_3);
  assert.match(day3.text, /12月6日/);
  assert.match(day3.text, /22:30/);
});

test('hotel arrival on day two lists the vehicle-specific arrival times, not day one', async () => {
  const reply = await answer('ホテルには何時に到着する？', DAY_2);
  assert.match(reply.text, /17:20頃/);
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /17:25/);
  assert.doesNotMatch(reply.text, /17:40|南西観光ホテル/);
});

test('class-only schedule questions during the trip use the current Tokyo date', async () => {
  const reply = await answer('7組と8組の夕食時刻の違いは？', DAY_2);
  assert.match(reply.text, /12月5日/);
  assert.doesNotMatch(reply.text, /12月4日|18:30〜19:20|19:30〜20:20/);
  assert.match(reply.text, /18:00〜/);
});

test('four-day overview keeps all itinerary pages and sends several LINE-safe carousels', async () => {
  const reply = await answer('CSAI 沖縄旅行の全日程を時刻順に詳しく教えて');
  assert.equal(reply.flexPages?.length, 13, 'all 13 generated day, class, and vehicle cards must be present');
  assert.ok(reply.flexPages?.some(page => /4日目/.test(page.title) && /2\/2/.test(page.title)),
    'the fourth day second page must not be truncated');

  const messages = buildOkinawaCsaiFlexMessages('沖縄旅行の全日程', reply);
  assert.ok(messages.length <= 5, 'LINE reply API accepts up to five message objects');
  const bubbleGroups = messages.map(message => {
    const contents = message.contents;
    assert.ok(contents && typeof contents === 'object');
    const node = contents;
    return node.type === 'carousel' ? node.contents : [node];
  });
  assert.equal(bubbleGroups.flat().length, 13, 'every itinerary card must be included exactly once');
  for (let index = 0; index < messages.length; index += 1) {
    const size = new TextEncoder().encode(JSON.stringify(messages[index])).byteLength;
    assert.ok(size <= 50 * 1024, 'carousel ' + index + ' exceeds LINE 50 KB JSON limit: ' + size);
    assert.ok(bubbleGroups[index].length <= 4, 'carousel chunk is unexpectedly large');
  }
  assert.deepEqual(messages.at(-1).quickReply.items.length, reply.quickReplies.length);
  for (const earlier of messages.slice(0, -1)) assert.equal(earlier.quickReply, undefined);
});

test('plain questions without Okinawa word are routed to the trip timetable during the trip window', async () => {
  assert.ok(await getOkinawaCsaiReply('室長会は何時？', PRE_TRIP));
  assert.ok(await getOkinawaCsaiReply('7組と8組のホテル到着時刻の違いは？', PRE_TRIP));
  assert.ok(await getOkinawaCsaiReply('那覇国際高校との交流は何時？', PRE_TRIP));
  assert.equal(await getOkinawaCsaiReply('室長会は何時？', new Date('2026-12-08T01:00:00.000Z')), null);
});


const PRE_TRIP = new Date('2026-12-03T08:00:00.000Z'); // 17:00 JST on Dec 3
const DAY_1 = new Date('2026-12-04T01:00:00.000Z'); // 10:00 JST on Dec 4
const DAY_2 = new Date('2026-12-05T01:00:00.000Z'); // 10:00 JST on Dec 5
const DAY_3 = new Date('2026-12-06T01:00:00.000Z'); // 10:00 JST on Dec 6
const DAY_4 = new Date('2026-12-07T01:00:00.000Z'); // 10:00 JST on Dec 7

async function answer(question, now = PRE_TRIP) {
  const result = await getOkinawaCsaiReply(question, now);
  assert.ok(result, 'question was not routed to Okinawa CSAI: ' + question);
  return result;
}

test('focused first-day event questions return only the requested school event', async () => {
  const reply = await answer('那覇国際高校との交流は何時？');
  assert.match(reply.text, /15:20〜16:30/);
  assert.match(reply.text, /14:10〜15:20/);
  assert.match(reply.text, /那覇国際高校/);
  assert.doesNotMatch(reply.text, /08:00|09:40|室長会|夕食/);
  assert.equal(reply.flexPages?.length, 2);
  for (const page of reply.flexPages || []) {
    const serialized = JSON.stringify(page);
    assert.match(serialized, /那覇国際高校/);
    assert.doesNotMatch(serialized, /ひめゆりの塔|南西観光ホテル着|夕食/);
  }
});

test('class difference questions return both classes and do not invent the reason for the rotation', async () => {
  const reply = await answer('7組と8組で平和学習の順番が違うのはなぜ？');
  assert.match(reply.text, /7組/);
  assert.match(reply.text, /8組/);
  assert.match(reply.text, /14:00〜15:10/);
  assert.match(reply.text, /14:10〜15:20/);
  assert.match(reply.text, /具体的な理由までは、行程表に記載されていません/);
  assert.doesNotMatch(reply.text, /移動時間を調整|混雑を避けるため|バスの都合/);
  assert.equal(reply.flexPages?.length, 2);
});

test('hotel arrival without a class name displays both first-day class times', async () => {
  const reply = await answer('ホテルには何時に到着する？');
  assert.match(reply.text, /7組/);
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /8組/);
  assert.match(reply.text, /17:40/);
});

test('hotel arrival difference returns both classes but only hotel-arrival events', async () => {
  const reply = await answer('7組と8組のホテル到着時刻の違いは？');
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /17:40/);
  assert.doesNotMatch(reply.text, /ひめゆり|那覇国際高校|夕食|室長会/);
});

test('first-day dinner comparison includes start/end, floor, and class-specific times', async () => {
  const comparison = await answer('7組と8組の夕食時刻の違いを教えて');
  assert.match(comparison.text, /18:30〜19:20/);
  assert.match(comparison.text, /19:30〜20:20/);
  assert.match(comparison.text, /11階/);
  assert.doesNotMatch(comparison.text, /17:30|17:40|平和祈念公園/);

  const oneClass = await answer('7組の夕食は何時から？何階？');
  assert.match(oneClass.text, /18:30〜19:20/);
  assert.match(oneClass.text, /11階/);
  assert.doesNotMatch(oneClass.text, /19:30〜20:20|8組/);
});

test('room leader meeting is scoped to the requested/current date, not a different day', async () => {
  const day1 = await answer('室長会は何時？', PRE_TRIP);
  assert.match(day1.text, /12月4日/);
  assert.match(day1.text, /20:30/);
  assert.doesNotMatch(day1.text, /20:40|20:00/);

  const explicitDay1FromDay2 = await answer('12/4の室長会は何時？', DAY_2);
  assert.match(explicitDay1FromDay2.text, /20:30/);
  assert.doesNotMatch(explicitDay1FromDay2.text, /20:40|20:00/);

  const day2 = await answer('室長会は何時？', DAY_2);
  assert.match(day2.text, /12月5日/);
  assert.match(day2.text, /20:40/);
  assert.doesNotMatch(day2.text, /20:30|20:00/);

  const day3 = await answer('室長会は何時？', DAY_3);
  assert.match(day3.text, /12月6日/);
  assert.match(day3.text, /20:00/);
  assert.doesNotMatch(day3.text, /20:30|20:40/);

  const day4 = await answer('室長会は何時？', DAY_4);
  assert.match(day4.text, /12月7日/);
  assert.match(day4.text, /この日の共通行程表には、この予定の時刻は記載されていません/);
  assert.doesNotMatch(day4.text, /20:30|20:40|20:00/);
});

test('other room timeline items are expanded and filtered for the selected day only', async () => {
  const day1 = await answer('12月4日の部屋会議は何時？', DAY_2);
  assert.match(day1.text, /22:15/);
  assert.doesNotMatch(day1.text, /22:30|23:00/);

  const day2 = await answer('部屋会議は何時？', DAY_2);
  assert.match(day2.text, /12月5日/);
  assert.match(day2.text, /22:15/);

  const day3 = await answer('点呼は何時？', DAY_3);
  assert.match(day3.text, /12月6日/);
  assert.match(day3.text, /22:30/);
});

test('hotel arrival on day two lists vehicle-specific arrival times, not day one', async () => {
  const reply = await answer('ホテルには何時に到着する？', DAY_2);
  assert.match(reply.text, /17:20頃/);
  assert.match(reply.text, /17:30/);
  assert.match(reply.text, /17:25/);
  assert.doesNotMatch(reply.text, /17:40|南西観光ホテル/);
});

test('class-only questions during the trip use the current Tokyo date', async () => {
  const reply = await answer('7組と8組の夕食時刻の違いは？', DAY_2);
  assert.match(reply.text, /12月5日/);
  assert.doesNotMatch(reply.text, /12月4日|18:30〜19:20|19:30〜20:20/);
  assert.match(reply.text, /18:00〜/);
});

test('the full itinerary preserves all pages and emits LINE-safe carousel chunks', async () => {
  const reply = await answer('沖縄旅行の全日程を時刻順に詳しく教えて');
  assert.equal(reply.flexPages?.length, 13, 'all day, class, and vehicle cards must be present');
  assert.ok(reply.flexPages?.some(page => /4日目/.test(page.title) && /2\/2/.test(page.title)),
    'the fourth day second page must not be truncated');

  const messages = buildOkinawaCsaiFlexMessages('沖縄旅行の全日程', reply);
  assert.ok(messages.length <= 5, 'LINE reply API accepts up to five message objects');
  const bubbleGroups = messages.map(message => {
    const contents = message.contents;
    assert.ok(contents && typeof contents === 'object');
    const node = contents;
    return node.type === 'carousel' ? node.contents : [node];
  });
  assert.equal(bubbleGroups.flat().length, 13, 'every itinerary card must be included exactly once');
  for (let index = 0; index < messages.length; index += 1) {
    const size = new TextEncoder().encode(JSON.stringify(messages[index])).byteLength;
    assert.ok(size <= 50 * 1024, 'carousel ' + index + ' exceeds the 50 KB JSON limit: ' + size);
    assert.ok(bubbleGroups[index].length <= 4, 'carousel chunk is unexpectedly large');
  }
  assert.deepEqual(messages.at(-1).quickReply.items.length, reply.quickReplies.length);
  for (const earlier of messages.slice(0, -1)) assert.equal(earlier.quickReply, undefined);
});

test('Okinawa schedule topics without the word Okinawa are routed during the trip window only', async () => {
  assert.ok(await getOkinawaCsaiReply('室長会は何時？', PRE_TRIP));
  assert.ok(await getOkinawaCsaiReply('7組と8組のホテル到着時刻の違いは？', PRE_TRIP));
  assert.ok(await getOkinawaCsaiReply('那覇国際高校との交流は何時？', PRE_TRIP));
  assert.equal(await getOkinawaCsaiReply('室長会は何時？', new Date('2026-12-08T01:00:00.000Z')), null);
});
