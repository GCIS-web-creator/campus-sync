'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { makeCombatView } from '@/components/planet-world/combat-view';
import { makeFighterVessel } from '@/components/planet-world/fighter-vessels';
import {
  aircraftNote, cycleLock, cycleWeapon, distance, dropFlares, isLocked, lockCandidates, lockRangeOf, predictImpact, shoot, stepCombat, weaponOf, WEAPON_IDS,
  type Blast, type Combat, type Vec3,
} from '@/lib/fighter-combat';
import { FIELDS, WEAPON_FIELDS, WEAPON_KINDS, cloneParams, changedParams, exportParams, parseParams, DEFAULT_PARAMS, type Params, type Section, type WeaponId } from '@/lib/fighter-params';
import { FIGHTERS, findFighter, type FighterId } from '@/lib/fighters';
import { DEFAULT_SETUP, SCENARIOS, buildRange, driveRange, flatWorld, ownshipOf, populate, startPilot, trackShots, type Pilot, type Scenario, type Setup, type ShotLog } from '@/lib/parts-range';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { LOADOUT_ITEMS, LOADOUT_STATIONS, allowedItems, defaultLoadout, type Loadout } from '@/lib/ship-loadout';

const STORAGE_KEY = 'campus-sync:parts-params';
const PATH_POINTS = 1500;
const CAMERAS = { chase: '追尾', missile: 'ミサイル', side: '真横', top: '真上' } as const;
type CameraMode = keyof typeof CAMERAS;
const TABS = { weapon: '武器', aircraft: '機体', systems: '共通', drone: '無人機' } as const;
type Tab = keyof typeof TABS;

type Readout = { lock: string; speed: string; ammo: string; flares: number; hp: number; log: string[] };

const BUTTON = 'select-none rounded-lg border border-white/15 bg-slate-800 px-3 py-1.5 text-xs font-bold active:bg-cyan-700';

/** Held while pressed, like the key it stands for. */
function HoldButton({ label, keyName, keysRef, className, testId }: { label: string; keyName: string; keysRef: RefObject<Set<string>>; className: string; testId?: string }) {
  const press = () => { keysRef.current.add(keyName); };
  const release = () => { keysRef.current.delete(keyName); };
  return <button type="button" data-testid={testId} className={className} onPointerDown={press} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}>{label}</button>;
}

export default function PartsLab() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fighter, setFighter] = useState<FighterId>('zephyros');
  const [loadout, setLoadout] = useState<Loadout>(() => defaultLoadout('zephyros'));
  const [weapon, setWeapon] = useState<WeaponId>('aam');
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [params, setParams] = useState<Params>(() => cloneParams());
  const [tab, setTab] = useState<Tab>('weapon');
  const [camera, setCamera] = useState<CameraMode>('chase');
  const [slow, setSlow] = useState(false);
  const [paused, setPaused] = useState(false);
  const [auto, setAuto] = useState(false);
  const [readout, setReadout] = useState<Readout>({ lock: '', speed: '', ammo: '', flares: 0, hp: 100, log: [] });
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  // The animation loop reads the latest choices from here without being rebuilt.
  const live = useRef({ params, camera, slow, paused, auto, weapon });
  useEffect(() => { live.current = { params, camera, slow, paused, auto, weapon }; });
  const keys = useRef(new Set<string>());

  // Edits are kept in this browser; read after mounting so the server render matches.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) setParams(parseParams(JSON.parse(raw))); } catch { /* start from defaults */ }
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ params })); } catch { /* export still works */ }
  }, [params, loaded]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true }); } catch { return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);
    const resources: Array<{ dispose: () => void }> = [];
    const keep = <T extends { dispose: () => void }>(item: T) => { resources.push(item); return item; };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b1626');
    scene.add(new THREE.HemisphereLight(0xdceaff, 0x30384a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 6, 2);
    scene.add(sun);
    // The renderer draws around the camera, so the ground is moved instead of the camera.
    const ground = new THREE.Group();
    const grid = (size: number, divisions: number, color: string) => {
      const helper = new THREE.GridHelper(size, divisions, color, color);
      keep(helper.geometry);
      keep(helper.material as THREE.Material);
      ground.add(helper);
    };
    grid(120, 120, '#2b4a6b');
    grid(12, 120, '#1d3450');
    scene.add(ground);
    const lens = new THREE.PerspectiveCamera(55, 1, 0.002, 500);
    const resize = () => {
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      lens.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
      lens.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();

    const model = makeFighterVessel(renderer, resources, fighter, loadout);
    const craft = new THREE.Group();
    craft.add(model);
    craft.scale.setScalar(findFighter(fighter)!.length / 1000 / VOYAGE_SCALE.spacecraftLength);
    scene.add(craft);

    const { combat, pilot }: { combat: Combat; pilot: Pilot } = buildRange(setup, fighter, loadout, live.current.params);
    combat.selected = combat.capacity[live.current.weapon] ? live.current.weapon : combat.selected;
    const view = makeCombatView(scene, resources);
    const world = flatWorld();
    const shotLog = new Map<number, ShotLog>();
    const reports: string[] = [];
    const paths = new Map<number, { line: THREE.Line; points: THREE.Vector3[] }>();
    const missilePath = keep(new THREE.LineBasicMaterial({ color: '#ffd45a' }));
    const enemyPath = keep(new THREE.LineBasicMaterial({ color: '#ff5a4a' }));
    const targetPath = keep(new THREE.LineBasicMaterial({ color: '#5ad1ff' }));
    const ownPath = keep(new THREE.LineBasicMaterial({ color: '#ffffff' }));
    const dot = new THREE.Sprite(keep(new THREE.SpriteMaterial({ color: '#ffffff', sizeAttenuation: false, depthTest: false })));
    dot.scale.setScalar(0.012);
    scene.add(dot);
    let cleared = 0;
    const clearPaths = () => {
      paths.forEach(({ line }) => { scene.remove(line); line.geometry.dispose(); });
      paths.clear();
    };
    const orbit = { yaw: 0, pitch: 0, zoom: 1 };
    const held = new Set<string>();
    const timer = { threat: 1 };
    let followed: Vec3 | null = null;
    let impact: Vec3 | null = null;
    let reload = 0;
    let frame = 0;
    let previous = performance.now();
    let shown = 0;

    const trace = (id: number, pos: Vec3, material: THREE.LineBasicMaterial) => {
      let path = paths.get(id);
      if (!path) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(PATH_POINTS * 3), 3));
        const line = new THREE.Line(geometry, material);
        line.frustumCulled = false;
        scene.add(line);
        path = { line, points: [] };
        paths.set(id, path);
      }
      const last = path.points[path.points.length - 1];
      if (!last || last.distanceTo(new THREE.Vector3(pos.x, pos.y, pos.z)) > 0.03) path.points.push(new THREE.Vector3(pos.x, pos.y, pos.z));
      if (path.points.length > PATH_POINTS) path.points.shift();
    };

    const tick = (now: number) => {
      frame = window.requestAnimationFrame(tick);
      const real = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      const state = live.current;
      const input = keys.current;
      let exploded: Blast[] = [];
      const pressed = (key: string) => {
        const down = input.has(key);
        const first = down && !held.has(key);
        if (down) held.add(key); else held.delete(key);
        return first;
      };
      combat.params = state.params;
      if (combat.capacity[state.weapon] && combat.selected !== state.weapon) { combat.selected = state.weapon; combat.locked = null; combat.lockProgress = 0; }
      const dt = state.paused ? 0 : real * (state.slow ? 0.25 : 1);
      if (pressed('x')) { cycleWeapon(combat); if (combat.selected) setWeapon(combat.selected); state.weapon = combat.selected ?? state.weapon; }
      if (dt > 0) {
        pilot.yaw += ((input.has('arrowleft') ? 1 : 0) - (input.has('arrowright') ? 1 : 0)) * 0.7 * dt;
        pilot.pitch = Math.max(-1.2, Math.min(1.2, pilot.pitch + ((input.has('arrowup') ? 1 : 0) - (input.has('arrowdown') ? 1 : 0)) * 0.5 * dt));
        driveRange(setup, combat, pilot, dt, timer);
        trace(0, pilot.pos, ownPath);
        const own = ownshipOf(pilot);
        if (pressed('t')) cycleLock(combat, own, world.height);
        if (pressed('c')) dropFlares(combat, own, Math.random);
        // Automatic fire: one shot as soon as the seeker is ready and nothing of ours is still flying.
        reload -= dt;
        const guided = combat.selected ? WEAPON_KINDS[combat.selected].seeks : null;
        const ready = guided ? isLocked(combat) : true;
        const autoFire = state.auto && ready && reload <= 0 && !combat.shots.some((s) => !s.hostile && s.weapon !== 'gun');
        const manual = pressed('j');
        if (autoFire) reload = 1.5;
        shoot(combat, own, { gun: input.has('m'), fire: input.has('j') || autoFire }, manual || autoFire, Math.random);
        const hp = combat.hp;
        exploded = stepCombat(combat, ownshipOf(pilot), dt, world);
        if (combat.hp < hp) reports.unshift(`被弾 -${Math.round(hp - combat.hp)}%`);
        // With automatic fire, set the situation up again once everything has been shot down.
        cleared = state.auto && !combat.targets.length && !combat.shots.length && setup.scenario !== 'threat' ? cleared + dt : 0;
        if (cleared > 2.5) {
          cleared = 0;
          Object.assign(pilot, startPilot(setup));
          clearPaths();
          populate(combat, setup);
        }
        for (const report of trackShots(combat, shotLog)) reports.unshift(report);
        reports.length = Math.min(reports.length, 5);
        for (const shot of combat.shots) if (shot.weapon !== 'gun') trace(shot.id, shot.pos, shot.hostile ? enemyPath : missilePath);
        for (const target of combat.targets) trace(-1000 - target.id, target.pos, targetPath);
        if (combat.result === 'down') { combat.result = null; combat.hp = 100; reports.unshift('撃墜されました（機体を修理）'); }
      }

      const own = ownshipOf(pilot);
      const ship = new THREE.Vector3(pilot.pos.x, pilot.pos.y, pilot.pos.z);
      const forward = new THREE.Vector3(own.forward.x, own.forward.y, own.forward.z);
      const missile = [...combat.shots].reverse().find((s) => s.weapon !== 'gun' && !s.hostile) ?? combat.shots.find((s) => s.weapon === 'enemy');
      if (missile) followed = missile.pos;
      const focus = state.camera === 'missile' && followed ? new THREE.Vector3(followed.x, followed.y, followed.z) : ship.clone();
      const offset = new THREE.Vector3();
      // The wide views stay put over the range, so flight paths can be read.
      const wide = state.camera === 'side' || state.camera === 'top';
      const middle = new THREE.Vector3(0, 6371 + setup.altitude, -setup.range * 0.6);
      if (state.camera === 'side') offset.set(setup.range * 1.5, 0.3, 0);
      else if (state.camera === 'top') offset.set(0.01, setup.range * 1.8, 0);
      else offset.copy(forward).multiplyScalar(state.camera === 'missile' ? -0.12 : -0.09).add(new THREE.Vector3(0, state.camera === 'missile' ? 0.035 : 0.025, 0));
      offset.multiplyScalar(orbit.zoom).applyAxisAngle(new THREE.Vector3(0, 1, 0), orbit.yaw);
      const side = new THREE.Vector3().crossVectors(offset, new THREE.Vector3(0, 1, 0)).normalize();
      if (side.lengthSq() > 0) offset.applyAxisAngle(side, orbit.pitch);
      const eye = (wide ? middle : focus).clone().add(offset);
      lens.position.set(0, 0, 0);
      const look = wide ? middle.clone() : state.camera === 'missile' && followed ? focus.clone() : ship.clone().addScaledVector(forward, 0.15);
      lens.lookAt(look.sub(eye));
      ground.position.set(Math.round(eye.x) - eye.x, 6371 - eye.y, Math.round(eye.z) - eye.z);
      craft.position.copy(ship).sub(eye);
      dot.visible = wide;
      dot.position.copy(craft.position);
      craft.rotation.set(pilot.pitch, pilot.yaw, 0, 'YXZ');
      impact = combat.selected && WEAPON_KINDS[combat.selected].falls ? predictImpact(own, combat.selected, world.height, state.params) : null;
      view.update(dt, combat, exploded, { eye, ship, forward, infrared: false, impact, tanker: null, chute: false });
      paths.forEach(({ line, points }) => {
        const positions = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        points.forEach((p, index) => positions.setXYZ(index, p.x - eye.x, p.y - eye.y, p.z - eye.z));
        positions.needsUpdate = true;
        line.geometry.setDrawRange(0, points.length);
      });
      renderer.render(scene, lens);

      if (now - shown > 150) {
        shown = now;
        const selected = combat.selected;
        const target = combat.targets.find((t) => t.id === combat.locked);
        let lock = '';
        if (selected && WEAPON_KINDS[selected].seeks) {
          lock = !target ? (lockCandidates(combat, own, world.height).length ? '捕捉中' : '目標なし')
            : (isLocked(combat) ? 'LOCK ON' : `ロック中 ${Math.round(combat.lockProgress * 100)}%`) + ` ${distance(target.pos, own.pos).toFixed(1)}km` + (distance(target.pos, own.pos) > lockRangeOf(combat, selected) ? ' 射程外' : '');
        }
        const speed = missile ? `${weaponOf(state.params, missile.weapon).name} ${Math.round(Math.hypot(missile.vel.x, missile.vel.y, missile.vel.z) * 3600).toLocaleString('ja-JP')}km/h · ${missile.age.toFixed(1)}s` : '';
        setReadout({ lock, speed, ammo: selected ? `${combat.ammo[selected] ?? 0}/${combat.capacity[selected]}` : '', flares: combat.flares, hp: Math.round(combat.hp), log: [...reports] });
        // The bench never runs dry; damage stays until it is rebuilt.
        reports.length = Math.min(reports.length, 5);
        if (!combat.shots.some((s) => !s.hostile)) combat.ammo = { ...combat.capacity };
        if (combat.flares <= 0) combat.flares = state.params.aircraft[fighter].flares;
      }
    };
    frame = window.requestAnimationFrame(tick);

    let drag: { x: number; y: number } | null = null;
    const canvas = renderer.domElement;
    canvas.style.touchAction = 'none';
    const down = (event: PointerEvent) => { drag = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      orbit.yaw -= (event.clientX - drag.x) * 0.008;
      orbit.pitch = Math.max(-1.2, Math.min(1.2, orbit.pitch + (event.clientY - drag.y) * 0.006));
      drag = { x: event.clientX, y: event.clientY };
    };
    const up = () => { drag = null; };
    const wheel = (event: WheelEvent) => { event.preventDefault(); orbit.zoom = Math.max(0.3, Math.min(8, orbit.zoom * Math.exp(event.deltaY * 0.001))); };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      view.dispose();
      clearPaths();
      model.traverse((object) => { if (object instanceof THREE.Mesh) object.geometry.dispose(); });
      resources.forEach((item) => item.dispose());
      renderer.dispose();
      canvas.remove();
    };
  }, [fighter, loadout, setup, version]);

  useEffect(() => {
    const set = keys.current;
    const typing = (event: KeyboardEvent) => event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
    const down = (event: KeyboardEvent) => { if (!typing(event)) { set.add(event.key.toLowerCase()); if (event.key.startsWith('Arrow')) event.preventDefault(); } };
    const up = (event: KeyboardEvent) => set.delete(event.key.toLowerCase());
    const clear = () => set.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); };
  }, []);

  const section: Section = tab === 'weapon' ? 'weapons' : tab;
  const group = (tab === 'weapon' ? weapon : tab === 'aircraft' ? fighter : null) as string | null;
  const pick = (source: Params) => (group ? (source[section] as unknown as Record<string, Record<string, number>>)[group] : source[section] as unknown as Record<string, number>);
  const names = tab === 'weapon' ? WEAPON_FIELDS[weapon] as string[] : Object.keys(pick(DEFAULT_PARAMS));
  const edit = (name: string, value: number) => {
    if (!Number.isFinite(value)) return;
    setParams((current) => {
      const next = cloneParams(current);
      const target = (group ? (next[section] as unknown as Record<string, Record<string, number>>)[group] : next[section] as unknown as Record<string, number>);
      target[name] = value;
      return next;
    });
  };
  const changes = Object.keys(changedParams(params)).length;
  const file = () => exportParams(params, new Date());
  const download = () => {
    const url = URL.createObjectURL(new Blob([file()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'campussync-fighter-params.json';
    link.click();
    URL.revokeObjectURL(url);
    setNotice('ファイルを書き出しました');
  };
  const copy = () => navigator.clipboard.writeText(file()).then(() => setNotice('コピーしました'), () => setNotice('コピーできませんでした。書き出しを使ってください'));
  const upload = async (input: HTMLInputElement) => {
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen) return;
    try { setParams(parseParams(JSON.parse(await chosen.text()))); setNotice('読み込みました'); setVersion((v) => v + 1); }
    catch { setNotice('このファイルは読み込めません'); }
  };

  const select = 'rounded bg-slate-800 px-2 py-1 text-xs text-white';
  const button = BUTTON;
  const slider = (label: string, key: 'range' | 'targetSpeed' | 'targetTurn' | 'ownSpeed' | 'altitude', min: number, max: number, step: number) => (
    <label className="flex items-center gap-1 text-[10px] text-slate-300">{label}
      <input type="range" min={min} max={max} step={step} value={setup[key]} onChange={(e) => setSetup({ ...setup, [key]: Number(e.target.value) })} className="w-20" />
      <span className="w-8 font-mono">{setup[key]}</span>
    </label>
  );

  return (
    <main className="flex h-dvh flex-col bg-slate-950 text-white lg:flex-row">
      <section className="relative h-[52dvh] shrink-0 lg:h-full lg:flex-1">
        <div ref={mountRef} data-testid="parts-view" className="absolute inset-0 overflow-hidden" />
        <div className="pointer-events-none absolute left-2 top-2 rounded-lg bg-slate-950/70 px-3 py-2 font-mono text-[11px] leading-5">
          <p className="font-black text-cyan-200">装備テスト場</p>
          <p data-testid="parts-lock" className="font-black text-amber-200">{readout.lock || '—'}</p>
          <p>残弾 {readout.ammo} · フレア {readout.flares} · 機体 {readout.hp}%</p>
          <p>{readout.speed}</p>
          {readout.log.map((line, index) => <p key={index} data-testid="parts-result" className={line.startsWith('撃破') ? 'text-emerald-300' : 'text-rose-300'}>{line}</p>)}
        </div>
        <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1">
          {(Object.keys(CAMERAS) as CameraMode[]).map((id) => <button key={id} type="button" onClick={() => setCamera(id)} className={button + (camera === id ? ' !bg-cyan-600' : '')}>{CAMERAS[id]}</button>)}
        </div>
        <div className="absolute inset-x-2 bottom-2 flex flex-wrap justify-center gap-1">
          <HoldButton label="J 発射" keyName="j" keysRef={keys} className={BUTTON} testId="parts-fire" />
          <HoldButton label="M 機関砲" keyName="m" keysRef={keys} className={BUTTON} />
          <HoldButton label="T ロック切替" keyName="t" keysRef={keys} className={BUTTON} />
          <HoldButton label="C フレア" keyName="c" keysRef={keys} className={BUTTON} />
          <button type="button" className={button} onClick={() => setVersion((v) => v + 1)}>最初から</button>
          <button type="button" className={button + (auto ? ' !bg-cyan-600' : '')} onClick={() => setAuto(!auto)}>自動発射</button>
          <button type="button" className={button + (slow ? ' !bg-cyan-600' : '')} onClick={() => setSlow(!slow)}>1/4速</button>
          <button type="button" className={button + (paused ? ' !bg-cyan-600' : '')} onClick={() => setPaused(!paused)}>一時停止</button>
        </div>
      </section>

      <aside className="min-h-0 flex-1 space-y-3 overflow-y-auto border-white/10 p-3 lg:w-[400px] lg:flex-none lg:border-l">
        <div className="flex flex-wrap gap-2">
          <select aria-label="機体" data-testid="parts-fighter" className={select} value={fighter} onChange={(e) => { const id = e.target.value as FighterId; setFighter(id); setLoadout(defaultLoadout(id)); }}>
            {FIGHTERS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="状況" data-testid="parts-scenario" className={select} value={setup.scenario} onChange={(e) => setSetup({ ...setup, scenario: e.target.value as Scenario })}>
            {Object.entries(SCENARIOS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
          <select aria-label="使う武器" data-testid="parts-weapon" className={select} value={weapon} onChange={(e) => { setWeapon(e.target.value as WeaponId); setTab('weapon'); }}>
            {[...WEAPON_IDS, 'enemy' as const].map((id) => <option key={id} value={id}>{WEAPON_KINDS[id].name}{id !== 'enemy' && id !== 'gun' && !loadoutHas(loadout, id) ? '（未装備）' : ''}</option>)}
          </select>
        </div>
        <p className="text-[10px] text-slate-400">{aircraftNote(fighter)}</p>
        <div className="grid grid-cols-2 gap-1">
          {LOADOUT_STATIONS.map((station) => (
            <label key={station.id} className="flex items-center justify-between gap-1 text-[10px] text-slate-300">{station.name}
              <select className={select} value={loadout[station.id]} onChange={(e) => setLoadout({ ...loadout, [station.id]: e.target.value } as Loadout)}>
                {allowedItems(fighter, station.id).map((id) => <option key={id} value={id}>{LOADOUT_ITEMS.find((i) => i.id === id)!.name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3">
          {slider('距離km', 'range', 0.5, 30, 0.5)}
          {slider('目標速度', 'targetSpeed', 0, 0.8, 0.02)}
          {slider('目標旋回°/s', 'targetTurn', 0, 90, 1)}
          {slider('自機速度', 'ownSpeed', 0, 1, 0.05)}
          {slider('高度km', 'altitude', 0.2, 8, 0.2)}
        </div>
        <p className="text-[10px] text-slate-500">矢印キーで自機の向きを変えられます。画面をドラッグで視点回転、ホイールで拡大縮小。</p>

        <div className="flex gap-1 border-t border-white/10 pt-2">
          {(Object.keys(TABS) as Tab[]).map((id) => <button key={id} type="button" onClick={() => setTab(id)} className={button + (tab === id ? ' !bg-cyan-600' : '')}>{TABS[id]}</button>)}
        </div>
        <p className="text-xs font-black">{tab === 'weapon' ? WEAPON_KINDS[weapon].name : tab === 'aircraft' ? findFighter(fighter)!.name : TABS[tab]}</p>
        {tab === 'weapon' && weapon === 'gun' && <p className="text-[10px] text-slate-400">威力・弾数・発射間隔は「機体」タブにあります。</p>}
        <div className="space-y-1">
          {[...names, ...(tab === 'weapon' && weapon in DEFAULT_PARAMS.stations ? ['stations'] : [])].map((name) => {
            const station = name === 'stations';
            const field = FIELDS[station ? weapon : name];
            const value = station ? (params.stations as Record<string, number>)[weapon] : pick(params)[name];
            const initial = station ? (DEFAULT_PARAMS.stations as Record<string, number>)[weapon] : pick(DEFAULT_PARAMS)[name];
            const change = (next: number) => station ? Number.isFinite(next) && setParams((current) => ({ ...current, stations: { ...current.stations, [weapon]: next } })) : edit(name, next);
            const label = station ? '1か所あたりの搭載数（最初からで反映）' : field.label;
            return (
              <div key={name} className={'rounded-md px-2 py-1 ' + (value !== initial ? 'bg-amber-900/40' : 'bg-slate-900')}>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span>{label}{value !== initial && <span className="ml-1 text-amber-300">（初期 {initial}）</span>}</span>
                  <input type="number" aria-label={label} data-testid={'param-' + name} min={field.min} max={field.max} step={field.step} value={value} onChange={(e) => e.target.value !== '' && change(Math.min(field.max, Number(e.target.value)))} className="w-20 rounded bg-slate-800 px-1 text-right font-mono" />
                </div>
                <input type="range" aria-label={label + 'のスライダー'} min={field.min} max={field.max} step={field.step} value={value} onChange={(e) => change(Number(e.target.value))} className="w-full" />
              </div>
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-3 space-y-1 border-t border-white/10 bg-slate-950 p-3">
          <p className="text-[11px] text-slate-300">変更した項目：{changes}</p>
          <div className="flex flex-wrap gap-1">
            <button type="button" data-testid="parts-export" className={button + ' !bg-emerald-700'} onClick={download}>ファイルに書き出す</button>
            <button type="button" className={button} onClick={copy}>コピー</button>
            <label className={button + ' cursor-pointer'}>読み込む<input type="file" accept=".json,application/json" className="hidden" onChange={(e) => upload(e.target)} /></label>
            <button type="button" className={button} onClick={() => { if (window.confirm('すべて初期値に戻しますか？')) { setParams(cloneParams()); setVersion((v) => v + 1); } }}>全部初期値</button>
            <Link href="/game" className={button}>ゲームへ</Link>
          </div>
          <p role="status" className="text-[10px] text-emerald-300">{notice}</p>
        </div>
      </aside>
    </main>
  );
}

function loadoutHas(loadout: Loadout, weapon: WeaponId) {
  const item: Partial<Record<WeaponId, string>> = { aam: 'missile', lraam: 'longmissile', phoenix: 'phoenix', agm: 'agm', rocket: 'rocket', bomb: 'bomb', lgb: 'lgb' };
  return Object.values(loadout).includes(item[weapon] as Loadout['tip']);
}
