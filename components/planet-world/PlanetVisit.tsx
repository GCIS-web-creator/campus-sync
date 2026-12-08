'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Rocket } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Planet3DPanel from '@/components/Planet3DPanel';
import WarpSequence from '@/components/planet-world/WarpSequence';
import { getGroundStage } from '@/lib/planet-ground-stage';
import { getPlanetSystemSpec } from '@/lib/planet-system-catalog';
import { PLANET_NAME_MAX_LENGTH, VISIT_PRICE_MP, type VisitDestination } from '@/lib/planet-visit';

type Props = {
  isDarkMode: boolean;
  myPlanetAssetId: string;
  myPlanetStage: number;
  mpBalance: number;
  onBalance: (balance: number) => void;
  onRenamed: (planetName: string, isPublic: boolean) => void;
};
type Settings = { planetName: string; isPublic: boolean; displayName: string };
/** warp: the film. reveal: waiting for the planet, then it rushes in. view: free to look around. */
type Journey = { destination: VisitDestination; phase: 'warp' | 'arriving' | 'revealed' | 'view' | 'return' };

async function visitApi<T>(path: string, init: RequestInit = {}) {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session?.access_token) throw new Error('ログイン状態を確認できません。再ログインしてください。');
  const response = await fetch('/api/planet-visits' + path, {
    ...init,
    cache: 'no-store',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
  });
  const payload = await response.json().catch(() => null) as (T & { success: boolean; message?: string }) | null;
  if (!response.ok || !payload?.success) throw new Error(payload?.message || '通信に失敗しました。');
  return payload;
}

/** Nothing can be clicked, scrolled or typed while this is mounted. */
function useControlLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const block = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
    const events = ['keydown', 'keyup', 'keypress', 'wheel', 'touchmove'] as const;
    events.forEach((name) => window.addEventListener(name, block, { capture: true, passive: false }));
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    (document.activeElement as HTMLElement | null)?.blur();
    // Everything behind the overlay leaves the focus order too.
    const others = Array.from(document.body.children).filter((element): element is HTMLElement => element instanceof HTMLElement && !element.dataset.warpLayer && !element.inert);
    others.forEach((element) => { element.inert = true; });
    return () => {
      events.forEach((name) => window.removeEventListener(name, block, { capture: true }));
      document.body.style.overflow = overflow;
      others.forEach((element) => { element.inert = false; });
    };
  }, [locked]);
}

export default function PlanetVisit({ isDarkMode, myPlanetAssetId, myPlanetStage, mpBalance, onBalance, onRenamed }: Props) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [eligible, setEligible] = useState(false);
  const [destinations, setDestinations] = useState<VisitDestination[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [journey, setJourney] = useState<Journey | null>(null);
  // Reused when a request is retried, so one warp is never charged twice.
  const visitIds = useRef(new Map<string, string>());
  const searchRef = useRef('');

  const load = useCallback(async (search: string) => {
    searchRef.current = search;
    setError('');
    try {
      const payload = await visitApi<{ eligible: boolean; me: Settings; destinations: VisitDestination[]; total: number }>(search ? '?q=' + encodeURIComponent(search) : '');
      if (searchRef.current !== search) return;
      setEligible(payload.eligible);
      setSettings(payload.me);
      setNameDraft((draft) => draft || payload.me.planetName);
      setDestinations(payload.destinations);
      setTotal(payload.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '訪問先を読み込めませんでした。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(query.trim()); }, query ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  const save = async (changes: { planet_name?: string; is_public?: boolean }) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = await visitApi<{ planetName: string; isPublic: boolean }>('', { method: 'PATCH', body: JSON.stringify(changes) });
      setSettings((current) => current && { ...current, planetName: payload.planetName, isPublic: payload.isPublic });
      if (changes.planet_name !== undefined) setNameDraft(payload.planetName);
      setMessage('保存しました。');
      onRenamed(payload.planetName, payload.isPublic);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '設定を保存できませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const depart = async (destination: VisitDestination) => {
    if (busy || journey && journey.phase !== 'view') return;
    setBusy(true);
    setError('');
    setMessage('');
    const visitId = visitIds.current.get(destination.planetId) ?? crypto.randomUUID();
    visitIds.current.set(destination.planetId, visitId);
    try {
      const payload = await visitApi<{ destination: VisitDestination; balance: number }>('', { method: 'POST', body: JSON.stringify({ planet_id: destination.planetId, visit_id: visitId }) });
      visitIds.current.delete(destination.planetId);
      onBalance(payload.balance);
      setJourney({ destination: payload.destination, phase: 'warp' });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ワープを開始できませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const locked = Boolean(journey && journey.phase !== 'view');
  useControlLock(locked);

  const arrive = useCallback(() => setJourney((current) => current && { ...current, phase: 'arriving' }), []);
  const reveal = useCallback(() => setJourney((current) => current && current.phase === 'arriving' ? { ...current, phase: 'revealed' } : current), []);
  const settle = useCallback(() => setJourney((current) => current && { ...current, phase: 'view' }), []);

  // If the destination view cannot draw at all, still hand the controls back.
  const phase = journey?.phase;
  useEffect(() => {
    if (phase !== 'arriving' && phase !== 'revealed') return;
    const timer = window.setTimeout(phase === 'arriving' ? reveal : settle, 6000);
    return () => window.clearTimeout(timer);
  }, [phase, reveal, settle]);

  const panel = isDarkMode ? 'border-slate-700 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-900';
  const subText = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const field = isDarkMode ? 'border-slate-700 bg-slate-800 text-white' : 'border-slate-200 bg-white text-slate-900';
  const viewingDestination = journey && journey.phase !== 'warp' ? journey.destination : null;
  const showDestination = Boolean(viewingDestination);
  const panelArrival = journey && (journey.phase === 'arriving' || journey.phase === 'revealed')
    ? { onReveal: reveal, onDone: settle }
    : undefined;

  const overlay = locked && journey ? createPortal(
    <div data-warp-layer="true" data-warp-phase={journey.phase} className="fixed inset-0 z-[2147483000] touch-none select-none">
      {journey.phase === 'return'
        ? <WarpSequence originAssetId={journey.destination.planetAssetId} destination={{ planetId: 'home', planetName: settings?.planetName ?? '自分の惑星', ownerName: 'あなた', stage: myPlanetStage, planetAssetId: myPlanetAssetId }} onComplete={() => { setJourney(null); void load(query.trim()); }} />
        : journey.phase === 'warp'
        ? <WarpSequence originAssetId={myPlanetAssetId} destination={journey.destination} onComplete={arrive} />
        : <>
            <div className="absolute inset-0 bg-[#f4f7ff] transition-opacity duration-1000 ease-out" style={{ opacity: journey.phase === 'arriving' ? 1 : 0 }} />
            {journey.phase === 'revealed' && ['[animation-delay:350ms] border-cyan-100/80', '[animation-delay:620ms] border-violet-200/60'].map((tone) => (
              <span key={tone} aria-hidden="true" className={'absolute left-1/2 top-1/2 h-48 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 opacity-0 motion-safe:animate-[ping_1.2s_cubic-bezier(0,0,0.2,1)_1_forwards] ' + tone} />
            ))}
            {journey.phase === 'revealed' && <div className="absolute inset-x-0 bottom-[7%] px-4 text-center text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.9)]">
              <p className="text-[10px] font-black tracking-[.35em] text-cyan-200">ARRIVAL</p>
              <p className="mt-2 text-3xl font-black sm:text-5xl">{journey.destination.planetName}</p>
              <p className="mt-2 text-xs font-bold">{journey.destination.isSampleBot ? `${journey.destination.ownerName}（サンプルBOT）の惑星` : `${journey.destination.ownerName}さんの惑星`}</p>
            </div>}
          </>}
    </div>,
    document.body,
  ) : null;

  return (
    <div className="space-y-4">
      {overlay}

      <section data-testid="planet-visit-shared-view" className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${panel}`}>
        <div className="min-w-0">
          <p className={`text-[9px] font-black tracking-[.2em] ${showDestination ? 'text-cyan-600' : 'text-emerald-600'}`}>{showDestination ? 'VISITING' : 'DEPARTURE POINT'}</p>
          <h2 className="mt-1 text-base font-black">{viewingDestination?.planetName ?? settings?.planetName ?? '自分の惑星'}</h2>
          <p className={`mt-1 text-[10px] ${subText}`}>
            {viewingDestination
              ? `${viewingDestination.isSampleBot ? viewingDestination.ownerName + '（サンプルBOT）の惑星' : viewingDestination.ownerName + 'さんの惑星'} · ${getGroundStage(viewingDestination.stage).name} · ${getPlanetSystemSpec(viewingDestination.planetAssetId).name}型`
              : 'この惑星から出発します。下の訪問先一覧から目的地を選べます。'}
          </p>
        </div>
        {showDestination
          ? <button type="button" onClick={() => setJourney((current) => current && { ...current, phase: 'return' })} className="rounded-xl bg-cyan-700 px-4 py-2 text-xs font-black text-white">自分の惑星へ帰る</button>
          : <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-black text-emerald-600">出発地点</span>}
      </section>

      <div data-testid="planet-visit-planet-panel">
        <Planet3DPanel
          gameMode
          stage={viewingDestination?.stage ?? myPlanetStage}
          planetAssetId={viewingDestination?.planetAssetId ?? myPlanetAssetId}
          mpBalance={mpBalance}
          visiting
          visitKey={viewingDestination?.planetId ?? ''}
          arrival={panelArrival}
        />
      </div>

      {!showDestination && <>
        {error && <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}<button type="button" onClick={() => void load(query.trim())} className="ml-3 font-black underline">再読み込み</button></p>}
        {settings && <section className={`rounded-2xl border p-4 ${panel}`}>
          <h2 className="text-sm font-black">自分の惑星の公開設定</h2>
          <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); void save({ planet_name: nameDraft }); }}>
            <label className="text-[10px] font-black" htmlFor="planet-visit-name">惑星名</label>
            <input id="planet-visit-name" value={nameDraft} maxLength={PLANET_NAME_MAX_LENGTH} onChange={(event) => setNameDraft(event.target.value)} className={`min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs ${field}`} />
            <button type="submit" disabled={busy || !nameDraft.trim() || nameDraft.trim() === settings.planetName} className="rounded-xl bg-cyan-700 px-3 py-2 text-xs font-black text-white disabled:opacity-40">名前を保存</button>
          </form>
          <label className="mt-3 flex items-center gap-2 text-xs font-bold">
            <input type="checkbox" checked={settings.isPublic} disabled={busy} onChange={(event) => void save({ is_public: event.target.checked })} />
            他のユーザーの訪問を受け付ける（公開）
          </label>
          <p className={`mt-2 text-[10px] leading-5 ${subText}`}>公開中は、惑星名・チャット表示名（{settings.displayName || '未設定'}）・文明段階が他の生徒に表示されます。本名は表示されません。</p>
          {message && <p role="status" className="mt-2 text-[10px] font-bold text-emerald-600">{message}</p>}
        </section>}

        <section className={`rounded-2xl border p-4 ${panel}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black">他の惑星を訪問する</h2>
            <span className={`text-[10px] font-bold ${subText}`}>1回 {VISIT_PRICE_MP} MP · 所持 {mpBalance.toLocaleString('ja-JP')} MP</span>
          </div>
          {loading ? <p className={`mt-3 text-xs ${subText}`}>訪問先を探しています…</p>
            : !eligible ? <p className={`mt-3 rounded-xl border border-dashed p-5 text-center text-xs ${subText}`}>ワープは<strong>高度文明（Stage 4）以上</strong>で使えるようになります。</p>
            : <>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="惑星名・表示名で検索" aria-label="訪問先を検索" className={`mt-3 w-full rounded-xl border px-3 py-2 text-xs ${field}`} />
              {destinations.length ? <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {destinations.map((item) => <li key={item.planetId} className={`flex flex-col gap-3 rounded-xl border p-3 ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-black">{item.planetName}</p>
                      {item.isSampleBot && <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[9px] font-black text-violet-500">サンプルBOT</span>}
                    </div>
                    <p className={`mt-1 truncate text-[10px] ${subText}`}>{item.isSampleBot ? `${item.ownerName} · サンプルBOT` : item.ownerName} · {getGroundStage(item.stage).name} · {getPlanetSystemSpec(item.planetAssetId).name}型</p>
                  </div>
                  <button type="button" disabled={busy || mpBalance < VISIT_PRICE_MP} onClick={() => void depart(item)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40"><Rocket size={14} />{VISIT_PRICE_MP}MPでワープ</button>
                </li>)}
              </ul> : <p className={`mt-3 text-xs ${subText}`}>訪問できる惑星が見つかりません。</p>}
              {total > destinations.length && <p className={`mt-2 text-[10px] ${subText}`}>{total}件中{destinations.length}件を表示中です。検索で絞り込めます。</p>}
              {mpBalance < VISIT_PRICE_MP && <p className="mt-2 text-[10px] font-bold text-amber-600">MPが足りません。</p>}
            </>}
        </section>
      </>}
    </div>
  );
}
