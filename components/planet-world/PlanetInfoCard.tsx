'use client';

import type { PlanetCivilizationMap } from '@/lib/planet-cities';
import { getGroundStage } from '@/lib/planet-ground-stage';
import { STAR_PROFILES, type PlanetSystemSpec } from '@/lib/planet-system-catalog';

export type PlanetInfo = null | { kind: 'planet' } | { kind: 'city'; cityId: string };

type Props = {
  info: Exclude<PlanetInfo, null>;
  planet: PlanetSystemSpec;
  stage: number;
  map: PlanetCivilizationMap;
  onSelect: (info: PlanetInfo) => void;
  onClose: () => void;
};

const people = (value: number) => {
  if (value >= 100_000_000) return '約' + Number((value / 100_000_000).toPrecision(3)) + '億人';
  if (value >= 10_000) return '約' + Number((value / 10_000).toPrecision(3)).toLocaleString('ja-JP') + '万人';
  return value.toLocaleString('ja-JP') + '人';
};

function Facts({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-2">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-white/10 bg-white/5 p-2">
          <dt className="text-[9px] font-bold text-slate-400">{label}</dt>
          <dd className="mt-1 text-[11px] font-semibold leading-4">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Capital = () => <span className="ml-1.5 rounded bg-amber-300 px-1.5 py-0.5 text-[8px] font-black text-slate-950">首都</span>;

export default function PlanetInfoCard({ info, planet, stage, map, onSelect, onClose }: Props) {
  const city = info.kind === 'city' ? map.cities.find((item) => item.id === info.cityId) ?? null : null;
  const stageName = getGroundStage(stage).name;
  return (
    <div role="dialog" aria-label={city ? city.name + 'の概要' : planet.name + 'の概要'} className="absolute bottom-3 left-3 right-3 z-20 max-h-[42%] overflow-y-auto sm:max-h-[58%] rounded-2xl border border-white/15 bg-slate-950/90 p-3 text-white shadow-2xl backdrop-blur-xl sm:bottom-4 sm:left-4 sm:right-auto sm:w-[min(440px,calc(100%-2rem))] sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[9px] font-black tracking-[.18em] text-cyan-300">{city ? 'CITY' : 'PLANET'}</p>
          <h3 className="mt-1 text-base font-black">{city ? city.name : planet.name}{city?.capital && <Capital />}</h3>
          <p className="mt-1 text-[10px] text-slate-400">{city ? planet.name + ' · ' + city.nationName : map.environment + ' · ' + stageName + (map.union ? ' · ' + map.union : '')}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="概要を閉じる" className="rounded-lg border border-white/15 px-2.5 py-1.5 text-sm text-slate-300 hover:bg-white/10">×</button>
      </div>

      {city ? (
        <>
          <Facts items={[
            ['人口', people(city.population)],
            ['首都かどうか', city.capital ? city.nationName + 'の首都' : '首都ではない'],
            ['所属する国', city.nationName],
            ['都市の形', city.setting],
            ['住みやすさ', city.habitability + ' / 100'],
            ['位置', (city.lat >= 0 ? '北緯' : '南緯') + Math.abs(city.lat).toFixed(1) + '° · ' + (city.lon >= 0 ? '東経' : '西経') + Math.abs(city.lon).toFixed(1) + '°'],
          ]} />
          <button type="button" onClick={() => onSelect({ kind: 'planet' })} className="mt-3 w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-[11px] font-bold hover:bg-white/15">惑星の概要と都市一覧</button>
        </>
      ) : (
        <>
          <Facts items={[
            ['総人口', map.cities.length ? people(map.population) : '居住者なし'],
            ['住みやすさ', map.habitability + ' / 100'],
            ['国の数 · 都市の数', map.nations.length + 'か国 · ' + map.cities.length + '都市'],
            ['陸地の割合（地図から推定）', map.landPercent === null ? '固い地面なし' : '約' + map.landPercent + '%'],
            ['恒星', planet.rogue ? 'なし（自由浮遊惑星）' : planet.starClasses.map((starClass) => STAR_PROFILES[starClass].label).join(' ＋ ')],
            ['自然衛星', planet.moonCount + '個'],
          ]} />
          <p className="mt-2 text-[10px] leading-5 text-slate-300">{map.habitabilityNote}</p>
          {!map.cities.length && <p className="mt-2 text-[10px] leading-5 text-amber-200">まだ都市はありません。文明が集落時代になると灯りが現れます。</p>}
          {map.nations.map((nation) => (
            <section key={nation.id} className="mt-3">
              <h4 className="text-[11px] font-black text-cyan-100">{nation.name}<span className="ml-2 text-[9px] font-semibold text-slate-400">首都 {nation.capitalName} · {nation.cityCount}都市 · {people(nation.population)}</span></h4>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                {map.cities.filter((item) => item.nationId === nation.id).map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => onSelect({ kind: 'city', cityId: item.id })} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold hover:bg-white/15">{item.capital ? '★ ' : ''}{item.name}</button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      <p className="mt-2 text-[9px] leading-4 text-slate-500">都市・国・人口は、惑星の地形と文明段階から作る架空のシミュレーション値です。</p>
    </div>
  );
}
