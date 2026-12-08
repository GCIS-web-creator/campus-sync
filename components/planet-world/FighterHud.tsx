'use client';

export type FighterHudData = {
  /** Nose attitude above the horizon, degrees. */
  attitude: number;
  /** Bank, degrees, positive right wing down. */
  roll: number;
  /** Compass heading, degrees clockwise from north. */
  heading: number;
  /** km/h */
  speed: number;
  mach: number;
  /** m above the ground. */
  altitude: number;
  /** m/s, positive climbing. */
  verticalSpeed: number;
  aoa: number;
  g: number;
  gear: number;
  flaps: number;
  afterburner: boolean;
  override: boolean;
  stalled: boolean;
  warnings: string[];
};

const GREEN = '#7dffb4';
const PX_PER_DEGREE = 6;

/** Heads-up display in the style of a modern fighter: pitch ladder, flight path marker, speed and altitude tapes. */
export default function FighterHud({ data }: { data: FighterHudData }) {
  const ladder = Array.from({ length: 13 }, (_, index) => (index - 6) * 10).filter((degree) => degree !== 0);
  const marker = Math.max(-40, Math.min(60, data.aoa * PX_PER_DEGREE));
  const gearText = data.gear >= 0.95 ? 'GEAR DOWN' : data.gear <= 0.05 ? 'GEAR UP' : 'GEAR ···';
  return (
    <div data-testid="fighter-hud" className="pointer-events-none absolute inset-0 z-10 select-none font-mono" style={{ color: GREEN, textShadow: '0 0 6px rgba(80,255,160,.55)' }}>
      <svg viewBox="-200 -150 400 300" className="absolute left-1/2 top-[44%] h-[min(52vh,360px)] w-[min(86vw,520px)] -translate-x-1/2 -translate-y-1/2" fill="none" stroke={GREEN} strokeWidth="1.4">
        <g transform={`rotate(${-data.roll})`}>
          <g transform={`translate(0 ${data.attitude * PX_PER_DEGREE})`}>
            <line x1="-190" y1="0" x2="-40" y2="0" />
            <line x1="40" y1="0" x2="190" y2="0" />
            {ladder.map((degree) => (
              <g key={degree} transform={`translate(0 ${-degree * PX_PER_DEGREE})`} strokeDasharray={degree < 0 ? '5 4' : undefined}>
                <line x1="-60" y1="0" x2="-26" y2="0" />
                <line x1="26" y1="0" x2="60" y2="0" />
                <line x1="-60" y1="0" x2="-60" y2={degree > 0 ? 6 : -6} />
                <line x1="60" y1="0" x2="60" y2={degree > 0 ? 6 : -6} />
                <text x="-84" y="4" fontSize="11" fill={GREEN} stroke="none" textAnchor="middle">{Math.abs(degree)}</text>
                <text x="84" y="4" fontSize="11" fill={GREEN} stroke="none" textAnchor="middle">{Math.abs(degree)}</text>
              </g>
            ))}
          </g>
        </g>
        {/* Boresight cross and flight path marker (it sits below the nose by the angle of attack). */}
        <path d="M-8 0 H-2 M2 0 H8 M0 -8 V-2 M0 2 V8" opacity=".6" />
        <g transform={`translate(0 ${marker})`}>
          <circle r="7" />
          <path d="M-7 0 H-17 M7 0 H17 M0 -7 V-15" />
        </g>
      </svg>
      <div className="absolute left-[7%] top-[40%] sm:left-[18%]">
        <p className="text-[8px] opacity-70">SPD</p>
        <p className="border px-1.5 py-0.5 text-sm font-black tabular-nums" style={{ borderColor: GREEN }}>{Math.round(data.speed)}</p>
        <p className="mt-0.5 text-[10px] tabular-nums">M {data.mach.toFixed(2)}</p>
      </div>
      <div className="absolute right-[7%] top-[40%] text-right sm:right-[18%]">
        <p className="text-[8px] opacity-70">ALT m</p>
        <p className="border px-1.5 py-0.5 text-sm font-black tabular-nums" style={{ borderColor: GREEN }}>{Math.round(data.altitude).toLocaleString('ja-JP')}</p>
        <p className="mt-0.5 text-[10px] tabular-nums">VS {data.verticalSpeed >= 0 ? '+' : ''}{Math.round(data.verticalSpeed)}</p>
      </div>
      <div className="absolute left-1/2 top-[18%] -translate-x-1/2 text-center">
        <p className="border px-2 py-0.5 text-xs font-black tabular-nums" style={{ borderColor: GREEN }}>{String(Math.round((data.heading + 360) % 360)).padStart(3, '0')}°</p>
      </div>
      <div className="absolute bottom-[34%] left-[7%] text-[10px] leading-4 tabular-nums sm:left-[18%]">
        <p>G {data.g.toFixed(1)}</p>
        <p>AOA {data.aoa.toFixed(0)}°{data.override ? ' OVR' : ''}</p>
        {data.afterburner && <p className="font-black">A/B</p>}
      </div>
      <div className="absolute bottom-[34%] right-[7%] text-right text-[10px] leading-4 sm:right-[18%]">
        <p style={{ opacity: data.gear >= 0.95 ? 1 : 0.6 }}>{gearText}</p>
        <p>FLAPS {Math.round(data.flaps * 100)}%</p>
      </div>
      {data.warnings.length > 0 && (
        <div className="absolute left-1/2 top-[27%] -translate-x-1/2 text-center">
          {data.warnings.map((warning) => (
            <p key={warning} className="animate-pulse text-sm font-black tracking-widest" style={{ color: '#ff6b5e', textShadow: '0 0 8px rgba(255,80,60,.7)' }}>{warning}</p>
          ))}
        </div>
      )}
    </div>
  );
}
