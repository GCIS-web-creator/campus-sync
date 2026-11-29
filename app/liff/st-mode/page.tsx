'use client';

import { useEffect, useMemo, useState } from 'react';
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

function weatherEmoji(code: number): string {
  if (code === 0) return '☀️';
  if (code <= 2) return '🌤️';
  if (code === 3) return '☁️';
  if (code <= 48) return '🌫️';
  if (code <= 67) return '🌧️';
  if (code <= 77) return '🌨️';
  if (code <= 82) return '🌦️';
  if (code <= 86) return '🌨️';
  return '⛈️';
}
function formatTemperature(value: number | null): string {
  return value === null ? '—' : Math.round(value) + '°';
}

export default function OkinawaStudyTourPage() {
  const [today, setToday] = useState('');
  const [dayKey, setDayKey] = useState(ST_DAYS[0].date);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [okinawaWeather, setOkinawaWeather] = useState<OkinawaWeatherBundle | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState('');

  useEffect(() => {
    const key = tokyoDateKey();
    setToday(key);
    const currentDay = ST_DAYS.find((item) => item.date === key);
    if (currentDay) setDayKey(currentDay.date);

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

  const phaseText = phase === 'preview'
    ? '出発前プレビュー'
    : phase === 'active'
      ? '沖縄ST・旅行期間中'
      : phase === 'archive'
        ? '旅行アーカイブ'
        : '日付を確認中';

  return (
    <main className="min-h-screen bg-gradient-to-b from-sky-950 via-slate-950 to-slate-900 text-white">
      <header className="relative overflow-hidden px-5 pb-8 pt-9 sm:pt-12">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,#67e8f9,transparent_45%),radial-gradient(circle_at_90%_30%,#38bdf8,transparent_40%)] opacity-20" />
        <div className="relative mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1 text-xs font-bold tracking-[.16em] text-cyan-200">CAMPUSSYNC · SPECIAL MODE</span>
            <span className={phase === 'active' ? 'rounded-full bg-emerald-300 px-3 py-1 text-xs font-bold text-emerald-950' : 'rounded-full bg-amber-200 px-3 py-1 text-xs font-bold text-amber-950'}>{phaseText}</span>
          </div>
          <h1 className="mt-4 text-4xl font-black tracking-tight sm:text-6xl">OKINAWA ST</h1>
          <p className="mt-2 text-lg font-semibold">STUDY TOUR 2026 · 58TH GENERATION</p>
          <p className="mt-2 text-sm text-slate-300">2026.12.04 FRI — 12.07 MON</p>
          {phase === 'preview' && (
            <div className="mt-5 max-w-3xl rounded-2xl border border-amber-200/30 bg-amber-200/10 p-4">
              <p className="font-bold text-amber-100">旅行開始前から、4日間の情報を確認できます。</p>
              <p className="mt-1 text-sm leading-6 text-slate-200">ここは事前確認モードです。日程・持ち物・航空機のルール・リンク集を先に確認しておき、12月4日から当日の行程表示に切り替わります。</p>
            </div>
          )}
          {phase === 'active' && (
            <p className="mt-4 text-sm text-emerald-200">旅行期間中です。日付タブから当日以外の行程も確認できます。</p>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 pb-12">
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {ST_DAYS.map((item) => (
            <button key={item.date} onClick={() => setDayKey(item.date)} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-left transition hover:bg-white/10">
              <span className="block text-xs font-bold tracking-widest text-cyan-300">DAY {item.day}</span>
              <span className="mt-1 block text-lg font-black">{item.date.slice(5).replace('-', '/')}</span>
              <span className="block text-sm text-slate-300">{item.title}</span>
            </button>
          ))}
        </section>


        <section className="rounded-3xl border border-sky-200/20 bg-sky-300/10 p-4 shadow-xl sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold tracking-[.18em] text-sky-200">OKINAWA WEATHER · DEC 4–7</p>
              <h2 className="mt-1 text-xl font-black">沖縄の4日間の天気</h2>
              <p className="mt-1 text-xs text-slate-300">那覇周辺の予報 · 旅行中も最新情報に更新</p>
            </div>
            {okinawaWeather?.updatedAt && (
              <span className="text-right text-[11px] text-slate-400">
                更新 {new Date(okinawaWeather.updatedAt).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>
          {weatherLoading && <p className="mt-4 text-sm text-slate-300">沖縄の予報を取得しています…</p>}
          {!weatherLoading && weatherError && (
            <p className="mt-4 rounded-xl bg-amber-200/10 p-3 text-sm text-amber-100">{weatherError} 時間をおいて再読み込みしてください。</p>
          )}
          {!weatherLoading && !weatherError && (
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ST_DAYS.map((item) => {
                const forecast = okinawaWeather?.days?.find((entry) => entry.date === item.date);
                const selectedHours = forecast?.hours.filter((hour) => ['06:00', '09:00', '12:00', '15:00', '18:00', '21:00'].includes(hour.time)) ?? [];
                return (
                  <article key={item.date} className="rounded-2xl border border-white/10 bg-slate-950/40 p-3">
                    <p className="text-xs font-bold text-sky-200">12/{item.date.slice(8, 10)}（{['金','土','日','月'][item.day - 1]}） · DAY {item.day}</p>
                    {forecast ? (
                      <>
                        <p className="mt-2 text-2xl">{weatherEmoji(forecast.weatherCode)}</p>
                        <p className="mt-1 text-sm font-bold">{forecast.description}</p>
                        <p className="mt-1 text-lg font-black">{formatTemperature(forecast.highC)} <span className="text-sm font-medium text-slate-400">/ {formatTemperature(forecast.lowC)}</span></p>
                        <div className="mt-2 space-y-1 text-xs text-slate-300">
                          <p>☔ 降水確率 最大 {forecast.precipitationProbabilityMax === null ? '—' : forecast.precipitationProbabilityMax + '%'}</p>
                          <p>🌧 降水量 {forecast.precipitationTotalMm.toFixed(1)} mm</p>
                          <p>💨 最大風速 {forecast.windMaxKmh === null ? '—' : Math.round(forecast.windMaxKmh) + ' km/h'}</p>
                        </div>
                        <div className="mt-3 border-t border-white/10 pt-2">
                          <p className="mb-1 text-[10px] font-bold tracking-wider text-slate-400">時間別の気温</p>
                          <div className="grid grid-cols-3 gap-1">
                            {selectedHours.map((hour) => (
                              <div key={hour.time} className="rounded-md bg-white/5 px-1 py-1 text-center">
                                <p className="text-[10px] text-slate-400">{hour.time.slice(0, 2)}時</p>
                                <p className="text-xs font-bold">{formatTemperature(hour.temperatureC)}</p>
                                {hour.precipitationProbability !== null && <p className="text-[9px] text-sky-200">{hour.precipitationProbability}%</p>}
                              </div>
                            ))}
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="mt-3 text-xs leading-5 text-amber-100">この日の予報はまだ取得できません。更新後に表示します。</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
          <p className="mt-3 text-[11px] leading-5 text-slate-400">予報は更新により変わります。体験活動の実施可否・服装・集合判断は、学校と現地スタッフの当日指示を優先してください。提供：Open-Meteo</p>
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-4 shadow-xl sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[.18em] text-cyan-300">DAILY SCHEDULE</p>
              <h2 className="mt-1 text-2xl font-black">{day.title}</h2>
              <p className="mt-1 text-sm text-slate-300">{day.subtitle}</p>
            </div>
            <span className="rounded-xl bg-white/10 px-3 py-2 text-right text-xs font-semibold text-slate-200">DAY {day.day}<br />{day.date.replaceAll('-', '/')}</span>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2">
            {ST_DAYS.map((item) => (
              <button key={item.date} onClick={() => setDayKey(item.date)} className={dayKey === item.date ? 'rounded-xl bg-cyan-300 px-2 py-3 text-left text-slate-950' : 'rounded-xl bg-white/10 px-2 py-3 text-left text-white hover:bg-white/15'}>
                <span className="block text-xs font-bold">DAY {item.day}</span>
                <span className="mt-1 block text-xs font-semibold">{item.date.slice(5).replace('-', '/')}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 space-y-2">
            {day.items.map((item, index) => (
              <div key={index} className="flex gap-3 rounded-xl bg-white/5 p-3">
                <span className="w-28 shrink-0 text-sm font-black text-cyan-300">{item.time ?? '随時'}</span>
                <div className="min-w-0">
                  <p className="font-bold">{item.title}</p>
                  {item.details && <p className="mt-1 text-sm leading-6 text-slate-300">{item.details}</p>}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs leading-5 text-amber-200">時刻は学校配布の生徒用しおりに基づく目安です。号車・クラス別の個別指示や当日の先生の案内を優先してください。</p>

          {day.day === 1 && (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {ST_DAY_ONE_GROUP_SCHEDULES.map((group) => (
                <section key={group.group} className="rounded-2xl border border-cyan-200/20 bg-slate-900/70 p-4">
                  <p className="text-xs font-bold tracking-widest text-cyan-300">{group.groupLabel}</p>
                  <h3 className="mt-1 text-xl font-black">{group.group}｜{group.groupLabel.startsWith('A班') ? 'A班' : 'B班'}の行程</h3>
                  <div className="mt-3 space-y-3">
                    {group.items.map((item) => (
                      <div key={item.time} className="border-l-2 border-cyan-300/50 pl-3">
                        <p className="text-sm font-black text-cyan-200">{item.time}</p>
                        <p className="mt-1 text-sm font-bold">{item.title}</p>
                        <p className="mt-1 text-xs leading-5 text-slate-300">{item.details}</p>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              <div className="rounded-2xl bg-amber-200/10 p-4 sm:col-span-2">
                <p className="font-bold text-amber-100">平和学習での注意</p>
                <p className="mt-1 text-sm leading-6 text-slate-200">ひめゆりの塔・資料館では黙祷し、静かに見学します。平和の火前での写真はピースサインなし。売店でのお土産購入は禁止（自動販売機は可）です。</p>
              </div>
              <section className="rounded-2xl border border-rose-200/30 bg-slate-900/80 p-4 sm:col-span-2">
                <p className="text-xs font-bold tracking-[.18em] text-rose-200">DAY 1 · AIRPORT BAGGAGE RULES</p>
                <h3 className="mt-1 text-xl font-black">その手荷物、危険物です！</h3>
                <p className="mt-1 text-xs leading-5 text-slate-300">飛行機に持ち込めないもの・12月2日に発送する荷物へ入れられないものを確認してください。</p>
                <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
                  <div className="grid grid-cols-[1fr_64px_64px] bg-white/10 px-3 py-2 text-xs font-bold"><span>品目</span><span className="text-center">手荷物</span><span className="text-center">別送</span></div>
                  {[
                    ['モバイルバッテリー', '○', '×'],
                    ['コード付きヘアアイロン', '○', '○'],
                    ['コードレスヘアアイロン', '×', '×'],
                    ['はさみ・カッター・コンパス', '×', '○'],
                    ['充電式電気シェーバー', '○', '×'],
                    ['スプレー缶', '×', '×'],
                  ].map(([name, cabin, shipment]) => (
                    <div key={name} className="grid grid-cols-[1fr_64px_64px] border-t border-white/10 px-3 py-2 text-xs">
                      <span className="font-medium">{name}</span>
                      <span className={cabin === '○' ? 'text-center font-black text-emerald-300' : 'text-center font-black text-rose-300'}>{cabin}</span>
                      <span className={shipment === '○' ? 'text-center font-black text-emerald-300' : 'text-center font-black text-rose-300'}>{shipment}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl bg-rose-300/10 p-3">
                    <p className="font-bold text-rose-100">手荷物に入れられないもの</p>
                    <p className="mt-1 text-xs leading-5 text-slate-200">はさみ・ナイフ・カッター・製図用コンパス・刃の露出したカミソリ、コードレスヘアアイロン、ヘアスプレー・制汗剤などのスプレー缶、花火。</p>
                    <p className="mt-2 text-xs leading-5 text-slate-300">T字カミソリ・爪切りは手荷物で可。羽田空港で刃物類の所持確認があります。</p>
                  </div>
                  <div className="rounded-xl bg-amber-200/10 p-3">
                    <p className="font-bold text-amber-100">別送荷物に入れられないもの</p>
                    <p className="mt-1 text-xs leading-5 text-slate-200">リチウム電池入り・充電式の製品、花火・クラッカー、ガス入りスプレー缶、揮発性の物。</p>
                    <p className="mt-2 text-xs leading-5 text-slate-300">混入すると荷物が差し止めとなり、当日手荷物として持っていくことになります。</p>
                  </div>
                </div>
                <div className="mt-3 rounded-xl bg-rose-500/20 p-3">
                  <p className="font-black text-rose-100">モバイルバッテリーは必ず手荷物へ！</p>
                  <p className="mt-1 text-xs leading-5 text-slate-100">別送荷物には入れないこと。機内では手元に置き、機内での充電は禁止です。</p>
                </div>
                <p className="mt-2 text-[11px] leading-5 text-slate-400">出典：学校配布「58期 沖縄 Study Tour 生徒用しおり」P.7</p>
              </section>
              <section className="rounded-2xl border border-cyan-200/20 bg-slate-900/80 p-4 sm:col-span-2">
                <p className="text-xs font-bold tracking-[.18em] text-cyan-200">DAY 1 · HANEDA AIRPORT GUIDE</p>
                <h3 className="mt-1 text-xl font-black">羽田空港・搭乗前の確認</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {[
                    ['08:00 集合', '第1ターミナル B1「太陽の塔」前。クラスごとに点呼し、記名式搭乗券と機内弁当を受け取る。'],
                    ['08:15 保安検査', '8組から順に搭乗口へ。上着・ブレザーを脱ぎ、金属付きベルトを外す。リュック・衣類をトレーへ。受取忘れに注意。'],
                    ['09:40 JAL909便', '搭乗券に印字された座席に座る。座席交換は禁止。搭乗券のQRコードと座席番号を撮影しておく。'],
                    ['12:40 那覇空港着', '荷物棚の忘れ物を確認し、前の人について移動。勝手にトイレなどへ行かない。'],
                  ].map(([title, detail]) => (
                    <div key={title} className="rounded-xl bg-white/5 p-3">
                      <p className="font-bold text-cyan-100">{title}</p>
                      <p className="mt-1 text-xs leading-5 text-slate-200">{detail}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-amber-100">電車等が遅延しても出発時刻は変わりません。遅れそうな場合はすぐに学校の緊急連絡先へ。携帯電話は機内モードにしてください。</p>
                <p className="mt-2 text-[11px] leading-5 text-slate-400">出典：学校配布「58期 沖縄 Study Tour 生徒用しおり」P.8・P.12〜13</p>
              </section>
            </div>
          )}

          {day.day === 2 && (
            <div className="mt-5 space-y-3">
              <h3 className="text-lg font-black">号車別コース（自分の号車を確認）</h3>
              <div className="grid gap-3 md:grid-cols-3">
                {ST_DAY_TWO_COURSES.map((course) => (
                  <section key={course.title} className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
                    <p className="text-xs font-bold text-cyan-300">{course.vehicles}</p>
                    <h4 className="mt-1 font-black">{course.title}</h4>
                    <ul className="mt-3 space-y-2">
                      {course.items.map((item) => <li key={item} className="text-sm leading-5 text-slate-200">{item}</li>)}
                    </ul>
                    <ul className="mt-3 space-y-1 border-t border-white/10 pt-3">
                      {course.notes.map((note) => <li key={note} className="text-xs leading-5 text-amber-100">• {note}</li>)}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          )}

          {day.day === 3 && (
            <div className="mt-5 rounded-2xl bg-emerald-200/10 p-4">
              <h3 className="font-black text-emerald-100">タクシー班別研修の共通ルール</h3>
              <p className="mt-1 text-sm leading-6 text-slate-200">事前提出し担任が確認した行程表のとおりに行動し、予定外の場所へは行きません。研修は17:00に終了し、17:30のホテル帰着を最優先します。個別ルートはこの画面では管理・表示しません。</p>
              <p className="mt-2 text-sm leading-6 text-slate-200">海や川での遊泳、指定外のマリンスポーツ、レンタサイクル、自分で操縦する船・ボートの利用などは禁止です。ナビービーチのバナナボートは参加承諾者のみです。</p>
            </div>
          )}

          {day.day === 4 && (
            <div className="mt-5 rounded-2xl bg-pink-200/10 p-4">
              <h3 className="font-black text-pink-100">国際通り・班別自主研修</h3>
              <p className="mt-1 text-sm leading-6 text-slate-200">クラス混成2〜6名の班で行動します。単独行動はせず、班員全員で行動。行動範囲は国際通り周辺の指定エリア内。14:20までに那覇空港3階出発ロビーへ集合します。</p>
              <p className="mt-2 text-sm leading-6 text-slate-200">荷物は基本1つ。入りきらないお土産用の袋を別に持つ場合も1つまで。はぐれたら本部へ連絡し、那覇空港を目指します。</p>
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <p className="text-xs font-bold tracking-[.18em] text-cyan-300">FLIGHT & AIRPORT</p>
          <h2 className="mt-1 text-xl font-black">航空便・空港案内</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-white/5 p-4">
              <p className="text-xs text-cyan-300">OUTBOUND · 12/04</p>
              <p className="mt-1 text-2xl font-black">JAL909</p>
              <p className="text-sm text-slate-300">羽田 09:40 → 那覇 12:40</p>
            </div>
            <div className="rounded-2xl bg-white/5 p-4">
              <p className="text-xs text-cyan-300">RETURN · 12/07</p>
              <p className="mt-1 text-2xl font-black">JAL914</p>
              <p className="text-sm text-slate-300">那覇 15:45 → 羽田 18:00</p>
            </div>
          </div>
          <ul className="mt-4 space-y-2">{ST_CHECKLIST.airSafety.map((item) => <li key={item} className="flex gap-2 text-sm leading-6"><span className="text-amber-300">•</span><span>{item}</span></li>)}</ul>
          <p className="mt-3 text-xs leading-5 text-slate-400">上記は学校のしおりP.7に記載された区分です。学校・航空会社から追加案内があればそちらを優先してください。</p>
        </section>

        <section id="preparation" className="rounded-3xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <p className="text-xs font-bold tracking-[.18em] text-cyan-300">BEFORE DEPARTURE</p>
          <h2 className="mt-1 text-xl font-black">出発前の準備・持ち物</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {ST_PRETRIP_GUIDANCE.map((item) => (
              <div key={item.title} className="rounded-2xl bg-white/5 p-4">
                <h3 className="font-bold text-cyan-100">{item.title}</h3>
                <p className="mt-1 text-sm leading-6 text-slate-300">{item.detail}</p>
              </div>
            ))}
          </div>
          <h3 className="mt-5 font-black">持ち物チェック</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {ST_CHECKLIST.outbound.map((item) => (
              <label key={item} className="flex cursor-pointer items-start gap-3 rounded-xl bg-white/5 p-3">
                <input type="checkbox" checked={!!checklist[item]} onChange={(event) => setChecklist((state) => ({ ...state, [item]: event.target.checked }))} className="mt-1 accent-cyan-400" />
                <span className={checklist[item] ? 'text-slate-500 line-through' : 'text-slate-100'}>{item}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <p className="text-xs font-bold tracking-[.18em] text-cyan-300">HOTEL & SAFETY</p>
          <h2 className="mt-1 text-xl font-black">ホテル・行動の注意</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {ST_HOTEL_RULES.map((rule) => <li key={rule} className="rounded-xl bg-white/5 p-3 text-sm leading-6 text-slate-200">• {rule}</li>)}
          </ul>
          <p className="mt-3 text-sm leading-6 text-slate-300">集合は常に5分前を意識してください。体調不良やトラブルは、しおりP.10の本部連絡方法・先生への連絡手順を使ってください。緊急連絡先はこの公開画面には転記していません。</p>
        </section>

        <section className="rounded-3xl border border-cyan-200/20 bg-cyan-300/10 p-4 sm:p-5">
          <p className="text-xs font-bold tracking-[.18em] text-cyan-200">ST LINKS</p>
          <h2 className="mt-1 text-xl font-black">沖縄STリンク集</h2>
          <p className="mt-2 text-sm leading-6 text-slate-200">バス座席・体験プログラム名簿・食事リスト・クラス別の動き・毎日の感想フォームなど、確定した資料から順に追加されます。</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {ST_TRIP_LINK_COLLECTION.includes.map((item) => <li key={item} className="rounded-lg bg-slate-950/30 px-3 py-2 text-sm">• {item}</li>)}
          </ul>
          <a href={ST_TRIP_LINK_COLLECTION.url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center justify-center rounded-xl bg-cyan-300 px-5 py-3 font-black text-slate-950 transition hover:bg-cyan-200">リンク集を開く ↗</a>
          <p className="mt-2 text-xs text-slate-300">{ST_TRIP_LINK_COLLECTION.note}</p>
        </section>

        <footer className="space-y-1 pb-3 text-center text-xs text-slate-400">
          <p>CAMPUSSYNC・SOKA HIGH SCHOOL</p>
          <p>@ created by Fuku</p>
          <p>2年7組・8組 共通案内 · 個別ルート・個人情報は掲載しません</p>
        </footer>
      </div>
    </main>
  );
}
