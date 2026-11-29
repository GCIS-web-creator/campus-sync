export const ST_MODE_LIFF_URL = 'https://liff.line.me/2012791695-OIyf4BUb';

export const OKINAWA_ST_MODE = {
  startDate: '2026-12-04',
  endDate: '2026-12-07',
  groups: ['2-7', '2-8'],
  flights: {
    outbound: { date: '2026-12-04', airline: 'JAL', flight: 'JAL909', route: '羽田 → 那覇' },
    inbound: { date: '2026-12-07', airline: 'JAL', flight: 'JAL914', route: '那覇 → 羽田' },
  },
  dailyDigestTimeJST: '06:15',
  remindersPerDayMax: 2,
  reminderAndOverflowBudgetMessages: 240,
  botSlots: [6, 7],
  csaiIncluded: false,
} as const;

export type StudyTourDay = {
  date: string;
  day: number;
  title: string;
  items: Array<{ time?: string; title: string; details?: string }>;
};

export const ST_DAYS: StudyTourDay[] = [
  { date: '2026-12-04', day: 1, title: '平和学習・那覇へ', items: [
    { time: '08:00', title: '羽田空港集合' },
    { time: '09:40', title: 'JAL909 羽田発' },
    { title: '那覇到着・平和学習', details: 'ひめゆりの塔・平和祈念公園等。詳細時刻は学校のしおりを優先。' },
    { title: '那覇国際高校との交流' },
    { title: 'ホテルへ', details: '南西観光ホテル' },
  ]},
  { date: '2026-12-05', day: 2, title: '体験学習・美ら海水族館', items: [
    { title: '号車別の体験プログラム', details: 'もとぶ元気村・がじゅまる自然学校・ニライカナイ等。号車ごとの詳細はしおりを確認。' },
    { title: '美ら海水族館', details: '号車により午前・午後の順序が異なる。' },
  ]},
  { date: '2026-12-06', day: 3, title: '研修道場・タクシー班別研修', items: [
    { time: '08:00 / 08:15', title: '号車別出発', details: '前半・後半号車で出発時刻が異なる。' },
    { time: '12:30', title: '研修道場で58期生大会' },
    { time: '17:00', title: '研修終了' },
    { time: '17:30', title: 'ホテル帰着予定' },
    { title: 'タクシー班別研修', details: '班別ルートは個別管理せず、共通の注意事項・集合案内のみ掲載。' },
  ]},
  { date: '2026-12-07', day: 4, title: '道の駅かでな・国際通り・帰京', items: [
    { title: '道の駅かでな' },
    { title: '国際通り班別自主研修', details: '個別ルートは管理せず、共通の注意事項・集合案内のみ掲載。' },
    { time: '14:20', title: '那覇空港集合' },
    { time: '15:45', title: 'JAL914 那覇発' },
    { time: '18:00', title: '羽田到着予定' },
  ]},
];

export const ST_CHECKLIST = {
  outbound: [
    '旅行のしおり・必要書類',
    'スマートフォン・充電器',
    'モバイルバッテリー（機内持ち込みのみ）',
    '財布・交通／旅行に必要なもの',
    '常用するもの・学校指定の持ち物',
  ],
  airSafety: [
    'モバイルバッテリーは預け入れ不可。機内持ち込みにし、手元で保管する。',
    'モバイルバッテリーは機内で本体を充電したり、他機器へ充電したりしない。',
    'コードレスヘアアイロン等、電池・ガスを内蔵する機器は製品仕様と航空会社の最新ルールを確認する。',
    'ハサミ・カッター等の刃物類は機内持ち込みできない場合がある。学校のしおりと航空会社の規定を確認する。',
    '危険物・可燃性物質・花火・ガスボンベ等は持ち込まない。',
    '判断に迷う品物は、荷造り前に保護者・教員または航空会社へ確認する。',
  ],
};
