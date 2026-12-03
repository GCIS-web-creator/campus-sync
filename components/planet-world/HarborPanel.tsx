'use client';

import type { MutableRefObject } from 'react';
import type { HarborHud } from '@/components/planet-world/harbor-sequence';
import type { ShipId } from '@/lib/ship-selection';

function HoldButton({ label, keyName, keysRef }: { label: string; keyName: string; keysRef: MutableRefObject<Set<string>> }) {
  return (
    <button
      type="button"
      onPointerDown={(event) => {
        event.preventDefault();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* optional */ }
        keysRef.current.add(keyName);
      }}
      onPointerUp={() => keysRef.current.delete(keyName)}
      onLostPointerCapture={() => keysRef.current.delete(keyName)}
      onPointerCancel={() => keysRef.current.delete(keyName)}
      onContextMenu={(event) => event.preventDefault()}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTapHighlightColor: 'transparent' }}
      className="pointer-events-auto h-12 w-12 touch-none select-none rounded-xl border border-white/25 bg-slate-900/80 text-lg font-black text-white active:bg-cyan-700/80"
    >
      {label}
    </button>
  );
}

export default function HarborPanel({ hud, keysRef, onDepart, onWalk, onBoard }: {
  hud: HarborHud;
  keysRef: MutableRefObject<Set<string>>;
  onDepart: () => void;
  onWalk: () => void;
  onBoard: (id: ShipId | 'own') => void;
}) {
  const walking = hud.phase === 'walk';
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[30%] z-30 flex flex-col items-center gap-2 px-3 sm:bottom-[26%]">
      <p data-testid="harbor-status" className="max-w-[min(94%,520px)] rounded-full border border-cyan-200/40 bg-slate-950/80 px-4 py-1.5 text-center text-[11px] font-black text-cyan-50 backdrop-blur-md">
        {hud.text}
      </p>
      {hud.phase === 'parked' && (
        <div className="flex gap-2">
          <button type="button" data-testid="harbor-walk" onClick={onWalk} className="pointer-events-auto rounded-full border border-cyan-200/70 bg-cyan-900/90 px-5 py-2 text-xs font-black text-cyan-50 shadow-[0_0_16px_rgba(80,220,255,.45)] hover:bg-cyan-800">
            機体から降りる（格納庫を歩く）
          </button>
          <button type="button" data-testid="harbor-depart" onClick={onDepart} className="pointer-events-auto rounded-full border border-amber-200/70 bg-amber-900/90 px-6 py-2 text-xs font-black text-amber-50 shadow-[0_0_16px_rgba(255,180,60,.45)] hover:bg-amber-800">
            出港する
          </button>
        </div>
      )}
      {walking && (
        <>
          {hud.near && (
            <button type="button" data-testid="harbor-board" onClick={() => onBoard(hud.near!.own ? 'own' : hud.near!.id)} className="pointer-events-auto rounded-full border border-emerald-200/70 bg-emerald-900/90 px-5 py-2 text-xs font-black text-emerald-50 shadow-[0_0_16px_rgba(80,255,170,.4)] hover:bg-emerald-800">
              {hud.near.own ? '自分の機体に戻る' : hud.near.name + 'に乗り換える'}
            </button>
          )}
          <div className="mt-1 flex items-end gap-2">
            <div className="flex gap-1.5"><HoldButton label="◀" keyName="arrowleft" keysRef={keysRef} /><HoldButton label="▶" keyName="arrowright" keysRef={keysRef} /></div>
            <div className="flex flex-col gap-1.5"><HoldButton label="▲" keyName="w" keysRef={keysRef} /><HoldButton label="▼" keyName="s" keysRef={keysRef} /></div>
          </div>
          <p className="rounded-full bg-slate-950/70 px-3 py-1 text-[9px] text-slate-300">W/S：前後　A/D・←→：向き　Q/E：横歩き</p>
        </>
      )}
    </div>
  );
}
