'use client';

import { useEffect, useMemo, useState } from 'react';

type MapStop = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  time?: string;
  approximate?: boolean;
};
type MapRoute = {
  key: string;
  label: string;
  stops: MapStop[];
  note?: string;
  unlocated?: string[];
  approximateAfter?: number;
};
type MapDay = {
  day: number;
  date: string;
  title: string;
  summary: string;
  routes: MapRoute[];
  defaultRoute: string;
};

const STOP = {
  nahaAirport: { id: 'naha-airport', name: '那覇空港', lat: 26.206667, lon: 127.650592, time: '12:40着' },
  himeyuri: { id: 'himeyuri', name: 'ひめゆり平和祈念資料館', lat: 26.096569, lon: 127.690244 },
  peacePark: { id: 'peace-park', name: '平和祈念公園', lat: 26.094945, lon: 127.723280 },
  nanseiHotel: { id: 'nansei-hotel', name: '南西観光ホテル', lat: 26.2173755, lon: 127.6920965 },
  churaumi: { id: 'churaumi', name: '沖縄美ら海水族館', lat: 26.6945, lon: 127.8781 },
  motobuGenki: { id: 'motobu-genki', name: 'マリンピアザ オキナワ／もとぶ元気村', lat: 26.6588, lon: 127.8912 },
  okashiOnna: { id: 'okashi-onna', name: '御菓子御殿 恩納店', lat: 26.506178, lon: 127.878268 },
  royalView: { id: 'royal-view', name: 'ロイヤルビューホテル美ら海', lat: 26.695227, lon: 127.879184 },
  trainingCenter: { id: 'training-center', name: '沖縄研修道場（恩納村・谷茶）', lat: 26.464243, lon: 127.830718, approximate: true },
  mahaina: { id: 'mahaina', name: 'ホテルマハイナ ウェルネスリゾート', lat: 26.682924, lon: 127.882345 },
  kadena: { id: 'kadena', name: '道の駅かでな', lat: 26.368192, lon: 127.774048 },
  kokusai: { id: 'kokusai', name: '国際通り周辺', lat: 26.214053, lon: 127.680977 },
} satisfies Record<string, MapStop>;

const MAP_DAYS: MapDay[] = [
  {
    day: 1,
    date: '12/04（金）',
    title: '平和学習・那覇へ',
    summary: '那覇空港から南部の平和学習施設を訪れ、那覇市内のホテルへ。',
    defaultRoute: '7',
    routes: [
      {
        key: '7',
        label: '7組・A班',
        stops: [
          { ...STOP.nahaAirport, time: '12:40' },
          { ...STOP.himeyuri, time: '14:00〜15:10' },
          { ...STOP.peacePark, time: '15:20〜16:30' },
          { ...STOP.nanseiHotel, time: '17:30着' },
        ],
      },
      {
        key: '8',
        label: '8組・B班',
        stops: [
          { ...STOP.nahaAirport, time: '12:40' },
          { ...STOP.peacePark, time: '14:10〜15:20' },
          { ...STOP.himeyuri, time: '15:30〜16:40' },
          { ...STOP.nanseiHotel, time: '17:40着' },
        ],
      },
    ],
  },
  {
    day: 2,
    date: '12/05（土）',
    title: '号車別・体験学習',
    summary: '北部へ移動。自分の号車のコースを選ぶと、確認できる訪問先が切り替わります。',
    defaultRoute: '1-3',
    routes: [
      {
        key: '1-3',
        label: '1〜3号車',
        stops: [
          { ...STOP.nanseiHotel, time: '08:00発' },
          { ...STOP.churaumi, time: '09:45〜12:45' },
          { ...STOP.motobuGenki, time: '12:55昼食／13:45体験' },
          { ...STOP.royalView, time: '17:20頃着' },
        ],
        note: 'マリンピアザ オキナワともとぶ元気村は同じ住所の施設群として1つのピンにまとめています。',
      },
      {
        key: '4',
        label: '4号車',
        stops: [
          { ...STOP.nanseiHotel, time: '08:20発' },
          { ...STOP.churaumi, time: '14:25〜17:25' },
          { ...STOP.royalView, time: '17:30着' },
        ],
        unlocated: ['清流リバートレッキング', '御菓子御殿 名護店'],
        note: '体験地と昼食地は、工程資料だけでは地図上の正確な地点を確定できないためピンを置いていません。',
      },
      {
        key: '5-8',
        label: '5〜8号車',
        stops: [
          { ...STOP.nanseiHotel, time: '08:20発' },
          { ...STOP.okashiOnna, time: '12:10〜13:20昼食' },
          { ...STOP.churaumi, time: '14:20〜17:20' },
          { ...STOP.royalView, time: '17:25着' },
        ],
        unlocated: ['ニライカナイ体験学習'],
        note: 'ニライカナイ体験学習の開催地点は資料上で特定できないため、推測したピンは置いていません。',
      },
    ],
  },
  {
    day: 3,
    date: '12/06（日）',
    title: '沖縄研修道場・タクシー班別研修',
    summary: 'ホテルから沖縄研修道場へ。その後の班別研修は提出済みの班別行程表に従います。',
    defaultRoute: 'shared',
    routes: [
      {
        key: 'shared',
        label: '共通行程',
        stops: [
          { ...STOP.royalView, time: '08:00／08:15発' },
          { ...STOP.trainingCenter, time: '09:15／09:30着', approximate: true },
          { ...STOP.mahaina, time: '17:30着' },
        ],
        approximateAfter: 1,
        note: '沖縄研修道場のピンは恩納村・谷茶の住所エリアを示す目安です。12:30〜17:00のタクシー班別研修は個人・班ごとに異なるため、経路や訪問先を表示しません。点線はその区間の道路ルートではなく、次の共通集合先を示す案内線です。',
      },
    ],
  },
  {
    day: 4,
    date: '12/07（月）',
    title: '道の駅かでな・国際通り・帰京',
    summary: '北部のホテルを出発し、道の駅かでな・国際通りを経て那覇空港へ。',
    defaultRoute: 'shared',
    routes: [
      {
        key: 'shared',
        label: '共通行程',
        stops: [
          { ...STOP.mahaina, time: '08:30／09:00発' },
          { ...STOP.kadena, time: '09:55〜10:50' },
          { ...STOP.kokusai, time: '11:10／11:40着' },
          { ...STOP.nahaAirport, time: '14:20集合' },
        ],
      },
    ],
  },
];

function mercatorY(latitude: number) {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + radians / 2));
}
function inverseMercatorY(value: number) {
  return (2 * Math.atan(Math.exp(value)) - Math.PI / 2) * 180 / Math.PI;
}

function makeMapBounds(stops: MapStop[]) {
  const xs = stops.map((stop) => stop.lon);
  const ys = stops.map((stop) => mercatorY(stop.lat));
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  let spanX = Math.max(maxX - minX, 0.015) * 1.28;
  let spanY = Math.max(maxY - minY, 0.015) * 1.28;
  const targetAspect = 5 / 3;
  if (spanX / spanY < targetAspect) spanX = spanY * targetAspect;
  else spanY = spanX / targetAspect;
  minX = centerX - spanX / 2;
  maxX = centerX + spanX / 2;
  minY = centerY - spanY / 2;
  maxY = centerY + spanY / 2;
  return {
    minX, maxX, minY, maxY,
    west: minX, east: maxX,
    south: inverseMercatorY(minY), north: inverseMercatorY(maxY),
  };
}

function pointOnMap(stop: MapStop, bounds: ReturnType<typeof makeMapBounds>) {
  return {
    x: ((stop.lon - bounds.minX) / (bounds.maxX - bounds.minX)) * 1000,
    y: ((bounds.maxY - mercatorY(stop.lat)) / (bounds.maxY - bounds.minY)) * 600,
  };
}

export default function OkinawaItineraryMap({ today = '' }: { today?: string }) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedRoutes, setSelectedRoutes] = useState<Record<number, string>>({});
  useEffect(() => {
    const currentDay = MAP_DAYS.find((item) => item.date.slice(3, 5) === today.slice(8, 10) && today.startsWith('2026-12-'));
    if (currentDay) setSelectedDay(currentDay.day);
  }, [today]);

  const day = MAP_DAYS.find((item) => item.day === selectedDay) ?? MAP_DAYS[0];
  const routeKey = selectedRoutes[day.day] ?? day.defaultRoute;
  const route = day.routes.find((item) => item.key === routeKey) ?? day.routes[0];
  const bounds = useMemo(() => makeMapBounds(route.stops), [route]);
  const points = route.stops.map((stop) => pointOnMap(stop, bounds));
  const bbox = [bounds.west, bounds.south, bounds.east, bounds.north].map((value) => value.toFixed(6)).join(',');
  const mapUrl = 'https://www.openstreetmap.org/export/embed.html?bbox=' + encodeURIComponent(bbox) + '&layer=mapnik';

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#c9ded5] bg-[#fffefa] shadow-lg" aria-label="沖縄修学旅行の4日間ルートマップ">
      <div className="bg-[#0b5962] px-4 py-4 text-white sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-black tracking-[.22em] text-[#bde5d8]">OKINAWA · ROUTE ATLAS</p>
            <h2 className="mt-1 text-xl font-black sm:text-2xl">4日間の工程マップ</h2>
            <p className="mt-1 text-xs leading-5 text-[#e1f2e9]">日付を選ぶと、その日の訪問先と順番が地図に表示されます。</p>
          </div>
          <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[10px] font-bold tracking-wider">DAY {day.day} · {day.date}</span>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="地図の日付を選択">
          {MAP_DAYS.map((item) => (
            <button
              key={item.day}
              type="button"
              aria-pressed={selectedDay === item.day}
              onClick={() => setSelectedDay(item.day)}
              className={'min-h-14 rounded-xl border px-1.5 py-2 text-center transition ' + (selectedDay === item.day ? 'border-[#ffe0ae] bg-[#ffe0ae] text-[#17494d] shadow-md' : 'border-white/20 bg-white/10 text-white hover:bg-white/20')}
            >
              <span className="block text-xs font-black">DAY {item.day}</span>
              <span className="mt-0.5 block text-[10px] font-semibold">{item.date}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="p-3 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-[#17494d]">{day.title}</h3>
            <p className="mt-1 text-xs leading-5 text-[#617a78]">{day.summary}</p>
          </div>
          <span className="rounded-full bg-[#e5f1e9] px-3 py-1 text-[10px] font-black text-[#276756]">{route.label}</span>
        </div>

        {day.routes.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="班・号車別ルートを選択">
            {day.routes.map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={route.key === item.key}
                onClick={() => setSelectedRoutes((state) => ({ ...state, [day.day]: item.key }))}
                className={'min-h-10 rounded-full border px-3 py-2 text-xs font-black transition ' + (route.key === item.key ? 'border-[#0b7780] bg-[#0b7780] text-white' : 'border-[#cdded5] bg-white text-[#47676a] hover:bg-[#eaf3ed]')}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <div className="relative mt-3 aspect-[5/3] overflow-hidden rounded-2xl border border-[#cfddd4] bg-[#e5eee7]">
          <iframe
            key={day.day + '-' + route.key}
            title={day.title + 'の地図（OpenStreetMap）'}
            src={mapUrl}
            className="absolute inset-0 h-full w-full border-0"
            loading="eager"
            referrerPolicy="no-referrer"
          />
          <svg viewBox="0 0 1000 600" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            {points.slice(0, -1).map((point, index) => {
              const next = points[index + 1];
              const dashed = route.approximateAfter === index;
              return (
                <g key={route.stops[index].id + '-' + route.stops[index + 1].id}>
                  <line x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke="#fffdf2" strokeWidth="15" strokeLinecap="round" />
                  <line x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke="#e47763" strokeWidth="7" strokeLinecap="round" strokeDasharray={dashed ? '18 16' : undefined} />
                </g>
              );
            })}
            {points.map((point, index) => (
              <g key={route.stops[index].id} transform={'translate(' + point.x + ' ' + point.y + ')'}>
                <circle r="23" fill="#fffdf5" stroke="#0b5962" strokeWidth="5" />
                <circle r="17" fill="#0b7780" />
                <text textAnchor="middle" dominantBaseline="central" fill="#ffffff" fontSize="19" fontWeight="900">{index + 1}</text>
              </g>
            ))}
          </svg>
          <div className="pointer-events-none absolute left-2 top-2 rounded-lg bg-[#073f4b]/90 px-2.5 py-1.5 text-[9px] font-black tracking-wider text-white shadow">ROUTE ORDER · {route.stops.length} STOPS</div>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {route.stops.map((stop, index) => (
            <a
              key={stop.id}
              href={'https://www.openstreetmap.org/?mlat=' + stop.lat + '&mlon=' + stop.lon + '#map=15/' + stop.lat + '/' + stop.lon}
              target="_blank"
              rel="noreferrer"
              className="flex min-w-0 items-center gap-3 rounded-xl border border-[#e0e9e1] bg-[#f7faf4] p-3 transition hover:border-[#8dbcb0] hover:bg-[#edf5ef]"
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b7780] text-sm font-black text-white">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black leading-5 text-[#17494d]">{stop.name}</span>
                <span className="mt-0.5 block text-[10px] font-semibold text-[#6d8580]">{stop.time ?? '訪問予定'}</span>
                {stop.approximate && <span className="mt-1 inline-block rounded-full bg-[#fff0d4] px-2 py-0.5 text-[9px] font-bold text-[#8b5d1f]">位置はエリア目安</span>}
              </span>
              <span className="shrink-0 text-xs font-black text-[#0b7780]">地図 ↗</span>
            </a>
          ))}
        </div>

        {route.unlocated && route.unlocated.length > 0 && (
          <div className="mt-3 rounded-xl border border-dashed border-[#d5c49d] bg-[#fff8e8] p-3">
            <p className="text-xs font-black text-[#8b5d1f]">場所を特定できていない行程</p>
            <p className="mt-1 text-xs leading-5 text-[#755f3b]">{route.unlocated.join('／')}</p>
          </div>
        )}
        {route.note && <p className="mt-3 rounded-xl bg-[#eef4ec] p-3 text-[11px] leading-5 text-[#58716a]">{route.note}</p>}
        <p className="mt-3 text-[10px] leading-5 text-[#71888a]">地図：© OpenStreetMap contributors。線は訪問順を示す案内線で、実際の道路・バス走行ルートではありません。位置がエリア目安の場所や、資料だけでは特定できない体験地はその旨を表示しています。集合時刻・移動・行動は先生と添乗員の当日指示を優先してください。</p>
      </div>
    </section>
  );
}
