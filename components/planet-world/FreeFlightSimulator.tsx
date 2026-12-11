'use client';

import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { applyCityLights, makeCityLightsTexture } from '@/components/planet-world/city-lights';
import { getPlanetCivilizationMap } from '@/lib/planet-cities';
import { getPlanetSurfaceTextureUrl } from '@/lib/planet-world/planet-catalog-v50';
import { applyMoonSurfaceDetail, applyPlanetSurfaceDetail } from '@/components/planet-world/celestial-surface-detail';
import { makeVessel, weaponLayoutOf } from '@/components/planet-world/vessel-factory';
import CombatHud, { type CombatHudData } from '@/components/planet-world/CombatHud';
import { SENSOR_FILTERS, makeFighterSystems } from '@/components/planet-world/fighter-systems';
import { MODE_NAMES, type Mode } from '@/lib/fighter-combat';
import { airStartState } from '@/lib/fighter-scenarios';
import { readLoadout } from '@/lib/ship-loadout';
import { COOLDOWN_SECONDS, makeNeutronBattery, type WeaponHud } from '@/components/planet-world/neutron-battery';
import { findFighter } from '@/lib/fighters';
import { readSelectedShip, shipAgility } from '@/lib/ship-selection';
import { makeDeepSky, makeStarCorona, makeStarSurfaceMaterial } from '@/components/planet-world/space-effects';
import type { PlanetSystemSpec, StarClass } from '@/lib/planet-system-catalog';
import { STAR_PROFILES } from '@/lib/planet-system-catalog';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import {
  FREE_FLIGHT_DELTA_V_BUDGET_KM_S,
  FREE_FLIGHT_ENGINE_ACCELERATION_KM_S2,
  FREE_FLIGHT_REFERENCE_MOON_DISTANCE_KM,
  FREE_FLIGHT_REFERENCE_MOON_MU_KM3_S2,
  FREE_FLIGHT_REFERENCE_MOON_RADIUS_KM,
  FREE_FLIGHT_REFERENCE_PLANET_MU_KM3_S2,
  FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM,
  FREE_FLIGHT_START_ALTITUDE_KM,
  FREE_FLIGHT_MAX_CRUISE_SPEED_KM_S,
  FREE_FLIGHT_SPEED_OF_LIGHT_KM_S,
  createInitialFreeFlightMotionState,
  findSphereImpactKm,
  stepFreeFlightCruise,
  stepFreeFlightMotion,
  type FreeFlightMotionState,
  type GravitySource,
  type SphereObstacle,
} from '@/lib/planet-free-flight-physics';
import { getDirectionPointer } from '@/lib/planet-free-flight-pointer';
import ApproachPanel, { type AirHud } from '@/components/planet-world/ApproachPanel';
import { buildCityObstacles } from '@/lib/planet-city-obstacles';
import FighterHud from '@/components/planet-world/FighterHud';
import { FIGHTER_LIMITS, stallSpeedOf } from '@/lib/fighter-flight';
import HarborPanel from '@/components/planet-world/HarborPanel';
import { makeReliefSource } from '@/components/planet-world/relief-texture';
import { loadEarthlikeTexture } from '@/components/planet-world/earthlike-surface';
import { floatClearance } from '@/components/planet-world/flotation';
import { makeHarbor, type HarborHud } from '@/components/planet-world/harbor-sequence';
import { makeSurfaceWorld } from '@/components/planet-world/surface-world';
import { approachGuidance } from '@/lib/planet-approach-guidance';
import {
  ATMOSPHERE_ENTRY_ALTITUDE_KM,
  approachState, canyonStartState, isOverLandRunway, landApproachState,
  enterAtmosphere,
  heightAboveGroundKm,
  isAtPortal,
  makeAirport,
  noseDirection,
  runwayCoordinates,
  speedLimitKmS,
  stepAtmosphericFlight,
  type FlightState,
} from '@/lib/planet-spaceport';
import type { ShipId } from '@/lib/ship-selection';
import { notchCommand, notchLabel, stepNotchInput } from '@/lib/planet-throttle';

type Props = {
  system: PlanetSystemSpec;
  starClass: StarClass | null;
  stage: number;
  onExit: () => void;
};

type CameraMode = 'cockpit' | 'chase' | 'inspection';
type HudState = {
  speed: number;
  altitude: number;
  acceleration: number;
  moonDistance: number | null;
  deltaV: number;
  status: string;
};

const KM_PER_SCENE_UNIT = 1_000;
const metersToSceneUnits = (meters: number) => meters / (KM_PER_SCENE_UNIT * 1_000);
const CRAFT_LENGTH_METERS = 1_000; // Nose to nozzle.
/** Fighters are drawn at their real length (about 19 m) against the 1 km spacecraft. */
// Landing is being tried out on this world first.
const hasSpaceport = (planetId: string, stage: number) => planetId === 'planet-006' && stage >= 4;

function seeded(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1_664_525 + 1_013_904_223) >>> 0;
    return value / 4_294_967_296;
  };
}

function makePlanetTexture(seed: number, atmosphereColor: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  const random = seeded(seed + 2_037);
  const ocean = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  ocean.addColorStop(0, '#102e49');
  ocean.addColorStop(0.48, '#176078');
  ocean.addColorStop(1, '#071d37');
  context.fillStyle = ocean;
  context.fillRect(0, 0, canvas.width, canvas.height);

  const land = ['#6f9674', '#8f9b72', '#b1a17d', '#466f65', '#a9a078'];
  for (let continent = 0; continent < 18; continent += 1) {
    const centerX = random() * canvas.width;
    const centerY = canvas.height * (0.18 + random() * 0.64);
    const radiusX = 25 + random() * 115;
    const radiusY = 16 + random() * 74;
    context.beginPath();
    for (let point = 0; point <= 80; point += 1) {
      const angle = point / 80 * Math.PI * 2;
      const irregular = 0.76 + random() * 0.24 + Math.sin(angle * 5 + continent) * 0.08;
      const x = centerX + Math.cos(angle) * radiusX * irregular;
      const y = centerY + Math.sin(angle) * radiusY * irregular;
      if (point === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.fillStyle = land[Math.floor(random() * land.length)];
    context.fill();
    context.strokeStyle = 'rgba(202,221,175,0.22)';
    context.lineWidth = 3;
    context.stroke();
  }

  for (let cloud = 0; cloud < 260; cloud += 1) {
    const x = random() * canvas.width;
    const y = random() * canvas.height;
    context.save();
    context.translate(x, y);
    context.rotate((random() - 0.5) * 0.45);
    context.fillStyle = 'rgba(239,247,255,' + (0.018 + random() * 0.075).toFixed(3) + ')';
    context.beginPath();
    context.ellipse(0, 0, 12 + random() * 95, 2 + random() * 15, 0, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  const tint = new THREE.Color(atmosphereColor);
  context.fillStyle = 'rgba(' + Math.round(tint.r * 255) + ',' + Math.round(tint.g * 255) + ',' + Math.round(tint.b * 255) + ',0.035)';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 8;
  return texture;
}


function makeCloudTexture(seed: number) {
  const width = 1536;
  const height = 768;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return new THREE.CanvasTexture(canvas);
  let state = (seed + 97) >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const size = 256;
  const lattice = Float32Array.from({ length: size * size }, () => random());
  // Value noise whose longitude wraps around the planet after `across` cells.
  const noise = (lon: number, lat: number, across: number, down: number) => {
    const px = lon * across;
    const py = lat * down;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const wrap = (index: number) => ((index % across) + across) % across;
    const at = (ix: number, iy: number) => lattice[(Math.min(size - 1, Math.max(0, iy)) * size + wrap(ix) % size)];
    const a = at(x0, y0);
    const b = at(x0 + 1, y0);
    const c = at(x0, y0 + 1);
    const d = at(x0 + 1, y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  const gauss = (value: number, centre: number, spread: number) => Math.exp(-(((value - centre) / spread) ** 2));
  // Depressions: spiral storms in the westerly belts of both hemispheres, a few at high latitude.
  const storms = Array.from({ length: 11 }, (_, index) => {
    const north = index % 2 === 0;
    const latitude = (0.55 + random() * 0.5) * (north ? 1 : -1);
    return { lon: random() * Math.PI * 2, lat: latitude, reach: 0.18 + random() * 0.18, spin: north ? 1 : -1, power: 0.7 + random() * 0.6 };
  });
  const image = context.createImageData(width, height);
  for (let y = 0; y < height; y += 1) {
    const lat = (0.5 - (y + 0.5) / height) * Math.PI;
    const squeeze = Math.max(0.12, Math.cos(lat));
    for (let x = 0; x < width; x += 1) {
      const lon = ((x + 0.5) / width) * Math.PI * 2;
      // Wind bends the sampling point: storms twist it, the jets shear it.
      let sampleLon = lon;
      let sampleLat = lat;
      let storm = 0;
      for (const centre of storms) {
        let dLon = lon - centre.lon;
        dLon -= Math.round(dLon / (Math.PI * 2)) * Math.PI * 2;
        const dx = dLon * Math.max(0.3, Math.cos(centre.lat));
        const dy = lat - centre.lat;
        const r = Math.hypot(dx, dy) / centre.reach;
        if (r > 2.6) continue;
        const twist = centre.spin * centre.power * 3.1 * Math.exp(-r * r * 0.55) * smoothstep(2.6, 1.7, r);
        const cos = Math.cos(twist);
        const sin = Math.sin(twist);
        sampleLon += ((dx * cos - dy * sin) - dx) / Math.max(0.3, Math.cos(centre.lat));
        sampleLat += (dx * sin + dy * cos) - dy;
        storm = Math.max(storm, Math.exp(-r * r * 0.5) * centre.power);
      }
      const u = (((sampleLon / (Math.PI * 2)) % 1) + 1) % 1;
      const v = Math.min(0.999, Math.max(0.001, 0.5 - sampleLat / Math.PI));
      // Big swells first, then the ragged detail, warped by a slower noise.
      const warpU = (noise(u, v, 8, 6) - 0.5) * 0.05;
      const warpV = (noise(u + 0.37, v, 9, 6) - 0.5) * 0.06;
      let amount = 0;
      let weight = 0;
      let strength = 1;
      for (let octave = 0; octave < 7; octave += 1) {
        const across = 6 * 2 ** octave;
        amount += noise(u + warpU, v + warpV, across, Math.max(2, across / 3)) * strength;
        weight += strength;
        strength *= 0.6;
      }
      amount = Math.min(1, Math.max(0, (amount / weight - 0.5) * 2.7 + 0.5));
      const absLat = Math.abs(lat);
      // Cover by latitude: a narrow band of storm cloud at the equator, clear subtropical belts,
      // broad cloud under the westerly storm tracks and over the poles.
      let cover = 0.4 + gauss(absLat, 0.04, 0.1) * 0.3 - gauss(absLat, 0.45, 0.14) * 0.34
        + gauss(absLat, 0.98, 0.26) * 0.26 + smoothstep(1.25, 1.5, absLat) * 0.06 + storm * 0.3;
      cover = Math.min(0.78, Math.max(0.0, cover));
      // Trade-wind cumulus: small scattered cells in the belts between the equator and the dry zones.
      const cells = noise(u, v, 180, 70) * 0.55 + noise(u, v, 90, 36) * 0.45;
      const trades = gauss(absLat, 0.27, 0.12) * (1 - storm);
      const threshold = 0.84 - cover * 0.46;
      // Ragged cumulus edges and lumpy tops from fine noise.
      const fine = noise(u + warpU, v + warpV, 220, 90) * 0.55 + noise(u, v, 440, 180) * 0.45;
      const edge = (fine - 0.5) * 0.22;
      let density = smoothstep(threshold + edge, threshold + 0.07 + edge, amount);
      density = Math.max(density, smoothstep(0.64, 0.78, cells) * trades * 0.8);
      // Thin cloud is greyer, thick cloud tops are bright white.
      const bright = 140 + Math.round(115 * (0.55 * smoothstep(threshold, threshold + 0.4, amount) + 0.45 * smoothstep(0.25, 0.75, fine)));
      const at4 = (y * width + x) * 4;
      image.data[at4] = Math.min(255, bright);
      image.data[at4 + 1] = Math.min(255, bright + 2);
      image.data[at4 + 2] = 255;
      image.data[at4 + 3] = Math.round(255 * Math.min(1, density));
    }
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function smoothstep(low: number, high: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function makeAtmosphere(radius: number, color: string) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.035, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { uAtmosphereColor: { value: new THREE.Color(color) } },
      vertexShader: [
        '#include <common>',
        '#include <logdepthbuf_pars_vertex>',
        'varying vec3 vNormal;',
        'varying vec3 vViewDirection;',
        'void main(){',
        '  vec4 worldPosition = modelMatrix * vec4(position, 1.0);',
        '  vNormal = normalize(mat3(modelMatrix) * normal);',
        '  vViewDirection = normalize(cameraPosition - worldPosition.xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * worldPosition;',
        '  #include <logdepthbuf_vertex>',
        '}',
      ].join('\n'),
      fragmentShader: [
        '#include <common>',
        '#include <logdepthbuf_pars_fragment>',
        'uniform vec3 uAtmosphereColor;',
        'varying vec3 vNormal;',
        'varying vec3 vViewDirection;',
        'void main(){',
        '  #include <logdepthbuf_fragment>',
        '  float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDirection)), 0.0), 2.25);',
        '  float alpha = smoothstep(0.03, 0.92, rim) * 0.34;',
        '  gl_FragColor = vec4(uAtmosphereColor, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
}

function formatDistance(km: number) {
  if (km >= 1_000_000) return (km / 1_000_000).toFixed(2) + ' M km';
  if (km >= 10_000) return Math.round(km).toLocaleString('ja-JP') + ' km';
  return km.toFixed(1) + ' km';
}

function formatSpeed(speedKmS: number) {
  if (speedKmS >= 1_000) return Math.round(speedKmS).toLocaleString('ja-JP') + ' km/s';
  return speedKmS.toFixed(2) + ' km/s';
}

function formatLightFraction(speedKmS: number) {
  return (speedKmS / FREE_FLIGHT_SPEED_OF_LIGHT_KM_S).toFixed(3) + ' c';
}

function formatAcceleration(metersPerSecond2: number) {
  if (metersPerSecond2 >= 10_000) return Math.round(metersPerSecond2 / 1_000).toLocaleString('ja-JP') + ' km/s²';
  return metersPerSecond2.toFixed(2) + ' m/s²';
}

// Letters are read from the physical key so Japanese input modes do not swallow them.
function flightKey(event: KeyboardEvent) {
  return /^Key[A-Z]$/.test(event.code) ? event.code.slice(3).toLowerCase() : event.key.toLowerCase();
}

function VirtualStick({ stickRef }: { stickRef: MutableRefObject<{ x: number; y: number; active: boolean }> }) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const move = (event: { clientX: number; clientY: number }) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const radius = rect.width / 2;
    let dx = (event.clientX - (rect.left + radius)) / radius;
    let dy = (event.clientY - (rect.top + radius)) / radius;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    stickRef.current = { x: dx, y: dy, active: true };
    if (knobRef.current) knobRef.current.style.transform = `translate(${dx * radius * 0.62}px, ${dy * radius * 0.62}px)`;
  };
  const release = () => {
    stickRef.current = { x: 0, y: 0, active: false };
    if (knobRef.current) knobRef.current.style.transform = 'translate(0px, 0px)';
  };
  return (
    <div
      ref={baseRef}
      data-testid="virtual-stick"
      aria-label="仮想スティック（ドラッグで操縦）"
      onPointerDown={(event) => { event.preventDefault(); try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* optional */ } move(event); }}
      onPointerMove={(event) => { if (stickRef.current.active) move(event); }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(event) => event.preventDefault()}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTapHighlightColor: 'transparent' }}
      className="pointer-events-auto relative h-[clamp(96px,16vh,150px)] w-[clamp(96px,16vh,150px)] shrink-0 touch-none select-none rounded-full border border-cyan-200/30 bg-slate-950/45 backdrop-blur-sm"
    >
      <span className="pointer-events-none absolute left-1/2 top-1 -translate-x-1/2 text-[8px] font-black text-cyan-200/70">↑ 機首上げ</span>
      <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 text-[8px] font-black text-cyan-200/70">機首下げ ↓</span>
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-px w-3/4 -translate-x-1/2 bg-cyan-200/15" />
      <div className="pointer-events-none absolute left-1/2 top-1/2 h-3/4 w-px -translate-y-1/2 bg-cyan-200/15" />
      <div ref={knobRef} className="pointer-events-none absolute left-1/2 top-1/2 -ml-[22%] -mt-[22%] h-[44%] w-[44%] rounded-full border border-cyan-100/60 bg-cyan-300/35 shadow-[0_0_14px_rgba(103,232,249,.35)]" />
    </div>
  );
}

function ControlButton({
  label,
  keyName,
  keysRef,
}: {
  label: string;
  keyName: string;
  keysRef: MutableRefObject<Set<string>>;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
        keysRef.current.add(keyName);
      }}
      onPointerUp={() => keysRef.current.delete(keyName)}
      onLostPointerCapture={() => keysRef.current.delete(keyName)}
      onPointerCancel={() => keysRef.current.delete(keyName)}
      onContextMenu={(event) => event.preventDefault()}
      onSelectCapture={(event) => event.preventDefault()}
      onDragStart={(event) => event.preventDefault()}
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none', WebkitTapHighlightColor: 'transparent' }}
      className="touch-none select-none rounded-lg border border-cyan-100/15 bg-slate-900/85 px-2.5 py-2 text-[10px] font-black text-cyan-50 active:bg-cyan-300 active:text-slate-950"
    >
      {label}
    </button>
  );
}

export default function FreeFlightSimulator({ system, starClass, stage, onExit }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const keysRef = useRef<Set<string>>(new Set());
  const pointerRef = useRef<HTMLDivElement>(null);
  const pointerArrowRef = useRef<HTMLSpanElement>(null);
  const pointerRingRef = useRef<HTMLSpanElement>(null);
  const pointerLabelRef = useRef<HTMLSpanElement>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [hud, setHud] = useState<HudState>({
    speed: 0,
    altitude: FREE_FLIGHT_START_ALTITUDE_KM,
    acceleration: 0,
    moonDistance: system.moonCount > 0 ? FREE_FLIGHT_REFERENCE_MOON_DISTANCE_KM : null,
    deltaV: FREE_FLIGHT_DELTA_V_BUDGET_KM_S,
    status: '軌道投入済み · 慣性飛行',
  });
  const [notch, setNotch] = useState(0);
  const [armed, setArmed] = useState(false);
  const [missileBay, setMissileBay] = useState(false);
  const [hasBurner, setHasBurner] = useState(true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [combatHud, setCombatHud] = useState<CombatHudData | null>(null);
  const modeRef = useRef<Mode | null>(null);
  const [mode, setMode] = useState<Mode>('free');
  const stickRef = useRef({ x: 0, y: 0, active: false });
  const chargeBarRef = useRef<HTMLDivElement>(null);
  const chargeLabelRef = useRef<HTMLSpanElement>(null);
  const mediumBarRef = useRef<HTMLDivElement>(null);
  const mediumLabelRef = useRef<HTMLSpanElement>(null);
  const walkRef = useRef(false);
  const boardRef = useRef<ShipId | 'own' | null>(null);
  const cameraModeRef = useRef<CameraMode>('chase');
  const inspectionRef = useRef({ yaw: 0.6, pitch: 0.35, distance: metersToSceneUnits(2_100) });
  const [air, setAir] = useState<AirHud | null>(null);
  const approachRef = useRef(false);
  const canyonRef = useRef(false);
  const dockRef = useRef(false);
  const departRef = useRef(false);
  const fadeRef = useRef<HTMLDivElement>(null);
  const [harborHud, setHarborHud] = useState<HarborHud | null>(null);
  const [daytime, setDaytime] = useState(true);
  const daytimeRef = useRef(true);
  const landable = hasSpaceport(system.id, stage);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    } catch {
      setHud((current) => ({ ...current, status: 'この端末ではWebGLを初期化できません' }));
      return;
    }

    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor('#030711', 1);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(72, width / height, 0.000000001, 340_000);
    camera.position.set(0, 0.5, 10);
    const resources: Array<{ dispose: () => void }> = [];
    scene.add(makeDeepSky(Number.parseInt(system.id.slice(-3), 10) || 1, resources));

    const planetRadiusKm = FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM;
    const planetRadius = planetRadiusKm / KM_PER_SCENE_UNIT;
    const numericPlanetId = Number.parseInt(system.id.slice(-3), 10) || 1;
    const fallbackTexture = makePlanetTexture(numericPlanetId, system.atmosphereColor);
    let planetMaterial: THREE.MeshStandardMaterial;
    const reliefSource = makeReliefSource();
    resources.push({ dispose: reliefSource.dispose });
    const planetTexture = loadEarthlikeTexture(getPlanetSurfaceTextureUrl(system.id), () => {
      planetMaterial.map = fallbackTexture;
      planetMaterial.needsUpdate = true;
    }, reliefSource.fill);
    planetTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
    planetMaterial = new THREE.MeshStandardMaterial({
      map: planetTexture,
      roughness: 0.9,
      metalness: 0.025,
      emissive: system.rogue ? '#291c48' : '#000000',
      emissiveIntensity: system.rogue ? 0.025 : 0,
    });
    applyPlanetSurfaceDetail(planetMaterial, numericPlanetId);
    const civilization = getPlanetCivilizationMap(system.id, system.name, stage);
    const cityTexture = makeCityLightsTexture(civilization.cities);
    const citySun = new THREE.Vector3(149_597_870.7, 0, -80_000_000).normalize();
    applyCityLights(planetMaterial, cityTexture, starClass ? [citySun] : []);
    resources.push(cityTexture);
    const planetGeometry = new THREE.SphereGeometry(planetRadius, 160, 128);
    const planet = new THREE.Mesh(planetGeometry, planetMaterial);
    planet.name = system.name + ' · reference planet';
    scene.add(planet);
    resources.push(planetGeometry, planetMaterial, planetTexture, fallbackTexture);

    const cloudTexture = makeCloudTexture(numericPlanetId);
    const cloudMaterial = new THREE.MeshStandardMaterial({
      map: cloudTexture,
      transparent: true,
      opacity: 0.9,
      color: '#ffffff',
      emissive: '#dfe9ff',
      emissiveIntensity: 0.12,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
    });
    // Winds carry the cloud: trade winds blow it west near the equator, the westerlies carry it east
    // in the middle latitudes, and the polar easterlies push it west again near the poles.
    const windClock = { value: 0 };
    cloudMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uWindClock = windClock;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uWindClock;
          float zonalWind(float lat) {
            float a = abs(lat);
            float belts = -cos(3.0 * lat) * (1.0 - smoothstep(1.05, 1.25, a));
            return belts * 0.6 - 0.45 * smoothstep(1.05, 1.4, a);
          }`)
        .replace('#include <map_fragment>', `
          vec2 windUv = vMapUv;
          windUv.x -= zonalWind((vMapUv.y - 0.5) * 3.14159265) * uWindClock;
          // The flow also meanders north and south as it goes.
          windUv.y += sin(windUv.x * 18.8496 + uWindClock * 40.0) * 0.004 * (1.0 - abs(vMapUv.y - 0.5) * 1.6);
          vec4 cloudTexel = texture2D(map, windUv);
          cloudTexel.rgb *= vec3(1.18, 1.3, 1.5);
          diffuseColor *= cloudTexel;`);
    };
    const clouds = new THREE.Mesh(new THREE.SphereGeometry(planetRadius * 1.012, 128, 96), cloudMaterial);
    scene.add(clouds);
    resources.push(clouds.geometry, cloudMaterial, cloudTexture);

    const atmosphere = makeAtmosphere(planetRadius, system.atmosphereColor);
    scene.add(atmosphere);
    resources.push(atmosphere.geometry, atmosphere.material);

    const orbitRadius = (planetRadiusKm + FREE_FLIGHT_START_ALTITUDE_KM) / KM_PER_SCENE_UNIT;
    const orbitPoints: THREE.Vector3[] = [];
    for (let index = 0; index < 192; index += 1) {
      const angle = index / 192 * Math.PI * 2;
      orbitPoints.push(new THREE.Vector3(Math.cos(angle) * orbitRadius, 0, Math.sin(angle) * orbitRadius));
    }
    const orbitGeometry = new THREE.BufferGeometry().setFromPoints(orbitPoints);
    const orbitMaterial = new THREE.LineBasicMaterial({ color: '#a9eaff', transparent: true, opacity: 0.34 });
    scene.add(new THREE.LineLoop(orbitGeometry, orbitMaterial));
    resources.push(orbitGeometry, orbitMaterial);

    const moonPositionsKm = [
      { x: -FREE_FLIGHT_REFERENCE_MOON_DISTANCE_KM, y: 0, z: 0 },
      { x: 0, y: FREE_FLIGHT_REFERENCE_MOON_DISTANCE_KM * 1.36, z: 0 },
      { x: 0, y: 0, z: FREE_FLIGHT_REFERENCE_MOON_DISTANCE_KM * 1.78 },
    ];
    const moonMeshes: THREE.Mesh[] = [];
    const starPositionKm = { x: 149_597_870.7, y: 0, z: -80_000_000 };
    const gravitySources: GravitySource[] = [{
      positionKm: { x: 0, y: 0, z: 0 },
      gravitationalParameterKm3S2: FREE_FLIGHT_REFERENCE_PLANET_MU_KM3_S2,
    }];
    if (system.moonCount > 0) {
      moonPositionsKm.slice(0, system.moonCount).forEach((positionKm, index) => {
        const radiusKm = [FREE_FLIGHT_REFERENCE_MOON_RADIUS_KM, 1_120, 780][index];
        const moonGeometry = new THREE.SphereGeometry(radiusKm / KM_PER_SCENE_UNIT, 64, 48);
        const moonMaterial = new THREE.MeshStandardMaterial({
          color: ['#b7bdc5', '#c8b99e', '#a6b5c6'][index],
          roughness: 0.97,
          metalness: 0.01,
        });
        applyMoonSurfaceDetail(moonMaterial, numericPlanetId + index * 31);
        const moon = new THREE.Mesh(moonGeometry, moonMaterial);
        moon.position.set(positionKm.x / KM_PER_SCENE_UNIT, positionKm.y / KM_PER_SCENE_UNIT, positionKm.z / KM_PER_SCENE_UNIT);
        moon.userData.index = index;
        scene.add(moon);
        moonMeshes.push(moon);
        resources.push(moonGeometry, moonMaterial);
        if (index === 0) {
          gravitySources.push({
            positionKm,
            gravitationalParameterKm3S2: FREE_FLIGHT_REFERENCE_MOON_MU_KM3_S2,
          });
        }
      });
    }

    const starProfile = starClass ? STAR_PROFILES[starClass] : null;
    const starPosition = new THREE.Vector3(starPositionKm.x / KM_PER_SCENE_UNIT, starPositionKm.y / KM_PER_SCENE_UNIT, starPositionKm.z / KM_PER_SCENE_UNIT);
    let star: THREE.Mesh | null = null;
    const stellarEffects: Array<{ update: (seconds: number) => void }> = [];
    if (starProfile && starClass) {
      const starMassSolar: Record<StarClass, number> = { M: 0.25, K: 0.7, G: 1, F: 1.35, A: 2.1, B: 7.5, DA: 0.6 };
      const starMu = 132_712_440_018 * starMassSolar[starClass];
      gravitySources.push({ positionKm: starPositionKm, gravitationalParameterKm3S2: starMu });
      const starRadiusKm = 695_700 * (starClass === 'DA' ? 0.012 : starProfile.radius);
      const starRadius = starRadiusKm / KM_PER_SCENE_UNIT;
      const starGeometry = new THREE.SphereGeometry(starRadius, 160, 120);
      const starSurface = makeStarSurfaceMaterial(starProfile.lightColor, 4_721, resources);
      star = new THREE.Mesh(starGeometry, starSurface.material);
      star.position.copy(starPosition);
      star.name = 'Distant self-luminous star';
      scene.add(star);
      resources.push(starGeometry);
      const corona = makeStarCorona(starRadius, starRadius * 1.8, starProfile.color, 8_413, resources);
      corona.mesh.position.copy(starPosition);
      scene.add(corona.mesh);
      stellarEffects.push(starSurface, corona);
      const starLight = new THREE.DirectionalLight(starProfile.lightColor, 1.55);
      starLight.position.copy(starPosition);
      scene.add(starLight);
    }
    const obstacles: SphereObstacle[] = [
      // With a spaceport, a fast descent stops at the top of the atmosphere and flies on from there.
      { positionKm: { x: 0, y: 0, z: 0 }, radiusKm: FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM + (hasSpaceport(system.id, stage) ? ATMOSPHERE_ENTRY_ALTITUDE_KM : 0.5) },
      ...moonMeshes.map((_, index) => ({
        positionKm: moonPositionsKm[index],
        radiusKm: [FREE_FLIGHT_REFERENCE_MOON_RADIUS_KM, 1_120, 780][index] + 0.5,
      })),
    ];
    if (starProfile && starClass) {
      obstacles.push({ positionKm: starPositionKm, radiusKm: 695_700 * (starClass === 'DA' ? 0.012 : starProfile.radius) * 1.05 });
    }
    scene.add(new THREE.AmbientLight('#92a8c8', system.rogue ? 0.045 : 0.012));

    // The same vessel as the star voyage, scaled down for piloting.
    const craft = makeVessel(renderer, resources);
    const fighter = findFighter(readSelectedShip());
    const sizeRatio = fighter ? fighter.length / CRAFT_LENGTH_METERS : 1;
    const canBurn = fighter?.afterburner ?? true;
    // Cameras stay close enough to see a small craft.
    const camK = sizeRatio < 1 ? 0.06 : 1;
    const isFighter = sizeRatio < 1;
    // Fly-by-wire pilot state: smoothed stick, gear and flap selection, edge detection for the toggle keys.
    const pilot = { pitch: 0, roll: 0, yaw: 0, gearDown: false, flapsTarget: 0, wasG: false, wasF: false, padHeld: new Set<string>() };
    const PAD_KEYS: Record<number, string> = { 0: 'g', 1: 'f', 2: 'b', 3: 'v', 4: 'k', 5: 'm', 6: ' ', 7: 'j', 8: 'x', 9: 'c', 12: 'o', 13: 'l' };
    const readPad = () => {
      const pad = typeof navigator !== 'undefined' && navigator.getGamepads ? Array.from(navigator.getGamepads()).find((item) => item && item.connected) : null;
      const curve = (value: number) => { const m = Math.abs(value); return m < 0.12 ? 0 : Math.sign(value) * ((m - 0.12) / 0.88) ** 1.5; };
      const keys = keysRef.current;
      if (!pad) { pilot.padHeld.forEach((key) => keys.delete(key)); pilot.padHeld.clear(); return { pitch: 0, roll: 0, yaw: 0, active: false }; }
      Object.entries(PAD_KEYS).forEach(([index, key]) => {
        const down = Boolean(pad.buttons[Number(index)]?.pressed);
        if (down) { keys.add(key); pilot.padHeld.add(key); } else if (pilot.padHeld.has(key)) { keys.delete(key); pilot.padHeld.delete(key); }
      });
      return { pitch: -curve(pad.axes[1] ?? 0), roll: curve(pad.axes[0] ?? 0), yaw: -curve(pad.axes[2] ?? 0), active: true };
    };
    craft.scale.setScalar(metersToSceneUnits(CRAFT_LENGTH_METERS) * sizeRatio / VOYAGE_SCALE.spacecraftLength);
    scene.add(craft);
    // コンカラニステラ and the red explorer carry neutron guns.
    const agility = shipAgility(readSelectedShip());
    const layout = weaponLayoutOf(readSelectedShip());
    const battery = layout && !isFighter ? makeNeutronBattery(craft, resources, layout) : null;
    setArmed(Boolean(battery));
    setMissileBay(isFighter);
    setCombatHud(null);
    setMode('free');
    setHasBurner(canBurn);
    let systems: ReturnType<typeof makeFighterSystems> | null = null;
    const showGun = (hud: WeaponHud, cooldownSeconds: number, bar: HTMLDivElement | null, label: HTMLSpanElement | null, name: string) => {
      const { charge, state, cooldown } = hud;
      if (bar) bar.style.width = (state === 'cooling' ? (1 - cooldown / cooldownSeconds) * 100 : state === 'firing' ? 0 : charge * 100).toFixed(1) + '%';
      if (label) {
        const text = state === 'full' ? name + '：キーを離して発射' : state === 'charging' ? name + ' チャージ中…' : state === 'firing' ? name + ' 発射！' : state === 'cooling' ? name + ' 冷却中' : name + ' 待機';
        if (label.textContent !== text) label.textContent = text;
      }
    };
    const fireWeapons = (dt: number, seconds: number, cam: THREE.Camera, keys: Set<string>) => {
      if (!battery) return;
      battery.update(dt, seconds, cam, { small: keys.has('j'), medium: keys.has('m'), big: keys.has('k') });
      const { medium, big } = battery.hud();
      showGun(medium, COOLDOWN_SECONDS.medium, mediumBarRef.current, mediumLabelRef.current, '中砲');
      showGun(big, COOLDOWN_SECONDS.big, chargeBarRef.current, chargeLabelRef.current, '特大砲');
    };

    const capital = civilization.cities[0];
    // Fighters never leave the atmosphere, so a planet without a spaceport lends them a training field.
    const airport = hasSpaceport(system.id, stage) && capital ? makeAirport(capital.id, capital.name + '空港', capital.lat, capital.lon)
      : isFighter ? makeAirport('training', system.name + '演習飛行場', capital?.lat ?? 20, capital?.lon ?? 0) : null;
    const landing = airport ? { clearance: floatClearance(craft) * sizeRatio } : null;
    const surfaceCamera = new THREE.PerspectiveCamera(72, width / height, 0.002, 12_000);
    let world: ReturnType<typeof makeSurfaceWorld> | null = null;
    let flight: FlightState | null = null;
    let bank = 0;
    const flightOrientation = new THREE.Quaternion();
    // Set while the ship is being taken to, kept in, or brought out of the berths.
    let harbor: ReturnType<typeof makeHarbor> | null = null;
    let berthing = false;
    // The city's buildings as solids, built from the same layout the ground view draws.
    let cityBuildings: ReturnType<typeof buildCityObstacles> | null = null;
    const toVector = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
    const orientationOf = (state: FlightState) => {
      const nose = toVector(noseDirection(state));
      const right = toVector(state.heading).cross(toVector(state.position).normalize()).normalize();
      const top = new THREE.Vector3().crossVectors(right, nose).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, top, nose.negate()));
    };
    /** Moves the ship from orbital flight into the surface scene. */
    const beginFlight = (state: FlightState) => {
      if (!airport) return;
      // The ground map has to line up with the orbit view.
      world ??= makeSurfaceWorld({
        airport, surfaceUrl: getPlanetSurfaceTextureUrl(system.id), atmosphereColor: system.atmosphereColor,
        planetNumber: numericPlanetId, stage, compact: mount.clientWidth < 700, relief: reliefSource.texture, resources,
      });
      const compactCity = mount.clientWidth < 700;
      cityBuildings ??= buildCityObstacles(airport, numericPlanetId, stage, compactCity ? 3 : 5, compactCity ? 3_500 : 9_000);
      // The orbit view and the surface view are two renderings of one descent: dip through black between them.
      if (fadeRef.current) fadeRef.current.style.opacity = '0.85';
      flight = state;
      pilot.gearDown = false;
      pilot.flapsTarget = 0;
      bank = 0;
      flightOrientation.copy(orientationOf(state));
      craft.scale.setScalar(sizeRatio / VOYAGE_SCALE.spacecraftLength);
      world.scene.add(craft);
    };
    const leaveFlight = (state: FlightState) => {
      const nose = noseDirection(state);
      const speed = Math.max(9, state.speed);
      motion = { ...motion, positionKm: state.position, velocityKmS: { x: nose.x * speed, y: nose.y * speed, z: nose.z * speed } };
      craft.quaternion.copy(orientationOf(state));
      chaseOrientation.copy(craft.quaternion);
      if (fadeRef.current) fadeRef.current.style.opacity = '0.85';
      craft.scale.setScalar(metersToSceneUnits(CRAFT_LENGTH_METERS) * sizeRatio / VOYAGE_SCALE.spacecraftLength);
      scene.add(craft);
      cruising = true;
      flight = null;
      setAir(null);
    };

    let motion: FreeFlightMotionState = createInitialFreeFlightMotionState();
    const shipPosition = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const thrustDirection = new THREE.Vector3();
    const localThrust = new THREE.Vector3();
    const cameraTarget = new THREE.Vector3();
    const cameraOffset = new THREE.Vector3();
    const acceleration = new THREE.Vector3();
    // Nose along the orbital velocity, belly toward the planet.
    const initialForward = new THREE.Vector3(motion.velocityKmS.x, motion.velocityKmS.y, motion.velocityKmS.z).normalize();
    const initialUp = new THREE.Vector3(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z).normalize();
    const initialRight = new THREE.Vector3().crossVectors(initialForward, initialUp);
    craft.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(initialRight, initialUp, initialForward.clone().negate()));
    const chaseOrientation = craft.quaternion.clone();
    const chaseUp = new THREE.Vector3();
    const chaseForward = new THREE.Vector3();
    let cruising = false;
    const notchState = { notch: 0, heldFor: 0, last: 0 };
    let shownNotch = 0;
    const publishNotch = (value: number) => {
      if (value !== shownNotch) { shownNotch = value; setNotch(value); }
    };
    let impactNoticeUntil = 0;
    const planetInView = new THREE.Vector3();

    // Moved directly in the DOM so the marker follows every frame without re-rendering React.
    const eye = new THREE.Vector3();
    const updatePlanetPointer = () => {
      const marker = pointerRef.current;
      const arrow = pointerArrowRef.current;
      const ring = pointerRingRef.current;
      const label = pointerLabelRef.current;
      if (!marker || !arrow || !ring || !label) return;
      camera.updateMatrixWorld();
      planetInView.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
      let view = camera;
      if (flight && airport) {
        // The surface scene is drawn around its camera, so the airport is placed the same way.
        view = surfaceCamera;
        view.updateMatrixWorld();
        planetInView.set(airport.up.x, airport.up.y, airport.up.z).multiplyScalar(FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM)
          .sub(eye).applyMatrix4(view.matrixWorldInverse);
      }
      const pointer = getDirectionPointer(planetInView, view.fov, view.aspect);
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      // Off screen, the arrow rides an ellipse around the ship, clear of the HUD panels.
      const left = pointer.onScreen ? (pointer.x + 1) / 2 * width : width * (0.5 + Math.cos(pointer.angle) * 0.27);
      const vertical = Math.sin(pointer.angle);
      // Downward there is only a narrow gap between the ship and the controls.
      const reach = vertical > 0 ? (height > width ? 0.17 : 0.27) : 0.24;
      const top = pointer.onScreen ? (1 - pointer.y) / 2 * height : height * (0.45 + vertical * reach);
      label.style.top = !pointer.onScreen && vertical > 0.5 ? '-38px' : '24px';
      marker.style.transform = 'translate(' + left.toFixed(1) + 'px,' + top.toFixed(1) + 'px)';
      marker.style.visibility = 'visible';
      marker.dataset.state = pointer.onScreen ? 'onscreen' : 'offscreen';
      ring.style.display = pointer.onScreen ? 'block' : 'none';
      arrow.style.display = pointer.onScreen ? 'none' : 'block';
      arrow.style.transform = 'translate(-50%,-50%) rotate(' + pointer.angle.toFixed(3) + 'rad)';
      const altitude = Math.max(0, Math.hypot(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z) - FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM);
      const text = flight && airport
        ? airport.name + (pointer.behind ? '（後方）' : '') + ' ' + formatDistance(runwayCoordinates(airport, flight.position).distance)
        : system.name + (pointer.behind ? '（後方）' : '') + ' ' + formatDistance(altitude);
      if (label.textContent !== text) label.textContent = text;
    };

    let frame = 0;
    let alive = true;
    let lastFrameTime = performance.now();
    let lastHudTime = 0;
    let elapsed = 0;
    let activePointer: number | null = null;
    let pointerX = 0;
    let pointerY = 0;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const key = flightKey(event);
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
      keysRef.current.add(key);
    };
    const onKeyUp = (event: KeyboardEvent) => keysRef.current.delete(flightKey(event));
    const onWindowBlur = () => keysRef.current.clear();

    const onPointerDown = (event: PointerEvent) => {
      if (cameraModeRef.current !== 'inspection') return;
      activePointer = event.pointerId;
      pointerX = event.clientX;
      pointerY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (activePointer !== event.pointerId || cameraModeRef.current !== 'inspection') return;
      const dx = event.clientX - pointerX;
      const dy = event.clientY - pointerY;
      pointerX = event.clientX;
      pointerY = event.clientY;
      inspectionRef.current.yaw -= dx * 0.006;
      inspectionRef.current.pitch = Math.max(-1.25, Math.min(1.25, inspectionRef.current.pitch + dy * 0.005));
    };
    const onPointerUp = (event: PointerEvent) => {
      if (activePointer !== event.pointerId) return;
      activePointer = null;
      if (renderer.domElement.hasPointerCapture(event.pointerId)) renderer.domElement.releasePointerCapture(event.pointerId);
    };
    const onWheel = (event: WheelEvent) => {
      if (cameraModeRef.current !== 'inspection') return;
      event.preventDefault();
      inspectionRef.current.distance = Math.max(metersToSceneUnits(1_100), Math.min(metersToSceneUnits(25_000), inspectionRef.current.distance * (event.deltaY > 0 ? 1.12 : 0.89)));
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resize = () => {
      const nextWidth = Math.max(1, mount.clientWidth);
      const nextHeight = Math.max(1, mount.clientHeight);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      surfaceCamera.aspect = camera.aspect;
      surfaceCamera.updateProjectionMatrix();
      renderer.setSize(nextWidth, nextHeight, false);
    };
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);

    const fighterHud = (state: FlightState, heightKm: number, keys: Set<string>) => {
      const east = toVector(state.heading).dot(toVector(airport!.east));
      const north = toVector(state.heading).dot(toVector(airport!.north));
      const aoa = (state.aoa ?? 0) + (state.aoaExtra ?? 0);
      const stall = stallSpeedOf(state.flaps ?? 0);
      const warnings: string[] = [];
      if (state.stalled || (!state.grounded && state.speed < stall * 1.1)) warnings.push('STALL');
      if (!state.grounded && heightKm < 0.15 && state.pitch < -0.05 && state.speed * Math.sin(-state.pitch) > 0.03) warnings.push('PULL UP');
      if (!state.grounded && heightKm < 0.5 && state.speed < 0.45 && (state.gear ?? 0) < 0.95) warnings.push('GEAR');
      if (!state.grounded && (state.gear ?? 0) > 0.05 && state.speed > FIGHTER_LIMITS.gearSpeed) warnings.push('GEAR OVERSPEED');
      return {
        attitude: (state.pitch + aoa) * 180 / Math.PI, roll: (state.roll ?? 0) * 180 / Math.PI, heading: Math.atan2(east, north) * 180 / Math.PI,
        speed: state.speed * 3_600, mach: state.speed / 0.34, altitude: Math.max(0, heightKm * 1_000), verticalSpeed: state.speed * Math.sin(state.pitch) * 1_000,
        aoa: aoa * 180 / Math.PI, g: state.g ?? 1, gear: state.gear ?? 0, flaps: state.flaps ?? 0,
        afterburner: canBurn && keys.has('b') && !state.grounded, override: (state.aoaExtra ?? 0) > 0.05, stalled: Boolean(state.stalled), warnings,
      };
    };
    const flyInAtmosphere = (dt: number, now: number) => {
      if (!flight || !airport || !landing || !world) return;
      const keys = keysRef.current;
      const padRaw = isFighter ? readPad() : { pitch: 0, roll: 0, yaw: 0, active: false };
      const dragStick = stickRef.current;
      const pad = isFighter && dragStick.active ? { ...padRaw, pitch: -dragStick.y, roll: dragStick.x, active: true } : padRaw;
      const turn = (keys.has('arrowleft') ? 1 : 0) - (keys.has('arrowright') ? 1 : 0);
      const notch = stepNotchInput(notchState, (keys.has('o') ? 1 : 0) - (keys.has('l') ? 1 : 0), dt);
      publishNotch(notch);
      const atmoThrottle = flight.grounded
        ? (notch > 0 ? 1 : notch < 0 ? -1 : 0)
        : notchCommand(notch, flight.speed, speedLimitKmS(airport, flight.position));
      let fighterInput: { roll: number; yaw: number; gearDown: boolean; flapsTarget: number; override: boolean } | undefined;
      let pitchInput = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0);
      if (isFighter) {
        // The keyboard stick eases in and out like a real one; the gamepad stick is read as it is.
        const ease = (current: number, target: number) => current + (target - current) * Math.min(1, dt * (Math.abs(target) > Math.abs(current) ? 5 : 9));
        pilot.pitch = pad.active && pad.pitch !== 0 ? pad.pitch : ease(pilot.pitch, pitchInput);
        pilot.roll = pad.active && pad.roll !== 0 ? pad.roll : ease(pilot.roll, (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0));
        pilot.yaw = pad.active && pad.yaw !== 0 ? pad.yaw : ease(pilot.yaw, (keys.has('q') ? 1 : 0) - (keys.has('e') ? 1 : 0));
        pitchInput = pilot.pitch;
        const gKey = keys.has('g');
        if (gKey && !pilot.wasG && !flight.grounded) {
          if (pilot.gearDown) pilot.gearDown = false; else if (flight.speed <= FIGHTER_LIMITS.gearSpeed) pilot.gearDown = true;
        }
        pilot.wasG = gKey;
        const fKey = keys.has('f');
        if (fKey && !pilot.wasF) pilot.flapsTarget = pilot.flapsTarget >= 1 ? 0 : pilot.flapsTarget + 0.5;
        pilot.wasF = fKey;
        // The flight computer retracts flaps and refuses gear above their speed limits.
        if (flight.speed > 0.5) pilot.flapsTarget = 0;
        if (flight.grounded) pilot.gearDown = true;
        fighterInput = { roll: pilot.roll, yaw: pilot.yaw, gearDown: pilot.gearDown, flapsTarget: pilot.flapsTarget, override: keys.has('v') };
      }
      const engine = systems ? systems.engine(atmoThrottle, keys.has('b')) : { throttle: atmoThrottle, afterburner: keys.has('b') };
      const stepped = stepAtmosphericFlight(flight, {
        dtSeconds: dt,
        pitch: pitchInput,
        turn: isFighter ? 0 : turn,
        throttle: engine.throttle,
        brake: keys.has(' ') || notchState.notch <= -2,
        agility,
        afterburner: engine.afterburner,
        fighter: fighterInput,
      }, airport, landing.clearance);
      flight = stepped.state;
      if (systems?.chute) flight = { ...flight, speed: Math.max(0, flight.speed - (flight.grounded ? systems.chuteDecel.chuteGroundDecel : systems.chuteDecel.chuteAirDecel) * dt) };
      if (systems?.down && !flight.failure) flight = { ...flight, speed: 0, failure: '撃墜されました' };
      // Flying into a building ends the flight where it happened.
      if (!flight.failure && !flight.grounded && cityBuildings?.hits(flight.position, isFighter ? 6 : 60)) {
        flight = { ...flight, speed: 0, failure: '建物に衝突しました' };
      }
      if (stepped.event === 'exit') { leaveFlight(stepped.state); return; }

      if (isFighter) bank = -(flight.roll ?? 0);
      else bank += ((flight.grounded || flight.failure ? 0 : turn * 0.42) - bank) * (1 - Math.exp(-dt * 3));
      craft.userData.setSweep?.((flight.speed - 0.3) / 0.4);
      const attitude = orientationOf(flight);
      flightOrientation.slerp(attitude, 1 - Math.exp(-dt * 6));
      const ship = toVector(flight.position);
      const above = heightAboveGroundKm(airport, flight.position) - landing.clearance;
      craft.quaternion.copy(attitude).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bank));

      const mode = cameraModeRef.current;
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(flightOrientation);
      const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(flightOrientation);
      const target = new THREE.Vector3();
      if (mode === 'cockpit') {
        eye.copy(ship).add(new THREE.Vector3(0, 0.14 * camK, -0.52 * camK).applyQuaternion(craft.quaternion));
      } else if (mode === 'inspection') {
        const angles = inspectionRef.current;
        const horizontal = Math.cos(angles.pitch);
        const distance = angles.distance * KM_PER_SCENE_UNIT * camK;
        eye.set(Math.sin(angles.yaw) * horizontal, Math.sin(angles.pitch), Math.cos(angles.yaw) * horizontal)
          .multiplyScalar(distance).applyQuaternion(attitude).add(ship);
        target.copy(ship);
      } else {
        eye.copy(ship).addScaledVector(up, 0.65 * camK).addScaledVector(ahead, -1.8 * camK);
        target.copy(ship).addScaledVector(ahead, 1.6 * camK).addScaledVector(up, -0.2 * camK);
      }
      // The camera never goes under the ground.
      const low = 0.03 * camK - (heightAboveGroundKm(airport, eye));
      if (low > 0) eye.addScaledVector(eye.clone().normalize(), low);
      surfaceCamera.position.set(0, 0, 0);
      if (mode === 'cockpit') surfaceCamera.quaternion.copy(craft.quaternion);
      else {
        surfaceCamera.up.copy(mode === 'inspection' ? eye.clone().normalize() : up);
        surfaceCamera.lookAt(target.sub(eye));
      }
      craft.visible = mode !== 'cockpit';
      craft.position.copy(ship).sub(eye);
      craft.userData.setThrust(flight.failure ? 0.04 : keys.has('b') && atmoThrottle > 0 ? 1.7 : keys.has('o') ? 1 : 0.28);
      fireWeapons(dt, elapsed, surfaceCamera, keys);
      if (systems) {
        const here = runwayCoordinates(airport, flight.position);
        systems.update(dt, {
          keys, scene: world.scene, state: flight, eye,
          forward: new THREE.Vector3(0, 0, -1).applyQuaternion(craft.quaternion),
          right: new THREE.Vector3(1, 0, 0).applyQuaternion(craft.quaternion),
          up: new THREE.Vector3(0, 1, 0).applyQuaternion(craft.quaternion),
          onStrip: isOverLandRunway(here.along, here.across),
          throttle: engine.throttle,
        });
        const filter = SENSOR_FILTERS[systems.sensor];
        if (renderer.domElement.style.filter !== filter) renderer.domElement.style.filter = filter;
      }
      const afloat = runwayCoordinates(airport, flight.position);
      world.update({
        camera: eye, day: daytimeRef.current, seconds: elapsed,
        ship: {
          along: afloat.along, across: afloat.across,
          east: toVector(flight.heading).dot(toVector(airport.east)), north: toVector(flight.heading).dot(toVector(airport.north)),
          // The surface is disturbed while the ship rides on it or skims just above.
          wake: flight.failure ? 0 : Math.min(1, flight.speed * 7) * Math.max(0, 1 - above / 0.12),
        },
      });
      renderer.render(world.scene, surfaceCamera);
      updatePlanetPointer();

      if (now - lastHudTime > 120) {
        setAir({
          airportName: airport.name,
          speed: flight.speed * 3_600,
          height: Math.max(0, above * 1_000),
          sink: flight.sink * 1_000,
          pitch: flight.pitch * 180 / Math.PI,
          distance: runwayCoordinates(airport, flight.position).distance,
          guidance: approachGuidance(airport, flight, landing.clearance),
          grounded: flight.grounded,
          failure: flight.failure,
          fighter: isFighter ? fighterHud(flight, above, keys) : undefined,
        });
        setCombatHud(systems ? systems.hud() : null);
        setHud(current => ({ ...current, status: flight?.failure ? (isFighter ? '飛行終了' : '着陸失敗') : flight?.grounded ? (isFighter ? '地上走行' : '水上航行') : '大気圏飛行' }));
        lastHudTime = now;
      }
    };

    const startBerthing = (atPortal: boolean) => {
      if (!flight || !airport || !landing || !world) return;
      harbor ??= makeHarbor({
        renderer, airport, craft, clearance: landing.clearance, surfaceCamera, compact: mount.clientWidth < 700, resources,
      });
      harbor.enter(flight, world, atPortal);
      berthing = true;
      setAir(null);
      keysRef.current.clear();
    };
    const sailHarbor = (dt: number, now: number) => {
      if (!harbor || !world) return;
      const result = harbor.frame(dt, {
        mode: cameraModeRef.current, inspection: inspectionRef.current, day: daytimeRef.current, seconds: elapsed, keys: keysRef.current,
      });
      if (fadeRef.current) fadeRef.current.style.opacity = result.fade.toFixed(3);
      if (pointerRef.current) pointerRef.current.style.visibility = 'hidden';
      if (result.done) {
        berthing = false;
        flight = result.done;
        bank = 0;
        flightOrientation.copy(orientationOf(result.done));
        world.scene.add(craft);
        setHarborHud(null);
        lastHudTime = 0;
      } else if (now - lastHudTime > 120) {
        setHarborHud(result.hud);
        setHud(current => ({ ...current, status: result.hud.title }));
        lastHudTime = now;
      }
    };

    const render = (now: number) => {
      if (!alive) return;
      const dt = Math.max(0, Math.min(0.05, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      elapsed += dt;
      if (!berthing && fadeRef.current && Number(fadeRef.current.style.opacity) > 0) {
        fadeRef.current.style.opacity = Math.max(0, Number(fadeRef.current.style.opacity) - dt / 0.9).toFixed(3);
      }

      if (isFighter && airport && landing) {
        if (!systems) {
          systems = makeFighterSystems({
            fighter: fighter!.id, loadout: readLoadout(fighter!.id), airport, canBurn, resources,
            blocked: (point) => Boolean(cityBuildings?.hits(point, 4)),
          });
          // Fighters start in the air over the field, not in orbit.
          beginFlight(airStartState(airport, -12, 1.9, 1.2));
        }
        if (modeRef.current) {
          const start = systems.start(modeRef.current);
          modeRef.current = null;
          if (berthing && world) { berthing = false; world.scene.add(craft); setHarborHud(null); }
          flight = start;
          flightOrientation.copy(orientationOf(start));
          bank = 0;
          Object.assign(pilot, { pitch: 0, roll: 0, yaw: 0, gearDown: false, flapsTarget: 0 });
          publishNotch(0);
          notchState.notch = 0;
          lastHudTime = 0;
        }
      }
      if (approachRef.current || canyonRef.current) {
        const toCanyon = canyonRef.current && isFighter;
        approachRef.current = false;
        canyonRef.current = false;
        if (airport && landing) {
          // Starting again after being shot down needs a repaired aircraft.
          if (systems && (systems.down || flight?.failure)) { systems.start('free'); setMode('free'); }
          const start = toCanyon ? canyonStartState(airport) : isFighter ? landApproachState(airport, landing.clearance) : approachState(airport, landing.clearance);
          cruising = false;
          if (berthing && world) {
            berthing = false;
            world.scene.add(craft);
            setHarborHud(null);
          }
          if (flight) { flight = start; flightOrientation.copy(orientationOf(start)); bank = 0; }
          else beginFlight(start);
          pilot.gearDown = isFighter && !toCanyon;
          pilot.flapsTarget = isFighter && !toCanyon ? 1 : 0;
          lastHudTime = 0;
        }
      }
      if (dockRef.current) {
        dockRef.current = false;
        if (!berthing && flight?.grounded && !flight.failure) startBerthing(false);
      }
      if (departRef.current) {
        departRef.current = false;
        harbor?.depart();
      }
      if (walkRef.current) {
        walkRef.current = false;
        harbor?.startWalk();
        keysRef.current.clear();
      }
      if (boardRef.current) {
        const id = boardRef.current;
        boardRef.current = null;
        if (id === 'own') harbor?.boardOwn();
        else harbor?.boardOther(id);
        keysRef.current.clear();
      }
      if (berthing) {
        sailHarbor(dt, now);
        frame = window.requestAnimationFrame(render);
        return;
      }
      if (flight) {
        if (airport && isAtPortal(airport, flight)) {
          startBerthing(true);
          frame = window.requestAnimationFrame(render);
          return;
        }
        flyInAtmosphere(dt, now);
        frame = window.requestAnimationFrame(render);
        return;
      }

      const keys = keysRef.current;
      const pitchInput = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0);
      // Positive rotation about local +Y turns the nose left; about +Z it rolls left.
      const yawInput = (keys.has('arrowleft') ? 1 : 0) - (keys.has('arrowright') ? 1 : 0);
      const rollInput = (keys.has('q') ? 1 : 0) - (keys.has('e') ? 1 : 0);
      if (pitchInput || yawInput || rollInput) {
        const axis = new THREE.Vector3(pitchInput, yawInput, rollInput).normalize();
        const amount = Math.hypot(pitchInput, yawInput, rollInput) > 1 ? 1 : Math.hypot(pitchInput, yawInput, rollInput);
        craft.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, amount * 0.82 * agility * dt));
        craft.quaternion.normalize();
      }

      localThrust.set(
        (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0),
        (keys.has('r') ? 1 : 0) - (keys.has('f') ? 1 : 0),
        (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0),
      );
      const throttle = Math.min(1, localThrust.length());
      if (localThrust.lengthSq() > 1e-8) {
        thrustDirection.copy(localThrust).normalize().applyQuaternion(craft.quaternion).normalize();
      } else {
        thrustDirection.set(0, 0, 0);
      }
      // O / L hand control to the sub-light drive; the manoeuvring thrusters hand it back.
      const notchDirection = (keys.has('o') ? 1 : 0) - (keys.has('l') ? 1 : 0);
      if (throttle > 0) {
        cruising = false;
        notchState.notch = 0;
        publishNotch(0);
      } else if (notchDirection !== 0) cruising = true;
      const notch = cruising ? stepNotchInput(notchState, notchDirection, dt) : 0;
      if (cruising) publishNotch(notch);
      const driveCommand = cruising
        ? (keys.has(' ') ? -3 : notchCommand(notch, Math.hypot(motion.velocityKmS.x, motion.velocityKmS.y, motion.velocityKmS.z), FREE_FLIGHT_MAX_CRUISE_SPEED_KM_S, 3))
        : 0;

      forward.set(0, 0, -1).applyQuaternion(craft.quaternion).normalize();
      let impacted = false;
      if (cruising) {
        const cruised = stepFreeFlightCruise(motion, {
          dtSeconds: dt,
          forward: { x: forward.x, y: forward.y, z: forward.z },
          command: driveCommand,
        }, obstacles);
        motion = cruised.state;
        impacted = cruised.impacted;
        acceleration.copy(forward).multiplyScalar(cruised.accelerationKmS2);
      } else {
        const stepped = stepFreeFlightMotion(motion, {
          dtSeconds: dt,
          thrustDirection: { x: thrustDirection.x, y: thrustDirection.y, z: thrustDirection.z },
          throttle,
          brake: keys.has(' '),
        }, gravitySources);
        // Fast coasting after leaving the drive must not tunnel through a body.
        const fast = Math.hypot(stepped.state.velocityKmS.x, stepped.state.velocityKmS.y, stepped.state.velocityKmS.z) > 50;
        const impact = fast ? findSphereImpactKm(motion.positionKm, stepped.state.positionKm, obstacles) : null;
        motion = impact
          ? { ...stepped.state, positionKm: impact.positionKm, velocityKmS: { x: 0, y: 0, z: 0 } }
          : stepped.state;
        impacted = Boolean(impact);
        acceleration.set(
          stepped.gravityAccelerationKmS2.x + stepped.thrustAccelerationKmS2.x,
          stepped.gravityAccelerationKmS2.y + stepped.thrustAccelerationKmS2.y,
          stepped.gravityAccelerationKmS2.z + stepped.thrustAccelerationKmS2.z,
        );
      }
      if (impacted) impactNoticeUntil = elapsed + 2.5;

      // The simulator uses a spherical reference planet. Prevent the craft from
      // falling through the surface; a separate atmospheric landing model can be added later.
      const radiusNow = Math.hypot(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z);
      if (radiusNow < FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM + 0.5) {
        const normal = new THREE.Vector3(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z).normalize();
        const radialVelocity = motion.velocityKmS.x * normal.x + motion.velocityKmS.y * normal.y + motion.velocityKmS.z * normal.z;
        if (radialVelocity < 0) {
          motion.velocityKmS = {
            x: motion.velocityKmS.x - normal.x * radialVelocity,
            y: motion.velocityKmS.y - normal.y * radialVelocity,
            z: motion.velocityKmS.z - normal.z * radialVelocity,
          };
        }
        motion.positionKm = {
          x: normal.x * (FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM + 0.5),
          y: normal.y * (FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM + 0.5),
          z: normal.z * (FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM + 0.5),
        };
      }

      if (airport) {
        const reach = Math.hypot(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z);
        const sinking = motion.positionKm.x * motion.velocityKmS.x + motion.positionKm.y * motion.velocityKmS.y + motion.positionKm.z * motion.velocityKmS.z < 0;
        if (reach - FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM <= ATMOSPHERE_ENTRY_ALTITUDE_KM + 0.01 && (sinking || impacted)) {
          const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(craft.quaternion);
          const speed = Math.hypot(motion.velocityKmS.x, motion.velocityKmS.y, motion.velocityKmS.z);
          cruising = false;
          beginFlight(enterAtmosphere(motion.positionKm, nose, speed));
          frame = window.requestAnimationFrame(render);
          return;
        }
      }

      shipPosition.set(
        motion.positionKm.x / KM_PER_SCENE_UNIT,
        motion.positionKm.y / KM_PER_SCENE_UNIT,
        motion.positionKm.z / KM_PER_SCENE_UNIT,
      );
      craft.position.copy(shipPosition);

      const thrustIntensity = driveCommand > 0 ? 1
        : throttle > 0 && motion.deltaVRemainingKmS > 0 ? 0.18 + throttle * 0.82
          : cruising && driveCommand === 0 ? 0.2 : 0.06;
      craft.userData.setThrust(thrustIntensity);
      fireWeapons(dt, elapsed, camera, keys);
      // The planet holds still where there is a spaceport, so city lights stay over their cities.
      if (!airport) planet.rotation.y += dt * 0.00017;
      clouds.rotation.y += dt * 0.00019;
      windClock.value += dt * 0.00013;
      moonMeshes.forEach((moon, index) => { moon.rotation.y += dt * (0.00018 + index * 0.00004); });
      if (star) star.rotation.y += dt * 0.000025;
      stellarEffects.forEach(effect => effect.update(elapsed));

      chaseOrientation.slerp(craft.quaternion, 1 - Math.exp(-dt * 7));
      const selectedCamera = cameraModeRef.current;
      craft.visible = selectedCamera !== 'cockpit';
      if (selectedCamera === 'cockpit') {
        camera.position.copy(shipPosition).add(new THREE.Vector3(0, metersToSceneUnits(70) * camK, 0).applyQuaternion(craft.quaternion));
        camera.quaternion.copy(craft.quaternion);
      } else if (selectedCamera === 'inspection') {
        const angles = inspectionRef.current;
        const horizontal = Math.cos(angles.pitch);
        cameraOffset.set(
          Math.sin(angles.yaw) * horizontal,
          Math.sin(angles.pitch),
          Math.cos(angles.yaw) * horizontal,
        ).multiplyScalar(angles.distance * camK).applyQuaternion(craft.quaternion);
        camera.position.copy(shipPosition).add(cameraOffset);
        camera.up.set(0, 1, 0).applyQuaternion(craft.quaternion);
        camera.lookAt(shipPosition);
      } else {
        // Follow slightly behind the ship's attitude so each turn is visible.
        chaseUp.set(0, 1, 0).applyQuaternion(chaseOrientation);
        chaseForward.set(0, 0, -1).applyQuaternion(chaseOrientation);
        cameraOffset.copy(chaseUp).multiplyScalar(metersToSceneUnits(750) * camK).addScaledVector(chaseForward, metersToSceneUnits(-1_700) * camK);
        camera.position.copy(shipPosition).add(cameraOffset);
        cameraTarget.copy(shipPosition).addScaledVector(chaseForward, metersToSceneUnits(1_300) * camK).addScaledVector(chaseUp, metersToSceneUnits(-350) * camK);
        camera.up.copy(chaseUp);
        camera.lookAt(cameraTarget);
      }
      renderer.render(scene, camera);
      updatePlanetPointer();

      if (now - lastHudTime > 160) {
        const altitude = Math.max(0, Math.hypot(motion.positionKm.x, motion.positionKm.y, motion.positionKm.z) - planetRadiusKm);
        const moonDistance = system.moonCount > 0
          ? Math.hypot(
            motion.positionKm.x - moonPositionsKm[0].x,
            motion.positionKm.y - moonPositionsKm[0].y,
            motion.positionKm.z - moonPositionsKm[0].z,
          )
          : null;
        const totalAcceleration = acceleration.length();
        const speed = Math.hypot(motion.velocityKmS.x, motion.velocityKmS.y, motion.velocityKmS.z);
        setHud({
          speed,
          altitude,
          acceleration: totalAcceleration * 1_000,
          moonDistance,
          deltaV: motion.deltaVRemainingKmS,
          status: elapsed < impactNoticeUntil ? '衝突回避 · 緊急停止'
            : cruising
              ? driveCommand > 0
                ? speed >= FREE_FLIGHT_MAX_CRUISE_SPEED_KM_S - 1
                  ? '亜光速ドライブ · 最大速度'
                  : '亜光速ドライブ · 加速中'
                : driveCommand < 0 ? '亜光速ドライブ · 減速中' : '亜光速ドライブ · 巡航'
              : motion.deltaVRemainingKmS <= 0
                ? 'Δv残量なし · 慣性航行'
                : keys.has(' ') ? '逆噴射 · 減速中'
                  : throttle > 0 ? '推進中 · 慣性航行'
                    : 'エンジン停止 · 慣性航行',
        });
        lastHudTime = now;
      }

      frame = window.requestAnimationFrame(render);
    };
    frame = window.requestAnimationFrame(render);

    return () => {
      alive = false;
      systems?.dispose();
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      keysRef.current.clear();
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [system.id, system.name, system.atmosphereColor, system.moonCount, starClass, system.rogue, stage]);

  const changeCamera = (mode: CameraMode) => {
    cameraModeRef.current = mode;
    setCameraMode(mode);
  };

  const keyMap = [
    { label: '↑ PITCH', keyName: 'arrowup' },
    { label: '↓ PITCH', keyName: 'arrowdown' },
    { label: '← YAW', keyName: 'arrowleft' },
    { label: '→ YAW', keyName: 'arrowright' },
    { label: 'Q ROLL', keyName: 'q' },
    { label: 'E ROLL', keyName: 'e' },
    { label: '前 W', keyName: 'w' },
    { label: '後 S', keyName: 's' },
    { label: '左 A', keyName: 'a' },
    { label: '右 D', keyName: 'd' },
    { label: '上 R', keyName: 'r' },
    { label: '下 F', keyName: 'f' },
  ];

  return (
    <div className="absolute inset-0 z-30 overflow-hidden bg-[#020611] text-white">
      <div ref={mountRef} className="absolute inset-0" aria-label="小型宇宙艇の自由航行3Dシミュレーター" />
      <div className="pointer-events-none absolute inset-0 z-10" style={{ background: 'radial-gradient(ellipse at center, transparent 45%, rgba(0,4,16,.18) 78%, rgba(0,2,8,.66) 100%)' }} />

      <div ref={fadeRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[15] bg-black" style={{ opacity: 0 }} />

      {air?.fighter && <FighterHud data={air.fighter} />}
      {air?.fighter && combatHud && <CombatHud data={combatHud} />}
      {air && <ApproachPanel air={air} />}
      {harborHud && <HarborPanel hud={harborHud} keysRef={keysRef} onDepart={() => { departRef.current = true; }} onWalk={() => { walkRef.current = true; }} onBoard={(id) => { boardRef.current = id; }} />}
      {landable && air && air.grounded && !air.failure && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[38%] z-30 flex justify-center sm:bottom-auto sm:top-16">
          <button type="button" data-testid="harbor-enter" onClick={() => { dockRef.current = true; }} className="pointer-events-auto rounded-full border border-cyan-200/60 bg-cyan-900/90 px-5 py-2 text-xs font-black text-cyan-50 shadow-[0_0_16px_rgba(80,220,255,.45)] hover:bg-cyan-800">
            入港する（地下収容施設へ自動誘導）
          </button>
        </div>
      )}

      <div ref={pointerRef} data-testid="planet-pointer" aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 z-[25] h-0 w-0">
        <span ref={pointerRingRef} className="absolute left-0 top-0 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300 shadow-[0_0_10px_rgba(252,211,77,.8)]" />
        <span ref={pointerArrowRef} className="absolute left-0 top-0 text-3xl font-black leading-none text-amber-300 drop-shadow-[0_0_8px_rgba(252,211,77,.9)]">➤</span>
        <span ref={pointerLabelRef} className="absolute left-0 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-black text-amber-200" />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 sm:p-5">
        <div className="pointer-events-auto rounded-xl border border-cyan-200/20 bg-slate-950/75 px-3 py-2 backdrop-blur-md">
          <p className="text-[8px] font-black tracking-[.22em] text-cyan-200 [@media(max-height:500px)]:hidden">CAMPUSSYNC · FREE FLIGHT</p>
          <p className="mt-1 text-xs font-black [@media(max-height:500px)]:hidden">{system.name} · {missileBay ? '戦闘機（大気圏内）' : '宇宙船（全長1km）'}</p>
          <p className="mt-1 text-[9px] text-slate-400 [@media(max-height:500px)]:hidden">{missileBay ? 'FIGHTER TRAINING SIMULATOR' : 'NON-COMBAT EXPLORATION SIMULATOR'}</p>
          <div className="mt-2 flex flex-wrap gap-1 [@media(max-height:500px)]:mt-0">
            {([
              ['cockpit', '操縦席'],
              ['chase', '追跡視点'],
              ['inspection', '360°観察'],
            ] as Array<[CameraMode, string]>).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={cameraMode === mode}
                onClick={() => changeCamera(mode)}
                className={'rounded-md px-2 py-1 text-[9px] font-black ' + (cameraMode === mode ? 'bg-cyan-300 text-slate-950' : 'bg-white/10 text-slate-200')}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2 max-sm:gap-1 max-sm:[&>button]:py-1 max-sm:[&>button]:text-[9px] [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:flex-wrap [@media(max-height:500px)]:justify-end [@media(max-height:500px)]:gap-1">
          <div className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-right backdrop-blur-md [@media(max-height:500px)]:hidden">
            <p className="text-[8px] font-bold tracking-[.14em] text-cyan-200">FLIGHT STATUS</p>
            <p className="mt-1 text-[10px] font-black">{hud.status}</p>
          </div>
          {typeof document !== 'undefined' && document.fullscreenEnabled && <button type="button" onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
            else void mountRef.current?.closest('section')?.requestFullscreen().catch(() => {});
          }} className="rounded-lg border border-white/15 bg-slate-950/80 px-3 py-2 text-[10px] font-bold text-cyan-100 hover:bg-white/10">⛶ 全画面切替</button>}
          <button type="button" onClick={onExit} className="rounded-lg border border-white/15 bg-slate-950/80 px-3 py-2 text-[10px] font-bold text-slate-100 hover:bg-white/10">
            惑星視点へ戻る
          </button>
          {(landable || missileBay) && (
            <button type="button" onClick={() => { approachRef.current = true; }} className="rounded-lg border border-emerald-200/40 bg-emerald-950/85 px-3 py-2 text-[10px] font-black text-emerald-100 hover:bg-emerald-900">
              {air?.failure ? 'やり直す（進入開始位置へ）' : '空港の進入開始位置へ'}
            </button>
          )}
          {air?.fighter && (
            <label className="flex flex-col items-end gap-0.5 rounded-lg border border-red-200/40 bg-red-950/85 px-2 py-1.5 text-[9px] font-black text-red-100">
              訓練・任務
              <select data-testid="mission-select" value={mode} onChange={(event) => { const next = event.target.value as Mode; setMode(next); modeRef.current = next; event.target.blur(); }} className="rounded bg-slate-900 px-1 py-0.5 text-[10px] text-white">
                {(Object.keys(MODE_NAMES) as Mode[]).map((id) => <option key={id} value={id}>{MODE_NAMES[id]}</option>)}
              </select>
              {mode !== 'free' && <button type="button" onClick={() => { modeRef.current = mode; }} className="rounded bg-white/15 px-2 py-0.5">やり直す</button>}
            </label>
          )}
          {air?.fighter && (
            <button type="button" onClick={() => { canyonRef.current = true; }} className="rounded-lg border border-amber-200/40 bg-amber-950/85 px-3 py-2 text-[10px] font-black text-amber-100 hover:bg-amber-900">
              峡谷コースへ（スリル）
            </button>
          )}
          {(air || harborHud?.phase === 'taxi') && (
            <button type="button" aria-pressed={!daytime} onClick={() => { daytimeRef.current = !daytimeRef.current; setDaytime(daytimeRef.current); }} className="rounded-lg border border-white/15 bg-slate-950/80 px-3 py-2 text-[10px] font-bold text-slate-100">
              {daytime ? '夜にする' : '昼にする'}
            </button>
          )}
        </div>
      </div>

      {!air && !harborHud && <div className="pointer-events-none absolute left-3 top-[25%] z-20 grid grid-cols-2 gap-1.5 sm:left-5 sm:grid-cols-1">
        <div className="min-w-[108px] rounded-lg border border-cyan-200/15 bg-slate-950/65 p-2 backdrop-blur-md">
          <p className="text-[8px] font-bold tracking-wide text-slate-400">VELOCITY</p>
          <p className="mt-1 font-mono text-sm font-black tabular-nums text-cyan-100" data-testid="free-flight-speed">{formatSpeed(hud.speed)}</p>
          <p className="mt-0.5 font-mono text-[10px] font-bold tabular-nums text-slate-300">{formatLightFraction(hud.speed)}</p>
        </div>
        <div className="min-w-[108px] rounded-lg border border-white/10 bg-slate-950/65 p-2 backdrop-blur-md">
          <p className="text-[8px] font-bold tracking-wide text-slate-400">ALTITUDE</p>
          <p className="mt-1 font-mono text-xs font-black tabular-nums">{formatDistance(hud.altitude)}</p>
        </div>
        <div className="min-w-[108px] rounded-lg border border-white/10 bg-slate-950/65 p-2 backdrop-blur-md">
          <p className="text-[8px] font-bold tracking-wide text-slate-400">ACCELERATION</p>
          <p className="mt-1 font-mono text-xs font-black tabular-nums">{formatAcceleration(hud.acceleration)}</p>
        </div>
        {hud.moonDistance !== null && (
          <div className="min-w-[108px] rounded-lg border border-white/10 bg-slate-950/65 p-2 backdrop-blur-md">
            <p className="text-[8px] font-bold tracking-wide text-slate-400">MOON RANGE</p>
            <p className="mt-1 font-mono text-xs font-black tabular-nums">{formatDistance(hud.moonDistance)}</p>
          </div>
        )}
      </div>}

      {!air && !harborHud && <div className="pointer-events-none absolute bottom-[22%] right-3 z-20 w-[min(188px,42vw)] rounded-xl border border-cyan-200/15 bg-slate-950/70 p-3 backdrop-blur-md sm:bottom-[21%] sm:right-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[8px] font-black tracking-[.16em] text-cyan-200">PROPULSION RESERVE</p>
          <p className="font-mono text-[10px] font-black tabular-nums">{hud.deltaV.toFixed(2)} km/s</p>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-cyan-300 transition-[width]" style={{ width: (hud.deltaV / FREE_FLIGHT_DELTA_V_BUDGET_KM_S * 100) + '%' }} />
        </div>
        <p className="mt-2 text-[8px] text-slate-400">姿勢制御スラスター用 Δv {FREE_FLIGHT_DELTA_V_BUDGET_KM_S} km/s · {FREE_FLIGHT_ENGINE_ACCELERATION_KM_S2 * 1_000} m/s²（亜光速ドライブは消費なし）</p>
      </div>}

      {!harborHud && <div className="pointer-events-none absolute bottom-2 left-2 right-2 z-20 flex items-end justify-between gap-2 sm:bottom-4 sm:left-5 sm:right-5">
        {air?.fighter && <div className="pointer-events-none flex shrink-0 flex-col items-start gap-1.5">
          <button type="button" aria-pressed={panelOpen} onClick={() => setPanelOpen((open) => !open)} className="pointer-events-auto rounded-lg border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-[10px] font-black text-cyan-100">{panelOpen ? '操作ボタンを隠す' : '操作ボタン・説明'}</button>
          <VirtualStick stickRef={stickRef} />
        </div>}
        {(!air?.fighter || panelOpen) && <div className={'pointer-events-auto rounded-xl border border-white/10 bg-slate-950/78 p-2.5 backdrop-blur-md sm:p-3 ' + (air?.fighter ? 'absolute bottom-full left-0 mb-2 max-h-[46vh] w-[min(100%,460px)] overflow-y-auto' : 'max-w-[min(68%,540px)]')}>
          <p className="text-[8px] font-black tracking-[.15em] text-cyan-200">{air ? 'ATMOSPHERIC FLIGHT CONTROLS' : '6-DOF FLIGHT CONTROLS'}</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1 sm:grid-cols-6">
            {keyMap.filter((control) => !air || control.keyName.startsWith('arrow')).map((control) => (
              <ControlButton key={control.keyName} label={air?.fighter ? ({ arrowup: '↑ 機首上げ', arrowdown: '↓ 機首下げ', arrowleft: '← 左ロール', arrowright: '→ 右ロール' } as Record<string, string>)[control.keyName] ?? control.label : control.label} keyName={control.keyName} keysRef={keysRef} />
            ))}
            {air?.fighter && <>
              <ControlButton label="G 車輪" keyName="g" keysRef={keysRef} />
              <ControlButton label="F フラップ" keyName="f" keysRef={keysRef} />
              <ControlButton label="V 高迎角" keyName="v" keysRef={keysRef} />
              <ControlButton label="Q 左ラダー" keyName="q" keysRef={keysRef} />
              <ControlButton label="E 右ラダー" keyName="e" keysRef={keysRef} />
              <ControlButton label="T ロック切替" keyName="t" keysRef={keysRef} />
              <ControlButton label="N 暗視/赤外線" keyName="n" keysRef={keysRef} />
              <ControlButton label="H シュート" keyName="h" keysRef={keysRef} />
              <ControlButton label="U 空中給油" keyName="u" keysRef={keysRef} />
            </>}
          </div>
          <p className="mt-1.5 text-[8px] leading-4 text-slate-400">{air
              ? air.fighter
                ? '↑↓：ピッチ（引くほどG） · ←→：ロール（傾けて引くと旋回） · Q/E：ラダー · O/L：ノッチ · B：アフターバーナー · G：車輪 · F：フラップ · V：高迎角（押しながら↑でコブラ）· J：発射 · M：機関砲 · X：武器切替 · T：ロック切替 · C：フレア/チャフ · N：暗視・赤外線 · H：ドラッグシュート · U：空中給油 · 滑走路に停止すると補給 · 左下の丸をドラッグ：スティック · Space：エアブレーキ（地上はホイールブレーキ）· ゲームパッド：左スティック=ピッチ/ロール、右スティック横=ラダー、A=車輪、B=フラップ、X=AB、Y=高迎角、RB=機関砲、RT=発射、BACK=武器切替、START=フレア、十字上下=ノッチ'
                : '↑↓：機首の上げ下げ · ←→：旋回（地上では向き変え） · O：ノッチ上げ / L：ノッチ下げ（N=惰行・B=ブレーキ）· Space：非常ブレーキ · 上昇して高度1,300kmを超えると宇宙へ'
              : '矢印：機首の向き · O：ノッチ上げ / L：ノッチ下げ（P16で最大0.9c・Nで惰行・B1〜3でブレーキ）· Space：非常ブレーキ · W/A/S/D/R/Fで慣性飛行に戻る · 360°観察中はドラッグで回転・ホイールでズーム'}</p>
        </div>}
        <div className="pointer-events-auto ml-auto flex shrink-0 flex-col items-end gap-1 sm:mb-12 [@media(max-height:500px)]:!mb-0">
          <div className="flex gap-1">
            <ControlButton label="L ▼ノッチ" keyName="l" keysRef={keysRef} />
            <div
              data-testid="throttle-notch"
              className={'flex min-w-[58px] flex-col items-center justify-center rounded-lg border px-2 py-1 font-mono ' + (notch < 0 ? 'border-amber-300/60 bg-amber-950/70 text-amber-200' : notch > 0 ? 'border-cyan-300/60 bg-cyan-950/70 text-cyan-100' : 'border-white/15 bg-slate-900/85 text-slate-300')}
            >
              <span className="text-[7px] font-bold tracking-widest text-slate-400">THROTTLE</span>
              <span className="text-base font-black leading-none">{notchLabel(notch)}</span>
              <span className="mt-0.5 flex gap-px">
                {Array.from({ length: 16 }, (_, i) => (
                  <i key={i} className={'block h-2 w-[2px] ' + (i < notch ? 'bg-cyan-300' : 'bg-slate-600')} />
                ))}
              </span>
            </div>
            <ControlButton label="O ▲ノッチ" keyName="o" keysRef={keysRef} />
          </div>
          <div className="flex flex-col items-end gap-1 [@media(max-height:500px)]:flex-row [@media(max-height:500px)]:items-stretch">
          <ControlButton label="SPACE ブレーキ" keyName=" " keysRef={keysRef} />
          {hasBurner && <ControlButton label="B アフターバーナー" keyName="b" keysRef={keysRef} />}
          {missileBay && <div data-testid="weapon-bay" className="grid grid-cols-2 gap-1 rounded-lg border border-amber-300/40 bg-amber-950/60 p-1.5">
            <ControlButton label="J 発射" keyName="j" keysRef={keysRef} />
            <ControlButton label="M 機関砲" keyName="m" keysRef={keysRef} />
            <ControlButton label="X 武器切替" keyName="x" keysRef={keysRef} />
            <ControlButton label="C フレア" keyName="c" keysRef={keysRef} />
          </div>}
          </div>
          {armed && <div data-testid="neutron-battery" className="flex flex-col items-end gap-1 rounded-lg border border-violet-300/40 bg-violet-950/60 p-1.5">
            <div className="flex gap-1">
              <ControlButton label="J 主砲（連射）" keyName="j" keysRef={keysRef} />
              <ControlButton label="M 中砲（長押し）" keyName="m" keysRef={keysRef} />
              <ControlButton label="K 特大砲（長押し）" keyName="k" keysRef={keysRef} />
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div ref={mediumBarRef} className="h-full w-0 rounded-full bg-fuchsia-300" /></div>
            <span ref={mediumLabelRef} className="text-[8px] font-bold text-fuchsia-100">中砲 待機</span>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div ref={chargeBarRef} className="h-full w-0 rounded-full bg-violet-300" /></div>
            <span ref={chargeLabelRef} className="text-[8px] font-bold text-violet-100">特大砲 待機</span>
          </div>}
          <p className="rounded-lg bg-slate-950/70 px-2 py-1 text-[8px] text-slate-400 [@media(max-height:500px)]:hidden">PC：キーボード / タッチ：ボタン長押し</p>
        </div>
      </div>}

      {!air && <div className="pointer-events-none absolute right-3 top-[34%] z-20 hidden rounded-lg border border-white/10 bg-slate-950/55 px-2 py-1.5 text-[8px] text-slate-400 sm:block [@media(max-height:500px)]:!hidden">
        1 scene unit = 1,000 km · 速度/距離は実単位
      </div>}
    </div>
  );
}
