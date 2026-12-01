'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { makeMapBounds, makeOsmTiles, pointOnMap } from '@/lib/st-mode/okinawa-map-projection';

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
  // Exact facility entrances are used where independently verified.
  nahaAirport: { id: 'naha-airport', name: '那覇空港（国内線ターミナル）', lat: 26.206281, lon: 127.650589 },
  himeyuri: { id: 'himeyuri', name: 'ひめゆり平和祈念資料館', lat: 26.0964576, lon: 127.6903934 },
  peacePark: { id: 'peace-park', name: '平和祈念公園', lat: 26.094945361602, lon: 127.72328020643, approximate: true },
  churaumi: { id: 'churaumi', name: '沖縄美ら海水族館', lat: 26.694369, lon: 127.878038 },
  motobuGenki: { id: 'motobu-genki', name: 'マリンピアザ オキナワ／もとぶ元気村', lat: 26.67724871, lon: 127.88623311, approximate: true },
  okashiOnna: { id: 'okashi-onna', name: '御菓子御殿 恩納店', lat: 26.506178, lon: 127.878268 },
  trainingCenter: { id: 'training-center', name: '恩納村周辺の研修エリア', lat: 26.462751, lon: 127.822551, approximate: true },
  kadena: { id: 'kadena', name: '道の駅かでな', lat: 26.36794, lon: 127.77419 },
  kokusai: { id: 'kokusai', name: '国際通り（県庁前側エリア）', lat: 26.214479, lon: 127.682809, approximate: true },
} satisfies Record<string, MapStop>;

const MAP_DAYS: MapDay[] = [
  {
    day: 1,
    date: '12/04（金）',
    title: '南部の平和学習エリア',
    summary: '糸満市にある平和学習施設の位置を確認する参考マップです。',
    defaultRoute: 'shared',
    routes: [{
      key: 'shared',
      label: '主な施設（順不同）',
      stops: [{ ...STOP.himeyuri }, { ...STOP.peacePark }],
      note: '平和祈念公園は広い施設のため、ピンは園内の代表地点を示す目安です。',
    }],
  },
  {
    day: 2,
    date: '12/05（土）',
    title: '恩納村・本部町の見学エリア',
    summary: '沖縄本島北部の代表施設を位置確認用に表示しています。',
    defaultRoute: 'shared',
    routes: [{
      key: 'shared',
      label: '主な施設（順不同）',
      stops: [{ ...STOP.okashiOnna }, { ...STOP.churaumi }, { ...STOP.motobuGenki }],
      note: 'マリンピアザ オキナワともとぶ元気村は同じ住所に隣接する施設群です。ピンは施設群の位置の目安です。',
    }],
  },
  {
    day: 3,
    date: '12/06（日）',
    title: '恩納村周辺の研修エリア',
    summary: '研修エリアのおおよその位置を示しています。正確な訪問先は表示していません。',
    defaultRoute: 'shared',
    routes: [{
      key: 'shared',
      label: 'エリア目安',
      stops: [{ ...STOP.trainingCenter }],
      note: 'このピンは恩納村周辺のエリア目安で、特定の建物や集合場所を示すものではありません。',
    }],
  },
  {
    day: 4,
    date: '12/07（月）',
    title: '嘉手納・那覇の参考施設',
    summary: '道の駅かでな、国際通り、那覇空港の位置を確認するための参考マップです。',
    defaultRoute: 'shared',
    routes: [{
      key: 'shared',
      label: '主な施設（順不同）',
      stops: [{ ...STOP.kadena }, { ...STOP.kokusai }, { ...STOP.nahaAirport }],
      note: '国際通りは約1.6km続く通りのため、ピンは県庁前側の周辺エリアを示しています。',
    }],
  },
];

export default function OkinawaItineraryMap({ today = '' }: { today?: string }) {
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedRoutes, setSelectedRoutes] = useState<Record<number, string>>({});
  const [selectedStopId, setSelectedStopId] = useState('');
  const [zoomFactor, setZoomFactor] = useState(1);
  const [gestureScale, setGestureScale] = useState(1);
  const gestureScaleRef = useRef(1);
  const pinchStartDistance = useRef<number | null>(null);
  const minZoom = 1;
  const maxZoom = 40;
  const zoomStep = 1.7;
  useEffect(() => {
    const currentDay = MAP_DAYS.find((item) => item.date.slice(3, 5) === today.slice(8, 10) && today.startsWith('2026-12-'));
    if (currentDay) setSelectedDay(currentDay.day);
  }, [today]);

  const day = MAP_DAYS.find((item) => item.day === selectedDay) ?? MAP_DAYS[0];
  const routeKey = selectedRoutes[day.day] ?? day.defaultRoute;
  const route = day.routes.find((item) => item.key === routeKey) ?? day.routes[0];
  const bounds = useMemo(() => makeMapBounds(route.stops, zoomFactor, selectedStopId), [route, zoomFactor, selectedStopId]);
  const points = route.stops.map((stop) => pointOnMap(stop, bounds));
  const mapTiles = useMemo(() => makeOsmTiles(bounds), [bounds]);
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
  const mapBoundsLabel = [bounds.west, bounds.south, bounds.east, bounds.north].map((value) => value.toFixed(6)).join(',');

  return (
    <section className="overflow-hidden rounded-[1.75rem] border border-[#c9ded5] bg-[#fffefa] shadow-lg" aria-label="沖縄修学旅行の4日間施設マップ">
      <div className="bg-[#0b5962] px-4 py-4 text-white sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[10px] font-black tracking-[.22em] text-[#bde5d8]">OKINAWA · LOCATION ATLAS</p>
            <h2 className="mt-1 text-xl font-black sm:text-2xl">4日間の施設マップ</h2>
            <p className="mt-1 text-xs leading-5 text-[#e1f2e9]">日付を選ぶと、その日の参考施設の位置が地図に表示されます。</p>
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
        <p className="mb-2 rounded-xl bg-[#f3f6ee] px-3 py-2 text-[10px] leading-5 text-[#617a78]">公開用マップは施設の位置確認用です。班・号車別の訪問先、移動順、時刻、宿泊場所は掲載していません。</p>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-lg font-black text-[#17494d]">{day.title}</h3>
            <p className="mt-1 text-xs leading-5 text-[#617a78]">{day.summary}</p>
          </div>
          <span className="rounded-full bg-[#e5f1e9] px-3 py-1 text-[10px] font-black text-[#276756]">{route.label}</span>
        </div>

        {day.routes.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="表示ルートを選択">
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
            if (event.touches.length >= 2) {
              const first = event.touches[0];
              const second = event.touches[1];
              pinchStartDistance.current = Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
              gestureScaleRef.current = 1;
              setGestureScale(1);
              return;
            }
            if (event.target instanceof Element && event.target.closest('button')) return;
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
            <div
              data-map-tile-layer
              data-map-bounds={mapBoundsLabel}
              data-map-zoom={mapTiles.zoom}
              className="pointer-events-none absolute inset-0 overflow-hidden"
              aria-hidden="true"
            >
              {mapTiles.tiles.map((tile) => (
                <img
                  key={tile.key}
                  src={tile.src}
                  alt=""
                  draggable={false}
                  loading="eager"
                  decoding="async"
                  className="absolute max-w-none select-none"
                  style={{
                    left: (tile.left / 10) + '%',
                    top: (tile.top / 6) + '%',
                    width: (tile.size / 10) + '%',
                    height: (tile.size / 6) + '%',
                  }}
                />
              ))}
            </div>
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
                    className={'pointer-events-auto absolute z-10 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 bg-[#fffdf5] shadow-md transition ' + (isSelected ? 'border-[#e47763] ring-2 ring-[#e47763]/30' : 'border-[#0b5962]')}
                    style={{ left: (point.x / 10) + '%', top: (point.y / 6) + '%' }}
                  >
                    <span className="grid h-4 w-4 place-items-center rounded-full bg-[#0b7780] text-[8px] font-black leading-none text-white">{index + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="pointer-events-none absolute left-2 top-2 z-20 rounded-lg bg-[#073f4b]/90 px-2.5 py-1.5 text-[9px] font-black tracking-wider text-white shadow">REFERENCE LOCATIONS · {route.stops.length} PINS</div>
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

        {route.note && <p className="mt-3 rounded-xl bg-[#eef4ec] p-3 text-[11px] leading-5 text-[#58716a]">{route.note}</p>}
        <p className="mt-3 text-[10px] leading-5 text-[#71888a]">地図：© OpenStreetMap contributors。ピンと背景地図は同じWeb Mercator座標で配置しています。番号付きピンは施設・エリアの位置確認用で、訪問順や移動ルートを示すものではありません。エリア目安の地点はその旨を表示しています。</p>
      </div>
    </section>
  );
}
