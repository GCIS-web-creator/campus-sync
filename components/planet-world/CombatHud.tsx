'use client';

export type RadarContact = {
  /** Radians clockwise from the nose. */
  bearing: number;
  /** 0 at the centre, 1 at the radar's range. */
  range: number;
  kind: 'air' | 'ground' | 'missile' | 'gate';
  locked: boolean;
};

export type CombatHudData = {
  mode: string;
  weapon: string;
  ammo: string;
  gun: string;
  flares: number;
  hp: number;
  /** 0 to 1. */
  fuel: number;
  score: number;
  time: number;
  timeLimit: number | null;
  remaining: number;
  lock: string;
  radarKm: number;
  contacts: RadarContact[];
  warnings: string[];
  message: string;
};

const COLORS = { air: '#ff8a5c', ground: '#ffd45a', missile: '#ff3b3b', gate: '#6fe7ff' };

/** Radar scope, stores, damage and fuel, drawn beside the flight HUD. */
export default function CombatHud({ data }: { data: CombatHudData }) {
  return (
    <div data-testid="combat-hud" className="pointer-events-none absolute left-2 top-[24%] z-10 w-[124px] select-none font-mono text-[10px] leading-4 text-emerald-200 sm:left-5 sm:w-[148px] [@media(max-height:500px)]:top-[27%] [@media(max-height:500px)]:w-[104px]">
      <svg viewBox="-52 -52 104 104" role="img" aria-label="レーダー" className="w-full rounded-full border border-emerald-300/40 bg-slate-950/60 [@media(max-height:500px)]:hidden">
        <circle r="25" fill="none" stroke="#34d39955" />
        <path d="M-50 0H50M0 -50V50" stroke="#34d39933" />
        <path d="M0 -5L3.5 4H-3.5Z" fill="#a7f3d0" />
        {data.contacts.map((contact, index) => {
          const x = Math.sin(contact.bearing) * contact.range * 47;
          const y = -Math.cos(contact.bearing) * contact.range * 47;
          return contact.kind === 'ground'
            ? <rect key={index} x={x - 2} y={y - 2} width="4" height="4" fill={COLORS.ground} stroke={contact.locked ? '#fff' : 'none'} />
            : <circle key={index} cx={x} cy={y} r={contact.kind === 'missile' ? 1.8 : 2.6} fill={COLORS[contact.kind]} stroke={contact.locked ? '#fff' : 'none'} />;
        })}
      </svg>
      <div className="mt-1 rounded-lg bg-slate-950/65 px-2 py-1">
        <p className="text-[8px] text-emerald-300/70">RADAR {data.radarKm} km</p>
        <p className="font-black">{data.weapon} {data.ammo}</p>
        {data.lock && <p className="font-black text-amber-200">{data.lock}</p>}
        <p>{data.gun}</p>
        <p>フレア {data.flares}</p>
        <p style={{ color: data.hp <= 35 ? '#ff6b5e' : undefined }}>機体 {Math.round(data.hp)}%</p>
        <p style={{ color: data.fuel <= 0.2 ? '#ff6b5e' : undefined }}>燃料 {Math.round(data.fuel * 100)}%</p>
        {data.mode && <p className="mt-0.5 border-t border-emerald-300/25 pt-0.5">{data.mode}<br />得点 {data.score}<br />残り {data.remaining} · {Math.floor(data.time)}s{data.timeLimit ? '/' + data.timeLimit : ''}</p>}
      </div>
      {(data.warnings.length > 0 || data.message) && (
        <div className="fixed left-1/2 top-[32%] w-max max-sm:left-[67%] max-sm:top-[44%] max-sm:max-w-[62vw] max-w-[80vw] -translate-x-1/2 text-center">
          {data.warnings.map((warning) => <p key={warning} className="animate-pulse text-sm font-black tracking-widest text-red-400">{warning}</p>)}
          {data.message && <p data-testid="combat-message" className="rounded-md bg-slate-950/75 px-2 py-0.5 text-xs font-black text-amber-100">{data.message}</p>}
        </div>
      )}
    </div>
  );
}
