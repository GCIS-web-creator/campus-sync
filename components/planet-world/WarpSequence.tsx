'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { makeExplorationVessel } from '@/components/planet-world/crimson-exploration-vessel';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { makeDeepSky } from '@/components/planet-world/space-effects';
import { makeExitLight, makeFoldCorridor, makeGateRing, makeHyperspace } from '@/components/planet-world/warp-effects';
import { getPlanetSurfaceTextureUrl } from '@/lib/planet-world/planet-catalog-v50';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { getWarpPhaseLabel, WARP_DISTANCE_LIGHT_YEARS, WARP_FILM_SECONDS, type VisitDestination } from '@/lib/planet-visit';

type Props = {
  originAssetId: string;
  destination: VisitDestination;
  onComplete: () => void;
};

const SHIP_LENGTH = 4;
/** The film cuts between normal space and hyperspace under these flashes. */
const ENTER = 5.1;
const EXIT = 11.6;

const smooth = (from: number, to: number, value: number) => {
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** One soft swell of light. Never repeats quickly enough to strobe. */
const swell = (time: number, peak: number, rise: number, fall: number) => (
  time < peak ? smooth(peak - rise, peak, time) : 1 - smooth(peak, peak + fall, time)
);

export default function WarpSequence({ originAssetId, destination, onComplete }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<HTMLParagraphElement>(null);
  const distanceRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const axesRef = useRef<HTMLDivElement>(null);
  const completeRef = useRef(onComplete);
  useEffect(() => { completeRef.current = onComplete; }, [onComplete]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      completeRef.current();
    };
    // Arrival must happen even if animation frames stall (hidden tab, lost context).
    const safety = window.setTimeout(finish, (WARP_FILM_SECONDS + 1.5) * 1000);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setFailed(true);
      return () => window.clearTimeout(safety);
    }
    const resources: Array<{ dispose: () => void }> = [];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400);
    const sky = makeDeepSky(31, resources);
    scene.add(sky);
    const hyperspace = makeHyperspace(resources);
    scene.add(hyperspace.mesh);

    // The planet being left behind, low in the corner of the departure shot.
    const originMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    const originGeometry = new THREE.SphereGeometry(28, 96, 64);
    const originPlanet = new THREE.Mesh(originGeometry, originMaterial);
    originPlanet.position.set(-27, -35, -22);
    originMaterial.visible = false;
    new THREE.TextureLoader().load(getPlanetSurfaceTextureUrl(originAssetId), (texture) => {
      if (finished) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      originMaterial.map = texture;
      originMaterial.visible = true;
      originMaterial.needsUpdate = true;
      resources.push(texture);
    }, undefined, () => {});
    scene.add(originPlanet);
    resources.push(originGeometry, originMaterial);

    scene.add(new THREE.AmbientLight('#7488b0', 0.12));
    const sunLight = new THREE.DirectionalLight('#dfeaff', 1.4);
    sunLight.position.set(-10, 14, 12);
    const gateLight = new THREE.PointLight('#ff2038', 0, 18, 1.4);
    scene.add(sunLight, gateLight);

    // The vessel flies toward +X in this film (its own nose points to -Z).
    const flight = new THREE.Group();
    const craft = makeExplorationVessel(renderer, resources);
    craft.scale.setScalar(SHIP_LENGTH / VOYAGE_SCALE.spacecraftLength);
    craft.rotation.y = -Math.PI / 2;
    flight.add(craft);
    scene.add(flight);

    const glow = makeGlowFactory(resources);
    const driveGlow = [-0.34, 0.34].map((z) => {
      const sprite = glow('#b27cff', 1.5, 0);
      sprite.position.set(-SHIP_LENGTH * 0.56, -0.08, z);
      flight.add(sprite);
      return sprite;
    });

    const red = new THREE.Color('#ff1430');
    const amber = new THREE.Color('#ff7a22');
    const rings = [
      { effect: makeGateRing(2.1, red, resources), x: 2.5, at: 0.5 },
      { effect: makeGateRing(1.6, amber, resources), x: 0.5, at: 1.2 },
    ];
    rings.forEach(({ effect, x }) => {
      effect.mesh.rotation.y = Math.PI / 2;
      effect.mesh.position.x = x;
      scene.add(effect.mesh);
    });
    const corridor = makeFoldCorridor(14, 1.1, 3.4, resources);
    corridor.mesh.position.x = 1.2;
    const exitLight = makeExitLight(15, resources);
    exitLight.mesh.position.set(16.4, 0, 0);
    scene.add(corridor.mesh, exitLight.mesh);

    // Passing stars that stretch into lines as space folds.
    const streakCount = 380;
    const streakPositions = new Float32Array(streakCount * 6);
    const streakSeeds = Array.from({ length: streakCount }, (_, index) => {
      const value = (n: number) => { const x = Math.sin(index * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
      return { x: value(1) * 90 - 45, y: (value(2) - 0.5) * 44, z: -value(3) * 34 - 4, length: 0.4 + value(4) };
    });
    const streakGeometry = new THREE.BufferGeometry();
    streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
    const streakMaterial = new THREE.LineBasicMaterial({ color: '#cfdcff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const streaks = new THREE.LineSegments(streakGeometry, streakMaterial);
    streaks.frustumCulled = false;
    scene.add(streaks);
    resources.push(streakGeometry, streakMaterial);

    let distanceScale = 1;
    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      hyperspace.uniforms.uAspect.value = width / height;
      // Narrow screens need to stand further back to keep the whole ship.
      distanceScale = Math.max(1, Math.pow(1.45 / camera.aspect, 0.72));
    };
    resize();
    window.addEventListener('resize', resize);

    const shots = {
      side: { from: new THREE.Vector3(1.2, 1.1, 13), look: new THREE.Vector3(2, 0, 0) },
      corridor: { from: new THREE.Vector3(1.5, 1.4, 17), look: new THREE.Vector3(6.4, 0, 0) },
      chase: { from: new THREE.Vector3(-8.5, 2.2, 6.2), look: new THREE.Vector3(3.5, 0, 0) },
      hyper: { from: new THREE.Vector3(-5.4, 1.15, 3.7), look: new THREE.Vector3(1.1, -0.1, -0.4) },
    };
    const position = new THREE.Vector3();
    const target = new THREE.Vector3();
    let shownPhase = '';
    let frame = 0;
    const startedAt = performance.now();
    const render = () => {
      const time = Math.min(WARP_FILM_SECONDS, (performance.now() - startedAt) / 1000);
      const inHyper = time >= ENTER && time < EXIT;

      // Camera
      if (time < ENTER) {
        const toCorridor = smooth(2.6, 3.8, time);
        const toChase = smooth(4.1, ENTER, time);
        position.lerpVectors(shots.side.from, shots.corridor.from, toCorridor).lerp(shots.chase.from, toChase);
        target.lerpVectors(shots.side.look, shots.corridor.look, toCorridor).lerp(shots.chase.look, toChase);
        position.x += (1 - smooth(0, 2.6, time)) * -2.4;
      } else {
        const drift = time - ENTER;
        position.copy(shots.hyper.from);
        position.x += Math.sin(drift * 0.7) * 0.8;
        position.y += Math.sin(drift * 1.1) * 0.45;
        position.z += Math.cos(drift * 0.55) * 0.9;
        target.copy(shots.hyper.look);
      }
      const shake = calm ? 0 : (smooth(3.6, 4.8, time) * (time < ENTER ? 0.07 : 0.022));
      position.x += Math.sin(time * 47) * shake;
      position.y += Math.sin(time * 61 + 1.7) * shake;
      camera.position.copy(target).addScaledVector(position.sub(target), distanceScale);
      camera.lookAt(target);

      // Ship: holds station, dives into the corridor, then rides hyperspace.
      const dive = smooth(4.0, ENTER, time);
      flight.position.set(inHyper || time >= EXIT ? 0 : dive * dive * 9, 0, 0);
      flight.rotation.x = inHyper ? Math.sin(time * 1.3) * 0.12 : 0;
      flight.position.y = inHyper ? Math.sin(time * 1.9) * 0.1 : 0;
      craft.userData.setThrust(time < 3.6 ? 0.35 : 1);
      driveGlow.forEach((sprite) => { (sprite.material as THREE.SpriteMaterial).opacity = inHyper ? 0.85 : smooth(3.4, 4.6, time) * 0.5; });

      // Departure effects
      const departing = time < ENTER;
      rings.forEach(({ effect, x, at }, index) => {
        const open = smooth(at, at + 1.1, time);
        effect.mesh.visible = departing && open > 0;
        effect.mesh.scale.setScalar(0.25 + open * 0.75 + Math.sin(time * 5 + index * 2) * 0.012 + dive * 0.25);
        effect.mesh.position.x = x + dive * 1.4;
        effect.mesh.rotation.z = time * (index ? -0.7 : 0.45);
        effect.uniforms.uTime.value = time;
        effect.uniforms.uPower.value = open;
      });
      gateLight.intensity = departing ? smooth(0.5, 2, time) * 16 : 0;
      gateLight.position.set(2.6, 1.2, 1.4);
      corridor.mesh.visible = departing && time > 2.7;
      corridor.uniforms.uTime.value = time;
      corridor.uniforms.uPower.value = smooth(2.8, 4.2, time);
      exitLight.mesh.visible = departing && time > 2.5;
      exitLight.mesh.quaternion.copy(camera.quaternion);
      exitLight.mesh.scale.setScalar(0.3 + smooth(2.5, 3.6, time) * 0.7 + dive * 0.5);
      exitLight.uniforms.uTime.value = time;
      exitLight.uniforms.uPower.value = smooth(2.5, 3.4, time);

      const stretch = smooth(2.8, ENTER, time);
      streakMaterial.opacity = departing ? 0.12 + stretch * 0.7 : 0;
      streaks.visible = departing;
      if (departing) {
        const travelled = stretch * stretch * 70;
        streakSeeds.forEach((star, index) => {
          const x = ((star.x - travelled + 45) % 90 + 90) % 90 - 45;
          const length = 0.05 + stretch * star.length * 9;
          streakPositions.set([x, star.y, star.z, x + length, star.y, star.z], index * 6);
        });
        streakGeometry.attributes.position.needsUpdate = true;
      }

      // Space
      sky.visible = departing || time >= EXIT;
      originPlanet.visible = departing;
      hyperspace.mesh.visible = inHyper;
      hyperspace.uniforms.uTime.value = (time - ENTER) * (calm ? 0.45 : 1);
      hyperspace.uniforms.uPower.value = 1;
      hyperspace.uniforms.uCentre.value.set(0.34 + Math.sin(time * 0.8) * 0.16, 0.08 + Math.cos(time * 1.15) * 0.12);
      const axes = hyperspace.uniforms.uAxes.value;
      for (let axis = 0; axis < 8; axis += 1) {
        axes[axis] = Math.sin(time * (0.31 + axis * 0.097) + axis * 1.7) + 0.35 * Math.sin(time * (0.9 + axis * 0.21));
      }
      sunLight.color.set(inHyper ? '#9d8cff' : '#dfeaff');
      sunLight.intensity = inHyper ? 2.2 : 1.4;

      // Overlay
      const flash = Math.max(swell(time, ENTER, 0.55, 0.75), swell(time, EXIT, 0.7, 0.8), smooth(WARP_FILM_SECONDS - 0.6, WARP_FILM_SECONDS, time));
      if (flashRef.current) {
        const ending = time > EXIT + 0.6;
        flashRef.current.style.opacity = String(calm && !ending ? flash * 0.45 : flash);
        flashRef.current.style.backgroundColor = time < 8 ? '#ffe4dc' : '#f4f7ff';
      }
      const label = getWarpPhaseLabel(time);
      if (label !== shownPhase && phaseRef.current) { shownPhase = label; phaseRef.current.textContent = label; }
      const travel = smooth(ENTER, EXIT, time);
      if (distanceRef.current) distanceRef.current.textContent = (WARP_DISTANCE_LIGHT_YEARS * travel).toFixed(1);
      if (barRef.current) barRef.current.style.width = (time / WARP_FILM_SECONDS) * 100 + '%';
      if (axesRef.current) {
        axesRef.current.style.opacity = inHyper ? '1' : '0';
        if (inHyper) Array.from(axesRef.current.children).forEach((child, axis) => { child.textContent = 'X' + (axis + 1) + ' ' + (axes[axis] >= 0 ? '+' : '−') + Math.abs(axes[axis]).toFixed(3); });
      }
      mount.dataset.warpTime = time.toFixed(2);

      renderer.render(scene, camera);
      if (time >= WARP_FILM_SECONDS) finish();
      else frame = window.requestAnimationFrame(render);
    };
    render();

    return () => {
      finished = true;
      window.clearTimeout(safety);
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      resources.forEach((resource) => resource.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [originAssetId]);

  return (
    <div className="absolute inset-0 bg-black text-white">
      <div ref={mountRef} className="absolute inset-0" aria-label="ワープ航行の3D映像" />
      {failed && <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-slate-300">この端末では3D映像を表示できません。まもなく到着します。</p>}
      <div ref={flashRef} className="pointer-events-none absolute inset-0" style={{ opacity: 0 }} />
      <div className="absolute left-4 top-4 rounded-xl border border-white/10 bg-slate-950/55 px-3 py-2">
        <p className="text-[9px] font-black tracking-[.22em] text-rose-300">WARP DRIVE</p>
        <p ref={phaseRef} role="status" className="mt-1 text-xs font-bold">空間歪曲リング展開</p>
      </div>
      <div ref={axesRef} aria-hidden="true" className="absolute right-4 top-4 grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-xl bg-slate-950/55 px-3 py-2 font-mono text-[10px] text-cyan-100/80 transition-opacity duration-300" style={{ opacity: 0 }}>
        {Array.from({ length: 8 }, (_, axis) => <span key={axis} />)}
      </div>
      <div className="absolute inset-x-4 bottom-4 mx-auto max-w-xl rounded-xl border border-white/10 bg-slate-950/60 px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <p className="text-xs font-black">目的地：{destination.planetName}<span className="ml-2 text-[10px] font-semibold text-slate-300">{destination.ownerName}さんの惑星</span></p>
          <p className="font-mono text-[11px] text-cyan-100"><span ref={distanceRef}>0.0</span> / {WARP_DISTANCE_LIGHT_YEARS.toFixed(1)} 光年</p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div ref={barRef} className="h-full rounded-full bg-gradient-to-r from-rose-500 via-fuchsia-400 to-cyan-300" style={{ width: 0 }} /></div>
        <p className="mt-2 text-[9px] text-slate-400">空間を歪めて出入口を近づける航法 · 実効速度 光速の3億倍（架空の設定）</p>
      </div>
    </div>
  );
}
