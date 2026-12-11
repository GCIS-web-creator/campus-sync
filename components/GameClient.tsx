'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import PlanetCivilization from '@/components/PlanetCivilization';

/** /game — the full game version. The school-facing planet tab only shows the overview. */
export default function GameClient() {
  const [state, setState] = useState<'checking' | 'in' | 'out'>('checking');

  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setState(data.session?.access_token ? 'in' : 'out');
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setState(session?.access_token ? 'in' : 'out');
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  return (
    <main className="min-h-screen bg-slate-950 px-3 py-4 text-white sm:px-6 sm:py-6">
      {state === 'in' && (
        <>
          <div className="mb-3 flex justify-end">
            <Link href="/game/parts" className="rounded-xl border border-cyan-300/40 bg-cyan-950 px-3 py-1.5 text-xs font-black text-cyan-100">装備テスト場</Link>
          </div>
          <PlanetCivilization isDarkMode variant="game" />
        </>
      )}
      {state === 'checking' && <p className="py-24 text-center text-xs text-slate-400">読み込み中…</p>}
      {state === 'out' && (
        <div className="mx-auto mt-24 max-w-sm rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
          <h1 className="text-base font-black">ゲームはログイン後に遊べます</h1>
          <p className="mt-2 text-xs text-slate-400">CampusSyncにログインしてから、もう一度このページを開いてください。</p>
          <Link href="/" className="mt-4 inline-block rounded-xl bg-cyan-500 px-4 py-2 text-xs font-black text-slate-950">CampusSyncを開く</Link>
        </div>
      )}
    </main>
  );
}
