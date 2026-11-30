'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createSatelliteModels } from '@/components/satellites/models';
import { formatSatelliteLength, formatSatelliteRatio, getArtificialSatelliteLengthMeters, getUnlockedArtificialSatelliteCount } from '@/lib/planet-satellite-catalog';

type Props = { stage: number; planetName: string; initialIndex: number; onBack: () => void };

/** Satellites are too small to see beside the planet, so they are shown here one at a time. */
export default function SatelliteViewer({ stage, planetName, initialIndex, onBack }: Props) {
  const count = getUnlockedArtificialSatelliteCount(stage);
  const [selected, setSelected] = useState(Math.min(initialIndex, count - 1));
  const [catalog] = useState(() => createSatelliteModels(THREE).map(([name, subtitle, description]) => ({ name, subtitle, description })).slice(0, count));
  const [failed, setFailed] = useState(false);
  const mountRef = useRef<HTMLDivElement>(null);
  const showRef = useRef<(index: number) => void>(() => {});
  const selectedRef = useRef(selected);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
    catch { setFailed(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
    mount.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const generator = new THREE.PMREMGenerator(renderer);
    const environment = generator.fromScene(new RoomEnvironment(), 0.04);
    generator.dispose();
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.7;
    const sun = new THREE.DirectionalLight('#fff4e2', 2.4);
    sun.position.set(3, 4, 2);
    scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.1;

    const definitions = createSatelliteModels(THREE);
    const release = (model: THREE.Object3D) => model.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        Object.values(material).forEach((value) => { if (value instanceof THREE.Texture) value.dispose(); });
        material.dispose();
      }
    });
    let current: THREE.Group | null = null;
    showRef.current = (index) => {
      if (current) { scene.remove(current); release(current); }
      const model = definitions[index][4]() as THREE.Group;
      const bounds = new THREE.Box3().setFromObject(model);
      const sphere = bounds.getBoundingSphere(new THREE.Sphere());
      model.position.sub(sphere.center);
      current = new THREE.Group();
      current.add(model);
      scene.add(current);
      const distance = sphere.radius / Math.sin(camera.fov * Math.PI / 360) / Math.min(1, camera.aspect) * 1.02;
      camera.position.set(0.55, 0.38, 0.75).normalize().multiplyScalar(distance);
      controls.minDistance = sphere.radius * 1.2;
      controls.maxDistance = distance * 2.5;
      controls.target.set(0, 0, 0);
      controls.update();
    };
    const resize = () => {
      const width = Math.max(1, mount.clientWidth), height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    showRef.current(selectedRef.current);
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    let frame = 0;
    const render = () => {
      controls.update();
      renderer.render(scene, camera);
      mount.dataset.ready = 'true';
      frame = window.requestAnimationFrame(render);
    };
    render();
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      if (current) release(current);
      showRef.current = () => {};
      controls.dispose();
      environment.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    if (selectedRef.current === selected) return;
    selectedRef.current = selected;
    showRef.current(selected);
  }, [selected]);

  const info = catalog[selected];
  const meters = getArtificialSatelliteLengthMeters(selected);

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-[#060b18] text-white">
      <div className="flex items-center justify-between gap-2 p-3">
        <div>
          <p className="text-[9px] font-black tracking-[.2em] text-cyan-300">SATELLITE HANGAR</p>
          <p className="mt-0.5 text-xs font-bold">{planetName}の人工衛星 · {count}機</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-xl border border-white/20 bg-slate-900 px-3 py-2 text-[10px] font-bold">惑星視点へ戻る</button>
      </div>
      <div className="flex gap-1.5 overflow-x-auto px-3 pb-2">
        {catalog.map((satellite, index) => (
          <button key={satellite.name} type="button" aria-pressed={index === selected} onClick={() => setSelected(index)}
            className={'shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold ' + (index === selected ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-white')}>{satellite.name}</button>
        ))}
      </div>
      <div ref={mountRef} className="relative min-h-0 flex-1" aria-label={info.name + 'の3Dモデル'}>
        {failed && <p className="absolute inset-x-0 top-1/2 text-center text-xs text-amber-200">この端末では3D表示を初期化できませんでした。</p>}
      </div>
      <div className="border-t border-white/10 bg-slate-950/80 p-3">
        <h3 className="text-sm font-black">{info.name}<span className="ml-2 text-[10px] font-semibold text-slate-400">{info.subtitle}</span></h3>
        <p className="mt-1 text-[10px] leading-5 text-slate-300">{info.description}</p>
        <p className="mt-1 text-[10px] font-bold text-cyan-200">想定の大きさ {formatSatelliteLength(meters)} · 惑星の直径の{formatSatelliteRatio(meters)}</p>
        <p className="mt-1 text-[9px] text-slate-500">ドラッグで回転・ホイール／ピンチで拡大。大きさは地球サイズの惑星を基準にした想定値です。</p>
      </div>
    </div>
  );
}
