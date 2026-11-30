import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Node 22's native TS loader treats .ts module format differently from Next's
// bundler. Transpile this small, pure module plus its data dependency to a
// temporary ESM directory so the tests execute the same source logic.
const moduleDir = new URL('../lib/st-mode/', import.meta.url);
const tempDir = await mkdtemp(join(tmpdir(), 'campus-sync-okinawa-csai-'));
const transpileFile = async (sourceUrl, outputName, replacements = []) => {
  let source = await readFile(sourceUrl, 'utf8');
  for (const [from, to] of replacements) source = source.replaceAll(from, to);
  const result = ts.transpileModule(source, {
    fileName: sourceUrl.pathname,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      verbatimModuleSyntax: true,
    },
    reportDiagnostics: true,
  });
  const errors = (result.diagnostics || []).filter(item => item.category === ts.DiagnosticCategory.Error);
  const diagnostics = errors.map(item => {
    const position = item.file && item.start !== undefined
      ? item.file.getLineAndCharacterOfPosition(item.start)
      : null;
    const where = position ? ':' + (position.line + 1) + ':' + (position.character + 1) : '';
    return sourceUrl.pathname + where + ' ' + ts.flattenDiagnosticMessageText(item.messageText, '\\n');
  });
  assert.equal(errors.length, 0, diagnostics.join('\\n'));
  const destination = join(tempDir, outputName);
  await writeFile(destination, result.outputText, 'utf8');
  return destination;
};
const itineraryModule = await transpileFile(new URL('okinawa-st.ts', moduleDir), 'okinawa-st.mjs');
const csaiModule = await transpileFile(
  new URL('okinawa-csai.ts', moduleDir),
  'okinawa-csai.mjs',
  [['./okinawa-st.ts', './okinawa-st.mjs']],
);
const { getOkinawaCsaiReply } = await import(pathToFileURL(csaiModule).href);
void itineraryModule;
test('temporary Okinawa CSAI test bundle is removed', async t => {
  t.after(() => rm(tempDir, { recursive: true, force: true }));
  assert.equal(typeof getOkinawaCsaiReply, 'function');
});

const beforeTrip = new Date('2026-11-30T12:00:00+09:00');

test('ordinary non-Okinawa CSAI questions stay outside Okinawa mode', async () => {
  assert.equal(await getOkinawaCsaiReply('今日の課題を教えて', beforeTrip), null);
});

test('Okinawa mode returns a useful menu and CSAI-prefixed quick replies', async () => {
  const reply = await getOkinawaCsaiReply('沖縄', beforeTrip);
  assert.ok(reply);
  assert.match(reply.text, /CSAI 沖縄モード/);
  for (const keyword of ['4日間', '飛行機', '荷造り', '号車', 'ホテル', '天気', '緊急時', '文化']) {
    assert.ok(reply.text.includes(keyword), 'menu should mention ' + keyword);
  }
  assert.ok(reply.quickReplies.length >= 6);
  assert.ok(reply.quickReplies.every(item => item.text.startsWith('CSAI 沖縄 ')));
});

test('DAY 1 answer uses the published timetable and Haneda/JAL909 details', async () => {
  const reply = await getOkinawaCsaiReply('沖縄 12月4日の予定', beforeTrip);
  assert.ok(reply);
  for (const keyword of ['08:00', '羽田空港 第1ターミナル', '09:40', 'JAL909', '12:40', '那覇空港']) {
    assert.ok(reply.text.includes(keyword), 'DAY 1 response should include ' + keyword);
  }
});

test('DAY 1 provides the correct shared 7組 and 8組 split', async () => {
  const seven = await getOkinawaCsaiReply('沖縄 12月4日 7組の予定', beforeTrip);
  const eight = await getOkinawaCsaiReply('沖縄 12月4日 8組の予定', beforeTrip);
  assert.ok(seven && eight);
  assert.match(seven.text, /7組｜A班/);
  assert.match(seven.text, /18:30/);
  assert.match(eight.text, /8組｜B班/);
  assert.match(eight.text, /19:30/);
});

test('DAY 2 can answer a specific bus-course question without inventing a student assignment', async () => {
  const carFour = await getOkinawaCsaiReply('沖縄 2日目 4号車の体験', beforeTrip);
  assert.ok(carFour);
  assert.match(carFour.text, /4号車の共通コース/);
  assert.match(carFour.text, /清流リバートレッキング/);
  assert.match(carFour.text, /ビーチサンダル不可/);

  const all = await getOkinawaCsaiReply('沖縄 2日目の号車別体験', beforeTrip);
  assert.ok(all);
  for (const keyword of ['1〜3号車', '4号車', '5〜8号車']) {
    assert.ok(all.text.includes(keyword), 'all-course overview should include ' + keyword);
  }
});

test('DAY 3 does not reveal or invent personal taxi itineraries', async () => {
  const reply = await getOkinawaCsaiReply('沖縄 3日目のタクシー班別研修の行程', beforeTrip);
  assert.ok(reply);
  assert.match(reply.text, /提出済みで担任の先生が確認した自分の行程表/);
  assert.match(reply.text, /推測/);
  assert.doesNotMatch(reply.text, /個人宅|自宅住所|位置情報/);
});

test('Japanese day-number phrasing maps to the correct trip day, not a calendar date', async () => {
  const dayFour = await getOkinawaCsaiReply('沖縄 4日目の予定', beforeTrip);
  assert.ok(dayFour);
  assert.match(dayFour.text, /14:20/);
  assert.match(dayFour.text, /JAL914/);
});

test('DAY 4 includes the airport meeting, roll call, and JAL914 times', async () => {
  const reply = await getOkinawaCsaiReply('沖縄 12月7日 帰りの集合時刻', beforeTrip);
  assert.ok(reply);
  for (const keyword of ['14:20', '14:30', 'JAL914', '15:45', '18:00']) {
    assert.ok(reply.text.includes(keyword), 'DAY 4 response should include ' + keyword);
  }
});

test('packing and flight answers keep school rules visible', async () => {
  const packing = await getOkinawaCsaiReply('沖縄 持ち物', beforeTrip);
  assert.ok(packing);
  assert.match(packing.text, /モバイルバッテリー/);
  assert.match(packing.text, /手荷物のみ/);
  assert.match(packing.text, /スプレー缶/);

  const battery = await getOkinawaCsaiReply('沖縄 飛行機 モバイルバッテリーのルール', beforeTrip);
  assert.ok(battery);
  assert.match(battery.text, /160Wh/);
  assert.match(battery.text, /JAL公式/);
});

test('hotel and meal guidance preserves teacher instructions and allergy caution', async () => {
  const hotel = await getOkinawaCsaiReply('沖縄 ホテルのルール', beforeTrip);
  assert.ok(hotel);
  assert.match(hotel.text, /ホテルからの外出は禁止/);
  assert.match(hotel.text, /点呼時刻以降は部屋を出ない/);
  assert.match(hotel.text, /内鍵/);

  const meals = await getOkinawaCsaiReply('沖縄 食事の時間', beforeTrip);
  assert.ok(meals);
  assert.match(meals.text, /アレルギー/);
  assert.match(meals.text, /先生・会場スタッフへ確認/);
});

test('emergency guidance points students to adults and official emergency numbers', async () => {
  const reply = await getOkinawaCsaiReply('沖縄 体調不良や緊急時', beforeTrip);
  assert.ok(reply);
  for (const item of ['先生・添乗員', '119', '110', '118', '気象庁']) {
    assert.ok(reply.text.includes(item), 'emergency answer should include ' + item);
  }
});

test('weather guidance returns all four trip days and labels forecast estimates', async (t) => {
  const originalFetch = globalThis.fetch;
  const dates = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];
  globalThis.fetch = async () => new Response(JSON.stringify({
    location: '沖縄県那覇市周辺',
    updatedAt: '2026-11-30T03:00:00.000Z',
    source: 'Open-Meteo',
    days: dates.map((date, index) => ({
      date,
      weatherCode: [0, 2, 61, 3][index],
      description: ['快晴', '晴れ時々くもり', '雨', 'くもり'][index],
      highC: [24, 23, 22, 23][index],
      lowC: [19, 18, 18, 18][index],
      precipitationProbabilityMax: [10, 20, 70, 30][index],
      precipitationTotalMm: [0, 0.2, 8.5, 1.2][index],
      windMaxKmh: [14, 18, 24, 20][index],
    })),
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  t.after(() => { globalThis.fetch = originalFetch; });

  const reply = await getOkinawaCsaiReply('沖縄 天気と服装', beforeTrip);
  assert.ok(reply);
  for (const label of ['12月4日', '12月5日', '12月6日', '12月7日']) {
    assert.ok(reply.text.includes(label), 'weather overview should include ' + label);
  }
  assert.match(reply.text, /那覇市周辺/);
  assert.match(reply.text, /先生・ガイドの最新案内/);
  assert.match(reply.text, /気象庁/);
});

