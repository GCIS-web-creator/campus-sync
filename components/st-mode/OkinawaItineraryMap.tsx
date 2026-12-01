'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

type MapStop = {
  id: string;
  name: string;
  lat: number;
  lon: number;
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
  nahaAirport: { id: 'naha-airport', name: '那覇空港', lat: 26.206667, lon: 127.650592 },
  himeyuri: { id: 'himeyuri', name: 'ひめゆり平和祈念資料館', lat: 26.096569, lon: 127.690244 },
  peacePark: { id: 'peace-park', name: '平和祈念公園', lat: 26.094945, lon: 127.723280 },
  nahaArea: { id: 'naha-area', name: '那覇市内エリア（出発・到着）', lat: 26.21, lon: 127.68, approximate: true },
  churaumi: { id: 'churaumi', name: '沖縄美ら海水族館', lat: 26.6945, lon: 127.8781 },
  motobuGenki: { id: 'motobu-genki', name: 'マリンピアザ オキナワ／もとぶ元気村', lat: 26.6588, lon: 127.8912 },
  okashiOnna: { id: 'okashi-onna', name: '御菓子御殿 恩納店', lat: 26.506178, lon: 127.878268 },
  motobuArea: { id: 'motobu-area', name: '本部町周辺エリア（出発・到着）', lat: 26.65, lon: 127.89, approximate: true },
  trainingCenter: { id: 'training-center', name: '恩納村周辺の研修エリア', lat: 26.46, lon: 127.83, approximate: true },
  kadena: { id: 'kadena', name: '道の駅かでな', lat: 26.368192, lon: 127.774048 },
  kokusai: { id: 'kokusai', name: '国際通り周辺', lat: 26.214053, lon: 127.680977 },
} satisfies Record<string, MapStop>;

const MAP_DAYS: MapDay[] = [
  {
    day: 1,
    date: '12/04（金）',
    title: '平和学習・那覇へ',
    summary: '那覇空港から南部の平和学習施設を訪れ、那覇市内エリアへ。',
    defaultRoute: '7',
    routes: [
      {
        key: '7',
        label: '7組・A班',
        stops: [
          { ...STOP.nahaAirport },
          { ...STOP.himeyuri },
          { ...STOP.peacePark },
          { ...STOP.nahaArea },
        ],
      },
      {
        key: '8',
        label: '8組・B班',
        stops: [
          { ...STOP.nahaAirport },
          { ...STOP.peacePark },
          { ...STOP.himeyuri },
          { ...STOP.nahaArea },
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
          { ...STOP.nahaArea },
          { ...STOP.churaumi },
          { ...STOP.motobuGenki },
          { ...STOP.motobuArea },
        ],
        note: 'マリンピアザ オキナワともとぶ元気村は同じ住所の施設群として1つのピンにまとめています。',
      },
      {
        key: '4',
        label: '4号車',
        stops: [
          { ...STOP.nahaArea },
          { ...STOP.churaumi },
          { ...STOP.motobuArea },
        ],
        unlocated: ['清流リバートレッキング', '御菓子御殿 名護店'],
        note: '体験地と昼食地は、工程資料だけでは地図上の正確な地点を確定できないためピンを置いていません。',
      },
      {
        key: '5-8',
        label: '5〜8号車',
        stops: [
          { ...STOP.nahaArea },
          { ...STOP.okashiOnna },
          { ...STOP.churaumi },
          { ...STOP.motobuArea },
        ],
        unlocated: ['ニライカナイ体験学習'],
        note: 'ニライカナイ体験学習の開催地点は資料上で特定できないため、推測したピンは置いていません。',
      },
    ],
  },
  {
    day: 3,
    date: '12/06（日）',
    title: '研修・班別学習',
    summary: '本部町周辺エリアから恩納村周辺の研修エリアへ。班別研修の詳細な訪問先はこの公開マップには表示しません。',
    defaultRoute: 'shared',
    routes: [
      {
        key: 'shared',
        label: '共通行程',
        stops: [
          { ...STOP.motobuArea },
          { ...STOP.trainingCenter, approximate: true },
        ],
        note: '研修エリアの位置は恩納村周辺の目安です。班別研修の訪問先・時刻は公開マップには表示していません。',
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
          { ...STOP.motobuArea },
          { ...STOP.kadena },
          { ...STOP.kokusai },
          { ...STOP.nahaAirport },
        ],
      },
    ],
  },
];

function mercatorX(longitude: number) {
  return longitude * Math.PI / 180;
}

function mercatorY(latitude: number) {
  const radians = Math.max(-85.05112878, Math.min(85.05112878, latitude)) * Math.PI / 180;
  return Math.log(Math.tan(Math.PI / 4 + radians / 2));
}
function inverseMercatorY(value: number) {
  return (2 * Math.atan(Math.exp(value)) - Math.PI / 2) * 180 / Math.PI;
}

function makeMapBounds(stops: MapStop[], zoomFactor = 1, focusStopId = '') {
  // Project longitude to radians before fitting the map viewport.
  // Keep both axes in Web Mercator radians. Mixing longitude degrees with
  // Mercator Y radians expands the horizontal bounds by about 57x.
  const xs = stops.map((stop) => mercatorX(stop.lon));
  const ys = stops.map((stop) => mercatorY(stop.lat));
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  const focusStop = zoomFactor > 1.001 ? stops.find((stop) => stop.id === focusStopId) : undefined;
  const centerX = focusStop ? mercatorX(focusStop.lon) : (minX + maxX) / 2;
  const centerY = focusStop ? mercatorY(focusStop.lat) : (minY + maxY) / 2;
  let spanX = Math.max(maxX - minX, 0.015) * 1.28;
  let spanY = Math.max(maxY - minY, 0.015) * 1.28;
  const targetAspect = 5 / 3;
  if (spanX / spanY < targetAspect) spanX = spanY * targetAspect;
  else spanY = spanX / targetAspect;
  const safeZoom = Math.max(1, Math.min(3.5, zoomFactor));
  spanX /= safeZoom;
  spanY /= safeZoom;
  minX = centerX - spanX / 2;
  maxX = centerX + spanX / 2;
  minY = centerY - spanY / 2;
  maxY = centerY + spanY / 2;
  return {
    minX, maxX, minY, maxY,
    west: minX * 180 / Math.PI, east: maxX * 180 / Math.PI,
    south: inverseMercatorY(minY), north: inverseMercatorY(maxY),
  };
}

function pointOnMap(stop: MapStop, bounds: ReturnType<typeof makeMapBounds>) {
  return {
    x: ((mercatorX(stop.lon) - bounds.minX) / (bounds.maxX - bounds.minX)) * 1000,
    y: ((bounds.maxY - mercatorY(stop.lat)) / (bounds.maxY - bounds.minY)) * 600,
  };
}

export default function OkinawaItineraryMap({ today = '' }: { today?: string }) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedRoutes, setSelectedRoutes] = useState<Record<number, string>>({});
  const [selectedStopId, setSelectedStopId] = useState('');
  const [zoomFactor, setZoomFactor] = useState(1);
  const [gestureScale, setGestureScale] = useState(1);
  const gestureScaleRef = useRef(1);
  const pinchStartDistance = useRef<number | null>(null);
  const minZoom = 1;
  const maxZoom = 3.5;
  const zoomStep = 1.5;
  useEffect(() => {
    const currentDay = MAP_DAYS.find((item) => item.date.slice(3, 5) === today.slice(8, 10) && today.startsWith('2026-12-'));
    if (currentDay) setSelectedDay(currentDay.day);
  }, [today]);

  const day = MAP_DAYS.find((item) => item.day === selectedDay) ?? MAP_DAYS[0];
  const routeKey = selectedRoutes[day.day] ?? day.defaultRoute;
  const route = day.routes.find((item) => item.key === routeKey) ?? day.routes[0];
  const bounds = useMemo(() => makeMapBounds(route.stops, zoomFactor, selectedStopId), [route, zoomFactor, selectedStopId]);
  const points = route.stops.map((stop) => pointOnMap(stop, bounds));
  const selectedStop = route.stops.find((stop) => stop.id === selectedStopId) ?? route.stops[0];
  useEffect(() => {
    setSelectedStopId(route.stops[0]?.id ?? '');
    setZoomFactor(1);
    setGestureScale(1);
    gestureScaleRef.current = 1;
    pinchStartDistance.current = null;
  }, [route]);

  const finishPinchZoom = () => {
    if (pinchStartDistance.current === null) return;
    setZoomFactor((current) => Math.max(minZoom, Math.min(maxZoom, Number((current * gestureScaleRef.current).toFixed(2)))));
    setGestureScale(1);
    gestureScaleRef.current = 1;
    pinchStartDistance.current = null;
  };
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
        <p className="mb-2 rounded-xl bg-[#f3f6ee] px-3 py-2 text-[10px] leading-5 text-[#617a78]">公開用マップでは、宿泊施設の正確な場所と細かな時刻を表示せず、周辺エリアとして案内しています。</p>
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

        <div
          className="relative mt-3 aspect-[5/3] touch-pan-y overflow-hidden rounded-2xl border border-[#cfddd4] bg-[#e5eee7]"
          aria-label="地図。2本指でピンチして拡大・縮小できます。"
          onTouchStart={(event) => {
            if (event.target instanceof Element && event.target.closest('button')) return;
            if (event.touches.length >= 2) {
              const first = event.touches[0];
              const second = event.touches[1];
              pinchStartDistance.current = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
              gestureScaleRef.current = 1;
              setGestureScale(1);
            }
          }}
          onTouchMove={(event) => {
            if (pinchStartDistance.current === null || event.touches.length < 2) return;
            const first = event.touches[0];
            const second = event.touches[1];
            const distance = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
            const scale = Math.max(minZoom / zoomFactor, Math.min(maxZoom / zoomFactor, distance / pinchStartDistance.current));
            gestureScaleRef.current = scale;
            setGestureScale(scale);
          }}
          onTouchEnd={(event) => {
            if (event.touches.length < 2) finishPinchZoom();
          }}
          onTouchCancel={finishPinchZoom}
        >
          <div
            className="absolute inset-0"
            style={{ transform: 'scale(' + gestureScale + ')', transformOrigin: 'center center' }}
          >
            <iframe
              key={day.day + '-' + route.key + '-' + zoomFactor}
              title={day.title + 'の地図（OpenStreetMap）'}
              src={mapUrl}
              className="pointer-events-none absolute inset-0 h-full w-full border-0"
              loading="eager"
              referrerPolicy="no-referrer"
              tabIndex={-1}
              aria-hidden="true"
            />
            <svg viewBox="0 0 1000 600" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-label="訪問地点と順番を示す地図">
              {points.slice(0, -1).map((point, index) => {
                const next = points[index + 1];
                const dashed = route.approximateAfter === index;
                return (
                  <g key={route.stops[index].id + '-' + route.stops[index + 1].id}>
                    <line x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke="#fffdf2" strokeWidth="15" strokeLinecap="round" pointerEvents="none" />
                    <line x1={point.x} y1={point.y} x2={next.x} y2={next.y} stroke="#e47763" strokeWidth="7" strokeLinecap="round" strokeDasharray={dashed ? '18 16' : undefined} pointerEvents="none" />
                  </g>
                );
              })}
            </svg>
            <div className="pointer-events-none absolute inset-0">
              {points.map((point, index) => {
                const stop = route.stops[index];
                const isSelected = selectedStopId === stop.id;
                return (
                  <button
                    key={stop.id}
                    type="button"
                    aria-label={'地図上の' + (index + 1) + '番目：' + stop.name}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedStopId(stop.id)}
                    className={'pointer-events-auto absolute z-10 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 bg-[#fffdf5] shadow-lg transition ' + (isSelected ? 'border-[#e47763] ring-2 ring-[#e47763]/30' : 'border-[#0b5962]')}
                    style={{ left: (point.x / 10) + '%', top: (point.y / 6) + '%' }}
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-[#0b7780] text-xs font-black text-white">{index + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pointer-events-none absolute left-2 top-2 z-20 rounded-lg bg-[#073f4b]/90 px-2.5 py-1.5 text-[9px] font-black tracking-wider text-white shadow">ROUTE ORDER · {route.stops.length} STOPS</div>
          <div className="absolute right-2 top-2 z-30 flex items-center gap-1 rounded-xl border border-white/25 bg-[#073f4b]/95 p-1.5 text-white shadow-lg" role="group" aria-label="地図の拡大縮小">
            <button
              type="button"
              aria-label="地図を縮小"
              title="縮小"
              disabled={zoomFactor <= minZoom}
              onClick={() => setZoomFactor((value) => Math.max(minZoom, Number((value / zoomStep).toFixed(2))))}
              className="grid h-9 w-9 place-items-center rounded-lg text-xl font-black hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35"
            >−</button>
            <span className="min-w-10 text-center text-[10px] font-black tabular-nums">{Math.round(zoomFactor * 100)}%</span>
            <button
              type="button"
              aria-label="地図を拡大"
              title="拡大"
              disabled={zoomFactor >= maxZoom}
              onClick={() => setZoomFactor((value) => Math.min(maxZoom, Number((value * zoomStep).toFixed(2))))}
              className="grid h-9 w-9 place-items-center rounded-lg text-xl font-black hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35"
            >＋</button>
            <button
              type="button"
              aria-label="地図の拡大率をリセット"
              title="リセット"
              onClick={() => setZoomFactor(minZoom)}
              className="rounded-lg px-2 py-2 text-[10px] font-bold hover:bg-white/15"
            >リセット</button>
          </div>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {route.stops.map((stop, index) => (
            <button
              key={stop.id}
              type="button"
              aria-pressed={selectedStopId === stop.id}
              onClick={() => setSelectedStopId(stop.id)}
              className={'flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition ' + (selectedStopId === stop.id ? 'border-[#0b7780] bg-[#eaf4ed] ring-2 ring-[#0b7780]/20' : 'border-[#e0e9e1] bg-[#f7faf4] hover:border-[#8dbcb0] hover:bg-[#edf5ef]')}
            >
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#0b7780] text-sm font-black text-white">{index + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-black leading-5 text-[#17494d]">{stop.name}</span>
                <span className="mt-1 inline-block rounded-full bg-[#fff0d4] px-2 py-0.5 text-[9px] font-bold text-[#8b5d1f]">{stop.approximate ? '位置はエリア目安' : '地図上の訪問地点'}</span>
              </span>
              <span className="shrink-0 text-xs font-black text-[#0b7780]">{selectedStopId === stop.id ? '選択中' : '地図で見る'}</span>
            </button>
          ))}
        </div>

        {selectedStop && (
          <div className="mt-3 rounded-xl border border-[#b9d8cc] bg-[#eef7f0] p-3" aria-live="polite">
            <p className="text-xs font-black text-[#17494d]">地図上で選択中：{selectedStop.name}</p>
            <p className="mt-1 text-[11px] leading-5 text-[#58716a]">{selectedStop.approximate ? 'ピンは周辺エリアの目安です。正確な施設・宿泊場所を示すものではありません。' : '番号付きのピンが地図上の訪問地点です。'}</p>
          </div>
        )}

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
