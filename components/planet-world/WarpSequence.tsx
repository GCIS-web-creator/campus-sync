'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { makeVessel } from '@/components/planet-world/vessel-factory';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { makeAtmosphereShell, makeDeepSky } from '@/components/planet-world/space-effects';
import { makeShards, makeShockwave, makeSpaceCracks } from '@/components/planet-world/warp-exit-effects';
import { makeExitLight, makeFoldCorridor, makeGateRing, makeHyperspace } from '@/components/planet-world/warp-effects';
import { getPlanetSystemSpec } from '@/lib/planet-system-catalog';
import { getPlanetSurfaceTextureUrl } from '@/lib/planet-world/planet-catalog-v50';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import { getWarpPhaseLabel, WARP_DISTANCE_LIGHT_YEARS, WARP_FILM_SECONDS, type VisitDestination } from '@/lib/planet-visit';

type Props = {
  originAssetId: string;
  /** 'star' leaves a distant sun behind instead of a planet (the trip home from another star). */
  originKind?: 'planet' | 'star';
  destination: VisitDestination;
  onComplete: () => void;
};

const SHIP_LENGTH = 4;
/** The film cuts between normal space and hyperspace under these flashes. */
const ENTER = 5.1;
/** The vessel creeps up to the gates, then is gone in a heartbeat. */
const LAUNCH = 3.45;
const CRACK = 8.9;
const EXIT = 10;
/** Where the vessel bursts back into normal space. */
const GATE_X = -9;
const PLANET_CENTRE = new THREE.Vector3(118, -9, -10);
const PLANET_RADIUS = 25;
const SUN_DIRECTION = new THREE.Vector3(0.3, 0.7, -0.65).normalize();

const smooth = (from: number, to: number, value: number) => {
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
/** One soft swell of light. Never repeats quickly enough to strobe. */
const swell = (time: number, peak: number, rise: number, fall: number) => (
  time < peak ? smooth(peak - rise, peak, time) : 1 - smooth(peak, peak + fall, time)
);

export default function WarpSequence({ originAssetId, originKind = 'planet', destination, onComplete }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<HTMLParagraphElement>(null);
  const distanceRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const axesRef = useRef<HTMLDivElement>(null);
  const completeRef = useRef(onComplete);
  useEffect(() => { completeRef.current = onComplete; }, [onComplete]);
  const [failed, setFailed] = useState(false);
  const destinationAssetId = destination.planetAssetId;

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
    if (originKind === 'star') {
      originMaterial.color.set('#ffb15a');
      originMaterial.emissive.set('#ff8a2a');
      originMaterial.emissiveIntensity = 1.4;
      originMaterial.visible = true;
    } else new THREE.TextureLoader().load(getPlanetSurfaceTextureUrl(originAssetId), (texture) => {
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
    const craft = makeVessel(renderer, resources);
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
    const gateHalos = rings.map(({ x }, index) => {
      const halo = glow(index ? '#ff8a3a' : '#ff2a44', 7.5, 0);
      halo.position.set(x, 0, -0.2);
      scene.add(halo);
      return halo;
    });
    // The streak the ship leaves as it is flung through the gates.
    const streakBody = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#ff3a52', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    const streakCore = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#fff4ee', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    streakBody.frustumCulled = false;
    streakCore.frustumCulled = false;
    scene.add(streakBody, streakCore);
    resources.push(streakBody.geometry, streakBody.material as THREE.Material, streakCore.geometry, streakCore.material as THREE.Material);
    const corridor = makeFoldCorridor(14, 1.1, 3.4, resources);
    corridor.mesh.position.x = 1.2;
    const exitLight = makeExitLight(15, resources);
    exitLight.mesh.position.set(16.4, 0, 0);
    scene.add(corridor.mesh, exitLight.mesh);

    // Breaking out: cracks in the tunnel wall, a second gate, splinters and shockwaves.
    const cracks = makeSpaceCracks(resources);
    const exitRings = [
      { effect: makeGateRing(2.9, new THREE.Color('#35c8ff'), resources), x: GATE_X, spin: 0.9 },
      { effect: makeGateRing(2.0, new THREE.Color('#a45cff'), resources), x: GATE_X - 1.6, spin: -1.4 },
    ];
    exitRings.forEach(({ effect, x }) => {
      effect.mesh.rotation.y = Math.PI / 2;
      effect.mesh.position.x = x;
      scene.add(effect.mesh);
    });
    const gateFlare = makeExitLight(14, resources);
    gateFlare.mesh.position.set(GATE_X, 0, 0);
    const gatePoint = new THREE.Vector3(GATE_X, 0, 0);
    const shards = makeShards(gatePoint, calm ? 70 : 240, resources);
    const shockwaves = [
      { effect: makeShockwave('#6fd2ff', resources), delay: 0, reach: 34, tilt: new THREE.Euler(0, Math.PI / 2, 0) },
      { effect: makeShockwave('#c79bff', resources), delay: 0.22, reach: 15, tilt: new THREE.Euler(Math.PI / 2.3, 0, 0.2) },
      { effect: makeShockwave('#ffd9a8', resources), delay: 1.65, reach: 17, tilt: new THREE.Euler(0, Math.PI / 2.4, 0) },
    ];
    shockwaves.forEach(({ effect, tilt }) => {
      effect.mesh.rotation.copy(tilt);
      effect.mesh.position.copy(gatePoint);
      scene.add(effect.mesh);
    });
    scene.add(cracks.mesh, gateFlare.mesh, shards.mesh);

    // The destination, backlit: its star rises over the limb as the vessel closes in.
    const arrivalGroup = new THREE.Group();
    const worldMaterial = new THREE.MeshStandardMaterial({ color: '#8897ad', roughness: 0.95, metalness: 0 });
    const worldGeometry = new THREE.SphereGeometry(PLANET_RADIUS, 128, 96);
    const world = new THREE.Mesh(worldGeometry, worldMaterial);
    new THREE.TextureLoader().load(getPlanetSurfaceTextureUrl(destinationAssetId), (texture) => {
      if (finished) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      worldMaterial.map = texture;
      worldMaterial.color.set('#ffffff');
      worldMaterial.needsUpdate = true;
      resources.push(texture);
    }, undefined, () => {});
    arrivalGroup.add(world, makeAtmosphereShell(PLANET_RADIUS, getPlanetSystemSpec(destinationAssetId).atmosphereColor, SUN_DIRECTION, resources));
    arrivalGroup.position.copy(PLANET_CENTRE);
    const sunrise = makeExitLight(62, resources);
    sunrise.mesh.position.copy(PLANET_CENTRE).add(new THREE.Vector3(6, PLANET_RADIUS * 0.9, -PLANET_RADIUS * 0.5));
    scene.add(arrivalGroup, sunrise.mesh);
    resources.push(worldGeometry, worldMaterial);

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
      cracks.uniforms.uAspect.value = width / height;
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
      breakout: { from: new THREE.Vector3(7.5, 2.4, 15.5), look: new THREE.Vector3(-3.5, 0, 0) },
      approach: { from: new THREE.Vector3(-13, 3.4, 6.5), look: new THREE.Vector3(30, -1.5, -3) },
    };
    const position = new THREE.Vector3();
    const target = new THREE.Vector3();
    let shownPhase = '';
    let frame = 0;
    const startedAt = performance.now();
    const render = () => {
      const time = Math.min(WARP_FILM_SECONDS, (performance.now() - startedAt) / 1000);
      const inHyper = time >= ENTER && time < EXIT;
      const emerged = time >= EXIT;
      const since = time - EXIT;
      const cracking = inHyper ? smooth(CRACK, EXIT, time) : 0;
      // The vessel shoots out of the gate and brakes hard, then cruises toward the planet.
      const burst = 1 - Math.pow(1 - Math.min(1, Math.max(0, since / 1.5)), 4);
      const shipX = GATE_X + burst * 11 + smooth(1.4, WARP_FILM_SECONDS - EXIT, since) * 9;

      // Camera
      if (time < ENTER) {
        // A locked side shot: only a slow push-in, so the ship's dash is what moves.
        position.copy(shots.side.from);
        target.copy(shots.side.look);
        position.x += (1 - smooth(0, 3.4, time)) * -1.6;
        position.z -= smooth(0, 3.4, time) * 1.4;
      } else if (emerged) {
        const swing = smooth(1.15, 2.7, since);
        position.lerpVectors(shots.breakout.from, shots.approach.from, swing);
        // Swing round the near side rather than through the ship.
        position.z += Math.sin(swing * Math.PI) * 7;
        target.lerpVectors(shots.breakout.look, shots.approach.look, swing);
        position.x += shipX * swing + smooth(2.5, WARP_FILM_SECONDS - EXIT, since) * 4;
      } else {
        const drift = time - ENTER;
        position.copy(shots.hyper.from);
        position.x += Math.sin(drift * 0.7) * 0.8;
        position.y += Math.sin(drift * 1.1) * 0.45;
        position.z += Math.cos(drift * 0.55) * 0.9;
        target.copy(shots.hyper.look);
      }
      const departShake = time < ENTER ? swell(time, LAUNCH + 0.12, 0.05, 0.5) * 0.16 : inHyper ? 0.022 + cracking * 0.13 : 0;
      const shake = calm ? 0 : departShake + (emerged ? Math.exp(-since * 2.6) * 0.34 : 0);
      position.x += Math.sin(time * 47) * shake;
      position.y += Math.sin(time * 61 + 1.7) * shake;
      camera.position.copy(target).addScaledVector(position.sub(target), distanceScale);
      camera.lookAt(target);

      const departing0 = time < ENTER;
      // Ship: holds station, dives into the corridor, then rides hyperspace.
      // Creep up to the gates, then fire: slow, slow, then a violent dash that stretches the ship into a line.
      const launch = Math.max(0, (time - LAUNCH) / 0.85);
      const dash = Math.pow(Math.min(1.4, launch), 4) * 120;
      const creep = smooth(0, LAUNCH, time) * 1.1;
      const stretchShip = smooth(0.12, 0.5, launch);
      const departX = creep + dash;
      flight.position.set(emerged ? shipX : inHyper ? cracking * cracking * 1.6 : departX, inHyper ? Math.sin(time * 1.9) * 0.1 : 0, emerged || inHyper ? 0 : -launch * launch * 6);
      flight.scale.set(departing0 ? 1 + stretchShip * 11 : 1, departing0 ? 1 - stretchShip * 0.7 : 1, departing0 ? 1 - stretchShip * 0.7 : 1);
      // A single roll as it comes out of the gate.
      flight.rotation.x = inHyper ? Math.sin(time * 1.3) * 0.12 : emerged && !calm ? (1 - smooth(0.1, 1.7, since)) * -Math.PI * 2 : 0;
      craft.userData.setThrust(time < LAUNCH - 0.5 ? 0.35 : emerged ? 1 - smooth(0.9, 1.8, since) * 0.45 : 1);
      driveGlow.forEach((sprite) => { (sprite.material as THREE.SpriteMaterial).opacity = inHyper ? 0.85 : emerged ? 0.9 - smooth(0.9, 1.8, since) * 0.5 : smooth(LAUNCH - 0.8, LAUNCH + 0.2, time) * 0.9; });

      // Departure effects
      const departing = time < ENTER;
      const pulseAtLaunch = swell(time, LAUNCH + 0.1, 0.12, 0.7);
      const collapse = smooth(LAUNCH + 0.7, LAUNCH + 1.5, time);
      rings.forEach(({ effect, x, at }, index) => {
        const open = smooth(at, at + 1.1, time);
        effect.mesh.visible = departing && open > 0 && collapse < 1;
        effect.mesh.scale.setScalar(Math.max(0.001, (0.25 + open * 0.75 + Math.sin(time * 5 + index * 2) * 0.012 + pulseAtLaunch * 0.18) * (1 - collapse * collapse)));
        effect.mesh.position.x = x;
        effect.mesh.rotation.z = time * (index ? -1.3 : 0.9) * (1 + pulseAtLaunch * 3);
        effect.uniforms.uTime.value = time;
        effect.uniforms.uPower.value = open * (2.3 + pulseAtLaunch * 2.2);
        const halo = gateHalos[index].material as THREE.SpriteMaterial;
        gateHalos[index].visible = effect.mesh.visible;
        halo.opacity = open * (0.55 + pulseAtLaunch * 0.45) * (1 - collapse);
        gateHalos[index].scale.setScalar(7.5 * (0.5 + open * 0.5 + pulseAtLaunch * 0.5));
      });
      const gateGlow = emerged ? Math.max(0, 1 - since / 2.1) : 0;
      gateLight.intensity = departing ? smooth(0.5, 2, time) * (22 + pulseAtLaunch * 60) * (1 - collapse) : gateGlow * 40;
      gateLight.color.set(departing ? '#ff2038' : '#58bfff');
      gateLight.position.set(departing ? 2.6 : GATE_X + 1.5, 1.2, 1.4);
      corridor.mesh.visible = false;
      corridor.uniforms.uTime.value = time;
      corridor.uniforms.uPower.value = smooth(2.8, 4.2, time);
      exitLight.mesh.visible = departing && time > LAUNCH - 0.2 && time < LAUNCH + 1.4;
      exitLight.mesh.position.set(2.6, 0, 0.3);
      exitLight.mesh.quaternion.copy(camera.quaternion);
      exitLight.mesh.scale.setScalar(0.25 + pulseAtLaunch * 0.55);
      exitLight.uniforms.uTime.value = time;
      exitLight.uniforms.uPower.value = pulseAtLaunch;
      // The dash leaves a thin hot line straight across the frame that thins away to nothing.
      const lineAge = (time - LAUNCH - 0.28) / 1.1;
      const lineOn = departing && lineAge > 0 && lineAge < 1;
      const lineFade = lineOn ? Math.pow(1 - lineAge, 1.6) : 0;
      const lineHead = Math.min(70, 2.6 + Math.pow(Math.min(1, lineAge * 1.6 + 0.35), 2) * 70);
      const lineTail = 2.6 + smooth(0.1, 0.9, lineAge) * (lineHead - 2.6);
      const lineLength = Math.max(0.01, lineHead - lineTail);
      streakBody.visible = streakCore.visible = lineOn;
      streakBody.position.set((lineHead + lineTail) / 2, 0.02, 0.2);
      streakCore.position.set((lineHead + lineTail) / 2, 0.02, 0.22);
      streakBody.scale.set(lineLength, 0.2 * lineFade + 0.01, 1);
      streakCore.scale.set(lineLength, 0.045 * lineFade + 0.003, 1);
      (streakBody.material as THREE.MeshBasicMaterial).opacity = 0.7 * lineFade;
      (streakCore.material as THREE.MeshBasicMaterial).opacity = lineFade;

      // Breaking out
      cracks.mesh.visible = cracking > 0;
      cracks.uniforms.uPower.value = cracking;
      // The gate snaps shut behind the ship and leaves one last flare.
      const closing = smooth(1.15, 1.65, since);
      exitRings.forEach(({ effect, spin }, index) => {
        effect.mesh.visible = emerged && closing < 1;
        effect.mesh.scale.setScalar(Math.max(0.001, (0.35 + smooth(0, 0.35, since) * 0.75) * (1 - closing)) + (index ? 0 : Math.sin(time * 9) * 0.015));
        effect.mesh.rotation.z = time * spin * (1 + closing * 5);
        effect.uniforms.uTime.value = time;
        effect.uniforms.uPower.value = emerged ? 1 : 0;
      });
      const implosion = swell(since, 1.65, 0.3, 0.7);
      gateFlare.mesh.visible = emerged && since < 2.4;
      gateFlare.mesh.quaternion.copy(camera.quaternion);
      gateFlare.mesh.scale.setScalar(0.45 + implosion * 0.9);
      gateFlare.uniforms.uTime.value = time;
      gateFlare.uniforms.uPower.value = Math.max(emerged ? 1 - smooth(0.2, 1.2, since) : 0, implosion);
      shards.update(emerged ? since : -1);
      shockwaves.forEach(({ effect, delay, reach }) => {
        const age = (since - delay) / 1.5;
        effect.mesh.visible = emerged && age > 0 && age < 1;
        effect.mesh.scale.setScalar(1 + (1 - Math.pow(1 - Math.min(1, Math.max(0, age)), 3)) * reach);
        effect.uniforms.uPower.value = Math.pow(1 - Math.min(1, Math.max(0, age)), 1.6);
      });
      arrivalGroup.visible = emerged;
      world.rotation.y = 1.9 + time * 0.012;
      const rising = smooth(1.5, WARP_FILM_SECONDS - EXIT, since);
      sunrise.mesh.visible = emerged && rising > 0;
      sunrise.mesh.quaternion.copy(camera.quaternion);
      sunrise.mesh.scale.setScalar(0.4 + rising * 1.5);
      sunrise.uniforms.uTime.value = time * 0.4;
      sunrise.uniforms.uPower.value = rising;

      // Stars stretch into lines on the way in, and shrink back to points on the way out.
      const braking = emerged ? 1 - smooth(0, 1.7, since) : 0;
      const stretch = emerged ? braking : smooth(LAUNCH - 0.1, LAUNCH + 0.9, time) * (1 - smooth(LAUNCH + 1.2, ENTER, time));
      streaks.visible = departing || (emerged && braking > 0.01);
      streakMaterial.opacity = departing ? 0.12 + stretch * 0.7 : braking * 0.8;
      if (streaks.visible) {
        const travelled = emerged ? (1 - braking * braking) * 55 : stretch * stretch * 70;
        streakSeeds.forEach((star, index) => {
          const x = ((star.x - travelled + 45) % 90 + 90) % 90 - 45;
          const length = 0.05 + stretch * star.length * 9;
          streakPositions.set([x, star.y, star.z, x + length, star.y, star.z], index * 6);
        });
        streakGeometry.attributes.position.needsUpdate = true;
      }

      // Space
      sky.visible = departing || emerged;
      originPlanet.visible = departing;
      hyperspace.mesh.visible = inHyper;
      // The tunnel races as the exit nears.
      hyperspace.uniforms.uTime.value = (time - ENTER + cracking * cracking * 1.1) * (calm ? 0.45 : 1);
      hyperspace.uniforms.uPower.value = 1 - cracking * 0.35;
      hyperspace.uniforms.uCentre.value.set(0.34 + Math.sin(time * 0.8) * 0.16, 0.08 + Math.cos(time * 1.15) * 0.12);
      cracks.uniforms.uCentre.value.copy(hyperspace.uniforms.uCentre.value);
      const axes = hyperspace.uniforms.uAxes.value;
      for (let axis = 0; axis < 8; axis += 1) {
        axes[axis] = Math.sin(time * (0.31 + axis * 0.097) + axis * 1.7) + 0.35 * Math.sin(time * (0.9 + axis * 0.21));
      }
      sunLight.color.set(inHyper ? '#9d8cff' : '#dfeaff');
      sunLight.intensity = inHyper ? 2.2 : emerged ? 2.6 : 1.4;
      if (emerged) sunLight.position.copy(SUN_DIRECTION).multiplyScalar(20);

      // Overlay
      const flash = Math.max(swell(time, ENTER, 0.55, 0.75), swell(time, EXIT, 0.3, 0.55) * 0.97, smooth(WARP_FILM_SECONDS - 0.45, WARP_FILM_SECONDS, time));
      if (flashRef.current) {
        const ending = time > WARP_FILM_SECONDS - 0.5;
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
  }, [originAssetId, originKind, destinationAssetId]);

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
          <p className="text-xs font-black">{originKind === 'star' ? '帰還：' : '目的地：'}{destination.planetName}<span className="ml-2 text-[10px] font-semibold text-slate-300">{originKind === 'star' ? '母星へ帰還中' : destination.ownerName + 'さんの惑星'}</span></p>
          <p className="font-mono text-[11px] text-cyan-100"><span ref={distanceRef}>0.0</span> / {WARP_DISTANCE_LIGHT_YEARS.toFixed(1)} 光年</p>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10"><div ref={barRef} className="h-full rounded-full bg-gradient-to-r from-rose-500 via-fuchsia-400 to-cyan-300" style={{ width: 0 }} /></div>
        <p className="mt-2 text-[9px] text-slate-400">空間を歪めて出入口を近づける航法 · 実効速度 光速の3億倍（架空の設定）</p>
      </div>
    </div>
  );
}
