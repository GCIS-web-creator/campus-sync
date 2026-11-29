import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getActiveLineBot } from '@/lib/line-bot-rotation';
import { applyCampusSyncFlexFooters } from '@/lib/line-flex-footer';
import { recordLineDeliveryResponse } from '@/lib/line-delivery-audit';
import { verifyAdminSessionRequest } from '@/lib/admin-auth';
import { ST_MODE_LIFF_URL } from '@/lib/st-mode/okinawa-st';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FlexLine = { time?: string; title: string; detail?: string };


async function verifyTemporaryTestAuthorization(request: Request): Promise<boolean> {
  let rawConfig = process.env.ST_MODE_TEST_BROADCAST_AUTH || '';
  try {
    const workerEnv = (await getCloudflareContext({ async: true }) as unknown as {
      env?: { ST_MODE_TEST_BROADCAST_AUTH?: string };
    }).env;
    if (typeof workerEnv?.ST_MODE_TEST_BROADCAST_AUTH === 'string') {
      rawConfig = workerEnv.ST_MODE_TEST_BROADCAST_AUTH;
    }
  } catch (error) {
    console.warn('ST Mode one-time auth could not load Cloudflare runtime bindings:', error instanceof Error ? error.name : 'unknown');
  }
  if (!rawConfig) {
    console.warn('ST Mode one-time auth rejected: runtime binding unavailable');
    return false;
  }

  let config: { key?: unknown; expiresAt?: unknown };
  try {
    config = JSON.parse(rawConfig);
  } catch {
    console.warn('ST Mode one-time auth rejected: invalid JSON configuration');
    return false;
  }

  if (typeof config.key !== 'string' || config.key.length < 48) {
    console.warn('ST Mode one-time auth rejected: invalid key configuration');
    return false;
  }
  const expiresAt = Number(config.expiresAt);
  const now = Math.floor(Date.now() / 1000);
  const remaining = expiresAt - now;
  // Allow clock skew between the GitHub runner and Cloudflare edge while still
  // rejecting expired credentials. CI deletes the random secret immediately.
  if (!Number.isSafeInteger(expiresAt) || remaining <= 0 || remaining > 3600) {
    console.warn('ST Mode one-time auth rejected: expiry window', Number.isFinite(remaining) ? remaining : 'invalid');
    return false;
  }

  const supplied = request.headers.get('x-campussync-st-mode-test') || '';
  const expectedBytes = Buffer.from(config.key);
  const suppliedBytes = Buffer.from(supplied);
  const matches = expectedBytes.length === suppliedBytes.length
    && expectedBytes.length > 0
    && timingSafeEqual(expectedBytes, suppliedBytes);
  if (!matches) {
    console.warn('ST Mode one-time auth rejected: bearer header mismatch', {
      expectedLength: expectedBytes.length,
      receivedLength: suppliedBytes.length,
    });
  }
  return matches;
}

function retryKey(): string {
  // Versioned key: this expanded five-card preview is a new test payload.
  const chars = createHash('sha256')
    .update('campussync:okinawa-st:day-1:official-account-test:v2:2026-12-04')
    .digest('hex')
    .slice(0, 32)
    .split('');
  chars[12] = '4';
  chars[16] = ((parseInt(chars[16], 16) & 3) | 8).toString(16);
  const value = chars.join('');
  return value.slice(0, 8) + '-' + value.slice(8, 12) + '-' + value.slice(12, 16) + '-' + value.slice(16, 20) + '-' + value.slice(20);
}

function buildFlex(input: {
  altText: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  rows: FlexLine[];
  note?: string;
  button?: { label: string; uri: string };
}): Record<string, unknown> {
  const rowContents: Record<string, unknown>[] = input.rows.map((row) => ({
    type: 'box',
    layout: 'vertical',
    spacing: 'xs',
    paddingAll: '10px',
    cornerRadius: '10px',
    backgroundColor: '#F1F5F9',
    contents: [
      {
        type: 'box',
        layout: 'horizontal',
        spacing: 'sm',
        alignItems: 'center',
        contents: [
          ...(row.time ? [{ type: 'text', text: row.time, size: 'sm', color: '#0E7490', weight: 'bold', flex: 0 }] : []),
          { type: 'text', text: row.title, size: 'sm', color: '#0F172A', weight: 'bold', wrap: true, flex: 1 },
        ],
      },
      ...(row.detail ? [{ type: 'text', text: row.detail, size: 'xs', color: '#475569', wrap: true }] : []),
    ],
  }));

  if (input.note) {
    rowContents.push({
      type: 'box',
      layout: 'vertical',
      paddingAll: '11px',
      cornerRadius: '10px',
      backgroundColor: '#FFF7ED',
      contents: [{ type: 'text', text: input.note, size: 'xs', color: '#9A3412', wrap: true }],
    });
  }

  return {
    type: 'flex',
    altText: input.altText,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#082F49',
        paddingAll: '18px',
        spacing: 'sm',
        contents: [
          { type: 'text', text: input.eyebrow, size: 'xs', color: '#67E8F9', weight: 'bold', wrap: true },
          { type: 'text', text: input.title, size: 'xl', color: '#FFFFFF', weight: 'bold', wrap: true },
          { type: 'text', text: input.subtitle, size: 'xs', color: '#BAE6FD', wrap: true },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '14px',
        spacing: 'sm',
        contents: rowContents,
      },
      ...(input.button ? {
        footer: {
          type: 'box',
          layout: 'vertical',
          paddingAll: '12px',
          backgroundColor: '#F8FAFC',
          contents: [{
            type: 'button',
            style: 'primary',
            color: '#0E7490',
            action: { type: 'uri', label: input.button.label, uri: input.button.uri },
          }],
        },
      } : {}),
    },
  };
}

function buildDayOneMessages(): Record<string, unknown>[] {
  const messages: Record<string, unknown>[] = [];

  messages.push(buildFlex({
    altText: '沖縄ST DAY 1｜羽田集合・JAL909・那覇到着',
    eyebrow: 'OKINAWA STUDY TOUR 2026  /  DAY 1',
    title: '羽田から沖縄へ',
    subtitle: '12月4日（金）｜空港・フライト',
    rows: [
      { time: '08:00', title: '羽田空港 第1ターミナル B1「太陽の塔」前 集合', detail: 'クラスごとに点呼。記名式の搭乗券と機内弁当を受け取る。' },
      { time: '08:15', title: '保安検査 → 搭乗口へ', detail: '上着・ブレザーを脱ぎ、金属付きベルトを外す。寄り道せず搭乗口へ。' },
      { time: '09:40', title: 'JAL909便 羽田発', detail: '機内で昼食（機内弁当）。搭乗券に印字された座席に座る。' },
      { time: '12:40', title: '那覇空港 着', detail: '荷物棚の忘れ物を確認し、前の人について移動する。' },
      { time: '13:20', title: '那覇空港 発（貸切バス・ガイド有）', detail: 'バス内点呼。元気にあいさつしよう。' },
    ],
    note: '搭乗券のQRコードと座席番号をスマホで撮影。羽田では刃物類の所持確認があります。',
  }));

  messages.push(buildFlex({
    altText: '沖縄ST DAY 1｜7組 A班の初日行程',
    eyebrow: 'DAY 1  /  CLASS 7',
    title: '7組｜A班の平和学習',
    subtitle: 'A班：1・3・5・7組',
    rows: [
      { time: '14:00〜15:10', title: 'ひめゆりの塔・ひめゆり平和祈念資料館', detail: 'クラスごとに黙祷。売店でのお土産購入は禁止（自動販売機は可）。' },
      { time: '15:20〜16:30', title: '平和祈念公園・平和の礎・那覇国際高校との班別交流', detail: 'エントランス広場で合流し、グループで見学。平和の火の前で記念撮影。写真はピースサインなし。' },
      { time: '17:30', title: '南西観光ホテル 到着', detail: '7組はA班の行程です。' },
      { time: '18:30〜19:20', title: '夕食（1部・11階）', detail: '1部は1・3組が10階、5・7組が11階。' },
    ],
    note: '平和祈念公園・ひめゆりの塔は追悼と平和学習の場です。静かな心で見学しよう。',
  }));

  messages.push(buildFlex({
    altText: '沖縄ST DAY 1｜8組 B班の初日行程',
    eyebrow: 'DAY 1  /  CLASS 8',
    title: '8組｜B班の平和学習',
    subtitle: 'B班：2・4・6・8組',
    rows: [
      { time: '14:10〜15:20', title: '平和祈念公園・平和の礎・那覇国際高校との班別交流', detail: 'エントランス広場で合流し、グループで見学。平和の火の前で記念撮影。8組が千羽鶴を献納。写真はピースサインなし。' },
      { time: '15:30〜16:40', title: 'ひめゆりの塔・ひめゆり平和祈念資料館', detail: 'クラスごとに黙祷。売店でのお土産購入は禁止（自動販売機は可）。' },
      { time: '17:40', title: '南西観光ホテル 到着', detail: '8組はB班の行程です。' },
      { time: '19:30〜20:20', title: '夕食（2部・11階）', detail: '2部は2・4組が10階、6・8組が11階。' },
    ],
    note: '7組（A班）とは見学順・ホテル到着・夕食時間が異なります。自分のクラスのカードを確認しよう。',
  }));

  messages.push(buildFlex({
    altText: '沖縄ST DAY 1｜ホテル到着後・夕食・点呼',
    eyebrow: 'DAY 1  /  HOTEL',
    title: 'ホテル到着後の予定',
    subtitle: '南西観光ホテル｜那覇市',
    rows: [
      { time: '着後', title: '別送荷物をロビーで受け取り、自室へ運ぶ', detail: 'カードキーは部屋に1枚。男子は階段、女子はエレベーター（部屋割り確定後）。' },
      { time: '18:30 / 19:30', title: '夕食（ホテル・ビュッフェ）', detail: '7組：18:30〜19:20（1部・11階）。8組：19:30〜20:20（2部・11階）。' },
      { time: '20:30', title: '室長会（会議室）', detail: '室長は筆記用具としおりを持参。' },
      { time: '22:15', title: '部屋会議（部屋に全員集合）', detail: '室長が連絡を伝え、明日の予定を確認。副室長は整理整頓・ゴミ確認。' },
      { time: '22:30 → 23:00', title: '点呼 → 消灯・就寝', detail: '部屋の移動は点呼まで。内鍵は絶対にかけない。体調不良は各階の先生へ。' },
    ],
    note: 'ホテルからの外出は禁止です。飲料水の購入可否は、ホテル別案内と先生の指示を確認してください。',
  }));

  messages.push(buildFlex({
    altText: '沖縄ST DAY 1｜出発前の確認と沖縄ST LIFFリンク',
    eyebrow: 'DAY 1  /  READY CHECK',
    title: '出発前にもう一度確認',
    subtitle: '学校配布の生徒用しおりに基づく案内',
    rows: [
      { title: '12月2日（水）朝', detail: '大きな荷物を1泊目のホテルへ発送。2〜4日目の私服などを準備。' },
      { title: 'モバイルバッテリー', detail: '学校のしおりでは手荷物のみ（別送不可）。機内では手元に置き、充電しない。' },
      { title: '手荷物にできないもの', detail: 'コードレスヘアアイロン・スプレー缶は手荷物・別送とも不可。はさみ・カッター・コンパスは手荷物不可。' },
      { title: '行動ルール', detail: '集合は5分前。学校行事中のSNS投稿は禁止。体験中は携帯電話・カメラを持参しない指定があります。' },
    ],
    note: '号車別の座席・2日目の体験名簿・食事リスト・感想フォームはリンク集から確認できます。',
    button: { label: '沖縄STモードを開く', uri: ST_MODE_LIFF_URL },
  }));

  const bubbles = messages.map((message) => message.contents).filter(Boolean);
  return [{
    type: 'flex',
    altText: '沖縄ST DAY 1｜羽田・7組A班・8組B班・ホテル・準備の5カード',
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  }];
}

export async function POST(request: Request) {
  if (!verifyAdminSessionRequest(request) && !(await verifyTemporaryTestAuthorization(request))) {
    return NextResponse.json({ success: false, message: 'Adminログインが必要です。' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const activeBot = await getActiveLineBot();
  if (!activeBot?.accessToken) {
    return NextResponse.json({ success: false, message: '現在使用中のLINE公式アカウントが設定されていません。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  const messages = applyCampusSyncFlexFooters(buildDayOneMessages());
  const key = retryKey();
  let response: Response;
  try {
    // Deliberately use only the official-account broadcast endpoint.
    // No group/room push helper or group/room destination API is called.
    response = await fetch('https://api.line.me/v2/bot/message/broadcast', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + activeBot.accessToken,
        'Content-Type': 'application/json',
        'X-Line-Retry-Key': key,
      },
      body: JSON.stringify({ messages }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    console.error('ST Mode DAY 1 test broadcast connection failed:', error instanceof Error ? error.name : 'unknown');
    return NextResponse.json({ success: false, message: 'LINE公式アカウントへの接続に失敗しました。' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  await recordLineDeliveryResponse(response, {
    channel: 'broadcast',
    destinationType: 'official_account',
    kind: 'okinawa_st_day1_test_v2',
    botSlot: activeBot.slot,
    accessToken: activeBot.accessToken,
    retryKey: key,
    deliveryBatchId: key,
    messages,
  });

  if (!response.ok && response.status !== 409) {
    return NextResponse.json({ success: false, message: 'LINE APIが5カードのFlexカルーセル配信を受け付けませんでした。', status: response.status }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }

  return NextResponse.json({
    success: true,
    alreadyAccepted: response.status === 409,
    botSlot: activeBot.slot,
    flexCount: messages.length,
    cardCount: 5,
    destination: 'official_account_friends_only',
    message: '初日分5カードのFlexカルーセルを、現在の公式アカウントの友だち向けに送信しました。登録済みグループ・ルームへの送信処理は実行していません。',
  }, { headers: { 'Cache-Control': 'no-store' } });
}
