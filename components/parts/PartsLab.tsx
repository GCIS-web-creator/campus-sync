'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';
import { makeCombatView } from '@/components/planet-world/combat-view';
import { makeFighterVessel } from '@/components/planet-world/fighter-vessels';
import {
  aircraftNote, cycleLock, cycleWeapon, distance, dropFlares, isLocked, lockProblem, lockRangeOf, predictImpact, shoot, stepCombat, weaponOf, WEAPON_IDS,
  type Blast, type Vec3,
} from '@/lib/fighter-combat';
import { FIELDS, WEAPON_FIELDS, WEAPON_KINDS, cloneParams, changedParams, exportParams, importParams, parseParams, paramsPatch, DEFAULT_PARAMS, type Params, type Section, type WeaponId } from '@/lib/fighter-params';
import { FIGHTERS, findFighter, type FighterId } from '@/lib/fighters';
import {
  DEFAULT_SETUP, FORMATION_NAMES, KIND_GROUPS, KIND_NAMES, MEASURE_RANGES, MOTION_NAMES, PRESETS, buildRange, canShootBack, describeReport, groupOfKind, hasAi, driveRange, flatWorld, isAirKind, measure, motionsFor, ownshipOf,
  type Formation, type Measured, type MotionType, type PresetId, type RangeKind, type Setup,
} from '@/lib/parts-range';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { FIRST_STEPS, GEAR_GUIDE, WEAPON_GUIDE, weaponStats, type PathKind } from '@/lib/parts-guide';
import { LOADOUT_ITEMS, LOADOUT_STATIONS, allowedItems, defaultLoadout, parseLoadout, type Loadout } from '@/lib/ship-loadout';

const STORAGE_KEY = 'campus-sync:parts-params';
const BENCH_KEY = 'campus-sync:parts-bench';
const PATH_POINTS = 1500;
const CAMERAS = { chase: '追尾', missile: 'ミサイル', target: '標的を見る', side: '真横', top: '真上' } as const;
type CameraMode = keyof typeof CAMERAS;
const PANELS = { targets: '標的', guide: '説明', tune: '性能', measure: '計測', file: '書き出し' } as const;
type Panel = keyof typeof PANELS;
const TABS = { weapon: '武器', aircraft: '機体', systems: '共通', drone: '敵' } as const;
type Tab = keyof typeof TABS;
const SPEEDS = [0.1, 0.25, 1, 2] as const;

type Stats = { reports: number; hits: number; kills: number; time: number; gunFired: number; gunHits: number };
const NO_STATS: Stats = { reports: 0, hits: 0, kills: 0, time: 0, gunFired: 0, gunHits: 0 };
type Readout = { lock: string; speed: string; ammo: string; flares: number; hp: number; targets: number; log: string[]; stats: Stats };
const NO_READOUT: Readout = { lock: '', speed: '', ammo: '', flares: 0, hp: 100, targets: 0, log: [], stats: NO_STATS };

const BUTTON = 'select-none rounded-lg border border-white/15 bg-slate-800 px-2 py-1 text-[10px] font-bold active:bg-cyan-700 lg:px-3 lg:py-1.5 lg:text-xs';
const SELECT = 'rounded bg-slate-800 px-2 py-1 text-xs text-white';

/** Stops a long press from selecting text or opening a menu, which would cancel the input. */
const NO_CALLOUT = 'select-none touch-none [-webkit-touch-callout:none] [-webkit-user-select:none] [-webkit-tap-highlight-color:transparent]';

/** Held while pressed, like the key it stands for. */
function HoldButton({ label, keyName, keysRef, className, testId, title }: { label: string; keyName: string; keysRef: RefObject<Set<string>>; className: string; testId?: string; title?: string }) {
  const press = (event: React.PointerEvent<HTMLButtonElement>) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); keysRef.current.add(keyName); };
  const release = () => { keysRef.current.delete(keyName); };
  return (
    <button type="button" aria-label={title} data-testid={testId} className={className + ' ' + NO_CALLOUT} onContextMenu={(e) => e.preventDefault()}
      onPointerDown={press} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{label}</button>
  );
}

/** A round stick for a thumb: dragging it holds the arrow keys in that direction. */
function Stick({ keysRef }: { keysRef: RefObject<Set<string>> }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef(false);
  const DEAD = 0.28;
  const apply = (x: number, y: number) => {
    const set = keysRef.current;
    const hold = (key: string, on: boolean) => { if (on) set.add(key); else set.delete(key); };
    hold('arrowleft', x < -DEAD); hold('arrowright', x > DEAD); hold('arrowup', y < -DEAD); hold('arrowdown', y > DEAD);
  };
  const move = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!active.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    let x = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
    let y = (event.clientY - (box.top + box.height / 2)) / (box.height / 2);
    const length = Math.hypot(x, y);
    if (length > 1) { x /= length; y /= length; }
    setKnob({ x, y });
    apply(x, y);
  };
  const end = () => { active.current = false; setKnob({ x: 0, y: 0 }); apply(0, 0); };
  return (
    <div data-testid="parts-stick" aria-label="操縦スティック" className={'relative h-28 w-28 rounded-full border border-white/25 bg-slate-900/60 ' + NO_CALLOUT}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); active.current = true; move(e); }}
      onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      <span className="absolute left-1/2 top-1 -translate-x-1/2 text-[10px] text-white/50">▲</span>
      <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] text-white/50">▼</span>
      <span className="absolute left-1 top-1/2 -translate-y-1/2 text-[10px] text-white/50">◀</span>
      <span className="absolute right-1 top-1/2 -translate-y-1/2 text-[10px] text-white/50">▶</span>
      <span className="absolute left-1/2 top-1/2 h-12 w-12 rounded-full bg-cyan-500/70 shadow" style={{ transform: `translate(calc(-50% + ${knob.x * 32}px), calc(-50% + ${knob.y * 32}px))` }} />
    </div>
  );
}

/** A tiny side-view sketch of how a weapon flies from the aircraft (left) to the target (right). */
function PathSketch({ kind }: { kind: PathKind }) {
  const paths: Record<PathKind, string> = {
    straight: 'M20 50 C 80 48, 140 40, 196 52',
    loft: 'M20 52 C 50 8, 150 8, 196 52',
    dive: 'M20 52 C 30 6, 120 2, 196 56',
    skim: 'M20 52 C 80 58, 120 46, 196 54',
    fall: 'M20 14 C 110 14, 170 30, 196 56',
    guidedfall: 'M20 14 C 100 14, 150 50, 196 56',
    volley: 'M20 50 C 80 30, 140 40, 196 52 M20 50 C 80 50, 140 56, 196 54 M20 50 C 80 62, 140 36, 196 50',
    cluster: 'M20 52 C 80 20, 120 20, 150 26 M150 26 L 190 54 M150 26 L 176 56 M150 26 L 200 52',
    rapid: 'M20 40 L 196 50 M20 44 L 196 54',
  };
  return (
    <svg viewBox="0 0 220 70" role="img" aria-label="飛び方のイメージ" className="h-16 w-full rounded bg-slate-900">
      <line x1="0" y1="62" x2="220" y2="62" stroke="#3b82f6" strokeOpacity="0.5" />
      <path d={paths[kind]} fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="4 3" />
      <text x="6" y="14" fontSize="9" fill="#cbd5e1">自機</text>
      <circle cx="204" cy="56" r="5" fill="none" stroke="#fb7185" strokeWidth="2" />
      <text x="190" y="12" fontSize="9" fill="#fda4af">目標</text>
    </svg>
  );
}

/** A number box that lets a value be typed freely and applies it on leaving or Enter. */
function NumberBox({ value, min, max, step, label, testId, onChange }: { value: number; min: number; max: number; step: number; label: string; testId: string; onChange: (next: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== '' && Number.isFinite(Number(draft))) onChange(Math.max(min, Math.min(max, Number(draft))));
    setDraft(null);
  };
  return <input type="number" aria-label={label} data-testid={testId} min={min} max={max} step={step} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} className="w-20 rounded bg-slate-800 px-1 text-right font-mono" />;
}

type Slider = 'range' | 'bearing' | 'heading' | 'heightDiff' | 'targetSpeed' | 'targetTurn' | 'flares' | 'count' | 'ownSpeed' | 'altitude';

export default function PartsLab() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fighter, setFighter] = useState<FighterId>('zephyros');
  const [loadout, setLoadout] = useState<Loadout>(() => defaultLoadout('zephyros'));
  const [weapon, setWeapon] = useState<WeaponId>('aam');
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP);
  const [params, setParams] = useState<Params>(() => cloneParams());
  const [panel, setPanel] = useState<Panel>('targets');
  const [tab, setTab] = useState<Tab>('weapon');
  const [camera, setCamera] = useState<CameraMode>('chase');
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [auto, setAuto] = useState(false);
  const [readout, setReadout] = useState<Readout>(NO_READOUT);
  const [version, setVersion] = useState(0);
  const [memo, setMemo] = useState('');
  const [measured, setMeasured] = useState<{ label: string; rows: Measured[] } | null>(null);
  const [measuring, setMeasuring] = useState('');
  const [notice, setNotice] = useState('');
  const [loaded, setLoaded] = useState(false);
  // The weapon that is actually fired; the enemy's missile can be tuned but not fired.
  const [armedWeapon, setArmedWeapon] = useState<WeaponId>('aam');
  // The animation loop reads the latest choices from here without being rebuilt.
  const live = useRef({ params, setup, camera, speed, paused, auto, weapon: armedWeapon, version });
  useEffect(() => { live.current = { params, setup, camera, speed, paused, auto, weapon: armedWeapon, version }; });
  const keys = useRef(new Set<string>());
  const commands = useRef({ step: false, clearStats: false });

  // Edits are kept in this browser; read after mounting so the server render matches.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) { const saved = JSON.parse(raw); setParams(parseParams(saved.patch ?? saved.params ?? {})); }
        const bench = JSON.parse(localStorage.getItem(BENCH_KEY) ?? 'null');
        if (typeof bench?.memo === 'string') setMemo(bench.memo);
      } catch { /* start from defaults */ }
      setLoaded(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    // Only the edits are stored, so that later changes to the defaults still arrive.
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ patch: paramsPatch(params) }));
      localStorage.setItem(BENCH_KEY, JSON.stringify({ memo }));
    } catch { /* export still works */ }
  }, [params, memo, loaded]);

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

    let built = live.current.version;
    let setupNow = live.current.setup;
    let { combat, pilot } = buildRange(setupNow, fighter, loadout, live.current.params);
    const view = makeCombatView(scene, resources);
    const world = flatWorld();
    let stats = { ...NO_STATS };
    const log: string[] = [];
    const say = (line: string) => { log.unshift(line); log.length = Math.min(log.length, 6); };
    const paths = new Map<number, { line: THREE.Line; points: THREE.Vector3[] }>();
    const missilePath = keep(new THREE.LineBasicMaterial({ color: '#ffd45a' }));
    const enemyPath = keep(new THREE.LineBasicMaterial({ color: '#ff5a4a' }));
    const targetPath = keep(new THREE.LineBasicMaterial({ color: '#5ad1ff' }));
    const ownPath = keep(new THREE.LineBasicMaterial({ color: '#ffffff' }));
    const dot = new THREE.Sprite(keep(new THREE.SpriteMaterial({ color: '#ffffff', sizeAttenuation: false, depthTest: false })));
    dot.scale.setScalar(0.012);
    scene.add(dot);
    const clearPaths = () => {
      paths.forEach(({ line }) => { scene.remove(line); line.geometry.dispose(); });
      paths.clear();
    };
    const orbit = { yaw: 0, pitch: 0, zoom: 1 };
    const held = new Set<string>();
    const timer = { threat: 1 };
    let followed: Vec3 | null = null;
    let watched: Vec3 | null = null;
    let impact: Vec3 | null = null;
    let reload = 0;
    let idle = 0;
    let frame = 0;
    let previous = performance.now();
    let shown = 0;

    /** Sets the situation up again; the camera angle and the results stay. */
    const restart = () => {
      const next = buildRange(setupNow, fighter, loadout, live.current.params);
      // Ids carry on, so the drawing of the old targets is not mistaken for the new ones.
      const offset = combat.nextId;
      for (const target of next.combat.targets) { target.id += offset; target.seed = target.id * 1.7; }
      next.combat.nextId += offset;
      next.combat.selected = combat.selected;
      combat = next.combat;
      pilot = next.pilot;
      clearPaths();
      timer.threat = 1;
      followed = watched = null;
      idle = 0;
    };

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
      if (state.version !== built) { built = state.version; setupNow = state.setup; restart(); }
      if (commands.current.clearStats) { commands.current.clearStats = false; stats = { ...NO_STATS }; log.length = 0; }
      let exploded: Blast[] = [];
      const pressed = (key: string) => {
        const down = input.has(key);
        const first = down && !held.has(key);
        if (down) held.add(key); else held.delete(key);
        return first;
      };
      combat.params = state.params;
      if (combat.capacity[state.weapon] && combat.selected !== state.weapon) { combat.selected = state.weapon; combat.locked = null; combat.lockProgress = 0; }
      let dt = state.paused ? 0 : real * state.speed;
      if (state.paused && commands.current.step) dt = 0.05;
      commands.current.step = false;
      if (pressed('x')) {
        cycleWeapon(combat);
        if (combat.selected) { setWeapon(combat.selected); setArmedWeapon(combat.selected); state.weapon = combat.selected; }
      }
      // Fast speeds are taken in small steps so that nothing jumps past its mark.
      for (let left = dt; left > 1e-6; left -= 0.025) {
        const step = Math.min(left, 0.025);
        pilot.yaw += ((input.has('arrowleft') ? 1 : 0) - (input.has('arrowright') ? 1 : 0)) * 0.7 * step;
        pilot.pitch = Math.max(-1.2, Math.min(1.2, pilot.pitch + ((input.has('arrowup') ? 1 : 0) - (input.has('arrowdown') ? 1 : 0)) * 0.5 * step));
        driveRange(setupNow, combat, pilot, step, timer);
        const own = ownshipOf(pilot);
        if (pressed('t')) cycleLock(combat, own, world.height);
        if (pressed('c')) dropFlares(combat, own, Math.random);
        // Automatic fire: one shot as soon as the seeker is ready and nothing of ours is still flying.
        reload -= step;
        const kind = combat.selected ? WEAPON_KINDS[combat.selected] : null;
        const idleSky = !combat.shots.some((s) => !s.hostile && s.weapon !== 'gun');
        const inRange = () => combat.selected !== null && combat.targets.some((t) => distance(t.pos, pilot.pos) < (combat.selected === 'gun' ? 1.8 : 4));
        const ready = kind?.seeks ? isLocked(combat) : inRange();
        const autoFire = state.auto && ready && reload <= 0 && idleSky;
        const manual = pressed('j');
        if (autoFire) reload = 1.5;
        const fired = combat.gunFired;
        const hitBefore = combat.gunHits;
        shoot(combat, own, { gun: input.has('m'), fire: input.has('j') || autoFire }, manual || autoFire, Math.random);
        const hp = combat.hp;
        exploded = exploded.concat(stepCombat(combat, ownshipOf(pilot), step, world));
        stats.gunFired += combat.gunFired - fired;
        stats.gunHits += combat.gunHits - hitBefore;
        if (combat.hp < hp) say(`被弾 -${Math.round(hp - combat.hp)}%`);
        for (const report of combat.reports.splice(0)) {
          say(describeReport(report));
          stats.reports += 1;
          if (report.hit) { stats.hits += 1; stats.time += report.age; }
          stats.kills += report.killed;
        }
        if (combat.result === 'down') { combat.result = null; combat.hp = 100; say('撃墜されました（機体を修理）'); }
        // With automatic fire, set the situation up again once it is over or left far behind.
        const over = setupNow.kind !== 'missile' && ((!combat.targets.length && !combat.shots.length)
          || (idleSky && combat.targets.every((t) => distance(t.pos, pilot.pos) > setupNow.range + 6)));
        idle = state.auto && over ? idle + step : 0;
        if (idle > 2.5) restart();
      }
      if (dt > 0) {
        trace(0, pilot.pos, ownPath);
        for (const shot of combat.shots) if (shot.weapon !== 'gun') trace(shot.id, shot.pos, shot.hostile ? enemyPath : missilePath);
        for (const target of combat.targets) trace(-1000 - target.id, target.pos, targetPath);
      }

      const own = ownshipOf(pilot);
      const ship = new THREE.Vector3(pilot.pos.x, pilot.pos.y, pilot.pos.z);
      const forward = new THREE.Vector3(own.forward.x, own.forward.y, own.forward.z);
      const missile = [...combat.shots].reverse().find((s) => s.weapon !== 'gun' && !s.hostile) ?? combat.shots.find((s) => s.weapon === 'enemy');
      if (missile) followed = missile.pos;
      const aimedAt = combat.targets.find((t) => t.id === combat.locked)
        ?? combat.targets.reduce<(typeof combat.targets)[number] | undefined>((best, t) => !best || distance(t.pos, pilot.pos) < distance(best.pos, pilot.pos) ? t : best, undefined);
      if (aimedAt) watched = aimedAt.pos;
      const spot = state.camera === 'missile' ? followed : state.camera === 'target' ? watched : null;
      const focus = spot ? new THREE.Vector3(spot.x, spot.y, spot.z) : ship.clone();
      const offset = new THREE.Vector3();
      // The wide views stay put over the range, so flight paths can be read.
      const wide = state.camera === 'side' || state.camera === 'top';
      const bearing = setupNow.bearing * Math.PI / 180;
      const span = Math.max(setupNow.range, 1.5);
      const middle = new THREE.Vector3(setupNow.range * Math.sin(bearing) / 2, 6371 + setupNow.altitude, -setupNow.range * Math.cos(bearing) / 2);
      if (state.camera === 'side') offset.set(span * 1.5, 0.3, 0);
      else if (state.camera === 'top') offset.set(0.01, span * 1.8, 0);
      else if (state.camera === 'target' && spot) offset.copy(ship).sub(focus).normalize().multiplyScalar(0.2).add(new THREE.Vector3(0, 0.07, 0));
      else offset.copy(forward).multiplyScalar(state.camera === 'missile' ? -0.12 : -0.09).add(new THREE.Vector3(0, state.camera === 'missile' ? 0.035 : 0.025, 0));
      offset.multiplyScalar(orbit.zoom).applyAxisAngle(new THREE.Vector3(0, 1, 0), orbit.yaw);
      const side = new THREE.Vector3().crossVectors(offset, new THREE.Vector3(0, 1, 0)).normalize();
      if (side.lengthSq() > 0) offset.applyAxisAngle(side, orbit.pitch);
      const eye = (wide ? middle : focus).clone().add(offset);
      eye.y = Math.max(eye.y, 6371.004);
      lens.position.set(0, 0, 0);
      const look = wide ? middle.clone() : spot ? focus.clone() : ship.clone().addScaledVector(forward, 0.15);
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

      // The bench never runs dry; damage stays until it is rebuilt.
      if (!combat.shots.some((s) => !s.hostile)) combat.ammo = { ...combat.capacity };
      if (combat.flares <= 0) combat.flares = state.params.aircraft[fighter].flares;

      if (now - shown > 150) {
        shown = now;
        const selected = combat.selected;
        const target = combat.targets.find((t) => t.id === combat.locked);
        let lock = '';
        if (selected && WEAPON_KINDS[selected].seeks) {
          const problem = lockProblem(combat, own, world.height);
          lock = !target ? problem || '捕捉中'
            : (isLocked(combat) ? 'LOCK ON' : `ロック中 ${Math.round(combat.lockProgress * 100)}%`) + ` ${distance(target.pos, own.pos).toFixed(1)}km` + (distance(target.pos, own.pos) > lockRangeOf(combat, selected) ? ' 射程外' : '');
        } else if (selected && WEAPON_KINDS[selected].falls) {
          // Tell how far the marked fall point is from the nearest target, and whether the blast would reach it.
          const ground = combat.targets.filter((t) => !t.air);
          if (!impact) lock = '落下点なし（高度が足りない・下に地面がない）';
          else if (!ground.length) lock = '緑の○＝今落とすと着弾する場所';
          else {
            const gap = Math.min(...ground.map((t) => distance(t.pos, impact!)));
            const reach = weaponOf(state.params, selected).blast;
            lock = gap <= reach ? `緑の○が目標に重なっています → 今 J！（差 ${(gap * 1000).toFixed(0)}m）` : `緑の○と目標の差 ${(gap * 1000).toFixed(0)}m（爆発 ${(reach * 1000).toFixed(0)}m）`;
          }
        } else if (selected) lock = '機首の先へ撃ちます';
        const flying = missile ? `${weaponOf(state.params, missile.weapon).name} ${Math.round(Math.hypot(missile.vel.x, missile.vel.y, missile.vel.z) * 3600).toLocaleString('ja-JP')}km/h · ${missile.age.toFixed(1)}s` : '';
        setReadout({ lock, speed: flying, ammo: selected ? `${combat.ammo[selected] ?? 0}` : '', flares: combat.flares, hp: Math.round(combat.hp), targets: combat.targets.length, log: [...log], stats: { ...stats } });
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
  }, [fighter, loadout]);

  useEffect(() => {
    const set = keys.current;
    // Only boxes that take text swallow the keys; sliders and buttons do not.
    const typing = (target: EventTarget | null) => target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && target.type !== 'range' && target.type !== 'checkbox');
    const down = (event: KeyboardEvent) => { if (!typing(event.target)) { set.add(event.key.toLowerCase()); if (event.key.startsWith('Arrow')) event.preventDefault(); } };
    const up = (event: KeyboardEvent) => set.delete(event.key.toLowerCase());
    const clear = () => set.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); };
  }, []);

  const restart = () => setVersion((v) => v + 1);
  const chooseWeapon = (id: WeaponId) => {
    setWeapon(id);
    setTab('weapon');
    if (id !== 'enemy') setArmedWeapon(id);
  };
  const applySetup = (next: Setup) => {
    const motions = motionsFor(next.kind);
    setSetup({ ...next, motion: motions.includes(next.motion) ? next.motion : motions.includes('straight') ? 'straight' : motions[0] });
    restart();
    // Swap to a weapon that can lock the new kind of target.
    const seeks = WEAPON_KINDS[armedWeapon].seeks;
    if (next.kind !== 'missile' && seeks && seeks !== (isAirKind(next.kind) ? 'air' : 'ground')) chooseWeapon(isAirKind(next.kind) ? 'aam' : 'agm');
  };
  const presetId = (Object.keys(PRESETS) as PresetId[]).find((id) => JSON.stringify(PRESETS[id].setup) === JSON.stringify(setup)) ?? '';

  const section: Section = tab === 'weapon' ? 'weapons' : tab;
  const group = (tab === 'weapon' ? weapon : tab === 'aircraft' ? fighter : null) as string | null;
  const pick = (source: Params) => (group ? (source[section] as unknown as Record<string, Record<string, number>>)[group] : source[section] as unknown as Record<string, number>);
  const names = tab === 'weapon' ? WEAPON_FIELDS[weapon] as string[] : Object.keys(pick(DEFAULT_PARAMS));
  const edit = (name: string, value: number) => {
    if (!Number.isFinite(value)) return;
    setParams((current) => {
      const next = cloneParams(current);
      if (name === 'stations') (next.stations as Record<string, number>)[weapon] = value;
      else (group ? (next[section] as unknown as Record<string, Record<string, number>>)[group] : next[section] as unknown as Record<string, number>)[name] = value;
      return next;
    });
  };
  const changes = Object.keys(changedParams(params)).length;
  const file = () => exportParams(params, new Date(), { memo, bench: { fighter, loadout, weapon: armedWeapon, setup }, results: { stats: readout.stats, log: readout.log, measured } });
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
    try {
      const data = JSON.parse(await chosen.text());
      const next = importParams(data);
      if (!next) { setNotice('テスト場で書き出したファイルではありません'); return; }
      setParams(next);
      if (typeof data.memo === 'string') setMemo(data.memo);
      if (data.bench?.setup && data.bench.setup.kind in KIND_NAMES) {
        const id = FIGHTERS.find((f) => f.id === data.bench.fighter)?.id;
        if (id) { setFighter(id); setLoadout(parseLoadout(data.bench.loadout, id)); }
        applySetup({ ...DEFAULT_SETUP, ...data.bench.setup });
        if (data.bench.weapon in WEAPON_KINDS) chooseWeapon(data.bench.weapon);
      } else restart();
      setNotice('読み込みました');
    } catch { setNotice('このファイルは読み込めません'); }
  };
  const runMeasure = async () => {
    const rows: Measured[] = [];
    const label = `${WEAPON_KINDS[armedWeapon].name} → ${KIND_NAMES[setup.kind]}（${MOTION_NAMES[setup.motion]}）`;
    for (const range of MEASURE_RANGES) {
      setMeasuring(`計測中 ${range}km…`);
      // Let the screen update between distances.
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      rows.push(...measure(setup, fighter, loadout, params, armedWeapon, [range]));
      setMeasured({ label, rows: [...rows] });
    }
    setMeasuring('');
  };

  const button = BUTTON;
  const on = (active: boolean) => button + (active ? ' !bg-cyan-600' : '');
  const slider = (label: string, key: Slider, min: number, max: number, step: number) => (
    <label key={key} className="flex items-center gap-2 text-[11px] text-slate-300">
      <span className="w-36 shrink-0">{label}</span>
      <input type="range" aria-label={label} data-testid={'setup-' + key} min={min} max={max} step={step} value={setup[key]} onChange={(e) => { setSetup({ ...setup, [key]: Number(e.target.value) }); restart(); }} className="min-w-0 flex-1" />
      <span className="w-10 shrink-0 text-right font-mono">{setup[key]}</span>
    </label>
  );
  const stats = readout.stats;
  const air = isAirKind(setup.kind);
  const missileDrill = setup.kind === 'missile';
  const gunless = params.aircraft[fighter].gunRounds <= 0;

  return (
    <main className="flex h-dvh flex-col bg-slate-950 text-white lg:flex-row">
      <section className="relative h-[60dvh] shrink-0 lg:h-full lg:flex-1">
        <div ref={mountRef} data-testid="parts-view" className="absolute inset-0 overflow-hidden" />
        <div className="pointer-events-none absolute left-2 top-2 max-w-[70%] rounded-lg bg-slate-950/70 px-3 py-2 font-mono text-[11px] leading-5">
          <p className="font-black text-cyan-200">装備テスト場</p>
          <p data-testid="parts-lock" className="font-black text-amber-200">{readout.lock || '—'}</p>
          <p>標的 {readout.targets} · 残弾 {readout.ammo} · フレア {readout.flares} · 機体 {readout.hp}%</p>
          <p>{readout.speed}</p>
          {readout.log.map((line, index) => <p key={index} data-testid="parts-result" className={line.includes('撃破') || line.includes('命中') ? 'text-emerald-300' : 'text-rose-300'}>{line}</p>)}
        </div>
        <div className="absolute right-2 top-2 flex flex-col items-end gap-1">
          {(Object.keys(CAMERAS) as CameraMode[]).map((id) => <button key={id} type="button" onClick={() => setCamera(id)} className={on(camera === id)}>{CAMERAS[id]}</button>)}
        </div>
        <div className="absolute inset-x-2 bottom-24 flex items-end justify-between lg:hidden" data-testid="parts-touch">
          <Stick keysRef={keys} />
          <div className="flex flex-col items-end gap-1.5">
            <div className="flex gap-1.5">
              <HoldButton label="機関砲" title="機関砲" keyName="m" keysRef={keys} className="h-12 w-14 rounded-xl border border-white/20 bg-slate-800/90 text-[11px] font-bold active:bg-cyan-700" />
              <HoldButton label="ロック切替" title="ロック切替" keyName="t" keysRef={keys} className="h-12 w-14 rounded-xl border border-white/20 bg-slate-800/90 text-[10px] font-bold active:bg-cyan-700" />
              <HoldButton label="フレア" title="フレア" keyName="c" keysRef={keys} className="h-12 w-14 rounded-xl border border-white/20 bg-slate-800/90 text-[11px] font-bold active:bg-cyan-700" />
            </div>
            <HoldButton label="発射" title="発射" keyName="j" keysRef={keys} className="h-16 w-36 rounded-2xl border border-white/20 !bg-rose-700 text-base font-black active:!bg-rose-500" testId="parts-fire-touch" />
          </div>
        </div>
        <div className="absolute inset-x-2 bottom-2 flex flex-col items-center gap-1">
          <div className="hidden flex-wrap justify-center gap-1 lg:flex">
            <HoldButton label="◀" title="左へ向ける" keyName="arrowleft" keysRef={keys} className={BUTTON} />
            <HoldButton label="▲" title="上へ向ける" keyName="arrowup" keysRef={keys} className={BUTTON} />
            <HoldButton label="▼" title="下へ向ける" keyName="arrowdown" keysRef={keys} className={BUTTON} />
            <HoldButton label="▶" title="右へ向ける" keyName="arrowright" keysRef={keys} className={BUTTON} />
            <HoldButton label="J 発射" keyName="j" keysRef={keys} className={BUTTON + ' !bg-rose-700'} testId="parts-fire" />
            <HoldButton label="M 機関砲" keyName="m" keysRef={keys} className={BUTTON} />
            <HoldButton label="T ロック切替" keyName="t" keysRef={keys} className={BUTTON} />
            <HoldButton label="C フレア" keyName="c" keysRef={keys} className={BUTTON} />
          </div>
          <div className="flex flex-wrap justify-center gap-1">
            <button type="button" data-testid="parts-restart" className={button} onClick={restart}>最初から</button>
            <button type="button" data-testid="parts-auto" className={on(auto)} onClick={() => setAuto(!auto)}>自動発射</button>
            {SPEEDS.map((value) => <button key={value} type="button" className={on(!paused && speed === value)} onClick={() => { setSpeed(value); setPaused(false); }}>×{value}</button>)}
            <button type="button" className={on(paused)} onClick={() => setPaused(!paused)}>一時停止</button>
            {paused && <button type="button" className={button} onClick={() => { commands.current.step = true; }}>コマ送り</button>}
          </div>
        </div>
      </section>

      <aside className="min-h-0 flex-1 space-y-3 overflow-y-auto border-white/10 p-3 lg:w-[400px] lg:flex-none lg:border-l">
        <div className="flex flex-wrap gap-2">
          <select aria-label="機体" data-testid="parts-fighter" className={SELECT} value={fighter} onChange={(e) => { const id = e.target.value as FighterId; setFighter(id); setLoadout(defaultLoadout(id)); if (armedWeapon === 'gun' && params.aircraft[id].gunRounds <= 0) chooseWeapon('aam'); }}>
            {FIGHTERS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
          <select aria-label="使う武器" data-testid="parts-weapon" className={SELECT} value={weapon} onChange={(e) => chooseWeapon(e.target.value as WeaponId)}>
            {WEAPON_IDS.filter((id) => id !== 'gun' || !gunless).map((id) => <option key={id} value={id}>{WEAPON_KINDS[id].name}</option>)}
            <option value="enemy">敵ミサイル（調整だけ）</option>
          </select>
        </div>
        <div className="flex gap-1">
          {(Object.keys(PANELS) as Panel[]).map((id) => <button key={id} type="button" data-testid={'panel-' + id} onClick={() => setPanel(id)} className={on(panel === id) + ' flex-1'}>{PANELS[id]}</button>)}
        </div>

        {panel === 'targets' && (
          <div className="space-y-2">
            <select aria-label="状況" data-testid="parts-scenario" className={SELECT + ' w-full'} value={presetId} onChange={(e) => e.target.value && applySetup(PRESETS[e.target.value as PresetId].setup)}>
              {!presetId && <option value="">自分で組んだ状況</option>}
              {KIND_GROUPS.map((group) => (
                <optgroup key={group.name} label={group.name}>
                  {Object.entries(PRESETS).filter(([, item]) => groupOfKind(item.setup.kind) === group.name).map(([id, item]) => <option key={id} value={id}>{item.name}</option>)}
                </optgroup>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300">
              <label className="flex flex-col gap-0.5">標的の種類
                <select data-testid="setup-kind" className={SELECT} value={setup.kind} onChange={(e) => applySetup({ ...setup, kind: e.target.value as RangeKind })}>
                  {KIND_GROUPS.map((group) => (
                    <optgroup key={group.name} label={group.name}>
                      {group.kinds.map((id) => <option key={id} value={id}>{KIND_NAMES[id]}</option>)}
                    </optgroup>
                  ))}
                </select>
              </label>
              {!missileDrill && (
                <label className="flex flex-col gap-0.5">動き方
                  <select data-testid="setup-motion" className={SELECT} value={setup.motion} onChange={(e) => applySetup({ ...setup, motion: e.target.value as MotionType })}>
                    {motionsFor(setup.kind).map((id) => <option key={id} value={id}>{MOTION_NAMES[id]}</option>)}
                  </select>
                </label>
              )}
              {!missileDrill && setup.count > 1 && (
                <label className="flex flex-col gap-0.5">隊形
                  <select data-testid="setup-formation" className={SELECT} value={setup.formation} onChange={(e) => applySetup({ ...setup, formation: e.target.value as Formation })}>
                    {Object.entries(FORMATION_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              )}
            </div>
            {slider(missileDrill ? '同時に飛んでくる数' : '数', 'count', 1, 12, 1)}
            {slider('距離 km', 'range', 0.5, 30, 0.5)}
            {slider('方位 °（右が＋）', 'bearing', -180, 180, 1)}
            {!missileDrill && slider('進む向き °（180で正面）', 'heading', 0, 359, 1)}
            {air && slider('自機との高度差 km', 'heightDiff', -3, 5, 0.1)}
            {!missileDrill && slider('標的の速度 km/s', 'targetSpeed', 0, 0.8, 0.005)}
            {!missileDrill && slider('旋回の強さ °/s', 'targetTurn', 0, 90, 1)}
            {!missileDrill && air && slider('標的のフレア数', 'flares', 0, 12, 1)}
            {canShootBack(setup.kind) && (
              <label className="flex items-center gap-2 text-[11px] text-slate-300"><input type="checkbox" data-testid="setup-armed" checked={setup.armed} onChange={(e) => applySetup({ ...setup, armed: e.target.checked })} />撃ち返してくる{hasAi(setup.kind) && setup.motion !== 'ai' ? '（動き方がAIのときだけ）' : ''}</label>
            )}
            {slider('自機の速度 km/s', 'ownSpeed', 0, 1, 0.05)}
            {slider('自機の高度 km', 'altitude', 0.2, 8, 0.1)}
            <p className="text-[10px] text-slate-500">矢印キー（または ◀▲▼▶）で機首の向きを変えられます。画面をドラッグで視点回転、ホイールで拡大縮小。X で武器切替。</p>
            <p className="pt-1 text-[10px] text-slate-400">{aircraftNote(fighter)}。外装は見た目・ECM・照準ポッド・増槽に反映されます（テスト場ではどの武器も撃てます）。</p>
            <div className="grid grid-cols-2 gap-1">
              {LOADOUT_STATIONS.map((station) => (
                <label key={station.id} className="flex items-center justify-between gap-1 text-[10px] text-slate-300">{station.name}
                  <select className={SELECT} value={loadout[station.id]} onChange={(e) => setLoadout({ ...loadout, [station.id]: e.target.value } as Loadout)}>
                    {allowedItems(fighter, station.id).map((id) => <option key={id} value={id}>{LOADOUT_ITEMS.find((i) => i.id === id)!.name}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}

        {panel === 'guide' && (
          <div className="space-y-3 text-xs leading-5" data-testid="parts-guide">
            <div className="rounded-lg bg-slate-900 p-3">
              <p className="font-black text-cyan-200">はじめての人へ</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-slate-200">{FIRST_STEPS.map((step) => <li key={step}>{step}</li>)}</ol>
            </div>
            <div className="flex flex-wrap gap-1">
              {WEAPON_IDS.filter((id) => id !== 'gun' || !gunless).map((id) => <button key={id} type="button" onClick={() => chooseWeapon(id)} className={on(weapon === id)}>{WEAPON_KINDS[id].name.replace(/（.*）/, '')}</button>)}
            </div>
            {(() => {
              const guide = WEAPON_GUIDE[weapon];
              return (
                <div className="space-y-2 rounded-lg bg-slate-900 p-3" data-testid="parts-guide-weapon">
                  <p className="text-sm font-black text-white">{WEAPON_KINDS[weapon].name}</p>
                  <p className="font-bold text-amber-200">{guide.role}</p>
                  <PathSketch kind={guide.pathKind} />
                  <p><span className="font-bold text-cyan-200">どう飛ぶ：</span>{guide.flight}</p>
                  <p><span className="font-bold text-cyan-200">使える相手：</span>{guide.targets}</p>
                  <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-0.5 font-mono text-[11px]">
                    {weaponStats(params, weapon).map((stat) => (
                      <div key={stat.label} className="contents">
                        <dt className="text-slate-300">{stat.label}</dt>
                        <dd className="text-amber-200">{stat.stars ? '★'.repeat(stat.stars) + '☆'.repeat(5 - stat.stars) : ''}</dd>
                        <dd className="text-right text-white">{stat.text}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="grid grid-cols-2 gap-2">
                    <div><p className="font-bold text-emerald-300">いいところ</p><ul className="list-disc pl-4">{guide.good.map((line) => <li key={line}>{line}</li>)}</ul></div>
                    <div><p className="font-bold text-rose-300">苦手なところ</p><ul className="list-disc pl-4">{guide.bad.map((line) => <li key={line}>{line}</li>)}</ul></div>
                  </div>
                  <div><p className="font-bold text-cyan-200">使い方</p><ol className="list-decimal pl-4">{guide.howTo.map((line) => <li key={line}>{line}</li>)}</ol></div>
                  <p className="text-[10px] text-slate-400">★は、ほかの武器と比べた強さの目安です。数字は「性能」タブで変えると、ここにも反映されます。</p>
                </div>
              );
            })()}
            <div className="space-y-1 rounded-lg bg-slate-900 p-3">
              <p className="font-black text-cyan-200">そのほかの装備</p>
              {GEAR_GUIDE.map((gear) => (
                <div key={gear.name} className="border-t border-white/10 pt-1">
                  <p className="font-bold text-white">{gear.name}<span className="ml-2 font-normal text-amber-200">{gear.role}</span></p>
                  <p>{gear.detail}</p>
                  <p className="text-slate-400">使い方：{gear.how}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {panel === 'tune' && (
          <div className="space-y-2">
            <div className="flex gap-1">
              {(Object.keys(TABS) as Tab[]).map((id) => <button key={id} type="button" onClick={() => setTab(id)} className={on(tab === id)}>{TABS[id]}</button>)}
            </div>
            <p className="text-xs font-black">{tab === 'weapon' ? WEAPON_KINDS[weapon].name : tab === 'aircraft' ? findFighter(fighter)!.name : TABS[tab]}</p>
            {tab === 'weapon' && weapon === 'gun' && <p className="text-[10px] text-slate-400">威力・弾数・発射間隔は「機体」にあります。</p>}
            {(tab === 'aircraft' || tab === 'drone') && <p className="text-[10px] text-slate-400">弾数・フレア数・敵の耐久は「最初から」を押すと反映されます。</p>}
            <div className="space-y-1">
              {[...names, ...(tab === 'weapon' && weapon in DEFAULT_PARAMS.stations ? ['stations'] : [])].map((name) => {
                const station = name === 'stations';
                const field = FIELDS[station ? weapon : name];
                const value = station ? (params.stations as Record<string, number>)[weapon] : pick(params)[name];
                const initial = station ? (DEFAULT_PARAMS.stations as Record<string, number>)[weapon] : pick(DEFAULT_PARAMS)[name];
                const label = station ? 'ゲームで1か所に積む数' : field.label;
                return (
                  <div key={name} className={'rounded-md px-2 py-1 ' + (value !== initial ? 'bg-amber-900/40' : 'bg-slate-900')}>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span>{label}{value !== initial && <button type="button" className="ml-2 text-amber-300 underline" onClick={() => edit(name, initial)}>戻す（初期 {field.options ? field.options[initial] : initial}）</button>}</span>
                      {!field.options && <NumberBox label={label} testId={'param-' + name} min={field.min} max={field.max} step={field.step} value={value} onChange={(next) => edit(name, next)} />}
                    </div>
                    {field.options
                      ? <select aria-label={label} data-testid={'param-' + name} className={SELECT + ' w-full'} value={value} onChange={(e) => edit(name, Number(e.target.value))}>{field.options.map((option, index) => <option key={option} value={index}>{option}</option>)}</select>
                      : <input type="range" aria-label={label + 'のスライダー'} min={field.min} max={field.max} step={field.step} value={value} onChange={(e) => edit(name, Number(e.target.value))} className="w-full" />}
                    {field.help && <p className="text-[10px] text-slate-500">{field.help}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {panel === 'measure' && (
          <div className="space-y-2 text-[11px]">
            <p className="font-black">撃った結果の合計</p>
            <p data-testid="parts-stats">着弾 {stats.reports} · 命中 {stats.hits}（{stats.reports ? Math.round(stats.hits / stats.reports * 100) : 0}%） · 撃破 {stats.kills} · 命中まで平均 {stats.hits ? (stats.time / stats.hits).toFixed(1) : '—'}秒</p>
            <p>機関砲 {stats.gunFired}発中 {stats.gunHits}発命中（{stats.gunFired ? Math.round(stats.gunHits / stats.gunFired * 100) : 0}%）</p>
            <button type="button" className={button} onClick={() => { commands.current.clearStats = true; }}>成績を消す</button>
            <p className="border-t border-white/10 pt-2 font-black">距離ごとの命中率（自動で6回ずつ撃つ）</p>
            <p className="text-slate-400">今の標的と性能で、機首を向けて撃った場合を画面の裏で計算します。爆弾は水平飛行で投下します。</p>
            <button type="button" data-testid="parts-measure" className={button + ' !bg-emerald-700'} disabled={Boolean(measuring) || missileDrill} onClick={runMeasure}>{measuring || '命中率を測る'}</button>
            {measured && (
              <div data-testid="parts-measured">
                <p className="text-slate-300">{measured.label}</p>
                <table className="w-full text-right font-mono">
                  <thead className="text-slate-400"><tr><th>距離</th><th>命中</th><th>撃破</th><th>秒</th><th>外れの距離</th></tr></thead>
                  <tbody>
                    {measured.rows.map((row) => (
                      <tr key={row.range} className="border-t border-white/10">
                        <td>{row.range}km</td>
                        {row.outOfReach ? <td colSpan={4} className="text-slate-500">ロック・投下できない距離</td> : (<>
                          <td className={row.hits === row.trials ? 'text-emerald-300' : row.hits ? 'text-amber-300' : 'text-rose-300'}>{Math.round(row.hits / row.trials * 100)}%</td>
                          <td>{Math.round(row.kills / row.trials * 100)}%</td>
                          <td>{row.time === null ? '—' : row.time.toFixed(1)}</td>
                          <td>{row.closest === null ? '—' : Math.round(row.closest * 1000) + 'm'}</td>
                        </>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {panel === 'file' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-300">変更した項目：{changes}</p>
            <label className="block text-[11px] text-slate-300">メモ（直してほしいことを書くとファイルに入ります）
              <textarea data-testid="parts-memo" rows={4} value={memo} onChange={(e) => setMemo(e.target.value)} className="mt-1 w-full rounded bg-slate-800 p-2 text-xs text-white" />
            </label>
            <div className="flex flex-wrap gap-1">
              <button type="button" data-testid="parts-export" className={button + ' !bg-emerald-700'} onClick={download}>ファイルに書き出す</button>
              <button type="button" className={button} onClick={copy}>コピー</button>
              <label className={button + ' cursor-pointer'}>読み込む<input type="file" accept=".json,application/json" data-testid="parts-import" className="hidden" onChange={(e) => upload(e.target)} /></label>
              <button type="button" className={button} onClick={() => { if (window.confirm('すべて初期値に戻しますか？')) { setParams(cloneParams()); restart(); } }}>性能を全部初期値</button>
              <Link href="/game" className={button}>ゲームへ</Link>
            </div>
            <p role="status" className="text-[10px] text-emerald-300">{notice}</p>
          </div>
        )}
      </aside>
    </main>
  );
}
