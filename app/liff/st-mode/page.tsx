'use client';

import { useEffect, useMemo, useState } from 'react';
import OkinawaItineraryMap from '@/components/st-mode/OkinawaItineraryMap';
import {
  OKINAWA_ST_MODE,
  ST_CHECKLIST,
  ST_DAYS,
  ST_DAY_ONE_GROUP_SCHEDULES,
  ST_DAY_TWO_COURSES,
  ST_HOTEL_RULES,
  ST_PRETRIP_GUIDANCE,
  ST_TRIP_LINK_COLLECTION,
} from '@/lib/st-mode/okinawa-st';

function tokyoDateKey() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

type OkinawaWeatherHour = { time: string; temperatureC: number | null; precipitationProbability: number | null; rainMm: number };
type OkinawaWeatherDay = {
  date: string; weatherCode: number; description: string; highC: number | null; lowC: number | null;
  precipitationProbabilityMax: number | null; precipitationTotalMm: number; windMaxKmh: number | null;
  hours: OkinawaWeatherHour[];
};
type OkinawaWeatherBundle = { location: string; updatedAt: string; source: string; days: OkinawaWeatherDay[] };

function weatherIconName(code: number): string {
  if (code === 0) return 'sunny';
  if (code === 1 || code === 2) return 'partly_cloudy';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return code >= 56 ? 'sleet' : 'rain_light';
  if (code >= 61 && code <= 67) return code === 61 ? 'rain_light' : 'rain_heavy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 80 && code <= 82) return code === 80 ? 'shower' : 'rain_heavy';
  if (code >= 95) return code === 96 || code === 99 ? 'hail' : 'thunderstorm';
  return 'partly_cloudy';
}

function WeatherIcon({ icon, className = 'h-8 w-8' }: { icon: string; className?: string }) {
  return <img src={'/weather-icons/' + encodeURIComponent(icon) + '.svg'} alt="" aria-hidden="true" className={className + ' inline-block object-contain'} loading="lazy" />;
}
function formatTemperature(value: number | null): string {
  return value === null ? '—' : Math.round(value) + '°';
}

// Highlight only recommendations backed by the selected day's live Okinawa forecast.
type OutfitVariant = 'sunny' | 'windy' | 'rainy';

function OutfitIllustration({ variant }: { variant: OutfitVariant }) {
  const isWindy = variant === 'windy';
  const isRainy = variant === 'rainy';
  const topColor = isRainy ? '#168b91' : isWindy ? '#e5a65f' : '#e77d68';
  const pantsColor = isRainy ? '#456d72' : '#647d70';
  const shoesColor = isRainy ? '#315d67' : '#f5eee0';
  const label = isRainy ? '雨の日の服装イラスト' : isWindy ? '風が強い日の服装イラスト' : '晴れ・暖かい日の服装イラスト';

  return (
    <svg viewBox="0 0 320 210" role="img" aria-label={label} className="h-40 w-full" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={'outfit-sky-' + variant} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={isRainy ? '#d4e8e5' : isWindy ? '#e9eadb' : '#f8dfb7'} />
          <stop offset="1" stopColor="#f7f0dc" />
        </linearGradient>
      </defs>
      <rect width="320" height="210" rx="22" fill={'url(#outfit-sky-' + variant + ')'} />
      <circle cx="265" cy="42" r="23" fill={isRainy ? '#b8d2d0' : '#f2c66f'} opacity={isRainy ? '.65' : '.95'} />
      <path d="M0 154 Q52 140 105 154 T212 151 T320 146 V210 H0Z" fill="#c8e1d1" />
      <path d="M0 179 Q70 163 138 179 T270 174 T320 173" fill="none" stroke="#8fc9bd" strokeWidth="3" opacity=".8" />
      {isRainy ? (
        <g stroke="#6ba7b2" strokeWidth="3" strokeLinecap="round">
          <path d="M246 84 l-6 14 M273 101 l-6 14 M221 112 l-6 14 M295 129 l-6 14" />
        </g>
      ) : (
        <g fill="none" stroke="#f3c77b" strokeWidth="2.5" strokeLinecap="round">
          <path d="M265 8 v-5 M299 42 h5 M231 42 h-5 M289 18 l4 -4 M241 18 l-4 -4" />
        </g>
      )}
      <ellipse cx="143" cy="190" rx="54" ry="8" fill="#729c8a" opacity=".28" />

      {/* Hat or hood */}
      <circle cx="143" cy="39" r="16" fill="#e9b995" />
      <path d="M127 38 Q128 18 145 20 Q159 22 159 37 Q147 30 127 38Z" fill="#4c5148" />
      {isRainy ? (
        <path d="M120 44 Q117 16 143 12 Q169 16 166 49 L158 59 L126 58Z" fill="none" stroke="#168b91" strokeWidth="8" strokeLinecap="round" />
      ) : (
        <g>
          <path d="M124 27 Q141 11 158 27 L164 34 L120 34Z" fill={isWindy ? '#e5a65f' : '#e77d68'} />
          <path d="M118 35 Q143 31 168 36" fill="none" stroke={isWindy ? '#bd8549' : '#b75b50'} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}

      {/* Arms and top */}
      <path d="M122 68 Q111 70 105 91 L96 112 M163 68 Q175 74 180 94 L186 112" fill="none" stroke="#e9b995" strokeWidth="10" strokeLinecap="round" />
      <path d="M126 58 Q143 53 160 59 L174 77 L163 88 L169 119 Q143 128 116 119 L122 88 L111 77Z" fill={topColor} stroke={isRainy ? '#0d6e78' : isWindy ? '#bd8549' : '#c76459'} strokeWidth="2" strokeLinejoin="round" />
      {(isWindy || isRainy) && <path d="M143 61 L143 120 M132 65 L143 77 L154 65" fill="none" stroke="#e3f0df" strokeWidth="3" strokeLinecap="round" />}
      {!isWindy && !isRainy && <path d="M130 62 L143 74 L156 62" fill="none" stroke="#f7d6b6" strokeWidth="3" strokeLinecap="round" />}

      {/* Trousers and sneakers */}
      <path d="M118 117 Q143 123 168 117 L164 171 L150 171 L143 137 L135 171 L121 171Z" fill={pantsColor} stroke="#3e625f" strokeWidth="2" strokeLinejoin="round" />
      <path d="M143 128 L143 168" stroke="#d9e6d7" strokeWidth="2" opacity=".7" />
      <path d="M120 168 L136 168 L139 179 Q129 185 112 180 Q112 174 120 168Z M150 168 L164 168 L174 178 Q174 184 151 181 Q146 178 150 168Z" fill={shoesColor} stroke="#496b68" strokeWidth="2" />
      <path d="M118 178 L136 178 M153 178 L170 178" stroke="#6b9990" strokeWidth="2" strokeLinecap="round" />

      {/* Rain gear or wind/sun accessory */}
      {isRainy ? (
        <g transform="translate(205 73)">
          <path d="M0 30 Q22 -5 45 30 Q33 24 23 31 Q12 23 0 30Z" fill="#e77d68" stroke="#b95e59" strokeWidth="2" />
          <path d="M23 30 V77 Q23 87 31 82" fill="none" stroke="#775c4c" strokeWidth="3" strokeLinecap="round" />
          <path d="M8 31 Q23 12 38 31" fill="none" stroke="#f9d6af" strokeWidth="2" />
        </g>
      ) : isWindy ? (
        <g transform="translate(210 75)" fill="none" stroke="#6aa9a0" strokeWidth="4" strokeLinecap="round">
          <path d="M0 10 Q18 0 35 10 Q43 15 32 20 H7 M7 37 H42 Q52 37 45 46 H23" />
        </g>
      ) : (
        <g transform="translate(211 79)">
          <path d="M6 31 Q18 4 35 31Z" fill="#e77d68" stroke="#b95e50" strokeWidth="2" />
          <path d="M20 31 V48 Q20 54 26 51" fill="none" stroke="#8b6c4e" strokeWidth="3" strokeLinecap="round" />
          <path d="M9 31 H33" stroke="#f7d6b6" strokeWidth="2" />
        </g>
      )}
      <text x="18" y="197" fill="#52736d" fontSize="9" fontWeight="700" letterSpacing="1.4">ISLAND OUTFIT</text>
    </svg>
  );
}

export default function OkinawaStudyTourPage() {
  const [today, setToday] = useState('');
  const [activeTab, setActiveTab] = useState<'home' | 'schedule' | 'weather' | 'prepare' | 'stay'>('home');
  const [prepareSection, setPrepareSection] = useState<'checklist' | 'flight' | 'baggage' | 'outfit'>('checklist');
  const [outfitDayKey, setOutfitDayKey] = useState(ST_DAYS[0].date);
  const [staySection, setStaySection] = useState<'hotel' | 'links'>('hotel');
  const [dayKey, setDayKey] = useState(ST_DAYS[0].date);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [okinawaWeather, setOkinawaWeather] = useState<OkinawaWeatherBundle | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState('');

  useEffect(() => {
    const key = tokyoDateKey();
    setToday(key);
    const currentDay = ST_DAYS.find((item) => item.date === key);
    if (currentDay) {
      setDayKey(currentDay.date);
      setOutfitDayKey(currentDay.date);
    }

    let cancelled = false;
    fetch('/api/st-mode/weather', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('沖縄の天気予報を取得できませんでした。');
        return await response.json() as OkinawaWeatherBundle;
      })
      .then((data) => {
        if (!cancelled) {
          setOkinawaWeather(data);
          setWeatherError('');
        }
      })
      .catch((error) => {
        if (!cancelled) setWeatherError(error instanceof Error ? error.message : '天気予報を取得できませんでした。');
      })
      .finally(() => {
        if (!cancelled) setWeatherLoading(false);
      });

    return () => { cancelled = true; };
  }, []);

  const phase = useMemo(() => {
    if (!today) return 'loading';
    if (today < OKINAWA_ST_MODE.startDate) return 'preview';
    if (today <= OKINAWA_ST_MODE.endDate) return 'active';
    return 'archive';
  }, [today]);
  const day = ST_DAYS.find((item) => item.date === dayKey) ?? ST_DAYS[0];
  const outfitForecast = okinawaWeather?.days?.find((item) => item.date === outfitDayKey) ?? null;
  const outfitHasRain = !!outfitForecast && (
    (outfitForecast.precipitationProbabilityMax ?? 0) >= 50
    || outfitForecast.precipitationTotalMm >= 2
    || (outfitForecast.weatherCode >= 51 && outfitForecast.weatherCode <= 67)
    || (outfitForecast.weatherCode >= 80 && outfitForecast.weatherCode <= 82)
    || outfitForecast.weatherCode === 85
    || outfitForecast.weatherCode === 86
    || outfitForecast.weatherCode >= 95
  );
  const outfitNeedsLayer = !!outfitForecast && (
    (outfitForecast.lowC !== null && outfitForecast.lowC <= 18)
    || (outfitForecast.highC !== null && outfitForecast.highC <= 21)
    || (outfitForecast.windMaxKmh !== null && outfitForecast.windMaxKmh >= 22)
  );
  const recommendedOutfit: OutfitVariant = outfitHasRain ? 'rainy' : outfitNeedsLayer ? 'windy' : 'sunny';
  const outfitOptions: { key: OutfitVariant; title: string; description: string; pieces: string[]; note: string }[] = [
    {
      key: 'sunny',
      title: '晴れ・暖かい日のコーデ',
      description: '風が穏やかで暖かい日は、動きやすく軽い服装に。',
      pieces: ['半袖Tシャツ・薄手のトップス', '薄手の長ズボン', '帽子・歩きやすいスニーカー'],
      note: '日差しが強い時間は帽子を。見学や移動が多いので、足元は歩き慣れた靴がおすすめ。',
    },
    {
      key: 'windy',
      title: '風が強い・涼しい日のコーデ',
      description: '朝夕や海沿いに備えて、脱ぎ着できる羽織りを。',
      pieces: ['Tシャツ＋薄手のパーカーやカーディガン', '長ズボン', 'スニーカー・必要なら薄手の帽子'],
      note: '厚手の上着1枚より、薄手の羽織りを重ねて温度調節できる組み合わせが便利。',
    },
    {
      key: 'rainy',
      title: '雨の日のコーデ',
      description: '濡れても乾きやすく、両手を空けやすい服装に。',
      pieces: ['軽いレインジャケット', '乾きやすい長ズボン', '撥水スニーカー・折りたたみ傘'],
      note: '傘だけでなく、フード付きの雨具もあると風のある雨に対応しやすい。',
    },
  ];


  const phaseText = phase === 'preview'
    ? '出発前プレビュー'
    : phase === 'active'
      ? '沖縄ST・旅行期間中'
      : phase === 'archive'
        ? '旅行アーカイブ'
        : '日付を確認中';

  const tabs = [
    { key: 'home' as const, label: 'ホーム', sub: 'OVERVIEW' },
    { key: 'schedule' as const, label: '日程', sub: 'SCHEDULE' },
    { key: 'weather' as const, label: '天気', sub: 'WEATHER' },
    { key: 'prepare' as const, label: '準備', sub: 'PREPARATION' },
    { key: 'stay' as const, label: 'ホテル・リンク', sub: 'STAY & LINKS' },
  ];

  const shortcuts = [
    { key: 'schedule' as const, title: '4日間の日程', description: '時間・集合・見学予定を確認', mark: '01', accent: 'bg-[#e3f2e9]' },
    { key: 'weather' as const, title: '沖縄の天気', description: '気温・雨・風と時間別予報', mark: '02', accent: 'bg-[#dff2f2]' },
    { key: 'prepare' as const, title: '出発前の準備', description: '持ち物・服装・航空便・手荷物ルール', mark: '03', accent: 'bg-[#fff0dc]' },
    { key: 'stay' as const, title: 'ホテル・資料', description: '宿泊時の注意と共有リンク', mark: '04', accent: 'bg-[#fbe9e9]' },
  ];

  return (
    <main className="min-h-screen bg-[#f4f0e6] text-[#173f43]">
      <header className="relative isolate overflow-hidden bg-[#073f4b] text-white">
        <div className="absolute inset-0 bg-[linear-gradient(125deg,#0a4851_0%,#087e89_50%,#1a9ca0_100%)]" />
        <svg viewBox="0 0 1440 430" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full opacity-90" aria-hidden="true">
          <defs>
            <linearGradient id="okinawa-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f8bd91" /><stop offset="1" stopColor="#63c8c5" /></linearGradient>
            <linearGradient id="okinawa-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1aa5a4" /><stop offset="1" stopColor="#07576a" /></linearGradient>
          </defs>
          <rect width="1440" height="430" fill="url(#okinawa-sky)" opacity=".46" />
          <circle cx="1110" cy="112" r="66" fill="#ffd79b" opacity=".95" />
          <path d="M0 225 Q130 205 250 228 T510 222 T770 225 T1030 218 T1440 230 V430 H0Z" fill="url(#okinawa-sea)" />
          <path d="M0 263 Q150 243 300 267 T600 264 T900 258 T1200 260 T1440 250" fill="none" stroke="#b8eeDE" strokeWidth="5" opacity=".62" />
          <path d="M0 318 Q160 296 330 320 T660 314 T990 313 T1320 309 T1440 310" fill="none" stroke="#e3f4df" strokeWidth="3" opacity=".45" />
          <path d="M0 368 Q180 346 360 367 T720 362 T1080 360 T1440 352 V430 H0Z" fill="#f4d8a8" opacity=".8" />
          <path d="M0 224 Q170 189 300 220 Q392 244 485 217 Q560 193 645 220 L645 250 H0Z" fill="#1a6557" opacity=".78" />
          <path d="M970 231 Q1095 189 1190 223 Q1295 253 1440 218 L1440 256 L970 256Z" fill="#155f54" opacity=".92" />
          <g fill="none" stroke="#104b43" strokeLinecap="round" strokeLinejoin="round" opacity=".95">
            <path d="M1270 279 Q1290 190 1286 93" strokeWidth="11" />
            <path d="M1286 100 Q1215 45 1165 73 Q1218 85 1267 117" strokeWidth="8" />
            <path d="M1288 98 Q1322 35 1390 38 Q1341 74 1303 116" strokeWidth="8" />
            <path d="M1281 101 Q1251 28 1284 7 Q1304 57 1297 99" strokeWidth="8" />
            <path d="M1273 110 Q1198 96 1182 129 Q1234 126 1275 132" strokeWidth="8" />
            <path d="M1298 109 Q1368 93 1400 121 Q1343 126 1304 133" strokeWidth="8" />
          </g>
          <g fill="#e7756f" opacity=".95">
            <path d="M1055 282 C1024 255 1002 279 1014 302 C987 306 992 338 1020 337 C1017 367 1049 368 1058 342 C1075 363 1101 347 1085 322 C1113 307 1093 279 1068 292 C1074 267 1047 260 1055 282Z" />
            <circle cx="1055" cy="315" r="11" fill="#f5d394" />
          </g>
          <g fill="none" stroke="#f7e5c4" strokeWidth="3" opacity=".45">
            <path d="M40 393 Q90 365 140 393 T240 393 T340 393" />
            <path d="M1090 394 Q1140 366 1190 394 T1290 394 T1390 394" />
          </g>
        </svg>
        <div className="absolute inset-0 bg-gradient-to-r from-[#073e49]/85 via-[#073e49]/45 to-transparent" />
        <div className="relative mx-auto max-w-6xl px-5 pb-10 pt-8 sm:pb-14 sm:pt-12">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-white/35 bg-[#eaf3ed] px-3 py-1 text-[10px] font-black tracking-[.18em] text-[#fff3dc]">CAMPUSSYNC · ISLAND EDITION</span>
            <span className={phase === 'active' ? 'rounded-full bg-[#d7f0d6] px-3 py-1 text-xs font-black text-[#235a42]' : 'rounded-full bg-[#ffe4b8] px-3 py-1 text-xs font-black text-[#754d25]'}>{phaseText}</span>
          </div>
          <p className="mt-7 text-xs font-black tracking-[.32em] text-[#ffe0b8]">RYUKYU BLUE · STUDY TOUR 2026</p>
          <h1 className="mt-2 text-5xl font-black tracking-[-.05em] sm:text-7xl">OKINAWA <span className="text-[#ffd397]">ST</span></h1>
          <p className="mt-3 text-base font-bold tracking-wide text-white sm:text-lg">島の風を感じながら、4日間をたどろう。</p>
          <p className="mt-2 text-xs font-semibold tracking-[.16em] text-[#e1f1e7]">2026.12.04 FRI — 12.07 MON · 58TH GENERATION</p>
          {phase === 'preview' && (
            <p className="mt-5 max-w-xl rounded-2xl border border-white/20 bg-[#073e49]/45 p-3 text-sm leading-6 text-white backdrop-blur-sm">
              出発前プレビューです。日程・天気・持ち物を、下のメニューから必要なときに確認できます。
            </p>
          )}
          {phase === 'active' && <p className="mt-4 inline-flex rounded-full bg-[#d8f1df] px-3 py-1.5 text-xs font-black text-[#235a42]">旅行期間中 · 日程メニューから当日の予定を確認</p>}
          {phase === 'archive' && <p className="mt-4 inline-flex rounded-full bg-[#eaf3ed] px-3 py-1.5 text-xs font-bold text-white">旅行アーカイブ · 4日間の記録</p>}
        </div>
        <div className="relative h-3 bg-[repeating-linear-gradient(135deg,#f1c38d_0px,#f1c38d_7px,#c56e60_7px,#c56e60_14px)] opacity-85" />
      </header>

      <nav className="sticky top-0 z-30 border-b border-[#d8e5d9] bg-[#fffdf7]/95 shadow-sm backdrop-blur" aria-label="沖縄STメニュー">
        <div className="mx-auto max-w-6xl px-3">
          <div role="tablist" aria-label="表示する情報" className="flex gap-1 overflow-x-auto py-2.5">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.key}
                aria-pressed={activeTab === tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={'min-w-[5.8rem] flex-1 rounded-xl px-3 py-2.5 text-center transition ' + (activeTab === tab.key ? 'bg-[#0b7780] text-white shadow-sm' : 'text-[#47676a] hover:bg-[#e6f0e8]')}
              >
                <span className="block whitespace-nowrap text-sm font-black">{tab.label}</span>
                <span className={'mt-0.5 block text-[8px] font-bold tracking-[.14em] ' + (activeTab === tab.key ? 'text-[#d6efdd]' : 'text-[#799093]')}>{tab.sub}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>

      <div className="mx-auto max-w-6xl space-y-5 px-4 py-5 pb-12 sm:py-7">
        {activeTab === 'home' && (
          <>
            <OkinawaItineraryMap today={today} />

            <section className="overflow-hidden rounded-[1.75rem] border border-[#dbe6d9] bg-white shadow-sm">
              <div className="grid gap-0 md:grid-cols-[1.2fr_.8fr]">
                <div className="p-5 sm:p-7">
                  <p className="text-[10px] font-black tracking-[.2em] text-[#0b8585]">ISLAND TRIP GUIDE</p>
                  <h2 className="mt-2 text-2xl font-black tracking-tight text-[#164a4d] sm:text-3xl">旅の情報を、目的別に。</h2>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-[#617a78]">日程・天気・出発準備・宿泊情報をそれぞれのページに分けました。知りたい項目のボタンを押して確認してください。</p>
                  <button type="button" onClick={() => setActiveTab('schedule')} className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#0b7780] px-5 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-[#09656d]">4日間の日程を見る <span className="ml-2">→</span></button>
                </div>
                <div className="grid grid-cols-2 gap-px bg-[#dce9df]">
                  <div className="bg-[#e9f4eb] p-4">
                    <p className="text-[10px] font-black tracking-widest text-[#67827b]">OUTBOUND</p>
                    <p className="mt-2 text-2xl font-black text-[#155b62]">JAL909</p>
                    <p className="mt-1 text-xs font-semibold text-[#607b78]">12/04 · 羽田 09:40</p>
                    <p className="text-xs text-[#607b78]">→ 那覇 12:40</p>
                  </div>
                  <div className="bg-[#fff1dc] p-4">
                    <p className="text-[10px] font-black tracking-widest text-[#99724c]">RETURN</p>
                    <p className="mt-2 text-2xl font-black text-[#9a5a49]">JAL914</p>
                    <p className="mt-1 text-xs font-semibold text-[#836d5a]">12/07 · 那覇 15:45</p>
                    <p className="text-xs text-[#836d5a]">→ 羽田 18:00</p>
                  </div>
                </div>
              </div>
            </section>

            <section>
              <div className="mb-3 flex items-end justify-between">
                <div><p className="text-[10px] font-black tracking-[.2em] text-[#0b8585]">QUICK ACCESS</p><h2 className="mt-1 text-lg font-black text-[#17494d]">見たい情報を選ぶ</h2></div>
                <span className="text-[10px] font-bold text-[#81918a]">TAP TO OPEN</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {shortcuts.map((item) => (
                  <button key={item.key} type="button" onClick={() => setActiveTab(item.key)} className={'rounded-2xl border border-[#dce7dc] p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ' + item.accent}>
                    <span className="text-[10px] font-black tracking-[.18em] text-[#62817d]">{item.mark} / OPEN</span>
                    <span className="mt-2 block text-base font-black text-[#17494d]">{item.title}</span>
                    <span className="mt-1 block text-xs leading-5 text-[#617a78]">{item.description}</span>
                    <span className="mt-3 block text-right text-sm font-black text-[#0b7780]">開く →</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[#d7e5dc] bg-[#e8f2e7] p-4">
              <p className="text-xs font-black text-[#276756]">TRAVEL NOTE</p>
              <p className="mt-1 text-sm leading-6 text-[#42665d]">時刻・集合・活動の実施可否は、学校と現地スタッフの当日指示を優先してください。予定を確認したら、必要な情報だけ各ページで見直せます。</p>
            </section>
          </>
        )}

        {activeTab === 'weather' && (
          <section className="rounded-3xl border border-[#c2ddd6] bg-[#e8f4f0] p-4 shadow-xl sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold tracking-[.18em] text-[#17686c]">OKINAWA WEATHER · DEC 4–7</p>
                        <h2 className="mt-1 text-xl font-black">沖縄の4日間の天気</h2>
                        <p className="mt-1 text-xs text-[#536f72]">那覇周辺の予報 · 旅行中も最新情報に更新</p>
                      </div>
                      {okinawaWeather?.updatedAt && (
                        <span className="text-right text-[11px] text-[#71888a]">
                          更新 {new Date(okinawaWeather.updatedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                    {weatherLoading && <p className="mt-4 text-sm text-[#536f72]">沖縄の予報を取得しています…</p>}
                    {!weatherLoading && weatherError && (
                      <p className="mt-4 rounded-xl bg-[#fff4d8] p-3 text-sm text-[#8b5d1f]">{weatherError} 時間をおいて再読み込みしてください。</p>
                    )}
                    {!weatherLoading && !weatherError && (
                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {ST_DAYS.map((item) => {
                          const forecast = okinawaWeather?.days?.find((entry) => entry.date === item.date);
                          const selectedHours = forecast?.hours.filter((hour) => ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'].includes(hour.time)) ?? [];
                          return (
                            <article key={item.date} className="rounded-2xl border border-[#dce9e1] bg-[#edf7f4] p-3">
                              <p className="text-xs font-bold text-[#17686c]">12/{item.date.slice(8, 10)}（{['金','土','日','月'][item.day - 1]}） · DAY {item.day}</p>
                              {forecast ? (
                                <>
                                  <p className="mt-2 text-2xl"><WeatherIcon icon={weatherIconName(forecast.weatherCode)} className="h-14 w-14" /></p>
                                  <p className="mt-1 text-sm font-bold">{forecast.description}</p>
                                  <p className="mt-1 text-lg font-black">{formatTemperature(forecast.highC)} <span className="text-sm font-medium text-[#71888a]">/ {formatTemperature(forecast.lowC)}</span></p>
                                  <div className="mt-2 space-y-1 text-xs text-[#536f72]">
                                    <p className="flex items-center gap-1.5"><WeatherIcon icon="precip_probability" className="h-4 w-4" />降水確率 最大 {forecast.precipitationProbabilityMax === null ? '—' : forecast.precipitationProbabilityMax + '%'}</p>
                                    <p className="flex items-center gap-1.5"><WeatherIcon icon="rain_light" className="h-4 w-4" />降水量 {forecast.precipitationTotalMm.toFixed(1)} mm</p>
                                    <p className="flex items-center gap-1.5"><WeatherIcon icon="wind" className="h-4 w-4" />最大風速 {forecast.windMaxKmh === null ? '—' : Math.round(forecast.windMaxKmh) + ' km/h'}</p>
                                  </div>
                                  <details className="mt-3 border-t border-[#dce9e1] pt-2"><summary className="cursor-pointer py-2 text-xs font-black text-[#17686c]">時間別の気温・降水確率を見る</summary><div className="pt-1">
                                    <p className="mb-1 text-[10px] font-bold tracking-wider text-[#71888a]">時間別の気温</p>
                                    <div className="grid grid-cols-3 gap-1">
                                      {selectedHours.map((hour) => (
                                        <div key={hour.time} className="rounded-md bg-[#f7fbf6] px-1 py-1 text-center">
                                          <p className="text-[10px] text-[#71888a]">{hour.time.slice(0, 2)}時</p>
                                          <p className="text-xs font-bold">{formatTemperature(hour.temperatureC)}</p>
                                          {hour.precipitationProbability !== null && <p className="text-[9px] text-[#17686c]">{hour.precipitationProbability}%</p>}
                                        </div>
                                      ))}
                                    </div>
                                  </div></details>
                                </>
                              ) : (
                                <p className="mt-3 text-xs leading-5 text-[#8b5d1f]">この日の予報はまだ取得できません。更新後に表示します。</p>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                    <p className="mt-3 text-[11px] leading-5 text-[#71888a]">予報は更新により変わります。体験活動の実施可否・服装・集合判断は、学校と現地スタッフの当日指示を優先してください。提供：Open-Meteo</p>
                  </section>
        )}

        {activeTab === 'schedule' && (
          <section className="rounded-3xl border border-[#dce9e1] bg-[#f7fbf6] p-4 shadow-xl sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold tracking-[.18em] text-[#087e83]">DAILY SCHEDULE</p>
                        <h2 className="mt-1 text-2xl font-black">{day.title}</h2>
                        <p className="mt-1 text-sm text-[#536f72]">{day.subtitle}</p>
                      </div>
                      <span className="rounded-xl bg-[#eaf3ed] px-3 py-2 text-right text-xs font-semibold text-[#294d50]">DAY {day.day}<br />{day.date.replaceAll('-', '/')}</span>
                    </div>
                    <div className="mt-4 grid grid-cols-4 gap-2">
                      {ST_DAYS.map((item) => (
                        <button key={item.date} onClick={() => setDayKey(item.date)} className={dayKey === item.date ? 'rounded-xl bg-[#0b7780] px-2 py-3 text-left text-white' : 'rounded-xl bg-[#eaf3ed] px-2 py-3 text-left text-[#47676a] hover:bg-[#dcebe1]'}>
                          <span className="block text-xs font-bold">DAY {item.day}</span>
                          <span className="mt-1 block text-xs font-semibold">{item.date.slice(5).replace('-', '/')}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 space-y-2">
                      {day.items.map((item, index) => (
                        <div key={index} className="flex gap-3 rounded-xl bg-[#f7fbf6] p-3">
                          <span className="w-28 shrink-0 text-sm font-black text-[#087e83]">{item.time ?? '随時'}</span>
                          <div className="min-w-0">
                            <p className="font-bold">{item.title}</p>
                            {item.details && <p className="mt-1 text-sm leading-6 text-[#536f72]">{item.details}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 text-xs leading-5 text-[#98661f]">時刻は学校配布の生徒用しおりに基づく目安です。号車・クラス別の個別指示や当日の先生の案内を優先してください。</p>
          
          
                    <details className="mt-4 overflow-hidden rounded-2xl border border-[#c9ded4] bg-[#f7fbf6]">
                      <summary className="cursor-pointer list-none px-4 py-4 font-black text-[#17686c] marker:hidden">
                        班別・号車別の詳しい行程と当日の注意
                        <span className="float-right text-sm font-bold text-[#a65f4d]">＋ 開く</span>
                      </summary>
                      <div className="space-y-4 border-t border-[#dce9e1] p-4">
                      {day.day === 1 && (
                        <div className="mt-5 grid gap-3 sm:grid-cols-2">
                          {ST_DAY_ONE_GROUP_SCHEDULES.map((group) => (
                            <section key={group.group} className="rounded-2xl border border-[#c2ddd6] bg-[#edf5ef] p-4">
                              <p className="text-xs font-bold tracking-widest text-[#087e83]">{group.groupLabel}</p>
                              <h3 className="mt-1 text-xl font-black">{group.group}｜{group.groupLabel.startsWith('A班') ? 'A班' : 'B班'}の行程</h3>
                              <div className="mt-3 space-y-3">
                                {group.items.map((item) => (
                                  <div key={item.time} className="border-l-2 border-cyan-300/50 pl-3">
                                    <p className="text-sm font-black text-[#147d80]">{item.time}</p>
                                    <p className="mt-1 text-sm font-bold">{item.title}</p>
                                    <p className="mt-1 text-xs leading-5 text-[#536f72]">{item.details}</p>
                                  </div>
                                ))}
                              </div>
                            </section>
                          ))}
                          <div className="rounded-2xl bg-[#fff4d8] p-4 sm:col-span-2">
                            <p className="font-bold text-[#8b5d1f]">平和学習での注意</p>
                            <p className="mt-1 text-sm leading-6 text-[#294d50]">ひめゆりの塔・資料館では黙祷し、静かに見学します。平和の火前での写真はピースサインなし。売店でのお土産購入は禁止（自動販売機は可）です。</p>
                          </div>
                          
                          
                        </div>
                      )}
            
                      {day.day === 2 && (
                        <div className="mt-5 space-y-3">
                          <h3 className="text-lg font-black">号車別コース（自分の号車を確認）</h3>
                          <div className="grid gap-3 md:grid-cols-3">
                            {ST_DAY_TWO_COURSES.map((course) => (
                              <section key={course.title} className="rounded-2xl border border-[#dce9e1] bg-[#edf5ef] p-4">
                                <p className="text-xs font-bold text-[#087e83]">{course.vehicles}</p>
                                <h4 className="mt-1 font-black">{course.title}</h4>
                                <ul className="mt-3 space-y-2">
                                  {course.items.map((item) => <li key={item} className="text-sm leading-5 text-[#294d50]">{item}</li>)}
                                </ul>
                                <ul className="mt-3 space-y-1 border-t border-[#dce9e1] pt-3">
                                  {course.notes.map((note) => <li key={note} className="text-xs leading-5 text-[#8b5d1f]">• {note}</li>)}
                                </ul>
                              </section>
                            ))}
                          </div>
                        </div>
                      )}
            
                      {day.day === 3 && (
                        <div className="mt-5 rounded-2xl bg-[#e8f5eb] p-4">
                          <h3 className="font-black text-[#256a4d]">タクシー班別研修の共通ルール</h3>
                          <p className="mt-1 text-sm leading-6 text-[#294d50]">事前提出し担任が確認した行程表のとおりに行動し、予定外の場所へは行きません。研修は17:00に終了し、17:30のホテル帰着を最優先します。個別ルートはこの画面では管理・表示しません。</p>
                          <p className="mt-2 text-sm leading-6 text-[#294d50]">海や川での遊泳、指定外のマリンスポーツ、レンタサイクル、自分で操縦する船・ボートの利用などは禁止です。ナビービーチのバナナボートは参加承諾者のみです。</p>
                        </div>
                      )}
            
                      {day.day === 4 && (
                        <div className="mt-5 rounded-2xl bg-[#fff0f5] p-4">
                          <h3 className="font-black text-[#a34d74]">国際通り・班別自主研修</h3>
                          <p className="mt-1 text-sm leading-6 text-[#294d50]">クラス混成2〜6名の班で行動します。単独行動はせず、班員全員で行動。行動範囲は国際通り周辺の指定エリア内。14:20までに那覇空港3階出発ロビーへ集合します。</p>
                          <p className="mt-2 text-sm leading-6 text-[#294d50]">荷物は基本1つ。入りきらないお土産用の袋を別に持つ場合も1つまで。はぐれたら本部へ連絡し、那覇空港を目指します。</p>
                        </div>
                      )}
                      </div>
                    </details>
          
                  </section>
        )}

        {activeTab === 'prepare' && (
          <div className="space-y-4">
            <div>
              <p className="text-[10px] font-black tracking-[.2em] text-[#0b8585]">PREPARATION MENU</p>
              <h2 className="mt-1 text-xl font-black text-[#17494d]">出発準備</h2>
              <div role="tablist" aria-label="出発準備の項目" className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-[#dce7dc] bg-white p-2 shadow-sm sm:grid-cols-4">
                {[
                  {key:'checklist' as const,label:'持ち物'},
                  {key:'outfit' as const,label:'服装'},
                  {key:'flight' as const,label:'航空便'},
                  {key:'baggage' as const,label:'空港・手荷物'},
                ].map((item) => (
                  <button key={item.key} type="button" role="tab" aria-selected={prepareSection === item.key} aria-pressed={prepareSection === item.key} onClick={() => setPrepareSection(item.key)} className={'min-h-11 rounded-xl px-2 py-2 text-xs font-black transition ' + (prepareSection === item.key ? 'bg-[#0b7780] text-white shadow-sm' : 'text-[#47676a] hover:bg-[#e6f0e8]')}>{item.label}</button>
                ))}
              </div>
            </div>
            {prepareSection === 'outfit' && (
              <section className="rounded-3xl border border-[#dce9e1] bg-[#f7fbf6] p-4 shadow-sm sm:p-5">
                <p className="text-xs font-black tracking-[.18em] text-[#087e83]">ISLAND OUTFIT GUIDE</p>
                <h2 className="mt-1 text-xl font-black text-[#17494d]">服装ガイド</h2>
                <p className="mt-1 text-sm leading-6 text-[#617a78]">旅行日の天気・気温・風に合わせて、おすすめの服装を表示します。日付を選んで確認してください。</p>

                <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="服装を確認する日">
                  {ST_DAYS.map((item) => (
                    <button
                      key={item.date}
                      type="button"
                      aria-pressed={outfitDayKey === item.date}
                      aria-label={`${item.date.slice(5).replace('-', '/')} DAY ${item.day}の予報を選択`}
                      onClick={() => setOutfitDayKey(item.date)}
                      className={'min-h-14 rounded-xl border px-1 py-2 text-center transition ' + (outfitDayKey === item.date ? 'border-[#0b7780] bg-[#0b7780] text-white shadow-sm' : 'border-[#dce7dc] bg-white text-[#47676a] hover:bg-[#e6f0e8]')}
                    >
                      <span className="block text-sm font-black">{item.date.slice(5).replace('-', '/')}</span>
                      <span className="mt-0.5 block text-[10px] font-bold">DAY {item.day}</span>
                    </button>
                  ))}
                </div>

                {weatherLoading && <p className="mt-3 rounded-xl bg-[#eaf3ed] p-3 text-sm text-[#536f72]">沖縄の予報を取得しています。予報が届くと、おすすめも自動で切り替わります。</p>}
                {!weatherLoading && outfitForecast && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-[#dce7dc] bg-white p-3">
                    <WeatherIcon icon={weatherIconName(outfitForecast.weatherCode)} className="h-12 w-12" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#71888a]">12/{outfitDayKey.slice(8, 10)}・那覇周辺の予報</p>
                      <p className="text-sm font-black text-[#17494d]">{outfitForecast.description}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-black text-[#17494d]">{formatTemperature(outfitForecast.highC)} <span className="text-xs font-medium text-[#71888a]">/ {formatTemperature(outfitForecast.lowC)}</span></p>
                      <p className="text-[10px] text-[#71888a]">最高 / 最低</p>
                    </div>
                    <div className="w-full border-t border-[#edf1e9] pt-2 text-xs text-[#617a78] sm:flex sm:justify-between">
                      <span>降水確率 最大 {outfitForecast.precipitationProbabilityMax === null ? '—' : outfitForecast.precipitationProbabilityMax + '%'}</span>
                      <span>最大風速 {outfitForecast.windMaxKmh === null ? '—' : Math.round(outfitForecast.windMaxKmh) + ' km/h'}</span>
                    </div>
                  </div>
                )}
                {!weatherLoading && !outfitForecast && (
                  <p className="mt-3 rounded-xl bg-[#fff4d8] p-3 text-sm leading-6 text-[#8b5d1f]">この日の予報を取得できませんでした。下の3つの服装例を参考にし、出発前に最新の天気を確認してください。</p>
                )}

                {outfitForecast ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#0b7780] px-3 py-1 text-[11px] font-black text-white">この日のおすすめ</span>
                    <span className="text-sm font-bold text-[#17494d]">{outfitOptions.find((item) => item.key === recommendedOutfit)?.title}</span>
                  </div>
                ) : (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#e9e5d8] px-3 py-1 text-[11px] font-black text-[#65746c]">基本の服装例</span>
                    <span className="text-sm font-bold text-[#17494d]">予報を取得すると、その日のおすすめを表示します</span>
                  </div>
                )}
                <p className="mt-1 text-xs leading-5 text-[#71888a]">
                  {!outfitForecast
                    ? '予報が未取得のため、基本の服装例を表示しています。'
                    : outfitHasRain
                      ? '雨の予報をもとに、濡れにくい服装と雨具をおすすめしています。'
                      : outfitNeedsLayer
                        ? '最低気温または風速をもとに、薄手の羽織りをおすすめしています。'
                        : '気温と風の予報をもとに、軽く動きやすい服装をおすすめしています。'}
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {outfitOptions.map((option) => {
                    const recommended = !!outfitForecast && recommendedOutfit === option.key;
                    return (
                      <article
                        key={option.key}
                        data-outfit={option.key}
                        data-recommended={recommended ? 'true' : 'false'}
                        className={'overflow-hidden rounded-2xl border bg-white transition ' + (recommended ? 'border-[#0b7780] ring-2 ring-[#0b7780]/15 shadow-md' : 'border-[#dce7dc]')}
                      >
                        <div className={recommended ? 'bg-[#e1f1ec] px-3 pt-3' : 'bg-[#edf4ec] px-3 pt-3'}>
                          <OutfitIllustration variant={option.key} />
                        </div>
                        <div className="p-3">
                          {recommended && <span className="inline-flex rounded-full bg-[#d7eee5] px-2 py-1 text-[10px] font-black text-[#17686c]">この日のおすすめ</span>}
                          <h3 className="mt-2 text-sm font-black leading-5 text-[#17494d]">{option.title}</h3>
                          <p className="mt-1 text-xs leading-5 text-[#617a78]">{option.description}</p>
                          <ul className="mt-2 space-y-1.5">
                            {option.pieces.map((piece) => <li key={piece} className="flex gap-1.5 text-xs leading-5 text-[#294d50]"><span className="font-black text-[#0b8585]">✓</span><span>{piece}</span></li>)}
                          </ul>
                          <p className="mt-3 border-t border-[#edf1e9] pt-2 text-[11px] leading-5 text-[#71888a]">{option.note}</p>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="mt-4 rounded-2xl bg-[#e8f2e7] p-3">
                  <p className="text-xs font-black text-[#276756]">TRAVEL TIP</p>
                  <p className="mt-1 text-xs leading-5 text-[#42665d]">見学や移動でたくさん歩くため、履き慣れたスニーカーがおすすめ。気温が高めでも、朝夕や海沿いで風を感じることがあるので、薄手の羽織りを1枚用意しておくと安心です。予報は更新されるため、出発前にも確認してください。</p>
                </div>
              </section>
            )}
            {prepareSection === 'checklist' && (<section id="preparation" className="rounded-3xl border border-[#dce9e1] bg-[#f7fbf6] p-4 sm:p-5">
                      <p className="text-xs font-bold tracking-[.18em] text-[#087e83]">BEFORE DEPARTURE</p>
                      <h2 className="mt-1 text-xl font-black">出発前の準備・持ち物</h2>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {ST_PRETRIP_GUIDANCE.map((item) => (
                          <div key={item.title} className="rounded-2xl bg-[#f7fbf6] p-4">
                            <h3 className="font-bold text-[#17686c]">{item.title}</h3>
                            <p className="mt-1 text-sm leading-6 text-[#536f72]">{item.detail}</p>
                          </div>
                        ))}
                      </div>
                      <h3 className="mt-5 font-black">持ち物チェック</h3>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {ST_CHECKLIST.outbound.map((item) => (
                          <label key={item} className="flex cursor-pointer items-start gap-3 rounded-xl bg-[#f7fbf6] p-3">
                            <input type="checkbox" checked={!!checklist[item]} onChange={(event) => setChecklist((state) => ({ ...state, [item]: event.target.checked }))} className="mt-1 accent-cyan-400" />
                            <span className={checklist[item] ? 'text-[#81918a] line-through' : 'text-[#294d50]'}>{item}</span>
                          </label>
                        ))}
                      </div>
                    </section>)}
            {prepareSection === 'flight' && (<section className="rounded-3xl border border-[#dce9e1] bg-[#f7fbf6] p-4 sm:p-5">
                      <p className="text-xs font-bold tracking-[.18em] text-[#087e83]">FLIGHT & AIRPORT</p>
                      <h2 className="mt-1 text-xl font-black">航空便・空港案内</h2>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="rounded-2xl bg-[#f7fbf6] p-4">
                          <p className="text-xs text-[#087e83]">OUTBOUND · 12/04</p>
                          <p className="mt-1 text-2xl font-black">JAL909</p>
                          <p className="text-sm text-[#536f72]">羽田 09:40 → 那覇 12:40</p>
                        </div>
                        <div className="rounded-2xl bg-[#f7fbf6] p-4">
                          <p className="text-xs text-[#087e83]">RETURN · 12/07</p>
                          <p className="mt-1 text-2xl font-black">JAL914</p>
                          <p className="text-sm text-[#536f72]">那覇 15:45 → 羽田 18:00</p>
                        </div>
                      </div>
                      <ul className="mt-4 space-y-2">{ST_CHECKLIST.airSafety.map((item) => <li key={item} className="flex gap-2 text-sm leading-6"><span className="text-amber-300">•</span><span>{item}</span></li>)}</ul>
                      <p className="mt-3 text-xs leading-5 text-[#71888a]">上記は学校のしおりP.7に記載された区分です。学校・航空会社から追加案内があればそちらを優先してください。</p>
                    </section>)}
            {prepareSection === 'baggage' && (<section className="rounded-3xl border border-[#edc6bd] bg-white p-4 shadow-sm sm:p-5">
              <p className="text-xs font-black tracking-[.18em] text-[#b94e58]">AIRPORT & BAGGAGE</p>
              <h2 className="mt-1 text-xl font-black text-[#17494d]">空港・機内と手荷物の確認</h2>
              <p className="mt-1 text-sm text-[#617a78]">詳しい一覧は必要なときに開いて確認できます。</p>
              <details className="mt-3 rounded-2xl bg-[#fff7f1] p-3">
                <summary className="cursor-pointer font-black text-[#9f3d43]">手荷物・別送荷物に入れられるもの</summary>
                <div className="mt-3"><section className="rounded-2xl border border-[#edc6bd] bg-[#f7fbf6] p-4 sm:col-span-2">
                <p className="text-xs font-bold tracking-[.18em] text-[#b94e58]">DAY 1 · AIRPORT BAGGAGE RULES</p>
                <h3 className="mt-1 text-xl font-black">その手荷物、危険物です！</h3>
                <p className="mt-1 text-xs leading-5 text-[#536f72]">飛行機に持ち込めないもの・12月2日に発送する荷物へ入れられないものを確認してください。</p>
                <div className="mt-3 overflow-hidden rounded-xl border border-[#dce9e1]">
                  <div className="grid grid-cols-[1fr_64px_64px] bg-[#eaf3ed] px-3 py-2 text-xs font-bold"><span>品目</span><span className="text-center">手荷物</span><span className="text-center">別送</span></div>
                  {[
                    ['モバイルバッテリー', '○', '×'],
                    ['コード付きヘアアイロン', '○', '○'],
                    ['コードレスヘアアイロン', '×', '×'],
                    ['はさみ・カッター・コンパス', '×', '○'],
                    ['充電式電気シェーバー', '○', '×'],
                    ['スプレー缶', '×', '×'],
                  ].map(([name, cabin, shipment]) => (
                    <div key={name} className="grid grid-cols-[1fr_64px_64px] border-t border-[#dce9e1] px-3 py-2 text-xs">
                      <span className="font-medium">{name}</span>
                      <span className={cabin === '○' ? 'text-center font-black text-emerald-300' : 'text-center font-black text-rose-300'}>{cabin}</span>
                      <span className={shipment === '○' ? 'text-center font-black text-emerald-300' : 'text-center font-black text-rose-300'}>{shipment}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-[#fff0ec] p-3">
                    <p className="font-bold text-[#9f3d43]">手荷物に入れられないもの</p>
                    <p className="mt-1 text-xs leading-5 text-[#294d50]">はさみ・ナイフ・カッター・製図用コンパス・刃の露出したカミソリ、コードレスヘアアイロン、ヘアスプレー・制汗剤などのスプレー缶、花火。</p>
                    <p className="mt-2 text-xs leading-5 text-[#536f72]">T字カミソリ・爪切りは手荷物で可。羽田空港で刃物類の所持確認があります。</p>
                  </div>
                  <div className="rounded-xl bg-[#fff4d8] p-3">
                    <p className="font-bold text-[#8b5d1f]">別送荷物に入れられないもの</p>
                    <p className="mt-1 text-xs leading-5 text-[#294d50]">リチウム電池入り・充電式の製品、花火・クラッカー、ガス入りスプレー缶、揮発性の物。</p>
                    <p className="mt-2 text-xs leading-5 text-[#536f72]">混入すると荷物が差し止めとなり、当日手荷物として持っていくことになります。</p>
                  </div>
                </div>
                <div className="mt-3 rounded-xl bg-[#fff0ec] p-3">
                  <p className="font-black text-[#9f3d43]">モバイルバッテリーは必ず手荷物へ！</p>
                  <p className="mt-1 text-xs leading-5 text-[#294d50]">別送荷物には入れないこと。機内では手元に置き、機内での充電は禁止です。</p>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-[#71888a]">出典：学校配布「58期 沖縄 Study Tour 生徒用しおり」P.7</p>
              </section></div>
              </details>
              <details className="mt-3 rounded-2xl bg-[#f1f8f3] p-3">
                <summary className="cursor-pointer font-black text-[#17686c]">羽田空港・搭乗前の確認</summary>
                <div className="mt-3"><section className="rounded-2xl border border-[#c2ddd6] bg-[#f7fbf6] p-4 sm:col-span-2">
                <p className="text-xs font-bold tracking-[.18em] text-[#147d80]">DAY 1 · HANEDA AIRPORT GUIDE</p>
                <h3 className="mt-1 text-xl font-black">羽田空港・搭乗前の確認</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {[
                    ['08:00 集合', '第1ターミナル B1「太陽の塔」前。クラスごとに点呼し、記名式搭乗券と機内弁当を受け取る。'],
                    ['08:15 保安検査', '8組から順に搭乗口へ。上着・ブレザーを脱ぎ、金属付きベルトを外す。リュック・衣類をトレーへ。受取忘れに注意。'],
                    ['09:40 JAL909便', '搭乗券に印字された座席に座る。座席交換は禁止。搭乗券のQRコードと座席番号を撮影しておく。'],
                    ['12:40 那覇空港着', '荷物棚の忘れ物を確認し、前の人について移動。勝手にトイレなどへ行かない。'],
                  ].map(([title, detail]) => (
                    <div key={title} className="rounded-xl bg-[#f7fbf6] p-3">
                      <p className="font-bold text-[#17686c]">{title}</p>
                      <p className="mt-1 text-xs leading-5 text-[#294d50]">{detail}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-[#8b5d1f]">電車等が遅延しても出発時刻は変わりません。遅れそうな場合はすぐに学校の緊急連絡先へ。携帯電話は機内モードにしてください。</p>
                <p className="mt-2 text-[11px] leading-5 text-[#71888a]">出典：学校配布「58期 沖縄 Study Tour 生徒用しおり」P.8・P.12〜13</p>
              </section></div>
              </details>
            </section>)}
          </div>
        )}

        {activeTab === 'stay' && (
          <div className="space-y-4">
            <div>
              <p className="text-[10px] font-black tracking-[.2em] text-[#0b8585]">STAY & MATERIALS</p>
              <h2 className="mt-1 text-xl font-black text-[#17494d]">ホテル・共有資料</h2>
              <div role="tablist" aria-label="ホテル・共有資料の項目" className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-[#dce7dc] bg-white p-2 shadow-sm">
                <button type="button" role="tab" aria-selected={staySection === 'hotel'} aria-pressed={staySection === 'hotel'} onClick={() => setStaySection('hotel')} className={'min-h-11 rounded-xl px-3 py-2 text-sm font-black transition ' + (staySection === 'hotel' ? 'bg-[#0b7780] text-white shadow-sm' : 'text-[#47676a] hover:bg-[#e6f0e8]')}>ホテル・行動</button>
                <button type="button" role="tab" aria-selected={staySection === 'links'} aria-pressed={staySection === 'links'} onClick={() => setStaySection('links')} className={'min-h-11 rounded-xl px-3 py-2 text-sm font-black transition ' + (staySection === 'links' ? 'bg-[#0b7780] text-white shadow-sm' : 'text-[#47676a] hover:bg-[#e6f0e8]')}>リンク集</button>
              </div>
            </div>
            {staySection === 'hotel' && (<section className="rounded-3xl border border-[#dce9e1] bg-[#f7fbf6] p-4 sm:p-5">
                      <p className="text-xs font-bold tracking-[.18em] text-[#087e83]">HOTEL & SAFETY</p>
                      <h2 className="mt-1 text-xl font-black">ホテル・行動の注意</h2>
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {ST_HOTEL_RULES.map((rule) => <li key={rule} className="rounded-xl bg-[#f7fbf6] p-3 text-sm leading-6 text-[#294d50]">• {rule}</li>)}
                      </ul>
                      <p className="mt-3 text-sm leading-6 text-[#536f72]">集合は常に5分前を意識してください。体調不良やトラブルは、しおりP.10の本部連絡方法・先生への連絡手順を使ってください。緊急連絡先はこの公開画面には転記していません。</p>
                    </section>)}
            {staySection === 'links' && (<section className="rounded-3xl border border-[#c2ddd6] bg-[#e5f5ee] p-4 sm:p-5">
                      <p className="text-xs font-bold tracking-[.18em] text-[#147d80]">ST LINKS</p>
                      <h2 className="mt-1 text-xl font-black">沖縄STリンク集</h2>
                      <p className="mt-2 text-sm leading-6 text-[#294d50]">バス座席・体験プログラム名簿・食事リスト・クラス別の動き・毎日の感想フォームなど、確定した資料から順に追加されます。</p>
                      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                        {ST_TRIP_LINK_COLLECTION.includes.map((item) => <li key={item} className="rounded-lg bg-[#edf7f4] px-3 py-2 text-sm">• {item}</li>)}
                      </ul>
                      <a href={ST_TRIP_LINK_COLLECTION.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 transition hover:bg-cyan-200">リンク集を開く ↗</a>
                      <p className="mt-2 text-xs text-[#536f72]">{ST_TRIP_LINK_COLLECTION.note}</p>
                    </section>)}
          </div>
        )}

        <footer className="space-y-1 border-t border-[#dce7dc] pt-5 text-center text-xs text-[#71888a]">
          <p className="font-black tracking-wide text-[#527075]">CAMPUSSYNC・SOKA HIGH SCHOOL</p>
          <p>@ created by Fuku</p>
          <p>2年7組・8組 共通案内 · 個別ルート・個人情報は掲載しません</p>
          <p className="pt-1 text-[10px]">RYUKYU BLUE · OKINAWA ST 2026</p>
        </footer>
      </div>
    </main>
  );
}
