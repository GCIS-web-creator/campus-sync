'use client';

import { useEffect, useState } from 'react';
import { OKINAWA_ST_MODE, ST_CHECKLIST, ST_DAYS } from '@/lib/st-mode/okinawa-st';

const tourDates = ['2026-12-04','2026-12-05','2026-12-06','2026-12-07'];

function activeTourMode() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  const key = `${p.year}-${p.month}-${p.day}`;
  return tourDates.includes(key) ? key : null;
}

export default function OkinawaStudyTourPage() {
  const [dayKey, setDayKey] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<Record<string,boolean>>({});
  useEffect(() => { setDayKey(activeTourMode()); }, []);
  const day = ST_DAYS.find(x=>x.date===dayKey) ?? ST_DAYS[0];

  return <main className="min-h-screen bg-gradient-to-b from-sky-950 via-slate-950 to-slate-900 text-white">
    <header className="relative overflow-hidden px-5 pb-8 pt-10">
      <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle_at_20%_0%,#67e8f9,transparent_45%),radial-gradient(circle_at_90%_30%,#38bdf8,transparent_40%)]" />
      <div className="relative mx-auto max-w-4xl">
        <p className="text-xs font-bold tracking-[.25em] text-cyan-300">CAMPUSSYNC · SPECIAL MODE</p>
        <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-6xl">OKINAWA ST</h1>
        <p className="mt-2 text-lg font-semibold">STUDY TOUR 2026</p>
        <p className="mt-1 text-sm text-slate-300">DEC 04 — 07 · 58TH GENERATION</p>
      </div>
    </header>
    <div className="mx-auto max-w-4xl space-y-5 px-4 pb-10">
      <section className="rounded-3xl border border-white/10 bg-white/5 p-4 shadow-xl">
        <h2 className="text-xl font-bold">今日の行程</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ST_DAYS.map(x=><button key={x.date} onClick={()=>setDayKey(x.date)} className={`rounded-2xl p-3 text-left ${dayKey===x.date?'bg-cyan-300 text-slate-950':'bg-white/10 hover:bg-white/15'}`}>
            <span className="block text-xs font-bold">DAY {x.day}</span><span className="block text-sm font-semibold">{x.date.slice(5).replace('-','/')}</span>
          </button>)}
        </div>
        <h3 className="mt-4 text-xl font-bold">{day.title}</h3>
        <ul className="mt-3 space-y-3">
          {day.items.map((item,i)=><li key={i} className="flex gap-3 rounded-xl bg-white/5 p-3">
            <span className="w-20 shrink-0 text-sm font-bold text-cyan-300">{item.time??'—'}</span>
            <div><p className="font-semibold">{item.title}</p>{item.details&&<p className="mt-1 text-sm text-slate-300">{item.details}</p>}</div>
          </li>)}
        </ul>
        <p className="mt-3 text-xs text-amber-200">詳細な時刻・号車別の動きは学校の旅行のしおりを優先してください。</p>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/5 p-4">
        <h2 className="text-xl font-bold">FLIGHT & AIR SAFETY</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-white/5 p-4"><p className="text-xs text-cyan-300">OUTBOUND · DEC 04</p><p className="mt-1 text-2xl font-black">JAL909</p><p className="text-sm text-slate-300">羽田 → 那覇</p></div>
          <div className="rounded-2xl bg-white/5 p-4"><p className="text-xs text-cyan-300">INBOUND · DEC 07</p><p className="mt-1 text-2xl font-black">JAL914</p><p className="text-sm text-slate-300">那覇 → 羽田</p></div>
        </div>
        <ul className="mt-4 space-y-2">{ST_CHECKLIST.airSafety.map((x,i)=><li key={i} className="flex gap-2 text-sm"><span className="text-amber-300">•</span><span>{x}</span></li>)}</ul>
        <p className="mt-3 text-xs text-slate-300">規則は変更されることがあります。搭乗前にJALの最新規定と学校のしおりを確認してください。</p>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/5 p-4">
        <h2 className="text-xl font-bold">CHECKLIST</h2>
        <div className="mt-3 space-y-2">{ST_CHECKLIST.outbound.map((x,i)=><label key={i} className="flex cursor-pointer items-start gap-3 rounded-xl bg-white/5 p-3">
          <input type="checkbox" checked={!!checklist[x]} onChange={e=>setChecklist(s=>({...s,[x]:e.target.checked}))} className="mt-1 accent-cyan-400"/><span className={checklist[x]?'line-through text-slate-400':'text-slate-100'}>{x}</span>
        </label>)}</div>
      </section>

      <section className="rounded-3xl border border-white/10 bg-white/5 p-4">
        <h2 className="text-xl font-bold">共通案内</h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">タクシー班別研修・国際通り自主研修の個別ルートや個人情報は掲載せず、全員に共通する集合・安全・注意事項のみを掲載します。班別行程は各自の資料で確認してください。</p>
        <p className="mt-3 text-sm text-slate-300">緊急時は学校のしおりに記載された連絡方法を優先してください。</p>
      </section>
      <footer className="pb-3 text-center text-xs text-slate-400">CAMPUSSYNC・SOKA HIGH SCHOOL · ST MODE</footer>
    </div>
  </main>;
}
