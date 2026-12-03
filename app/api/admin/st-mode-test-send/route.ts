import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { getActiveLineBot } from '@/lib/line-bot-rotation';
import { applyCampusSyncFlexFooters } from '@/lib/line-flex-footer';
import { recordLineDeliveryResponse } from '@/lib/line-delivery-audit';
import { verifyAdminSessionRequest } from '@/lib/admin-auth';
import { pushLineMessagesToRegisteredChats } from '@/lib/line-group-chats';
import { ST_MODE_LIFF_URL } from '@/lib/st-mode/okinawa-st';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type FlexLine = { time?: string; title: string; detail?: string };


function verifyTemporaryTestAuthorization(request: Request): boolean {
  let rawConfig = process.env.ST_MODE_TEST_BROADCAST_AUTH || '';
  try {
    // Route handlers run inside the request's Worker context. Read secrets from
    // the synchronous request context so we don't fall back to Wrangler's local
    // platform proxy in the deployed Node.js runtime.
    const workerEnv = getCloudflareContext().env as { ST_MODE_TEST_BROADCAST_AUTH?: string };
    if (typeof workerEnv.ST_MODE_TEST_BROADCAST_AUTH === 'string') {
      rawConfig = workerEnv.ST_MODE_TEST_BROADCAST_AUTH;
    }
  } catch (error) {
    console.warn('ST Mode one-time auth could not load the request Worker context:', error instanceof Error ? error.name : 'unknown');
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


function groupBriefingRetryKey(): string {
  const chars = createHash('sha256')
    .update('campussync:okinawa-st:day-before:registered-groups:v1:2026-12-03')
    .digest('hex')
    .slice(0, 32)
    .split('');
  chars[12] = '4';
  chars[16] = ((parseInt(chars[16], 16) & 3) | 8).toString(16);
  const value = chars.join('');
  return value.slice(0, 8) + '-' + value.slice(8, 12) + '-' + value.slice(12, 16) + '-' + value.slice(16, 20) + '-' + value.slice(20);
}

/** One-time school-trip briefing, sent only to currently active registered group/room chats. */
function buildGroupBriefingMessages(): Record<string, unknown>[] {
  const cards = [
    buildFlex({
      altText: 'CampusSyncの沖縄STモードを更新しました',
      eyebrow: 'CAMPUSSYNC  /  OKINAWA STUDY TOUR 2026',
      title: '沖縄STモードに更新！',
      subtitle: '12月4日（金）出発｜明日から使えます',
      rows: [
        { title: '4日間の予定を確認', detail: '日ごとの行程、7組・8組の違い、飛行機、ホテル、食事、体験コースを案内します。' },
        { title: '出発前の準備も確認', detail: '持ち物、手荷物ルール、服装、天気、体調不良や困ったときの対応を確認できます。' },
        { title: '使い方', detail: 'トークで「CSAI」を付けて質問してください。' },
      ],
      note: '案内は学校配布の生徒用しおりをもとにしています。個人の座席・号車割当は先生の確定名簿を確認してください。',
      button: { label: '沖縄STモードを開く', uri: ST_MODE_LIFF_URL },
    }),
    buildFlex({
      altText: '沖縄STモードで質問できること',
      eyebrow: 'CSAI  /  HOW TO ASK',
      title: 'こんな質問ができます',
      subtitle: '「CSAI」の直後は空白なしでもOK',
      rows: [
        { title: 'CSAI12月4日の予定を教えて' },
        { title: 'CSAI12月4日の夜の予定を時刻順に教えて' },
        { title: 'CSAI那覇空港に到着した後はどうする？' },
        { title: 'CSAI帰りの飛行機は何時？' },
        { title: 'CSAI12月5日のバスごとの体験内容を全部教えて' },
        { title: 'CSAI4号車はどこで何をする？' },
      ],
      note: '続けて聞くときは「CSAIじゃあ2日目は？」「CSAIその次の日は？」のように聞けます。',
    }),
    buildFlex({
      altText: '12月4日の持ち物チェック',
      eyebrow: 'DAY 1  /  PACKING LIST',
      title: '明日の持ち物チェック',
      subtitle: '12月4日（金）｜服装は制服',
      rows: [
        { title: '制服', detail: 'ネクタイ・リボン着用。ブレザーは任意。' },
        { title: 'しおり・筆記用具・生徒証', detail: 'マイナ保険証、または保険資格情報を確認できる書類も。' },
        { title: '歯ブラシ・歯磨き粉・タオル', detail: 'ホテルに歯ブラシ・歯磨き粉の用意はありません。' },
        { title: 'ハンカチ・ティッシュ・折りたたみ傘', detail: '初日が雨でも長傘は不可。' },
        { title: 'マスク4枚以上・常備薬など', detail: '解熱剤・酔い止め等は必要に応じて自分で準備。学校から薬は配布されません。' },
        { title: '1日目の飲み物', detail: 'ペットボトルまたは水筒。水筒には記名。' },
        { title: 'スーツケースの鍵', detail: '12月2日に発送した大きな荷物に鍵をかけた場合。' },
      ],
      note: '羽田にはコロコロ付き旅行ケースを持って来ず、リュックかバッグで集合。バッグは3辺の合計115cm以内。',
    }),
    buildFlex({
      altText: '羽田空港の集合とJAL909便',
      eyebrow: 'DAY 1  /  HANEDA TO NAHA',
      title: '羽田集合・飛行機',
      subtitle: '羽田空港 第1ターミナル',
      rows: [
        { time: '08:00', title: 'B1「太陽の塔」前 集合完了', detail: 'クラスごとに点呼。搭乗券のQRコードと座席番号を撮影しておく。' },
        { time: '08:15', title: '保安検査 → 搭乗口へ', detail: '上着・ブレザーを脱ぎ、金属付きベルトを外す。寄り道せず移動。' },
        { time: '09:40', title: 'JAL909便 羽田発', detail: '機内で昼食（機内弁当）。搭乗券に印字された座席に座り、交換しない。' },
        { time: '12:40', title: '那覇空港 着' },
        { time: '13:20', title: '那覇空港 発（貸切バス・ガイド有）', detail: '荷物棚の忘れ物を確認し、前の人について移動。バス内で点呼。' },
      ],
      note: 'モバイルバッテリーは必ず手荷物へ。別送荷物に入れず、機内で充電しない。はさみ・カッター・コンパスは機内持込不可。コードレスヘアアイロン・スプレー缶は持込・別送とも不可。',
    }),
    buildFlex({
      altText: '7組 A班の12月4日初日行程',
      eyebrow: 'DAY 1  /  CLASS 7',
      title: '7組｜A班の行程',
      subtitle: 'A班：1・3・5・7組',
      rows: [
        { time: '14:00〜15:10', title: 'ひめゆりの塔・ひめゆり平和祈念資料館', detail: 'クラスごとに黙祷。売店でのお土産購入は禁止（自動販売機は可）。' },
        { time: '15:20〜16:30', title: '平和祈念公園・平和の礎・那覇国際高校との交流', detail: 'エントランス広場で合流し、グループで見学。最後に平和の火の前で記念撮影。' },
        { time: '17:30頃', title: '南西観光ホテル 到着' },
        { time: '18:30〜19:20', title: '夕食・1部（11階）', detail: '7組は11階の1部。' },
      ],
      note: '平和学習の場では静かに見学し、記念撮影でピースサインはしません。',
    }),
    buildFlex({
      altText: '8組 B班の12月4日初日行程',
      eyebrow: 'DAY 1  /  CLASS 8',
      title: '8組｜B班の行程',
      subtitle: 'B班：2・4・6・8組',
      rows: [
        { time: '14:10〜15:20', title: '平和祈念公園・平和の礎・那覇国際高校との交流', detail: 'エントランス広場で合流し、グループで見学。8組が千羽鶴を献納。' },
        { time: '15:30〜16:40', title: 'ひめゆりの塔・ひめゆり平和祈念資料館', detail: 'クラスごとに黙祷。売店でのお土産購入は禁止（自動販売機は可）。' },
        { time: '17:40頃', title: '南西観光ホテル 到着' },
        { time: '19:30〜20:20', title: '夕食・2部（11階）', detail: '8組は11階の2部。' },
      ],
      note: '7組（A班）とは見学順・ホテル到着・夕食の時間が違います。自分のクラスのカードを見てください。',
    }),
    buildFlex({
      altText: '南西観光ホテル到着後の夜の予定',
      eyebrow: 'DAY 1  /  HOTEL NIGHT',
      title: 'ホテル到着後・夜の予定',
      subtitle: '南西観光ホテル',
      rows: [
        { time: '着後', title: '別送荷物を受け取り、自室へ運ぶ', detail: 'カードキーは部屋に1枚。' },
        { time: '20:30', title: '室長会（会議室）', detail: '室長は筆記用具としおりを持参。' },
        { time: '22:15', title: '部屋会議（部屋に全員集合）', detail: '室長は連絡と翌日の予定確認。副室長は整理整頓・ゴミ確認。' },
        { time: '22:30', title: '点呼' },
        { time: '23:00', title: '消灯・就寝' },
      ],
      note: '部屋の移動は点呼まで。内鍵は絶対にかけないこと。体調不良は各階の先生へ。先生の指示を最優先にしてください。',
    }),
    buildFlex({
      altText: '平和学習と那覇国際高校との交流のポイント',
      eyebrow: 'DAY 1  /  PEACE LEARNING',
      title: '初日に知っておきたいこと',
      subtitle: '平和学習・高校生交流',
      rows: [
        { title: 'ひめゆりの塔・資料館', detail: '亡くなった生徒・教師を悼む場所です。黙祷の後、館内は静かに見学。' },
        { title: '平和祈念公園・平和の礎', detail: '多くの人々を追悼する場所です。敬意をもって見学しましょう。' },
        { title: '那覇国際高校との交流', detail: '本校4名＋那覇国際高校1名のグループで見学し、学校生活や夢、平和への思いを語り合います。' },
        { title: '会話のテーマ', detail: '自分にとって平和とは？／学校の魅力は？／今頑張っていることは？／将来の夢は？' },
      ],
      note: 'すべての質問に答える必要はありません。相手の話を最後まで聞き、考えの違いを大切にしましょう。',
    }),
  ];
  return [{
    type: 'flex',
    altText: '沖縄ST出発前の8枚カード｜CSAI・持ち物・初日行程・平和学習',
    contents: { type: 'carousel', contents: cards.map(card => card.contents) },
  }];
}

export async function POST(request: Request) {
  if (!verifyAdminSessionRequest(request) && !verifyTemporaryTestAuthorization(request)) {
    return NextResponse.json({ success: false, message: 'Adminログインが必要です。' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  }

  const body = await request.json().catch(() => ({})) as { destination?: unknown } | null;
  const destination = body?.destination === 'groups' ? 'groups' : 'friends';
  const activeBot = await getActiveLineBot();
  if (!activeBot?.accessToken) {
    return NextResponse.json({ success: false, message: '現在使用中のLINE公式アカウントが設定されていません。' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }

  if (destination === 'groups') {
    const messages = buildGroupBriefingMessages();
    const key = groupBriefingRetryKey();
    const delivery = await pushLineMessagesToRegisteredChats(
      activeBot.accessToken,
      messages,
      key,
      'quick_notice',
      key,
    );
    const success = !delivery.lookupError && delivery.registered > 0 && delivery.sent === delivery.registered && delivery.failed === 0;
    return NextResponse.json({
      success,
      botSlot: activeBot.slot,
      flexCount: messages.length,
      cardCount: 8,
      destination: 'registered_active_groups_only',
      groupDelivery: delivery,
      message: success
        ? '沖縄STの8枚カードを有効な登録済みグループ・ルームだけに送信しました。公式アカウントの友だち向けBroadcastは行っていません。'
        : delivery.registered === 0
          ? '送信対象となる有効な登録済みグループがありません。'
          : 'グループ配信が一部または全部失敗しました。配信ログを確認してください。',
    }, { status: success ? 200 : 502, headers: { 'Cache-Control': 'no-store' } });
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
