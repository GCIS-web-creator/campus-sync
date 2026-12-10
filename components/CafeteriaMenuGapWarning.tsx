'use client';

import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

const NAMES = ['soka_lunch', 'healthy_lunch', 'snack_lunch', 'curry', 'noodles'] as const;
const DAYS_AHEAD = 14;

const isoDate = (date: Date) => date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');

/** Weekdays from today that students would see with no menu. */
export default function CafeteriaMenuGapWarning({ refreshKey, onOpen }: { refreshKey: unknown; onOpen: (month: string) => void }) {
  const [missing, setMissing] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    const days = Array.from({ length: DAYS_AHEAD }, (_, offset) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return date;
    }).filter((date) => date.getDay() !== 0 && date.getDay() !== 6).map(isoDate);
    void supabase.from('cafeteria_daily_menus').select('*').gte('service_date', days[0]).lte('service_date', days[days.length - 1])
      .then(({ data, error }) => {
        if (cancelled || error) return;
        const filled = new Set((data ?? []).filter((row) => row.is_closed || NAMES.some((name) => String(row[name] ?? '').trim()))
          .map((row) => String(row.service_date)));
        setMissing(days.filter((day) => !filled.has(day)));
      });
    return () => { cancelled = true; };
  }, [refreshKey]);

  if (!missing.length) return null;
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs leading-relaxed text-amber-200">
      <AlertCircle size={16} className="shrink-0" />
      <p className="min-w-0 flex-1">
        献立が未登録の平日があります（今日から2週間）：<span className="font-black">{missing.map((day) => Number(day.slice(5, 7)) + '/' + Number(day.slice(8))).join('、')}</span>
        <span className="block text-[10px] text-amber-200/70">祝日などの休みは、月間献立表で「休業」にすると表示されなくなります。</span>
      </p>
      <button type="button" onClick={() => onOpen(missing[0].slice(0, 7))} className="rounded-lg bg-amber-500 px-3 py-2 text-[11px] font-black text-slate-950">登録する</button>
    </div>
  );
}
