import {
  ST_CHECKLIST,
  ST_DAYS,
  ST_DAY_ONE_GROUP_SCHEDULES,
  ST_DAY_TWO_COURSES,
  ST_DAY_TWO_VEHICLE_EXPERIENCES,
  ST_HOTEL_RULES,
  ST_PRETRIP_GUIDANCE,
  ST_TRIP_LINK_COLLECTION,
} from './okinawa-st.ts';

export type OkinawaCsaiQuickReply = { label: string; text: string };
export type OkinawaCsaiFlexItem = { time?: string; title: string; details?: string };
export type OkinawaCsaiFlexPage = {
  dayNumber?: number;
  title: string;
  subtitle?: string;
  meta?: string;
  accentColor?: string;
  sections: Array<{ title: string; items: OkinawaCsaiFlexItem[] }>;
};
export type OkinawaCsaiReply = {
  text: string;
  quickReplies: OkinawaCsaiQuickReply[];
  flexPages?: OkinawaCsaiFlexPage[];
};

type ForecastDay = {
  date: string;
  weatherCode: number;
  highC: number | null;
  lowC: number | null;
  precipitationProbabilityMax: number | null;
  precipitationTotalMm: number;
  windMaxKmh: number | null;
};

const RESOURCES = {
  jalBaggage: 'https://www.jal.co.jp/jp/ja/dom/baggage/limit/',
  jalBattery: 'https://www.jal.co.jp/jp/ja/info/2026/other/260330/',
  nahaFlights: 'https://www.naha-airport.co.jp/flight/today/',
  jmaWarnings: 'https://www.jma.go.jp/bosai/warning/',
  jmaOkinawa: 'https://www.data.jma.go.jp/okinawa/',
  emergency: 'https://www.okinawastory.jp/about/knowledge/emergency_contact',
  yuiRail: 'https://www.yui-rail.co.jp/',
  materials: ST_TRIP_LINK_COLLECTION.url,
} as const;

const QUICK_REPLIES: OkinawaCsaiQuickReply[] = [
  { label: '今日・明日の予定', text: 'CSAI 沖縄 今日の予定' },
  { label: '4日間の行程', text: 'CSAI 沖縄 4日間の予定' },
  { label: '天気・服装', text: 'CSAI 沖縄 天気と服装' },
  { label: '持ち物・飛行機', text: 'CSAI 沖縄 持ち物と飛行機' },
  { label: '号車別体験', text: 'CSAI 沖縄 2日目の号車別体験' },
  { label: 'ホテル・食事', text: 'CSAI 沖縄 ホテルと食事' },
  { label: '体調・緊急時', text: 'CSAI 沖縄 体調不良や緊急時' },
  { label: '沖縄の豆知識', text: 'CSAI 沖縄 沖縄の文化と名物' },
];

const RESOURCE_TEXT = [
  '公式情報',
  '・気象庁（警報・注意報）：' + RESOURCES.jmaWarnings,
  '・沖縄気象台（沖縄の防災・天気）：' + RESOURCES.jmaOkinawa,
  '・那覇空港（当日の発着案内）：' + RESOURCES.nahaFlights,
  '・JAL（手荷物の制限）：' + RESOURCES.jalBaggage,
  '・JAL（モバイルバッテリーの2026年ルール）：' + RESOURCES.jalBattery,
  '・沖縄の緊急連絡先：' + RESOURCES.emergency,
].join('\n');

function normalize(value: string): string {
  return value.normalize('NFKC').replace(/[\s　]+/gu, '').toLowerCase();
}

function tokyoDateKey(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return String(values.year) + '-' + String(values.month) + '-' + String(values.day);
}

function addDays(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function shortDate(dateKey: string): string {
  const [, month, day] = dateKey.split('-').map(Number);
  return month + '月' + day + '日';
}

function createDayFlexPages(day: (typeof ST_DAYS)[number]): OkinawaCsaiFlexPage[] {
  const accentColors = ['#0F766E', '#2563EB', '#B45309', '#7C3AED'];
  const accent = accentColors[day.day - 1] || '#0F766E';
  const commonItems = day.day === 2
    ? [
        {
          time: '06:00 → 06:20 / 07:00',
          title: '起床・朝食',
          details: '06:00起床。1〜4号車は06:20、5〜8号車は07:00に朝食。食後に飲料水を1本受け取ります。',
        },
        {
          time: '07:30〜08:10 → 08:00 / 08:20',
          title: '部屋確認・荷物を持ってバスへ／南西観光ホテル発',
          details: '部屋確認が済んだら荷物をすべて持ち、号車ごとの乗車時刻に集合。バス内で点呼します。',
        },
        ...day.items.filter(item => /ホテル夕食|学年集会|室長会/.test(item.title)),
      ]
    : day.items;
  const chunks: Array<typeof commonItems> = [];
  if (day.day === 1 || day.day === 3 || day.day === 4) {
    for (let index = 0; index < commonItems.length; index += 5) {
      chunks.push(commonItems.slice(index, index + 5));
    }
  } else {
    chunks.push(commonItems);
  }

  const pages: OkinawaCsaiFlexPage[] = chunks.map((items, index) => ({
    dayNumber: day.day,
    title: day.day + '日目｜' + day.title + (chunks.length > 1 ? '（' + (index + 1) + '/' + chunks.length + '）' : ''),
    subtitle: shortDate(day.date) + '　' + day.subtitle,
    meta: day.hotel === '帰京日' ? '宿泊なし｜東京へ帰着' : '宿泊：' + day.hotel,
    accentColor: accent,
    sections: [{
      title: day.day === 2 ? '共通行程' : 'タイムライン',
      items: items.map(item => ({ time: item.time || '時間未指定', title: item.title, details: item.details })),
    }],
  }));

  if (day.day === 1) {
    for (const group of ST_DAY_ONE_GROUP_SCHEDULES) {
      pages.push({
        dayNumber: 1,
        title: '1日目｜' + group.group + 'の行程',
        subtitle: '12月4日（金）｜' + group.groupLabel,
        meta: '平和学習・ホテル到着・夕食',
        accentColor: accent,
        sections: [{
          title: group.group + '｜クラス別タイムライン',
          items: group.items.map(item => ({ time: item.time, title: item.title, details: item.details })),
        }],
      });
    }
  }

  if (day.day === 2) {
    for (const course of ST_DAY_TWO_COURSES) {
      const scheduledItems = day.items.filter(item => item.title.startsWith(course.vehicles + '：'));
      pages.push({
        dayNumber: 2,
        title: '2日目｜' + course.vehicles + 'の体験',
        subtitle: '12月5日（土）｜' + course.title,
        meta: '該当する号車の生徒向け',
        accentColor: accent,
        sections: [
          {
            title: '号車別タイムライン',
            items: scheduledItems.map(item => ({ time: item.time, title: item.title, details: item.details })),
          },
          {
            title: '体験時の注意',
            items: course.notes.map(note => ({ title: '準備・注意', details: note })),
          },
        ],
      });
    }
  }

  return pages;
}
function getExplicitDate(question: string): string | null {
  const normalized = question.normalize('NFKC').replaceAll('/', '-').replaceAll('.', '-');
  const match = normalized.match(/(?:2026年|2026-)?(?:12月|12-)(0?[4-7])日?/);
  if (!match) return null;
  const day = Number(match[1]);
  return day >= 4 && day <= 7 ? '2026-12-' + String(day).padStart(2, '0') : null;
}

function resolveFollowUpQuestion(question: string, previousDate?: string | null): string {
  const q = normalize(question);
  if (!previousDate || getExplicitDate(question) || /[1-4]日目|初日|最終日/.test(q)) return question;
  if (!/(?:その次の日|次の日|翌日|その翌日)/.test(q)) return question;
  const nextDate = addDays(previousDate, 1);
  return ST_DAYS.some(day => day.date === nextDate) ? nextDate + ' ' + question : question;
}

export function getOkinawaCsaiContextDate(question: string, now = new Date(), previousDate?: string | null): string | null {
  const resolvedQuestion = resolveFollowUpQuestion(question, previousDate);
  const explicit = getExplicitDate(resolvedQuestion);
  if (explicit) return explicit;
  const q = normalize(resolvedQuestion);
  if (/[1-4]日目|二日目|三日目|四日目|初日|最終日/.test(q)) {
    const day = getTripDay(resolvedQuestion, now);
    if (day) return day.date;
  }
  if (/[1-8]号車|号車別|バスごと.*体験|体験内容/.test(q)) return '2026-12-05';
  if (/那覇空港.*(?:後|あと)|到着した後|着いた後/.test(q)) return '2026-12-04';
  if (/帰り|復路|帰京|JAL914|羽田に着/.test(q)) return '2026-12-07';
  if (/ひめゆり|平和祈念|那覇国際高校|南西観光ホテル/.test(q)) return '2026-12-04';
  const today = tokyoDateKey(now);
  return ST_DAYS.some(item => item.date === today) ? today : (previousDate || null);
}

function getTripDay(question: string, now: Date) {
  const explicit = getExplicitDate(question);
  if (explicit) return ST_DAYS.find(day => day.date === explicit) ?? null;

  const q = normalize(question);
  const current = tokyoDateKey(now);

  // Explicit ordinal/relative-day language is a date selection, not a place-name hint.
  if (/4日目|四日目|最終日|帰京/.test(q)) return ST_DAYS[3];
  if (/3日目|三日目/.test(q)) return ST_DAYS[2];
  if (/2日目|二日目/.test(q)) return ST_DAYS[1];
  if (/1日目|初日/.test(q)) return ST_DAYS[0];

  if (/明後日|あさって/.test(q)) {
    return ST_DAYS.find(day => day.date === addDays(current, 2)) ?? null;
  }
  if (/明日|あした|あす|翌日/.test(q)) {
    return ST_DAYS.find(day => day.date === addDays(current, 1)) ?? null;
  }
  if (/今日|本日|現在|いま/.test(q)) {
    return ST_DAYS.find(day => day.date === current) ?? null;
  }

  // While the trip is in progress, today's date wins over place-name hints.
  const currentDay = ST_DAYS.find(day => day.date === current);
  if (currentDay) return currentDay;

  // Before departure or after the trip, uniquely named sites can identify their itinerary day.
  if (/ひめゆり|平和祈念|平和学習|平和の礎|那覇国際高校|jal909/.test(q)) return ST_DAYS[0];
  if (/美ら海|もとぶ元気村|リバートレッキング|ニライカナイ|4号車/.test(q)) return ST_DAYS[1];
  if (/タクシー|研修道場|58期生大会/.test(q)) return ST_DAYS[2];
  if (/道の駅かでな|国際通り|JAL914/.test(q)) return ST_DAYS[3];

  return ST_DAYS.find(day => day.date > current) ?? null;
}

function buildMenu(): OkinawaCsaiReply {
  return {
    text: [
      '🌺 CSAI 沖縄モードを起動しました。',
      '',
      '修学旅行中に必要な情報を、行程表と学校の案内を優先して答えます。',
      '',
      '【案内できること】',
      '・4日間の予定、集合・出発・帰着時刻',
      '・飛行機、空港、荷物、機内ルール',
      '・号車別の体験学習と必要な準備',
      '・ホテル、食事、部屋会議、点呼',
      '・沖縄の天気、服装、雨・風への備え',
      '・体調不良、災害、迷子、忘れ物への対応',
      '・沖縄の食べ物、文化、平和学習のマナー',
      '',
      '個人のタクシー行程や班別ルートは、誤案内防止のため推測しません。先生が確認した行程表を優先します。',
      '',
      '質問例：「CSAI 沖縄 4日目の集合時刻」「CSAI 沖縄 4号車の予定」「CSAI 沖縄 雨の日の持ち物」',
    ].join('\n'),
    quickReplies: QUICK_REPLIES,
  };
}


function buildFourDayOverview(): OkinawaCsaiReply {
  const lines = [
    '🗓️ 沖縄修学旅行｜4日間の全体行程',
    '2026年12月4日（金）〜12月7日（月）',
    '',
  ];

  for (const day of ST_DAYS) {
    lines.push(
      '【' + day.day + '日目｜' + shortDate(day.date) + '】' + day.title,
      day.subtitle,
      day.hotel === '帰京日' ? '宿泊：なし（帰京）' : '宿泊：' + day.hotel,
    );
    for (const item of day.items) {
      lines.push(
        '',
        '【' + (item.time || '時間未指定') + '】',
        item.title,
        ...(item.details ? [item.details] : []),
      );
    }
    if (day.day === 1) {
      for (const group of ST_DAY_ONE_GROUP_SCHEDULES) {
        lines.push('', '■ ' + group.group + '｜' + group.groupLabel);
        for (const item of group.items) lines.push('【' + item.time + '】' + item.title, item.details || '');
      }
    }
    if (day.day === 2) {
      for (const course of ST_DAY_TWO_COURSES) {
        lines.push('', '■ ' + course.vehicles + '｜' + course.title);
        lines.push(...course.items, ...course.notes.map(note => '注意：' + note));
      }
    }
  }

  return {
    text: lines.join('\n').slice(0, 4400),
    quickReplies: [
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
      { label: '次の行程', text: 'CSAI 次の行程' },
      { label: '1日目', text: 'CSAI 沖縄 12月4日の予定' },
      { label: '2日目', text: 'CSAI 沖縄 12月5日の予定' },
      { label: '3日目', text: 'CSAI 沖縄 12月6日の予定' },
      { label: '4日目', text: 'CSAI 沖縄 12月7日の予定' },
    ],
    flexPages: ST_DAYS.flatMap(day => createDayFlexPages(day)),
  };
}
function buildDayOneClassAnswer(question: string): OkinawaCsaiReply {
  const q = normalize(question);
  const comparesClasses = /7組.*8組|8組.*7組|両クラス|両方|違い|比較|比べ/.test(q);
  const selectedClass = /7組/.test(q) ? '7組' : /8組/.test(q) ? '8組' : '';
  const groups = comparesClasses || !selectedClass
    ? ST_DAY_ONE_GROUP_SCHEDULES
    : ST_DAY_ONE_GROUP_SCHEDULES.filter(group => group.group === selectedClass);

  const wantsHotelArrival = /ホテル.*(?:到着|着)|到着.*ホテル|到着時刻/.test(q);
  const wantsDinner = /夕食|夕飯|晩ご飯|晩ごはん/.test(q);
  const isNahaExchange = /那覇国際高校/.test(q);
  const isHimeyuri = /ひめゆり/.test(q);
  const isPeaceStone = /平和の礎/.test(q);
  const wantsPeaceOrder = /平和学習|平和祈念|平和の礎|那覇国際高校|交流|順番/.test(q);
  const asksWhy = /なぜ|どうして|理由/.test(q);

  const matchesQuestion = (title: string) => {
    if (isNahaExchange) return /那覇国際高校/.test(title);
    if (isHimeyuri) return /ひめゆり/.test(title);
    if (isPeaceStone) return /平和祈念公園|平和の礎/.test(title);
    if (wantsPeaceOrder) return /ひめゆり|平和祈念公園|平和の礎|那覇国際高校/.test(title);
    if (wantsHotelArrival) return /ホテル着/.test(title);
    if (wantsDinner) return /夕食/.test(title);
    return true;
  };

  const lines = ['🗓️ 12月4日（金）｜クラス別行程'];
  if (!groups.length) {
    return {
      text: '7組または8組のどちらの予定か教えてください。7組はA班、8組はB班です。',
      quickReplies: [
        { label: '7組（A班）', text: 'CSAI 沖縄 12月4日の7組の予定' },
        { label: '8組（B班）', text: 'CSAI 沖縄 12月4日の8組の予定' },
        { label: '両方を比較', text: 'CSAI 沖縄 12月4日の7組と8組の違い' },
      ],
    };
  }

  for (const group of groups) {
    const items = group.items.filter(item => matchesQuestion(item.title));
    lines.push('', '■ ' + group.group + '｜' + group.groupLabel);
    for (const item of items) {
      lines.push('【' + item.time + '】' + item.title);
      if (item.details) lines.push(item.details);
    }
  }

  if (asksWhy && wantsPeaceOrder) {
    lines.push(
      '',
      '【班の分け方について】',
      '行程表では7組がA班、8組がB班に分かれ、ひめゆりと平和祈念公園・平和の礎・那覇国際高校交流を異なる順番で回る予定です。',
      'ただし、順番を分けた具体的な理由までは、行程表に記載されていません。',
    );
  }

  return {
    text: lines.join('\n').slice(0, 3000),
    quickReplies: [
      { label: '平和学習の順番', text: 'CSAI 沖縄 12月4日の平和学習の順番' },
      { label: 'ホテル到着', text: 'CSAI 沖縄 12月4日のホテル到着時刻' },
      { label: '夕食の時間', text: 'CSAI 沖縄 12月4日の夕食時刻' },
      { label: '夜の予定', text: 'CSAI 沖縄 12月4日の室長会と消灯時刻' },
    ],
    flexPages: groups.map(group => ({
      dayNumber: 1,
      title: '12月4日｜' + group.group + 'の行程',
      subtitle: group.groupLabel,
      meta: asksWhy && wantsPeaceOrder
        ? '学校の行程表に記載された班別の順番'
        : isNahaExchange
          ? '那覇国際高校との交流'
          : isHimeyuri
            ? 'ひめゆり平和学習'
            : isPeaceStone
              ? '平和祈念公園・平和の礎'
              : wantsHotelArrival
                ? 'ホテル到着時刻'
                : wantsDinner
                  ? '夕食時刻・会場'
                  : 'クラス別タイムライン',
      accentColor: '#0F766E',
      sections: [
        {
          title: group.group + '｜クラス別タイムライン',
          items: group.items
            .filter(item => matchesQuestion(item.title))
            .map(item => ({ time: item.time, title: item.title, details: item.details })),
        },
        ...(asksWhy && wantsPeaceOrder ? [{
          title: '順番が異なる理由について',
          items: [{
            title: '行程表には、順番を分けた具体的な理由は記載されていません。',
            details: '記載されているのは、7組はA班、8組はB班で、ひめゆりと平和祈念公園・平和の礎・那覇国際高校交流を異なる順番で回ることです。',
          }],
        }] : []),
      ],
    })),
  };
}

function expandTimedScheduleItems(day: (typeof ST_DAYS)[number]) {
  return day.items.flatMap(item => {
    const times = (item.time || '').split(/\s*→\s*/u).map(value => value.trim()).filter(Boolean);
    const titles = item.title.split(/\s*→\s*/u).map(value => value.trim()).filter(Boolean);
    if (times.length > 1 && times.length === titles.length) {
      return titles.map((title, index) => ({
        time: times[index],
        title,
        details: index === titles.length - 1 ? item.details : undefined,
      }));
    }
    return [{ time: item.time || '時間未指定', title: item.title, details: item.details }];
  });
}

function buildNightScheduleAnswer(day: (typeof ST_DAYS)[number], question: string): OkinawaCsaiReply {
  const q = normalize(question);
  const selectedClass = /7組/.test(q) ? '7組' : /8組/.test(q) ? '8組' : '';
  const items: OkinawaCsaiFlexItem[] = [];

  if (day.day === 1) {
    if (!selectedClass || selectedClass === '7組') {
      items.push({ time: '17:30', title: '南西観光ホテル着（7組・A班）' });
      items.push({ time: '18:30〜19:20', title: '夕食・1部（7組は11階）', details: '7組は11階の1部。入口で名簿確認をして、クラス番号札の席に着席。' });
    }
    if (!selectedClass || selectedClass === '8組') {
      items.push({ time: '17:40', title: '南西観光ホテル着（8組・B班）' });
      items.push({ time: '19:30〜20:20', title: '夕食・2部（8組は11階）', details: '8組は11階の2部。入口で名簿確認をして、クラス番号札の席に着席。' });
    }
    items.push(
      { time: '20:30', title: '室長会（会議室）', details: '筆記用具としおりを持参。' },
      { time: '22:15', title: '部屋会議（部屋に全員集合）', details: '室長が連絡を伝え、翌日の予定を確認。副室長は整理整頓・ゴミの確認と1日目の感想入力。' },
      { time: '22:30', title: '点呼' },
      { time: '23:00', title: '消灯・就寝' },
    );
  } else {
    for (const item of expandTimedScheduleItems(day)) {
      const match = (item.time || '').match(/^(\d{1,2}):(\d{2})/u);
      if (!match || Number(match[1]) < 17) continue;
      items.push({ time: item.time || '', title: item.title, details: item.details });
    }
  }

  const minuteOf = (time: string) => {
    const match = time.match(/(\d{1,2}):(\d{2})/u);
    return match ? Number(match[1]) * 60 + Number(match[2]) : Number.MAX_SAFE_INTEGER;
  };
  items.sort((left, right) => minuteOf(left.time || '') - minuteOf(right.time || ''));

  if (!items.length) {
    return {
      text: shortDate(day.date) + 'の夜の予定は、共有行程表に時刻付きで確認できる情報がありません。先生の最新案内を確認してください。',
      quickReplies: [{ label: 'その日の全行程', text: 'CSAI 沖縄 ' + shortDate(day.date) + 'の予定' }],
    };
  }
  return {
    text: ['🌙 ' + shortDate(day.date) + '｜夜の予定（時刻順）', '', ...items.map(item =>
      '【' + item.time + '】' + item.title + (item.details ? '\n' + item.details : '')
    )].join('\n'),
    quickReplies: [
      { label: '翌日の予定', text: 'CSAI その次の日は？' },
      { label: 'その日の全行程', text: 'CSAI 沖縄 ' + shortDate(day.date) + 'の予定' },
    ],
    flexPages: [{
      dayNumber: day.day,
      title: shortDate(day.date) + '｜夜の予定',
      subtitle: '時刻順',
      meta: day.hotel,
      accentColor: ['#0F766E', '#2563EB', '#B45309', '#7C3AED'][day.day - 1],
      sections: [{ title: '夜のタイムライン', items }],
    }],
  };
}

function buildPostNahaArrivalAnswer(): OkinawaCsaiReply {
  const lines = [
    '🛬 12月4日（金）｜那覇空港に到着した後',
    '',
    '【12:40】那覇空港に到着',
    '荷物棚の忘れ物を確認し、前の人について移動します。',
    '【13:20】那覇空港を貸切バスで出発（ガイド同行）',
    'バス内で点呼があります。',
  ];
  for (const group of ST_DAY_ONE_GROUP_SCHEDULES) {
    lines.push('', '■ ' + group.group + '｜' + group.groupLabel);
    for (const item of group.items) {
      lines.push('【' + item.time + '】' + item.title);
      if (item.details) lines.push(item.details);
    }
  }
  lines.push('', '到着後は先生・ガイドの案内に従い、クラスの班で行動してください。');
  return {
    text: lines.join('\n'),
    quickReplies: [
      { label: '12月4日の夜', text: 'CSAI 12月4日の夜の予定' },
      { label: 'ホテル到着後', text: 'CSAI 12月4日ホテル到着後の予定' },
      { label: '翌日・2日目', text: 'CSAI じゃあ2日目は？' },
    ],
    flexPages: [{
      dayNumber: 1,
      title: '那覇空港到着後の行程',
      subtitle: '12月4日（金）｜12:40到着',
      meta: '貸切バス・ガイド同行',
      accentColor: '#0F766E',
      sections: [
        { title: '到着・出発', items: [
          { time: '12:40', title: '那覇空港着', details: '荷物棚の忘れ物を確認し、前の人について移動。' },
          { time: '13:20', title: '那覇空港発（貸切バス）', details: 'ガイド同行。バス内点呼。' },
        ] },
        ...ST_DAY_ONE_GROUP_SCHEDULES.map(group => ({
          title: group.group + '｜' + group.groupLabel,
          items: group.items.map(item => ({ time: item.time, title: item.title, details: item.details })),
        })),
      ],
    }],
  };
}

function buildScheduleDetailAnswer(day: (typeof ST_DAYS)[number], question: string): OkinawaCsaiReply {
  const q = normalize(question);
  const wantsPeace = /平和学習|平和祈念|平和の礎|那覇国際高校|ひめゆり|交流/.test(q);
  const wantsAquarium = /美ら海|水族館/.test(q);
  const wantsMotobu = /もとぶ元気村/.test(q);
  const wantsRiverTrekking = /リバートレッキング|清流/.test(q);
  const wantsNiraiKanai = /ニライカナイ/.test(q);
  const wantsTrainingDojo = /研修道場|58期生大会/.test(q);
  const wantsKadenaRoadStation = /道の駅かでな/.test(q);
  const wantsKokusaiDori = /国際通り/.test(q);
  const asksHotelArrival = /ホテル.*(?:到着|着)|到着.*ホテル|ホテル着/.test(q);
  const asksDinner = /夕食|夕飯|晩ご飯|晩ごはん/.test(q);
  const asksBreakfast = /朝食|朝ご飯|朝ごはん/.test(q);
  const asksLunch = /昼食|昼ご飯|昼ごはん|ランチ/.test(q);
  const wantsRoomLeader = /室長会/.test(q);
  const wantsRoomMeeting = /部屋会議/.test(q);
  const wantsRollCall = /点呼/.test(q);
  const wantsLightsOut = /消灯|就寝/.test(q);
  const wantsGathering = /集合/.test(q);
  const wantsDeparture = /出発|発$/.test(q);
  const targetPatterns: RegExp[] = [];

  if (wantsRoomLeader) targetPatterns.push(/室長会/);
  if (wantsRoomMeeting) targetPatterns.push(/部屋会議/);
  if (wantsRollCall) targetPatterns.push(/点呼/);
  if (wantsLightsOut) targetPatterns.push(/消灯|就寝/);
  if (asksDinner) targetPatterns.push(/夕食|夕飯/);
  if (asksBreakfast) targetPatterns.push(/朝食|朝ご飯|朝ごはん/);
  if (asksLunch) targetPatterns.push(/昼食|昼ご飯|昼ごはん|ランチ/);
  if (asksHotelArrival) targetPatterns.push(/ホテル.*着|ホテル.*到着/);
  if (wantsPeace) targetPatterns.push(/ひめゆり|平和祈念公園|平和の礎|那覇国際高校|交流/);
  if (wantsAquarium) targetPatterns.push(/美ら海水族館/);
  if (wantsMotobu) targetPatterns.push(/もとぶ元気村|体験学習/);
  if (wantsRiverTrekking) targetPatterns.push(/清流リバートレッキング|リバートレッキング/);
  if (wantsNiraiKanai) targetPatterns.push(/ニライカナイ/);
  if (wantsTrainingDojo) targetPatterns.push(/研修道場|58期生大会|クラスごとに見学/);
  if (wantsKadenaRoadStation) targetPatterns.push(/道の駅かでな/);
  if (wantsKokusaiDori) targetPatterns.push(/国際通り/);
  if (wantsGathering && !wantsRollCall) targetPatterns.push(/集合/);
  if (wantsDeparture) targetPatterns.push(/出発|発$/);

  if (day.day === 1 && (wantsPeace || asksHotelArrival || asksDinner)) {
    return buildDayOneClassAnswer(question);
  }

  let items = expandTimedScheduleItems(day)
    .filter(item => targetPatterns.some(pattern => pattern.test(item.title))
      || (wantsKadenaRoadStation && /道の駅かでな/.test(item.details || '')));

  if (day.day === 2 && asksHotelArrival) {
    items = ST_DAY_TWO_COURSES.flatMap(course => course.items
      .filter(value => /ホテル着/.test(value))
      .map(value => {
        const match = value.match(/(\d{1,2}:\d{2}(?:頃)?)/u);
        return {
          time: match?.[1] || '時間未指定',
          title: course.vehicles + '｜ホテル到着',
          details: course.title,
        };
      }));
  }

  const dateLabel = shortDate(day.date);
  const targetLabel = [
    wantsRoomLeader && '室長会',
    wantsRoomMeeting && '部屋会議',
    wantsRollCall && '点呼',
    wantsLightsOut && '消灯・就寝',
    asksDinner && '夕食',
    asksBreakfast && '朝食',
    asksLunch && '昼食',
    asksHotelArrival && 'ホテル到着',
    wantsPeace && '平和学習',
    wantsAquarium && '美ら海水族館',
    wantsMotobu && 'もとぶ元気村',
    wantsRiverTrekking && '清流リバートレッキング',
    wantsNiraiKanai && 'ニライカナイ',
    wantsTrainingDojo && '沖縄研修道場',
    wantsKadenaRoadStation && '道の駅かでな',
    wantsKokusaiDori && '国際通り',
    wantsGathering && '集合',
    wantsDeparture && '出発',
  ].filter(Boolean).join('・') || '指定された予定';

  if (!targetPatterns.length) {
    return {
      text: dateLabel + 'の何の時刻を調べますか？「室長会」「夕食」「ホテル到着」「集合」など、予定名を指定してください。',
      quickReplies: [
        { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
        { label: '室長会', text: 'CSAI 室長会は何時？' },
        { label: '夕食', text: 'CSAI 夕食は何時？' },
        { label: 'ホテル到着', text: 'CSAI ホテルには何時に到着する？' },
      ],
    };
  }

  if (!items.length) {
    return {
      text: [
        '🗓️ ' + dateLabel + '｜' + targetLabel,
        '',
        day.day + '日目の共通行程表には、この予定の時刻は記載されていません。',
        '別の日の時刻を混ぜず、指定された日付の情報だけで回答しています。',
      ].join('\n'),
      quickReplies: [
        { label: dateLabel + 'の全行程', text: 'CSAI 沖縄 ' + dateLabel + 'の予定' },
        { label: '4日間の全日程', text: 'CSAI 沖縄 4日間の予定' },
      ],
      flexPages: [{
        dayNumber: day.day,
        title: dateLabel + '｜' + targetLabel,
        subtitle: day.day + '日目',
        accentColor: ['#0F766E', '#2563EB', '#B45309', '#7C3AED'][day.day - 1],
        sections: [{
          title: '該当する予定',
          items: [{ title: 'この日の共通行程表には記載がありません。', details: '別の日付の時刻は表示していません。' }],
        }],
      }],
    };
  }

  return {
    text: [
      '🕒 ' + dateLabel + '｜' + targetLabel,
      '',
      ...items.flatMap(item => [
        '【' + item.time + '】' + item.title,
        ...(item.details ? [item.details] : []),
      ]),
    ].join('\n'),
    quickReplies: [
      { label: dateLabel + 'の全行程', text: 'CSAI 沖縄 ' + dateLabel + 'の予定' },
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
      { label: '次の行程', text: 'CSAI 次の行程' },
    ],
    flexPages: [{
      dayNumber: day.day,
      title: dateLabel + '｜' + targetLabel,
      subtitle: day.day + '日目｜' + day.title,
      meta: '指定された日付の該当予定だけを表示',
      accentColor: ['#0F766E', '#2563EB', '#B45309', '#7C3AED'][day.day - 1],
      sections: [{
        title: '該当する時刻',
        items: items.map(item => ({ time: item.time, title: item.title, details: item.details })),
      }],
    }],
  };
}

function buildTripScheduleAnswer(question: string, now: Date): OkinawaCsaiReply {
  const day = getTripDay(question, now);
  if (!day) {
    const currentDate = tokyoDateKey(now);
    const isToday = /今日|本日/.test(normalize(question));
    const heading = isToday ? '今日は' + shortDate(currentDate) + 'です。' : '指定された日は沖縄修学旅行の期間外です。';
    return {
      text: heading + ' 沖縄修学旅行は2026年12月4日（金）〜7日（月）です。指定された日の共通行程はありません。日付を指定してください。',
      quickReplies: [
        { label: '4日間の全日程', text: 'CSAI 沖縄 4日間の予定' },
        { label: '12月4日の予定', text: 'CSAI 沖縄 12月4日の予定' },
        { label: '12月5日の予定', text: 'CSAI 沖縄 12月5日の予定' },
      ],
    };
  }

  const q = normalize(question);
  const asksSpecificTime = /何時|時刻|何階|いつ|室長会|部屋会議|点呼|消灯|就寝|夕食|夕飯|朝食|昼食|ホテル.*(?:到着|着)|到着.*ホテル|那覇国際高校|平和の礎|ひめゆり|順番|違い|比較|なぜ|どうして|理由/.test(q);
  if (asksSpecificTime) return buildScheduleDetailAnswer(day, question);
  return buildDayAnswer(day, question);
}

function buildDayAnswer(day: (typeof ST_DAYS)[number], question: string): OkinawaCsaiReply {
  const lines = [
    '🗓️ ' + day.day + '日目｜' + shortDate(day.date) + '（' + day.title + '）',
    day.subtitle,
    '宿泊：' + day.hotel,
    '',
    ...day.items.map(item => (item.time ? '【' + item.time + '】' : '【時間未指定】') + item.title + (item.details ? '\n' + item.details : '')),
  ];

  if (day.day === 1 && /予定|行程|スケジュール|7組|8組|班別|夕食|ひめゆり|平和祈念|全体行程|全行程|時刻順|詳しい行程/.test(question)) {
    const requestedClass = /8組/.test(question) ? '8組' : /7組/.test(question) ? '7組' : '';
    const groups = requestedClass
      ? ST_DAY_ONE_GROUP_SCHEDULES.filter(group => group.group === requestedClass)
      : ST_DAY_ONE_GROUP_SCHEDULES;
    lines.push('', '【7・8組の共通行程内の順番】');
    for (const group of groups) {
      lines.push('', group.group + '｜' + group.groupLabel);
      for (const item of group.items) {
        lines.push('・' + item.time + ' ' + item.title + (item.details ? '：' + item.details : ''));
      }
    }
  }

  if (day.day === 2) {
    lines.push('', '【号車別の体験コース】');
    const carMatch = normalize(question).match(/([1-8])号車/);
    const car = carMatch ? Number(carMatch[1]) : null;
    const selected = car
      ? ST_DAY_TWO_COURSES.filter(course => {
          if (course.vehicles === car + '号車') return true;
          const range = course.vehicles.match(/([0-9]+)〜([0-9]+)/);
          return range ? car >= Number(range[1]) && car <= Number(range[2]) : false;
        })
      : ST_DAY_TWO_COURSES;
    for (const course of selected) {
      lines.push('', '■ ' + course.vehicles + '｜' + course.title);
      lines.push(...course.items.map(item => '・' + item));
      lines.push(...course.notes.map(note => '注意：' + note));
    }
    if (!car) lines.push('', '自分の号車が分からない場合は、しおり・学校の名簿で確認してください。');
  }

  if (day.day === 3) {
    lines.push(
      '',
      '【タクシー班別研修について】',
      '12:30〜17:00の班別研修は、提出済みで担任の先生が確認した自分の行程表どおりに行動します。',
      '個人・班ごとの訪問先や順番は、この共通案内には含まれていません。私から推測して案内することはできません。',
    );
  }

  if (day.day === 4) {
    lines.push(
      '',
      '【国際通りの班別自主研修について】',
      '班別研修は学校が認めた班の行程・集合ルールに従ってください。個別の店回りルートは案内していません。',
    );
  }

  return {
    text: lines.join('\n').slice(0, 4400),
    quickReplies: [
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
      { label: '次の行程', text: 'CSAI 次の行程' },
      { label: '4日間の全日程', text: 'CSAI 沖縄 4日間の予定' },
      { label: '天気・服装', text: 'CSAI 沖縄 天気と服装' },
    ],
    flexPages: createDayFlexPages(day),
  };
}


function getTokyoClockMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return Number(values.hour) * 60 + Number(values.minute);
}

// Keep the next-action lookup scoped to the current JST date; never borrow another day's event time.
function buildNextActionAnswer(now: Date): OkinawaCsaiReply {
  const today = tokyoDateKey(now);
  const currentMinutes = getTokyoClockMinutes(now);
  const candidates: Array<{ date: string; minutes: number; time: string; title: string; details?: string; day: number }> = [];

  for (const day of ST_DAYS) {
    if (day.date < today) continue;
    for (const item of day.items) {
      const timeText = item.time || '';
      const isSequence = timeText.includes('→');
      const chunks = isSequence ? timeText.split('→') : timeText.split(/[\/／]/u);
      const titleParts = isSequence ? item.title.split(/\s*→\s*/u) : [];
      chunks.forEach((chunk, index) => {
        const match = chunk.match(/(\d{1,2}):(\d{2})/u);
        if (!match) return;
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        const total = hour * 60 + minute;
        if (day.date === today && total <= currentMinutes) return;
        candidates.push({
          date: day.date,
          minutes: total,
          time: String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0'),
          title: titleParts[index]?.trim() || item.title,
          details: item.details,
          day: day.day,
        });
      });
    }
  }

  candidates.sort((a, b) => a.date.localeCompare(b.date) || a.minutes - b.minutes);
  const next = candidates[0];
  if (!next) {
    return {
      text: '沖縄修学旅行の全日程は終了しています。次の行程はありません。',
      quickReplies: [{ label: '4日間を振り返る', text: 'CSAI 沖縄 4日間の予定' }],
      flexPages: [{
        title: '全日程終了',
        subtitle: '2026年12月4日（金）〜12月7日（月）',
        accentColor: '#64748B',
        sections: [{ title: '次の予定', items: [{ title: '沖縄修学旅行の全日程は終了しています。' }] }],
      }],
    };
  }

  const dateLabel = shortDate(next.date);
  const detail = next.details || undefined;
  return {
    text: [
      '⏭️ 次の行程｜' + dateLabel,
      '',
      '【' + next.time + '】' + next.title,
      ...(detail ? [detail] : []),
    ].join('\n'),
    quickReplies: [
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
      { label: '明日の予定', text: 'CSAI 沖縄 明日の予定' },
      { label: '4日間の全日程', text: 'CSAI 沖縄 4日間の予定' },
    ],
    flexPages: [{
      dayNumber: next.day,
      title: '次の行程｜NEXT TODO',
      subtitle: dateLabel + '｜' + next.day + '日目',
      meta: '今の時刻から最も近い次の予定を1件だけ表示',
      accentColor: ['#0F766E', '#2563EB', '#B45309', '#7C3AED'][next.day - 1],
      sections: [{ title: 'NEXT TODO', items: [{ time: next.time, title: next.title, details: detail }] }],
    }],
  };
}

function buildPackingAnswer(): OkinawaCsaiReply {
  const lines = [
    '🎒 修学旅行の持ち物・準備',
    '',
    ...ST_PRETRIP_GUIDANCE.map(item => '■ ' + item.title + '\n' + item.detail),
    '',
    '【出発時のチェックリスト】',
    ...ST_CHECKLIST.outbound.map(item => '□ ' + item),
    '',
    '【飛行機・荷物の注意】',
    ...ST_CHECKLIST.airSafety.map(item => '・' + item),
    '',
    '学校のしおりに記載された規則を最優先してください。航空会社の最新ルールも出発前に確認してください。',
    RESOURCE_TEXT,
  ];
  return {
    text: lines.join('\n').slice(0, 4400),
    quickReplies: [
      { label: 'モバイルバッテリー', text: 'CSAI 沖縄 モバイルバッテリーのルール' },
      { label: '2日目の体験持ち物', text: 'CSAI 沖縄 2日目の体験の持ち物' },
      { label: '天気・服装', text: 'CSAI 沖縄 天気と服装' },
    ],
  };
}

function buildHotelAnswer(): OkinawaCsaiReply {
  const hotelLines = ST_DAYS.map(day => day.day + '日目：' + day.hotel);
  return {
    text: [
      '🏨 ホテル・宿泊の案内',
      '',
      ...hotelLines,
      '',
      '【学校からのホテルルール】',
      ...ST_HOTEL_RULES.map(rule => '・' + rule),
      '',
      '【特に大切なこと】',
      '・ホテルからの外出は禁止です。コンビニにも行かないでください。',
      '・点呼後は部屋を出ず、内鍵はかけないでください。',
      '・忘れ物や設備の困りごとは、先生またはホテルスタッフに相談してください。',
      '',
      '【食事について】',
      '1日目は7組が18:30、8組が19:30の夕食です。3日目は7・8組が18:00入場です。2日目の夕食はクラス別時刻をしおりで確認してください。',
      'アレルギーや食べられないものがある場合は、食べる前に先生・ホテルスタッフへ直接確認してください。',
    ].join('\n'),
    quickReplies: [
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
      { label: '食事', text: 'CSAI 沖縄 食事の時間' },
      { label: '忘れ物', text: 'CSAI 沖縄 忘れ物をした' },
    ],
  };
}

function buildFlightAnswer(question: string): OkinawaCsaiReply {
  const date = getExplicitDate(question);
  const q = normalize(question);
  const asksReturn = /帰り|復路|帰京|羽田に着|羽田到着|沖縄から戻|帰りの飛行機/.test(q);
  const asksOutbound = /行き|往路|羽田から那覇|那覇に向かう/.test(q);
  const showOutbound = date ? date === '2026-12-04' : !asksReturn || asksOutbound;
  const showReturn = date ? date === '2026-12-07' : !asksOutbound || asksReturn;
  const lines = ['✈️ 飛行機・空港の案内', ''];

  if (showOutbound) lines.push(
    '【往路｜12月4日】',
    '・8:00 羽田空港 第1ターミナル B1「太陽の塔」前集合',
    '・8:15ごろから保安検査・搭乗口へ移動',
    '・JAL909便 9:40 羽田発 → 12:40 那覇着',
    '',
  );
  if (showReturn) lines.push(
    '【復路｜12月7日】',
    '・14:20 那覇空港3階出発ロビー集合',
    '・14:30 点呼完了',
    '・JAL914便 15:45 那覇発 → 18:00 羽田着・解散',
    '',
  );
  if (date && date !== '2026-12-04' && date !== '2026-12-07') {
    lines.push(shortDate(date) + 'は、行程表上の飛行機移動日はありません。往路は12月4日、復路は12月7日です。', '');
  }
  lines.push(
    '【空港で気を付けること】',
    '・搭乗券に書かれた自分の座席に座ってください。',
    '・保安検査や集合は先生・添乗員の案内に従い、単独で別行動しないでください。',
    '・到着時や降機時は、座席周辺と荷物棚の忘れ物を確認してください。',
    '・便の時刻や搭乗口は変更されることがあります。空港・航空会社の当日表示と先生の指示を優先してください。',
    '',
    '那覇空港の当日フライト情報：' + RESOURCES.nahaFlights,
    'JALの手荷物ルール：' + RESOURCES.jalBaggage,
  );
  return {
    text: lines.join('\n'),
    quickReplies: [
      { label: '那覇空港到着後', text: 'CSAI 那覇空港に到着した後はどうする？' },
      { label: '持ち物・荷物', text: 'CSAI 沖縄 持ち物と飛行機' },
      { label: '帰りの集合', text: 'CSAI 沖縄 12月7日の集合時刻' },
    ],
  };
}
async function fetchTripForecast(baseUrl: string): Promise<ForecastDay[] | null> {
  const url = new URL('/api/st-mode/weather', baseUrl);
  try {
    const response = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const payload = await response.json() as { days?: unknown };
    if (!Array.isArray(payload.days)) return null;
    const targetDates = new Set(ST_DAYS.map(day => day.date));
    return payload.days.flatMap(value => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
      const item = value as Record<string, unknown>;
      const date = typeof item.date === 'string' ? item.date : '';
      if (!targetDates.has(date)) return [];
      const numeric = (key: string): number | null => {
        const value = item[key];
        return typeof value === 'number' && Number.isFinite(value) ? value : null;
      };
      return [{
        date,
        weatherCode: numeric('weatherCode') ?? 3,
        highC: numeric('highC'),
        lowC: numeric('lowC'),
        precipitationProbabilityMax: numeric('precipitationProbabilityMax'),
        precipitationTotalMm: numeric('precipitationTotalMm') ?? 0,
        windMaxKmh: numeric('windMaxKmh'),
      }];
    });
  } catch {
    return null;
  }
}

function weatherLabel(code: number): string {
  if (code === 0) return '快晴';
  if (code <= 2) return '晴れ・くもり';
  if (code === 3) return 'くもり';
  if (code === 45 || code === 48) return '霧';
  if (code >= 51 && code <= 67) return '雨';
  if (code >= 80 && code <= 82) return 'にわか雨';
  if (code >= 95) return '雷雨';
  return '天気情報';
}

async function buildWeatherAnswer(question: string, now: Date, baseUrl: string): Promise<OkinawaCsaiReply> {
  const forecast = await fetchTripForecast(baseUrl);
  if (!forecast?.length) {
    return {
      text: '沖縄の旅行日予報を今は取得できませんでした。最新の気象警報・注意報は気象庁で確認し、当日の活動可否や服装は先生・ガイドの案内を優先してください。\n' + RESOURCE_TEXT,
      quickReplies: [{ label: '4日間の行程', text: 'CSAI 沖縄 4日間の予定' }],
    };
  }

  const normalized = normalize(question);
  const hasSpecificDay = /12月[4-7]|(?:今日|本日|明日|明後日|あさって)|[1-4]日目|初日|最終日|帰京/.test(normalized);
  const day = hasSpecificDay ? getTripDay(question, now) : null;
  const selected = day ? forecast.filter(item => item.date === day.date) : forecast;
  const lines = [
    '🌤️ 沖縄の旅行日天気予報',
    '地点：那覇市周辺の予報です。北部・海沿いなど場所によって実際の天気は異なります。',
    '取得時刻：' + new Date().toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' }) + '（日本時間）',
    '',
    ...selected.map(item => [
      '■ ' + shortDate(item.date) + '｜' + weatherLabel(item.weatherCode),
      '最高 ' + (item.highC === null ? '—' : Math.round(item.highC) + '℃')
        + '／最低 ' + (item.lowC === null ? '—' : Math.round(item.lowC) + '℃'),
      '降水確率 ' + (item.precipitationProbabilityMax === null ? '—' : Math.round(item.precipitationProbabilityMax) + '%')
        + '／降水量 ' + item.precipitationTotalMm.toFixed(1) + 'mm',
      '最大風速 ' + (item.windMaxKmh === null ? '—' : Math.round(item.windMaxKmh) + 'km/h'),
    ].join('\n')),
    '',
    '服装の目安：薄手の上着、雨具、歩きやすく滑りにくい靴を準備。川や屋外体験は、コース指定の靴・着替え・タオルを優先してください。',
    '予報は変わります。警報・注意報や台風情報は気象庁、活動を実施するかどうかは先生・ガイドの最新案内を確認してください。',
    '気象庁：' + RESOURCES.jmaWarnings,
  ];
  return {
    text: lines.join('\n').slice(0, 4300),
    quickReplies: [
      { label: '持ち物・服装', text: 'CSAI 沖縄 持ち物と服装' },
      { label: '2日目の体験', text: 'CSAI 沖縄 2日目の体験学習' },
      { label: '雨・台風のとき', text: 'CSAI 沖縄 雨や台風のとき' },
    ],
  };
}

function buildEmergencyAnswer(): OkinawaCsaiReply {
  return {
    text: [
      '🆘 体調不良・事故・災害のとき',
      '',
      '【まず行うこと】',
      '1. 近くの先生・添乗員・ガイド・ホテルスタッフにすぐ伝える。',
      '2. その場で勝手に移動せず、安全な場所で指示を待つ。班から離れない。',
      '3. 緊急の危険があり、大人の助けをすぐ得られないときは、状況に応じて緊急通報する。',
      '',
      '【緊急通報】',
      '・119：救急車・消防',
      '・110：事件・事故・警察',
      '・118：海の事故・海上保安庁',
      '',
      '【地震・津波・台風・大雨】',
      '・先生や施設スタッフの案内に従い、海岸・川・崖など危険な場所へ近づかない。',
      '・津波のおそれがあるときは、海岸に様子を見に行かず、先生・自治体の避難指示に従って高い安全な場所へ。',
      '・警報や活動変更は、気象庁と先生・ガイドの最新情報を確認する。',
      '',
      '沖縄県の緊急連絡先：' + RESOURCES.emergency,
      '気象庁：' + RESOURCES.jmaWarnings,
      '',
      '薬の量や飲み方は自己判断で変えず、保護者・先生から指示された方法に従ってください。',
    ].join('\n'),
    quickReplies: [
      { label: 'ホテルのルール', text: 'CSAI 沖縄 ホテルのルール' },
      { label: '忘れ物・紛失', text: 'CSAI 沖縄 忘れ物をした' },
      { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' },
    ],
  };
}

function buildMealAnswer(question: string, now: Date): OkinawaCsaiReply {
  const normalized = normalize(question);
  const hasSpecificDay = /12月[4-7]|(?:今日|本日|明日|明後日|あさって)|[1-4]日目|初日|最終日|帰京/.test(normalized);
  const day = hasSpecificDay ? getTripDay(question, now) : null;
  if (day) {
    const mealItems = day.items.filter(item => /朝食|昼食|昼ご飯|昼食|夕食|機内弁当/.test(item.title + ' ' + (item.details || '')));
    return {
      text: [
        '🍽️ ' + day.day + '日目の食事',
        '',
        ...(mealItems.length ? mealItems.map(item => (item.time ? '【' + item.time + '】' : '') + item.title + (item.details ? '\n' + item.details : '')) : ['行程表には食事時間の詳細がありません。しおり・先生の案内を確認してください。']),
        '',
        '食物アレルギーや食べられないものがある場合は、食べる前に先生・ホテル・食事会場のスタッフへ直接確認してください。AIの回答だけで食べてよいと判断しないでください。',
        '3日目・4日目の昼食代と交通費は各自で準備する案内ですが、必要な金額は学校・家庭で確認してください。',
      ].join('\n'),
      quickReplies: [{ label: '今日の行程', text: 'CSAI 沖縄 今日の予定' }, { label: 'お金', text: 'CSAI 沖縄 お金はいくら必要' }],
    };
  }
  return {
    text: [
      '食事の時間は日によって異なります。',
      '1日目：機内弁当、夕食は7組18:30・8組19:30。',
      '2日目：号車別に昼食時間・場所が異なります。夕食はクラス別時刻をしおりで確認。',
      '3日目：昼食は各自、7・8組の夕食は18:00入場。',
      '4日目：国際通りで班別研修中に昼食各自。14:20那覇空港集合を忘れないでください。',
      '',
      'アレルギーは、食べる前に先生・会場スタッフへ確認してください。',
    ].join('\n'),
    quickReplies: [{ label: '1日目', text: 'CSAI 沖縄 1日目の食事' }, { label: '2日目', text: 'CSAI 沖縄 2日目の食事' }, { label: '3日目', text: 'CSAI 沖縄 3日目の食事' }, { label: '4日目', text: 'CSAI 沖縄 4日目の食事' }],
  };
}

function buildActivityAnswer(question: string): OkinawaCsaiReply {
  const q = normalize(question);
  const carMatch = q.match(/([1-8])号車/);
  const makePage = (entry: (typeof ST_DAY_TWO_VEHICLE_EXPERIENCES)[number]): OkinawaCsaiFlexPage => ({
    dayNumber: 2,
    title: entry.vehicle + '号車｜' + entry.course,
    subtitle: '12月5日（土）｜号車別の体験内容',
    meta: entry.participants.length ? entry.participants.join('／') : '号車ごとの体験順',
    accentColor: '#2563EB',
    sections: [
      { title: '当日の行程', items: entry.schedule.map(value => ({ title: value })) },
      { title: '体験内容', items: entry.activities.map(value => ({ title: value })) },
      { title: '服装・持ち物', items: entry.preparation.map(value => ({ title: value })) },
      { title: '注意事項', items: entry.notes.map(value => ({ title: value })) },
    ],
  });
  const renderVehicle = (entry: (typeof ST_DAY_TWO_VEHICLE_EXPERIENCES)[number]) => [
    '■ ' + entry.vehicle + '号車｜' + entry.course,
    ...entry.schedule.map(value => '・' + value),
    ...(entry.participants.length ? ['【参加人数】', ...entry.participants.map(value => '・' + value)] : []),
    '【体験内容】',
    ...entry.activities.map(value => '・' + value),
    '【服装・持ち物】',
    ...entry.preparation.map(value => '・' + value),
    '【注意事項】',
    ...entry.notes.map(value => '・' + value),
  ];

  if (carMatch) {
    const carNumber = Number(carMatch[1]);
    const vehicle = ST_DAY_TWO_VEHICLE_EXPERIENCES.find(item => item.vehicle === carNumber);
    if (vehicle) {
      return {
        text: ['🚌 12月5日（土）｜' + carNumber + '号車の体験内容', '', ...renderVehicle(vehicle), '', '※これは号車ごとの体験内容です。個人の号車割当は推測しません。自分の乗車号車は先生の確定名簿で確認してください。'].join('\n'),
        quickReplies: [
          { label: '2日目の全号車', text: 'CSAI 12月5日のバスごとの体験内容を全部教えて' },
          { label: '次の日', text: 'CSAI その次の日は？' },
        ],
        flexPages: [makePage(vehicle)],
      };
    }
  }

  return {
    text: [
      '🚌 12月5日（土）｜バスごとの体験内容',
      'しおり19〜21ページの号車別プログラムをまとめました。',
      '',
      ...ST_DAY_TWO_VEHICLE_EXPERIENCES.flatMap(renderVehicle),
      '',
      '※8号車は、ビーチトレッキング29名と護岸釣り20名に分かれています。全員が両方を行う意味ではありません。',
      '自分が参加する体験名・班分けは、確定版の体験プログラム名簿を確認してください。個人の号車割当は推測しません。',
    ].join('\n'),
    quickReplies: [
      { label: '1〜3号車', text: 'CSAI 1号車の体験内容は？' },
      { label: '4号車', text: 'CSAI 4号車はどこで何をする？' },
      { label: '5〜8号車', text: 'CSAI 5号車から8号車の体験内容は？' },
    ],
    flexPages: ST_DAY_TWO_VEHICLE_EXPERIENCES.map(makePage),
  };
}
function buildSafetyEtiquetteAnswer(): OkinawaCsaiReply {
  return {
    text: [
      '🌺 沖縄での行動・マナーのポイント',
      '',
      '・ひめゆり平和祈念資料館や平和祈念公園では、学校の平和学習の案内に沿って静かに見学し、展示や祈りの場を尊重してください。',
      '・写真撮影は場所ごとの掲示と先生の指示を守ってください。学校行事中のSNS投稿は禁止されています。',
      '・体験学習中は、携帯電話・スマートフォン・カメラを持参しない指定のコースがあります。コースの指示を優先してください。',
      '・海・川・崖・道路では、先生やガイドから離れず、指定された場所・時間・ルールを守ってください。',
      '・沖縄そば、ゴーヤーチャンプルー、タコライス、紅いも菓子などがよく知られています。食物アレルギーがある場合は食べる前に必ずスタッフへ確認してください。',
      '・買い物や自由行動は、学校が認めた時間と班のルール内で行ってください。ホテルからの外出は禁止です。',
    ].join('\n'),
    quickReplies: [{ label: '食事', text: 'CSAI 沖縄 食事の時間' }, { label: 'ホテルのルール', text: 'CSAI 沖縄 ホテルのルール' }, { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' }],
  };
}

function buildMoneyAnswer(): OkinawaCsaiReply {
  return {
    text: [
      '💴 お金の準備',
      '',
      '学校の案内では、羽田空港までの往復交通費、3日目・4日目の昼食代と交通費、お小遣いを準備します。お小遣いは高額にならないように、という指定です。',
      '必要な金額や支払い方法は個人の出発地・班の行程によって異なるため、AIから金額を決めつけません。家庭と先生に確認してください。',
      '',
      '紛失防止のため、財布は普段から決めた場所にしまい、使う分だけ取り出してください。',
    ].join('\n'),
    quickReplies: [{ label: '4日目の予定', text: 'CSAI 沖縄 4日目の予定' }, { label: '食事の時間', text: 'CSAI 沖縄 食事の時間' }],
  };
}

function buildTransportAnswer(question: string, now: Date): OkinawaCsaiReply {
  const q = normalize(question);
  if (/迷子|はぐれ|はぐれた|集合に遅れ|遅刻|バスに乗り遅れ/.test(q)) {
    return {
      text: [
        '📍 班やバスから離れてしまったとき',
        '',
        '・走り回って探さず、近くの安全な施設スタッフ・駅員・空港係員に助けを求めてください。',
        '・すぐに先生・添乗員・ガイドへ連絡してください。最後に確認できた場所と目印を伝えます。',
        '・知らない人の車に乗ったり、別の場所へついて行ったりしないでください。',
        '・差し迫った危険がある場合は110または119へ。海の事故は118です。',
      ].join('\n'),
      quickReplies: [{ label: '緊急時', text: 'CSAI 沖縄 体調不良や緊急時' }],
    };
  }

  const day = getTripDay(question, now);
  return {
    text: [
      '🚌 沖縄での移動について',
      ...(day ? ['', day.day + '日目の共通移動予定：', ...day.items.filter(item => /発|着|出発|集合|空港|バス|タクシー/.test(item.title + ' ' + (item.details || ''))).map(item => '・' + (item.time ? item.time + ' ' : '') + item.title)] : []),
      '',
      'この旅行は貸切バスや、学校が確認した班別行程に沿って移動します。個人で別の交通手段へ変更したり、班から離れて移動したりしないでください。',
      '一般の運行情報が必要な場合は、公式サイトで確認できます。',
      '那覇空港：' + RESOURCES.nahaFlights,
      'ゆいレール：' + RESOURCES.yuiRail,
      '',
      '班別タクシーの訪問先・経路は、担任確認済みの自分の行程表を使ってください。ここでは個別ルートを推測しません。',
    ].join('\n'),
    quickReplies: [{ label: '今日の行程', text: 'CSAI 沖縄 今日の予定' }, { label: '迷子・遅刻', text: 'CSAI 沖縄 班とはぐれた' }],
  };
}

function buildLostItemAnswer(): OkinawaCsaiReply {
  return {
    text: [
      '🔎 忘れ物・紛失したとき',
      '',
      '・まず先生・添乗員・ガイドへすぐに伝えてください。',
      '・バスを降りた直後なら、勝手にバスへ戻らず先生・乗務員に確認してください。',
      '・ホテル内なら先生またはフロントに相談してください。',
      '・空港・施設なら、先生と一緒に案内所や施設スタッフへ確認してください。',
      '・財布、スマートフォン、生徒証など大切な物をなくした場合も、まず先生に伝えてください。',
    ].join('\n'),
    quickReplies: [{ label: '緊急時', text: 'CSAI 沖縄 体調不良や緊急時' }, { label: '今日の予定', text: 'CSAI 沖縄 今日の予定' }],
  };
}

function buildBatteryAnswer(): OkinawaCsaiReply {
  return {
    text: [
      '🔋 モバイルバッテリーについて',
      '',
      '学校のしおりでは「モバイルバッテリーは手荷物のみ」と指定されています。預ける大きな荷物には入れず、学校の指示に従ってください。',
      'JALは2026年4月24日以降、機内持ち込み個数・容量・機内での充電に関するルールを変更しています。一般ルールでは1人2個まで・160Wh以下、機内での本体充電とバッテリーからの機器充電をしないこと、頭上の収納棚に入れないことなどが案内されています。学校の規則や当日の航空会社の案内がより厳しい場合は、そちらを優先してください。',
      'JAL公式：' + RESOURCES.jalBattery,
    ].join('\\n'),
    quickReplies: [{ label: '飛行機・空港全体', text: 'CSAI 沖縄 飛行機と空港' }, { label: '持ち物', text: 'CSAI 沖縄 持ち物' }],
  };
}

function wantsOkinawaMode(question: string, now: Date, previousDate?: string | null): boolean {
  const q = normalize(question);
  const current = tokyoDateKey(now);
  const hasTripDate = /(?:2026年)?12月[4-7]日|12[-/][4-7](?:日)?|[1-4]日目|初日|最終日/.test(question.normalize('NFKC'));
  const hasOkinawaKeyword = /沖縄|修学旅行|STモード|那覇|美ら海|ひめゆり|国際通り|研修道場|JAL909|JAL914|南西観光ホテル|ロイヤルビューホテル美ら海|ホテルマハイナ|もとぶ元気村|ニライカナイ|4日間|全日程|次の行程|次の予定|沖縄の行程/.test(q);
  const itineraryQuestion = /[1-8]号車|号車別|バス|体験|飛行機|航空|帰り|復路|羽田|夜の予定|夜は|那覇空港.*(?:後|あと)|到着した後|着いた後/.test(q);
  const relativeTripSchedule = current >= '2026-12-03' && current <= '2026-12-07'
    && /今日|本日|明日|あした|あす|次の行程|次の予定|次の日|翌日|[1-4]日目/.test(q);
  const scheduleTopic = /7組|8組|平和学習|平和の礎|那覇国際高校|ひめゆり|室長会|部屋会議|点呼|消灯|就寝|夕食|夕飯|朝食|昼食|ホテル/.test(q);
  const scheduleQuestion = /何時|時刻|何階|いつ|順番|違い|比較|比べ|なぜ|どうして|理由|予定|行程|スケジュール|集合|出発|到着/.test(q);
  const insideTripWindow = current >= '2026-12-03' && current <= '2026-12-07';
  const contextualFollowUp = Boolean(previousDate) && /(?:じゃあ|では|それなら|その次の日|次の日|翌日|[1-4]日目)/.test(q);
  return hasOkinawaKeyword || hasTripDate || itineraryQuestion || relativeTripSchedule
    || contextualFollowUp || (insideTripWindow && scheduleTopic && scheduleQuestion);
}

export async function getOkinawaCsaiReply(question: string, now = new Date(), baseUrl = 'https://campus-sync.gcis-webcreator.workers.dev', previousDate?: string | null): Promise<OkinawaCsaiReply | null> {
  const effectiveQuestion = resolveFollowUpQuestion(question, previousDate);
  if (!wantsOkinawaMode(effectiveQuestion, now, previousDate)) return null;
  const q = normalize(effectiveQuestion);
  if (/次の行程|次の予定|次は何/.test(q)) return buildNextActionAnswer(now);
  if (/4日間|全日程|全行程|全体行程|4日分/.test(q)) return buildFourDayOverview();
  if (!q || /^(?:沖縄モード|モード起動|沖縄のこと教えて|沖縄で必要な情報|できること|案内して)$/u.test(q)) {
    return buildMenu();
  }
  if (/(?:今日|本日|明日|あした|あす|翌日).*(?:予定|行程|スケジュール)/.test(q)) {
    return buildTripScheduleAnswer(effectiveQuestion, now);
  }

  if (/体調|具合|気分が悪い|熱|熱中症|けが|怪我|事故|救急|病院|緊急|地震|津波|台風|大雨|雷|災害|避難/.test(q)) {
    return buildEmergencyAnswer();
  }
  if (/天気|気温|雨|降水|風速|服装|上着|傘|台風|予報/.test(q)) {
    return buildWeatherAnswer(effectiveQuestion, now, baseUrl);
  }
  if (/バッテリー|充電|モバイル/.test(q)) return buildBatteryAnswer();
  if (/那覇空港.*(?:後|あと)|到着した後|着いた後/.test(q)) return buildPostNahaArrivalAnswer();
  if (/飛行機|航空|空港|搭乗|jal909|jal914|保安検査|搭乗口|手荷物/.test(q)) {
    return buildFlightAnswer(effectiveQuestion);
  }

  if (/夜の予定|夜は|夜間|夕方から/.test(q)) {
    const day = getTripDay(effectiveQuestion, now);
    if (day) return buildNightScheduleAnswer(day, effectiveQuestion);
  }
  if (/那覇空港.*(?:後|あと)|到着した後|着いた後/.test(q)) return buildPostNahaArrivalAnswer();
  if (/号車|バスごと.*体験|体験内容/.test(q)) return buildActivityAnswer(effectiveQuestion);
  if (/帰り|復路|帰京/.test(q) && /飛行機|航空|便|羽田/.test(q)) return buildFlightAnswer(effectiveQuestion);
  if (/^(?:じゃあ|では|それなら)?(?:[1-4]日目|二日目|三日目|四日目|初日|最終日)(?:は|の予定|の行程)?[?？。]*$/u.test(q)) {
    return buildTripScheduleAnswer(effectiveQuestion, now);
  }
  const asksSchedule = /予定|行程|スケジュール|集合|出発|到着|何時|時刻|何階|いつ|順番|何日目|[1-4]日目|二日目|三日目|四日目|初日|最終日|帰り|次の行程|次の日|翌日|ホテル着|ホテル到着|室長会|部屋会議|点呼|消灯|就寝|夕食|夕飯|朝食|昼食|違い|比較|なぜ|どうして|平和の礎|那覇国際高校|ひめゆり/.test(q);
  if (asksSchedule) return buildTripScheduleAnswer(effectiveQuestion, now);

  if (/持ち物|荷造り|準備|荷物|何を持|忘れず/.test(q)) {
    if (/2日目|体験|号車|川|トレッキング/.test(q)) return buildActivityAnswer(effectiveQuestion);
    return buildPackingAnswer();
  }
  if (/ホテル|宿泊|部屋|点呼|消灯|内鍵|外出|コンビニ/.test(q)) return buildHotelAnswer();
  if (/食事|夕食|朝食|昼食|昼ご飯|昼ごはん|ランチ|アレルギー|沖縄料理|名物|グルメ|何を食べ/.test(q)) {
    if (/沖縄料理|名物|グルメ|何を食べ/.test(q) && !/時間|いつ|食事|夕食|朝食|昼食/.test(q)) return buildSafetyEtiquetteAnswer();
    return buildMealAnswer(effectiveQuestion, now);
  }
  if (/いくら|お金|現金|小遣い|お小遣い|交通費|昼食代|予算|支払い/.test(q)) return buildMoneyAnswer();
  if (/忘れ物|落とし物|なくした|失くした|紛失|忘れた/.test(q)) return buildLostItemAnswer();
  if (/迷子|はぐれ|遅刻|乗り遅れ|交通|移動|バス|タクシー|モノレール|ゆいレール|行き方|道順|ルート/.test(q)) return buildTransportAnswer(effectiveQuestion, now);
  if (/文化|マナー|方言|言葉|沖縄そば|ゴーヤ|紅いも|お土産|買い物|写真|撮影|sns|投稿|平和学習|ひめゆり/.test(q)) return buildSafetyEtiquetteAnswer();
  if (/号車|体験|美ら海|水族館|もとぶ元気村|ニライカナイ|川|リバー|トレッキング/.test(q)) return buildActivityAnswer(effectiveQuestion);
  return buildMenu();
}
