'use client';

import { useSyncExternalStore } from 'react';
import { LOADOUT_ITEMS, LOADOUT_STATIONS, allowedItems, parseLoadout, readLoadoutRaw, subscribeLoadout, writeLoadout, type LoadoutItemId } from '@/lib/ship-loadout';
import { findFighter, type FighterId } from '@/lib/fighters';
import { aircraftNote } from '@/lib/fighter-combat';
import { DEFAULT_SHIP_ID, SHIPS, readSelectedShip, subscribeSelectedShip, writeSelectedShip } from '@/lib/ship-selection';

function LoadoutPicker({ ship }: { ship: string }) {
  const raw = useSyncExternalStore(subscribeLoadout, () => readLoadoutRaw(ship), () => '');
  const loadout = parseLoadout(raw ? JSON.parse(raw) : {}, ship);
  return (
    <div role="group" aria-label="装備" className="pointer-events-auto mt-1.5 flex flex-wrap items-center gap-1.5">
      <span className="text-[9px] font-black tracking-[.2em] text-cyan-300">装備</span>
      {LOADOUT_STATIONS.map((station) => (
        <label key={station.id} className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-white">
          {station.name}
          <select value={loadout[station.id]} aria-label={station.name + 'の装備'}
            onChange={(event) => writeLoadout(ship, { ...loadout, [station.id]: event.target.value as LoadoutItemId })}
            className="rounded bg-slate-900 px-1 text-[10px] text-white">
            {allowedItems(ship, station.id).map((id) => <option key={id} value={id}>{LOADOUT_ITEMS.find((item) => item.id === id)?.name}</option>)}
          </select>
        </label>
      ))}
      <span className="text-[9px] text-slate-300">{aircraftNote(ship as FighterId)}</span>
    </div>
  );
}

export default function ShipSelector() {
  const selected = useSyncExternalStore(subscribeSelectedShip, readSelectedShip, () => DEFAULT_SHIP_ID);
  return (
    <div>
      <div role="group" aria-label="使う宇宙船" className="pointer-events-auto mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[9px] font-black tracking-[.2em] text-rose-300">SHIP</span>
        {SHIPS.map((ship) => (
          <button key={ship.id} type="button" aria-pressed={selected === ship.id} onClick={() => writeSelectedShip(ship.id)}
            className={'rounded-lg px-2 py-1 text-[10px] font-bold ' + (selected === ship.id ? 'bg-rose-500 text-white' : 'bg-white/10 text-white')}>
            {ship.name}
          </button>
        ))}
      </div>
      {findFighter(selected) && <LoadoutPicker ship={selected} />}
    </div>
  );
}
