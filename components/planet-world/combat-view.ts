import * as THREE from 'three';
import { isLocked, type Blast, type Combat, type Shot, type Tanker, type Target, type Vec3 } from '@/lib/fighter-combat';

// Draws the combat simulation into the surface scene. Positions are world km; the camera position is
// subtracted here, because the surface scene is drawn around its camera.

type Resources = Array<{ dispose: () => void }>;
const TRAIL_POINTS = 36;

export type ViewFrame = {
  eye: THREE.Vector3; ship: THREE.Vector3; forward: THREE.Vector3;
  infrared: boolean; impact: Vec3 | null; tanker: Tanker | null; chute: boolean;
};

function markerTexture(shape: 'square' | 'diamond' | 'circle', color: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d');
  if (context) {
    context.strokeStyle = color;
    context.lineWidth = 6;
    context.beginPath();
    if (shape === 'square') context.rect(10, 10, 44, 44);
    else if (shape === 'diamond') { context.moveTo(32, 3); context.lineTo(61, 32); context.lineTo(32, 61); context.lineTo(3, 32); context.closePath(); }
    else { context.arc(32, 32, 24, 0, Math.PI * 2); context.moveTo(32, 26); context.lineTo(32, 38); context.moveTo(26, 32); context.lineTo(38, 32); }
    context.stroke();
  }
  return new THREE.CanvasTexture(canvas);
}

export function makeCombatView(scene: THREE.Object3D, resources: Resources) {
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
  const basic = (color: string) => keep(new THREE.MeshBasicMaterial({ color }));
  const red = basic('#e8483c');
  const olive = basic('#77804f');
  const dark = basic('#3c4252');
  const grey = basic('#b9c2cf');
  const concrete = basic('#9a8f7c');
  const hot = basic('#ffffff');
  const gold = basic('#ffd45a');
  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const ball = keep(new THREE.SphereGeometry(1, 16, 12));
  const cone = keep(new THREE.ConeGeometry(1, 1, 10).rotateX(-Math.PI / 2));
  const tube = keep(new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2));
  const ring = keep(new THREE.TorusGeometry(0.25, 0.008, 8, 48));
  const trailMaterial = keep(new THREE.LineBasicMaterial({ ...additive, color: 0xd7e3f5, opacity: 0.55 }));
  const tracerMaterial = keep(new THREE.LineBasicMaterial({ ...additive, color: 0xffe27a }));
  const hostileTracer = keep(new THREE.LineBasicMaterial({ ...additive, color: 0xff6a4a }));
  const glowTexture = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (context) {
      const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,240,210,1)');
      gradient.addColorStop(0.3, 'rgba(255,170,90,.55)');
      gradient.addColorStop(1, 'rgba(255,120,40,0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 64, 64);
    }
    return keep(new THREE.CanvasTexture(canvas));
  })();
  const sprite = (map: THREE.Texture, scale: number, screen: boolean) => {
    const material = keep(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: !screen, blending: screen ? THREE.NormalBlending : THREE.AdditiveBlending }));
    const item = new THREE.Sprite(material);
    item.scale.setScalar(scale);
    item.renderOrder = 50;
    return item;
  };
  const glowMaterial = sprite(glowTexture, 1, false).material;
  const maps = {
    target: keep(markerTexture('square', '#7dffb4')),
    tracked: keep(markerTexture('diamond', '#ffd45a')),
    locked: keep(markerTexture('diamond', '#ff4d3d')),
    gate: keep(markerTexture('circle', '#6fe7ff')),
    impact: keep(markerTexture('circle', '#7dffb4')),
  };

  const root = new THREE.Group();
  scene.add(root);
  const part = (group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, p: [number, number, number], s: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...p);
    mesh.scale.set(...s);
    mesh.userData.paint = material;
    group.add(mesh);
    return mesh;
  };

  const buildTarget = (kind: Target['kind']) => {
    const group = new THREE.Group();
    if (kind === 'balloon') {
      part(group, ball, red, [0, 0, 0], [0.028, 0.032, 0.028]);
      part(group, box, dark, [0, -0.042, 0], [0.006, 0.006, 0.006]);
    } else if (kind === 'truck') {
      part(group, box, olive, [0, 0.003, 0.002], [0.007, 0.006, 0.014]);
      part(group, box, dark, [0, 0.002, -0.008], [0.007, 0.005, 0.005]);
    } else if (kind === 'tank') {
      part(group, box, olive, [0, 0.0025, 0], [0.01, 0.004, 0.018]);
      part(group, box, dark, [0, 0.006, 0.001], [0.006, 0.003, 0.008]);
      part(group, tube, dark, [0, 0.006, -0.008], [0.0007, 0.0007, 0.012]);
    } else if (kind === 'bunker') {
      part(group, box, concrete, [0, 0.008, 0], [0.07, 0.02, 0.05]);
      part(group, ball, dark, [0, 0.018, 0], [0.018, 0.012, 0.018]);
      part(group, box, red, [0.025, 0.035, 0], [0.002, 0.04, 0.002]);
    } else if (kind === 'fighter') {
      part(group, cone, dark, [0, 0, -0.004], [0.0045, 0.004, 0.036]);
      part(group, box, red, [0, 0, 0.004], [0.032, 0.0012, 0.009]);
      part(group, box, dark, [0, 0, 0.015], [0.016, 0.001, 0.005]);
      part(group, box, red, [-0.004, 0.005, 0.013], [0.001, 0.009, 0.005]);
      part(group, box, red, [0.004, 0.005, 0.013], [0.001, 0.009, 0.005]);
    } else if (kind === 'bomber') {
      part(group, tube, grey, [0, 0, 0], [0.007, 0.007, 0.09]);
      part(group, cone, grey, [0, 0, -0.054], [0.007, 0.007, 0.018]);
      part(group, box, grey, [0, 0, 0], [0.11, 0.0022, 0.018]);
      part(group, box, grey, [0, 0, 0.04], [0.042, 0.0018, 0.01]);
      part(group, box, dark, [0, 0.014, 0.04], [0.002, 0.022, 0.012]);
      for (const x of [-0.032, -0.017, 0.017, 0.032]) part(group, tube, dark, [x, -0.005, -0.006], [0.0028, 0.0028, 0.014]);
    } else if (kind === 'heli') {
      part(group, ball, olive, [0, 0, -0.003], [0.007, 0.007, 0.011]);
      part(group, box, olive, [0, 0.001, 0.016], [0.0025, 0.0025, 0.022]);
      part(group, box, dark, [0, 0.01, -0.002], [0.044, 0.0006, 0.003]);
      part(group, box, dark, [0, 0.01, -0.002], [0.003, 0.0006, 0.044]);
      part(group, box, dark, [0.002, 0.003, 0.027], [0.0006, 0.012, 0.0015]);
    } else if (kind === 'cruise') {
      part(group, tube, hot, [0, 0, 0], [0.0016, 0.0016, 0.018]);
      part(group, box, grey, [0, 0, 0], [0.014, 0.0006, 0.003]);
      part(group, box, red, [0, 0.002, 0.008], [0.0006, 0.004, 0.002]);
    } else if (kind === 'ship') {
      part(group, box, dark, [0, 0, 0.01], [0.026, 0.014, 0.15]);
      part(group, cone, dark, [0, 0, -0.08], [0.013, 0.007, 0.03]);
      part(group, box, grey, [0, 0.016, 0.015], [0.018, 0.018, 0.035]);
      part(group, box, red, [0, 0.036, 0.015], [0.002, 0.024, 0.002]);
      for (const z of [-0.045, 0.06]) part(group, tube, grey, [0, 0.01, z], [0.006, 0.006, 0.016]);
    } else if (kind === 'sam') {
      part(group, box, olive, [0, 0.003, 0], [0.012, 0.005, 0.022]);
      for (const x of [-0.004, 0.004]) part(group, tube, hot, [x, 0.012, 0], [0.0018, 0.0018, 0.02]).rotation.x = 0.6;
      part(group, ball, red, [0, 0.008, 0.013], [0.003, 0.003, 0.003]);
    } else if (kind === 'aaa') {
      part(group, box, dark, [0, 0.002, 0], [0.012, 0.004, 0.012]);
      part(group, ball, olive, [0, 0.006, 0], [0.005, 0.004, 0.005]);
      for (const x of [-0.002, 0.002]) part(group, tube, red, [x, 0.012, -0.007], [0.0006, 0.0006, 0.018]).rotation.x = 0.7;
    } else if (kind === 'transport') {
      part(group, tube, grey, [0, 0, 0], [0.008, 0.008, 0.07]);
      part(group, cone, grey, [0, 0, -0.04], [0.008, 0.008, 0.012]);
      part(group, box, grey, [0, 0.004, 0.002], [0.085, 0.002, 0.014]);
      part(group, box, grey, [0, 0.008, 0.03], [0.03, 0.0015, 0.008]);
      part(group, box, dark, [0, 0.016, 0.031], [0.0018, 0.016, 0.01]);
      for (const x of [-0.028, -0.012, 0.012, 0.028]) part(group, tube, dark, [x, 0.0, -0.004], [0.0028, 0.0028, 0.011]);
    } else if (kind === 'awacs') {
      part(group, tube, grey, [0, 0, 0], [0.007, 0.007, 0.06]);
      part(group, cone, grey, [0, 0, -0.036], [0.007, 0.007, 0.012]);
      part(group, box, grey, [0, 0.003, 0.004], [0.07, 0.0018, 0.012]);
      part(group, box, grey, [0, 0.006, 0.026], [0.026, 0.0014, 0.007]);
      part(group, box, dark, [0, 0.012, 0.027], [0.0016, 0.012, 0.009]);
      part(group, ball, concrete, [0, 0.014, -0.002], [0.022, 0.0025, 0.022]);
      part(group, box, dark, [0, 0.008, -0.002], [0.002, 0.008, 0.002]);
    } else if (kind === 'stealth') {
      part(group, cone, dark, [0, 0, -0.005], [0.004, 0.0016, 0.026]);
      part(group, box, dark, [-0.009, 0, 0.004], [0.022, 0.0009, 0.012]).rotation.y = 0.55;
      part(group, box, dark, [0.009, 0, 0.004], [0.022, 0.0009, 0.012]).rotation.y = -0.55;
      part(group, box, dark, [0, 0.003, 0.012], [0.014, 0.0009, 0.006]);
    } else if (kind === 'recon') {
      part(group, cone, grey, [0, 0, 0], [0.0035, 0.0035, 0.05]);
      part(group, box, grey, [0, 0, 0.006], [0.07, 0.0008, 0.006]);
      part(group, box, grey, [0, 0, 0.024], [0.016, 0.0008, 0.004]);
      part(group, box, dark, [0, 0.005, 0.022], [0.0012, 0.008, 0.006]);
    } else if (kind === 'gunship') {
      part(group, ball, dark, [0, 0, -0.003], [0.0075, 0.0075, 0.012]);
      part(group, box, dark, [0, 0.001, 0.017], [0.0025, 0.0025, 0.024]);
      part(group, box, olive, [0, 0.0005, -0.001], [0.026, 0.0012, 0.006]);
      for (const x of [-0.011, 0.011]) part(group, tube, red, [x, -0.002, -0.003], [0.0016, 0.0016, 0.009]);
      part(group, box, dark, [0, 0.0105, -0.002], [0.044, 0.0006, 0.003]);
      part(group, box, dark, [0, 0.0105, -0.002], [0.003, 0.0006, 0.044]);
      part(group, tube, dark, [0, -0.005, -0.011], [0.0008, 0.0008, 0.008]);
    } else if (kind === 'airship') {
      part(group, ball, grey, [0, 0, 0], [0.016, 0.016, 0.055]);
      part(group, box, dark, [0, -0.017, 0], [0.005, 0.004, 0.018]);
      part(group, box, red, [0, 0.01, 0.045], [0.0015, 0.016, 0.014]);
      part(group, box, red, [0.01, 0, 0.045], [0.016, 0.0015, 0.014]);
    } else if (kind === 'apc') {
      part(group, box, olive, [0, 0.003, 0], [0.008, 0.004, 0.015]);
      part(group, box, dark, [0, 0.0058, -0.002], [0.005, 0.002, 0.006]);
      part(group, tube, dark, [0, 0.0058, -0.008], [0.0005, 0.0005, 0.007]);
      for (const x of [-0.0045, 0.0045]) part(group, box, dark, [x, 0.001, 0], [0.001, 0.002, 0.014]);
    } else if (kind === 'artillery') {
      part(group, box, olive, [0, 0.003, 0.003], [0.009, 0.004, 0.015]);
      part(group, box, dark, [0, 0.0075, 0.001], [0.007, 0.004, 0.008]);
      part(group, tube, dark, [0, 0.01, -0.01], [0.0009, 0.0009, 0.022]).rotation.x = 0.35;
      for (const x of [-0.005, 0.005]) part(group, box, dark, [x, 0.001, 0.003], [0.001, 0.002, 0.014]);
    } else if (kind === 'radar') {
      part(group, box, concrete, [0, 0.003, 0], [0.018, 0.006, 0.018]);
      part(group, box, dark, [0, 0.012, 0], [0.002, 0.012, 0.002]);
      part(group, ball, grey, [0, 0.022, -0.002], [0.012, 0.012, 0.0025]).rotation.x = -0.4;
      part(group, box, red, [0.0075, 0.007, 0.0075], [0.002, 0.002, 0.002]);
    } else if (kind === 'fuel') {
      for (const [x, z] of [[-0.009, -0.007], [0.009, -0.007], [0, 0.01]]) {
        part(group, tube, grey, [x, 0.007, z], [0.007, 0.007, 0.014]).rotation.x = Math.PI / 2;
        part(group, box, red, [x, 0.0145, z], [0.0035, 0.0006, 0.0035]);
      }
      part(group, box, concrete, [0, 0.0006, 0], [0.03, 0.0012, 0.032]);
    } else if (kind === 'boat') {
      part(group, box, dark, [0, 0.001, 0.001], [0.005, 0.0025, 0.018]);
      part(group, cone, dark, [0, 0.001, -0.014], [0.0025, 0.0025, 0.008]);
      part(group, box, grey, [0, 0.0035, 0.003], [0.003, 0.0025, 0.006]);
      part(group, box, red, [0, 0.0012, 0.01], [0.0052, 0.0012, 0.003]);
    } else if (kind === 'carrier') {
      part(group, box, dark, [0, 0.003, 0], [0.04, 0.008, 0.3]);
      part(group, cone, dark, [0, 0.003, -0.17], [0.02, 0.004, 0.04]);
      part(group, box, concrete, [0, 0.0075, 0.005], [0.058, 0.0012, 0.29]);
      part(group, box, grey, [0.022, 0.016, 0.03], [0.008, 0.016, 0.05]);
      part(group, box, red, [0.022, 0.03, 0.03], [0.002, 0.012, 0.002]);
      part(group, box, hot, [-0.008, 0.0083, 0.0], [0.0015, 0.0005, 0.22]);
    } else {
      part(group, cone, grey, [0, 0, 0], [0.004, 0.004, 0.03]);
      part(group, box, dark, [0, 0, 0.003], [0.03, 0.0012, 0.007]);
      part(group, box, red, [0, 0.004, 0.012], [0.001, 0.008, 0.005]);
    }
    const marker = sprite(maps.target, 0.045, true);
    group.add(marker);
    root.add(group);
    return { group, marker };
  };
  const targets = new Map<number, ReturnType<typeof buildTarget>>();
  type ShotView = { group: THREE.Group; line: THREE.Line; history: THREE.Vector3[]; missile: boolean };
  const shots = new Map<number, ShotView>();
  const decoys = new Map<number, THREE.Sprite>();
  const gates: Array<{ mesh: THREE.Mesh; marker: THREE.Sprite }> = [];
  const gateMaterial = keep(new THREE.MeshBasicMaterial({ ...additive, color: '#6fe7ff', opacity: 0.55 }));
  const blasts: Array<{ pos: THREE.Vector3; age: number; size: number; mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }> = [];

  const impact = sprite(maps.impact, 0.06, true);
  root.add(impact);
  const tanker = new THREE.Group();
  part(tanker, tube, grey, [0, 0, 0], [0.003, 0.003, 0.042]);
  part(tanker, box, grey, [0, 0, 0], [0.046, 0.001, 0.008]);
  part(tanker, box, dark, [0, 0.006, 0.018], [0.001, 0.01, 0.006]);
  part(tanker, box, grey, [0, 0, 0.018], [0.018, 0.001, 0.005]);
  part(tanker, tube, gold, [0, -0.012, 0.045], [0.0006, 0.0006, 0.045]).rotation.x = 0.25;
  const tankerMarker = sprite(maps.gate, 0.045, true);
  tanker.add(tankerMarker);
  root.add(tanker);
  const chute = new THREE.Group();
  part(chute, keep(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: '#f2efe6', side: THREE.DoubleSide })), [0, 0, 0], [0.005, 0.005, 0.004]);
  part(chute, box, dark, [0, 0, -0.008], [0.0003, 0.0003, 0.016]);
  root.add(chute);

  const place = (object: THREE.Object3D, pos: Vec3, eye: THREE.Vector3) => object.position.set(pos.x - eye.x, pos.y - eye.y, pos.z - eye.z);
  const orient = (object: THREE.Object3D, direction: Vec3, pos: Vec3) => {
    const forward = new THREE.Vector3(direction.x, direction.y, direction.z).normalize();
    const up = new THREE.Vector3(pos.x, pos.y, pos.z).normalize();
    const right = new THREE.Vector3().crossVectors(forward, up).normalize();
    object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, new THREE.Vector3().crossVectors(right, forward), forward.negate()));
  };

  const dropShot = (id: number, view: ShotView) => {
    root.remove(view.group, view.line);
    view.line.geometry.dispose();
    shots.delete(id);
  };
  const buildShot = (shot: Shot) => {
    const missile = shot.weapon !== 'gun';
    const group = new THREE.Group();
    if (missile) {
      const bomb = shot.weapon === 'bomb' || shot.weapon === 'lgb';
      part(group, tube, bomb ? dark : hot, [0, 0, 0], bomb ? [0.0012, 0.0012, 0.006] : [0.0005, 0.0005, 0.006]);
      if (!bomb) {
        const glow = new THREE.Sprite(glowMaterial);
        glow.scale.setScalar(0.03);
        glow.position.z = 0.004;
        group.add(glow);
      }
      root.add(group);
    }
    const count = missile ? TRAIL_POINTS : 2;
    const geometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: count }, () => new THREE.Vector3()));
    const line = new THREE.Line(geometry, missile ? trailMaterial : shot.hostile ? hostileTracer : tracerMaterial);
    line.frustumCulled = false;
    line.visible = shot.weapon !== 'bomb' && shot.weapon !== 'lgb';
    root.add(line);
    const view = { group, line, history: [], missile };
    shots.set(shot.id, view);
    return view;
  };

  return {
    update(dt: number, combat: Combat, exploded: Blast[], frame: ViewFrame) {
      const { eye } = frame;
      const alive = new Set(combat.targets.map((t) => t.id));
      targets.forEach((view, id) => { if (!alive.has(id)) { root.remove(view.group); targets.delete(id); } });
      for (const target of combat.targets) {
        const view = targets.get(target.id) ?? buildTarget(target.kind);
        targets.set(target.id, view);
        place(view.group, target.pos, eye);
        // Whatever is moving faces the way it goes; the rest just stands upright.
        if (target.kind !== 'balloon' && Math.hypot(target.vel.x, target.vel.y, target.vel.z) > 1e-6) orient(view.group, target.vel, target.pos);
        else view.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(target.pos.x, target.pos.y, target.pos.z).normalize());
        view.group.children.forEach((child) => { if (child instanceof THREE.Mesh) child.material = frame.infrared ? hot : child.userData.paint; });
        view.marker.material.map = target.id !== combat.locked ? maps.target : isLocked(combat) ? maps.locked : maps.tracked;
        view.marker.scale.setScalar(target.id === combat.locked && !isLocked(combat) ? 0.045 * (2.4 - 1.4 * combat.lockProgress) : 0.045);
      }

      const flying = new Set(combat.shots.map((s) => s.id));
      shots.forEach((view, id) => { if (!flying.has(id)) dropShot(id, view); });
      for (const shot of combat.shots) {
        const view = shots.get(shot.id) ?? buildShot(shot);
        const now = new THREE.Vector3(shot.pos.x, shot.pos.y, shot.pos.z);
        const positions = view.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        if (view.missile) {
          place(view.group, shot.pos, eye);
          orient(view.group, shot.vel, shot.pos);
          view.history.unshift(now);
          if (view.history.length > TRAIL_POINTS) view.history.pop();
          for (let k = 0; k < TRAIL_POINTS; k += 1) {
            const point = view.history[Math.min(k, view.history.length - 1)];
            positions.setXYZ(k, point.x - eye.x, point.y - eye.y, point.z - eye.z);
          }
        } else {
          positions.setXYZ(0, now.x - eye.x, now.y - eye.y, now.z - eye.z);
          positions.setXYZ(1, now.x - eye.x - shot.vel.x * 0.03, now.y - eye.y - shot.vel.y * 0.03, now.z - eye.z - shot.vel.z * 0.03);
        }
        positions.needsUpdate = true;
      }

      const burning = new Set(combat.decoys.map((d) => d.id));
      decoys.forEach((item, id) => { if (!burning.has(id)) { root.remove(item); decoys.delete(id); } });
      for (const decoy of combat.decoys) {
        let item = decoys.get(decoy.id);
        if (!item) { item = new THREE.Sprite(glowMaterial); item.scale.setScalar(0.035); root.add(item); decoys.set(decoy.id, item); }
        place(item, decoy.pos, eye);
      }

      while (gates.length < combat.gates.length) {
        const mesh = new THREE.Mesh(ring, gateMaterial);
        const marker = sprite(maps.gate, 0.025, true);
        root.add(mesh, marker);
        gates.push({ mesh, marker });
      }
      gates.forEach(({ mesh, marker }, index) => {
        const gate = combat.gates[index];
        mesh.visible = marker.visible = Boolean(gate && !gate.passed);
        if (!gate || gate.passed) return;
        place(mesh, gate.pos, eye);
        place(marker, gate.pos, eye);
        // Ring faces the way it is flown: across the line to the next gate.
        const other = combat.gates[index + 1] ?? combat.gates[index - 1];
        if (other) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(other.pos.x - gate.pos.x, other.pos.y - gate.pos.y, other.pos.z - gate.pos.z).normalize());
      });

      for (const blast of exploded) {
        const material = new THREE.MeshBasicMaterial({ ...additive, color: 0xffc480, opacity: 1 });
        const mesh = new THREE.Mesh(ball, material);
        root.add(mesh);
        blasts.push({ pos: new THREE.Vector3(blast.pos.x, blast.pos.y, blast.pos.z), age: 0, size: blast.size, mesh, material });
      }
      for (let i = blasts.length - 1; i >= 0; i -= 1) {
        const blast = blasts[i];
        blast.age += dt;
        const t = blast.age / 0.9;
        if (t >= 1) { root.remove(blast.mesh); blast.material.dispose(); blasts.splice(i, 1); continue; }
        place(blast.mesh, blast.pos, eye);
        blast.mesh.scale.setScalar(blast.size * (0.15 + Math.sqrt(t)));
        blast.material.opacity = (1 - t) * (1 - t);
      }

      impact.visible = Boolean(frame.impact);
      if (frame.impact) place(impact, frame.impact, eye);
      tanker.visible = Boolean(frame.tanker);
      if (frame.tanker) { place(tanker, frame.tanker.pos, eye); orient(tanker, frame.tanker.dir, frame.tanker.pos); }
      chute.visible = frame.chute;
      if (frame.chute) {
        chute.position.copy(frame.ship).addScaledVector(frame.forward, -0.028).sub(eye);
        chute.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), frame.forward);
      }
    },
    dispose() {
      shots.forEach((view, id) => dropShot(id, view));
      blasts.forEach((blast) => { root.remove(blast.mesh); blast.material.dispose(); });
      blasts.length = 0;
      scene.remove(root);
    },
  };
}
