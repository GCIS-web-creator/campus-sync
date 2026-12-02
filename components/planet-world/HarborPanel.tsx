'use client';

import type { HarborHud } from '@/components/planet-world/harbor-sequence';

export default function HarborPanel({ hud, onDepart }: { hud: HarborHud; onDepart: () => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[30%] z-30 flex flex-col items-center gap-2 px-3 sm:bottom-[26%]">
      <p data-testid="harbor-status" className="max-w-[min(94%,520px)] rounded-full border border-cyan-200/40 bg-slate-950/80 px-4 py-1.5 text-center text-[11px] font-black text-cyan-50 backdrop-blur-md">
        {hud.text}
      </p>
      {hud.phase === 'parked' && (
        <button type="button" data-testid="harbor-depart" onClick={onDepart} className="pointer-events-auto rounded-full border border-amber-200/70 bg-amber-900/90 px-6 py-2 text-xs font-black text-amber-50 shadow-[0_0_16px_rgba(255,180,60,.45)] hover:bg-amber-800">
          出港する
        </button>
      )}
    </div>
  );
}
