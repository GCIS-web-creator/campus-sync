import * as THREE from 'three';

// 戦闘機のミサイル。両翼のパイロンから1発ずつ交互に発射し、モーターで加速して自由に飛ぶ。
// 位置は世界座標（km）で持ち、描画のときだけカメラ位置を引く。

type Resources = Array<{ dispose: () => void }>;
type Vec = { x: number; y: number; z: number };

export const MISSILE_MAGAZINE = 8;
const RELOAD_SECONDS = 5;
const LAUNCH_INTERVAL = 0.55;
const BURN_SECONDS = 4.5;
const LIFE_SECONDS = 11;
const BOOST_ACCEL = 0.9; // km/s²
const TRAIL_POINTS = 36;

type Missile = { pos: THREE.Vector3; vel: THREE.Vector3; age: number; group: THREE.Group; flame: THREE.Mesh; trail: THREE.Line; history: THREE.Vector3[] };
type Blast = { pos: THREE.Vector3; age: number; mesh: THREE.Mesh };

export type MissileFrame = {
  fire: boolean;
  ship: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  speed: number;
  eye: THREE.Vector3;
  canFire: boolean;
  hit: (position: Vec) => boolean;
};

export function makeMissileSystem(scene: THREE.Object3D, resources: Resources) {
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;
  const bodyGeometry = keep(new THREE.CylinderGeometry(0.00018, 0.00018, 0.0034, 8).rotateX(Math.PI / 2));
  const bodyMaterial = keep(new THREE.MeshBasicMaterial({ color: 0xe8edf5 }));
  const flameGeometry = keep(new THREE.ConeGeometry(0.00022, 0.0022, 8).rotateX(-Math.PI / 2));
  const flameMaterial = keep(new THREE.MeshBasicMaterial({ ...additive, color: 0xffb066 }));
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
  const glowMaterial = keep(new THREE.SpriteMaterial({ map: glowTexture, ...additive, depthTest: false }));
  const trailMaterial = keep(new THREE.LineBasicMaterial({ ...additive, color: 0xd7e3f5, opacity: 0.55 }));
  const blastGeometry = keep(new THREE.SphereGeometry(1, 16, 12));

  const root = new THREE.Group();
  root.renderOrder = 40;
  scene.add(root);
  const missiles: Missile[] = [];
  const blasts: Blast[] = [];
  let ammo = MISSILE_MAGAZINE;
  let cooldown = 0;
  let reload = 0;
  let side = 1;
  let wasFire = false;

  const explode = (pos: THREE.Vector3) => {
    const material = new THREE.MeshBasicMaterial({ ...additive, color: 0xffc480, opacity: 1 });
    const mesh = new THREE.Mesh(blastGeometry, material);
    root.add(mesh);
    blasts.push({ pos: pos.clone(), age: 0, mesh });
  };

  const remove = (index: number) => {
    const missile = missiles[index];
    root.remove(missile.group);
    root.remove(missile.trail);
    missile.trail.geometry.dispose();
    missiles.splice(index, 1);
  };

  const launch = (frame: MissileFrame) => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(bodyGeometry, bodyMaterial));
    const flame = new THREE.Mesh(flameGeometry, flameMaterial);
    flame.position.z = 0.0028;
    group.add(flame);
    const glow = new THREE.Sprite(glowMaterial);
    glow.scale.setScalar(0.03);
    glow.position.z = 0.002;
    group.add(glow);
    root.add(group);
    const pos = frame.ship.clone()
      .addScaledVector(frame.right, 0.0065 * side)
      .addScaledVector(frame.up, -0.0016)
      .addScaledVector(frame.forward, 0.003);
    side = -side;
    const vel = frame.forward.clone().multiplyScalar(frame.speed + 0.05);
    const trailGeometry = new THREE.BufferGeometry().setFromPoints(Array.from({ length: TRAIL_POINTS }, () => new THREE.Vector3()));
    const trail = new THREE.Line(trailGeometry, trailMaterial);
    trail.frustumCulled = false;
    root.add(trail);
    missiles.push({ pos, vel, age: 0, group, flame, trail, history: [] });
    ammo -= 1;
    cooldown = LAUNCH_INTERVAL;
  };

  return {
    update(dt: number, frame: MissileFrame) {
      cooldown = Math.max(0, cooldown - dt);
      if (ammo < MISSILE_MAGAZINE) {
        reload += dt;
        if (reload >= RELOAD_SECONDS) { reload = 0; ammo += 1; }
      } else reload = 0;
      if (frame.fire && !wasFire && frame.canFire && ammo > 0 && cooldown <= 0) launch(frame);
      wasFire = frame.fire;

      for (let i = missiles.length - 1; i >= 0; i -= 1) {
        const m = missiles[i];
        m.age += dt;
        const direction = m.vel.clone().normalize();
        const burning = m.age < BURN_SECONDS;
        if (burning) m.vel.addScaledVector(direction, BOOST_ACCEL * dt);
        const before = m.pos.clone();
        m.pos.addScaledVector(m.vel, dt);
        m.history.unshift(m.pos.clone());
        if (m.history.length > TRAIL_POINTS) m.history.pop();
        const positions = m.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let k = 0; k < TRAIL_POINTS; k += 1) {
          const point = m.history[Math.min(k, m.history.length - 1)] ?? m.pos;
          positions.setXYZ(k, point.x - frame.eye.x, point.y - frame.eye.y, point.z - frame.eye.z);
        }
        positions.needsUpdate = true;
        m.group.position.copy(m.pos).sub(frame.eye);
        m.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), m.vel.clone().normalize());
        m.flame.visible = burning;
        if (m.age > 0.25 && (frame.hit(m.pos) || frame.hit(before.lerp(m.pos, 0.5))) || m.age > LIFE_SECONDS) {
          explode(m.pos);
          remove(i);
        }
      }
      for (let i = blasts.length - 1; i >= 0; i -= 1) {
        const b = blasts[i];
        b.age += dt;
        const t = b.age / 0.9;
        if (t >= 1) {
          root.remove(b.mesh);
          (b.mesh.material as THREE.Material).dispose();
          blasts.splice(i, 1);
          continue;
        }
        b.mesh.position.copy(b.pos).sub(frame.eye);
        b.mesh.scale.setScalar(0.004 + 0.03 * Math.sqrt(t));
        (b.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * (1 - t);
      }
    },
    hud() { return { ammo, reloading: ammo < MISSILE_MAGAZINE, cooldown }; },
    dispose() {
      while (missiles.length) remove(missiles.length - 1);
      blasts.forEach((b) => { root.remove(b.mesh); (b.mesh.material as THREE.Material).dispose(); });
      blasts.length = 0;
      scene.remove(root);
    },
  };
}
