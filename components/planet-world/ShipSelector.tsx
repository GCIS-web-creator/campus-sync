'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_SHIP_ID, SHIPS, readSelectedShip, subscribeSelectedShip, writeSelectedShip } from '@/lib/ship-selection';

export default function ShipSelector() {
  const selected = useSyncExternalStore(subscribeSelectedShip, readSelectedShip, () => DEFAULT_SHIP_ID);
  return (
    <div role="group" aria-label="使う宇宙船" className="pointer-events-auto mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[9px] font-black tracking-[.2em] text-rose-300">SHIP</span>
      {SHIPS.map((ship) => (
        <button key={ship.id} type="button" aria-pressed={selected === ship.id} onClick={() => writeSelectedShip(ship.id)}
          className={'rounded-lg px-2 py-1 text-[10px] font-bold ' + (selected === ship.id ? 'bg-rose-500 text-white' : 'bg-white/10 text-white')}>
          {ship.name}
        </button>
      ))}
    </div>
  );
}
