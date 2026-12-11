'use client';

import type { FighterHudData } from '@/components/planet-world/FighterHud';
import {
  LANDING_MAX_SINK_KM_S, LANDING_MAX_SPEED_KM_S, TAKEOFF_SPEED_KM_S,
} from '@/lib/planet-spaceport';

export type AirHud = {
  /** Set for the fighters, which fly with the fly-by-wire model. */
  fighter?: FighterHudData;
  airportName: string;
  /** km/h */
  speed: number;
  /** Metres above the ground, measured from the landing gear. */
  height: number;
  /** m/s, positive while sinking. */
  sink: number;
  pitch: number;
  /** km */
  distance: number;
  guidance: string;
  grounded: boolean;
  failure: string | null;
};

const meters = (value: number) => value >= 10_000 ? (value / 1_000).toFixed(1) + ' km' : Math.round(value).toLocaleString('ja-JP') + ' m';

export default function ApproachPanel({ air }: { air: AirHud }) {
  const rows: Array<[string, string, boolean]> = [
    ['SPEED', Math.round(air.speed).toLocaleString('ja-JP') + ' km/h', !air.grounded && air.distance < 40 && air.speed > LANDING_MAX_SPEED_KM_S * 3_600],
    ['HEIGHT', meters(air.height), false],
    ['SINK', air.sink.toFixed(1) + ' m/s', !air.grounded && air.height < 800 && air.sink > LANDING_MAX_SINK_KM_S * 1_000],
    ['PITCH', (air.pitch >= 0 ? '+' : '') + air.pitch.toFixed(1) + '°', false],
    [air.airportName, air.distance.toFixed(1) + ' km', false],
  ];
  return (
    <>
      {/* Fighters read speed and height from their own HUD, and need this space for the radar. */}
      {!air.fighter && <div data-testid="approach-panel" className="pointer-events-none absolute left-3 top-[22%] z-20 grid grid-cols-1 gap-1 sm:left-5 sm:top-[25%] sm:gap-1.5 [@media(max-height:500px)]:!top-[56px] [@media(max-height:500px)]:!left-3 [@media(max-height:500px)]:grid-flow-col [@media(max-height:500px)]:grid-cols-none">
        {rows.map(([label, value, warn]) => (
          <div key={label} className={'min-w-[84px] rounded-lg border bg-slate-950/65 px-2 py-1 backdrop-blur-md sm:min-w-[108px] sm:p-2 [@media(max-height:500px)]:!min-w-0 [@media(max-height:500px)]:!px-1.5 [@media(max-height:500px)]:!py-0.5 ' + (warn ? 'border-amber-300' : 'border-white/10')}>
            <p className="text-[8px] font-bold tracking-wide text-slate-400">{label}</p>
            <p className={'mt-0.5 font-mono text-xs font-black tabular-nums ' + (warn ? 'text-amber-300' : '')}>{value}</p>
          </div>
        ))}
      </div>}
      {(!air.fighter || air.failure || air.grounded || air.fighter.gear > 0) && <div className="pointer-events-none absolute inset-x-0 bottom-[30%] z-20 flex justify-center px-3 sm:bottom-auto sm:top-5 [@media(max-height:500px)]:!top-[96px]">
        <p data-testid="approach-guidance" className={'max-w-[min(90%,420px)] rounded-full border px-4 py-1.5 text-center text-[11px] font-black backdrop-blur-md ' + (air.failure ? 'border-rose-300 bg-rose-950/85 text-rose-100' : 'border-emerald-200/40 bg-slate-950/75 text-emerald-100')}>
          {air.guidance}
        </p>
      </div>}
      {!air.fighter && <p className="pointer-events-none absolute bottom-[34%] right-3 z-20 hidden max-w-[210px] rounded-xl border border-white/10 bg-slate-950/65 p-2.5 text-[9px] leading-4 text-slate-300 sm:right-5 [@media(min-width:640px)_and_(min-height:900px)]:block">
        着水の条件：時速{LANDING_MAX_SPEED_KM_S * 3_600}km以下・降下 {LANDING_MAX_SINK_KM_S * 1_000}m/s以下・水路の向きに合わせる。<br />
        離水：時速{Math.round(TAKEOFF_SPEED_KM_S * 3_600)}km以上で ↑。水路脇の4灯は、白2・赤2が正しい降下角です。
      </p>}
    </>
  );
}
