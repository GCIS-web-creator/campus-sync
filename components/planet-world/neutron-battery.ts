import * as THREE from 'three';
import { VOYAGE_SCALE } from '@/lib/planet-star-voyage';
import type { BatteryLayout } from '@/components/planet-world/weapon-layout';

// 中性子砲。小口径は前面の砲塔の連射、中口径は短いチャージ、特大砲は長いチャージで発射する。
// 長さの単位は艦長（機首は -Z）。

type Resources = Array<{ dispose: () => void }>;

const CYCLE = 0.4;
const MEDIUM = { chargeSeconds: 1.2, beamSeconds: 1.2, cooldownSeconds: 2, reach: 10 };
const BIG = { chargeSeconds: 2.4, beamSeconds: 1.8, cooldownSeconds: 3.5, reach: 16 };
export const COOLDOWN_SECONDS = { medium: MEDIUM.cooldownSeconds, big: BIG.cooldownSeconds };

const smooth = (t: number, a: number, b: number) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const random = (a: number, b: number) => a + Math.random() * (b - a);

export type BatteryInput = { small: boolean; medium: boolean; big: boolean };
export type ChargeState = 'ready' | 'charging' | 'full' | 'firing' | 'cooling';
export type WeaponHud = { charge: number; state: ChargeState; cooldown: number };
export type BatteryHud = { medium: WeaponHud; big: WeaponHud };

export function makeNeutronBattery(ship: THREE.Object3D, resources: Resources, layout: BatteryLayout) {
  const SMALL_COUNT = layout.small.length;
  const COUNT = SMALL_COUNT + layout.heavy.length;
  const root = new THREE.Group();
  root.visible = false;
  root.renderOrder = 50;
  // The vessel's own units are voyage units (one ship = spacecraftLength); the guns are drawn in ship lengths.
  root.scale.setScalar(VOYAGE_SCALE.spacecraftLength);
  ship.add(root);
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const additive = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;

  // Muzzle flashes at the 21 ports.
  const ports: THREE.Vector3[] = [];
  const delay: number[] = [];
  const radii: number[] = [];
  const rowYs = [...new Set(layout.small.map(([, y]) => y))].sort((u, v) => v - u);
  layout.small.forEach(([x, y, z]) => {
    ports.push(new THREE.Vector3(x, y, z - 0.013));
    delay.push(rowYs.indexOf(y) * 0.045 + random(-0.01, 0.01));
    radii.push(layout.smallRadius * 1.6);
  });
  // The heavy muzzles join the volley with fat, long shells.
  layout.heavy.forEach(([x, y, z, radius], index) => {
    ports.push(new THREE.Vector3(x, y, z - 0.02));
    delay.push(0.06 + index * 0.07);
    radii.push(radius * 1.5);
  });
  const flashGeometry = keep(new THREE.CircleGeometry(1, 16));
  const flashes = new THREE.InstancedMesh(flashGeometry, keep(new THREE.MeshBasicMaterial({ ...additive, color: 0xffffff })), COUNT);
  flashes.frustumCulled = false;
  const matrix = new THREE.Matrix4();
  ports.forEach((port, index) => { matrix.compose(port, new THREE.Quaternion(), new THREE.Vector3().setScalar(radii[index])); flashes.setMatrixAt(index, matrix); flashes.setColorAt(index, new THREE.Color(0, 0, 0)); });
  root.add(flashes);

  // Purple shells, flying forward from every port in a staggered volley.
  const origins = new Float32Array(COUNT * 3);
  const timing = new Float32Array(COUNT * 4);
  const shape = new Float32Array(COUNT * 3);
  const shine = new Float32Array(COUNT);
  ports.forEach((port, index) => {
    const heavy = index >= SMALL_COUNT;
    origins.set([port.x, port.y, port.z], index * 3);
    timing.set([CYCLE, ((-delay[index] / CYCLE) % 1 + 1) % 1, random(heavy ? 26 : 22, heavy ? 30 : 27), heavy ? 1.1 : random(0.7, 0.95)], index * 4);
    shape.set([heavy ? layout.heavy[index - SMALL_COUNT][3] * 0.7 : layout.smallRadius * 1.7, heavy ? 2.2 : 1, heavy ? 11 : 8.5], index * 3);
    shine[index] = random(0.85, 1.15);
  });
  const quad = new THREE.PlaneGeometry(1, 1);
  const shellGeometry = keep(new THREE.InstancedBufferGeometry());
  shellGeometry.index = quad.index;
  shellGeometry.attributes.position = quad.attributes.position;
  shellGeometry.attributes.uv = quad.attributes.uv;
  shellGeometry.instanceCount = COUNT;
  shellGeometry.setAttribute('aO', new THREE.InstancedBufferAttribute(origins, 3));
  shellGeometry.setAttribute('aP', new THREE.InstancedBufferAttribute(timing, 4));
  shellGeometry.setAttribute('aK', new THREE.InstancedBufferAttribute(shape, 3));
  shellGeometry.setAttribute('aC', new THREE.InstancedBufferAttribute(shine, 1));
  const shellUniforms = { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uLevel: { value: 0 } };
  const shells = new THREE.Mesh(shellGeometry, keep(new THREE.ShaderMaterial({
    ...additive, uniforms: shellUniforms,
    vertexShader: `attribute vec3 aO,aK;attribute vec4 aP;attribute float aC;uniform float uT;uniform vec3 uCam;varying vec2 vUv;varying float vB,vM;
    void main(){float life=aK.z/aP.z;float age=fract(uT/aP.x+aP.y)*aP.x;float s=age/life;
    vec3 dir=vec3(0.,0.,-1.);vec3 head=aO+dir*(s*aK.z);vec3 tl=head+dir*((position.x-.5)*aP.w);
    vec3 perp=normalize(cross(dir,normalize(uCam-head)));
    vec3 p=tl+perp*position.y*aK.x*2.;if(age>life)p=vec3(1e6);
    vUv=uv;vM=aK.y;vB=aC*(.6+.4*sin(s*3.14159));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uLevel;varying vec2 vUv;varying float vB,vM;
    void main(){float e=exp(-pow((vUv.y-.5)*3.4,2.));float x=vUv.x;float body=pow(x,1.6),core=pow(e,5.)*pow(x,2.5);
    vec3 c=mix(vec3(.35,.05,.9),vec3(.75,.35,1.),body)*e*body*2.8+vec3(.95,.85,1.)*core*(1.+vM*1.5);
    gl_FragColor=vec4(c*vB*(1.+vM*.6)*uLevel,1.);}`,
  })));
  shells.frustumCulled = false;
  root.add(shells);

  // A charged cannon: hold to gather, release when full to loose one beam from each of its muzzles.
  const chargedGun = (muzzles: ReadonlyArray<readonly [number, number, number]>, width: number, cfg: typeof BIG) => {
    const k = cfg.beamSeconds / 1.8;
    const scale = Math.min(1.4, Math.max(0.25, width / 0.02));
    const parts = muzzles.map(([x, y, z]) => {
      const uniforms = { uA: { value: 0 }, uX0: { value: 0 }, uX1: { value: 0 }, uTh: { value: width }, uTf: { value: 0 }, uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uO: { value: new THREE.Vector3(x, y, z - 0.002) } };
      const beam = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1)), keep(new THREE.ShaderMaterial({
        ...additive, uniforms,
        vertexShader: `uniform float uX0,uX1,uTh;uniform vec3 uCam,uO;varying vec2 vUv;varying float vX;
        void main(){vUv=uv;float x=mix(uX0,uX1,uv.x);vX=x;vec3 c=vec3(uO.x,uO.y,-x);vec3 perp=normalize(cross(vec3(0.,0.,-1.),normalize(uCam-c)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(c+perp*(uv.y-.5)*uTh*2.,1.);}`,
    fragmentShader: `varying vec2 vUv;varying float vX;uniform float uA,uTf,uT;
    float h(float n){return fract(sin(n*91.3)*437.5);}
    void main(){
      float y=(vUv.y-.5)*2.;
      float t=smoothstep(1.,.9,vUv.x)*mix(1.,smoothstep(0.,.15,vUv.x),uTf);
      // Hot white core inside a violet sheath, with a faint outer corona.
      float core=exp(-pow(y*4.2,2.));
      float sheath=exp(-pow(y*1.7,2.));
      float corona=exp(-pow(y*.85,2.))*.35;
      // Energy flowing out along the beam: bright knots and thin rings travelling forward.
      float flow=.62+.38*sin(vX*38.-uT*55.+sin(y*7.+uT*9.)*1.3);
      float knots=pow(.5+.5*sin(vX*11.-uT*34.),6.)*.9;
      float rings=pow(abs(sin(vX*60.-uT*80.)),30.)*exp(-pow(y*1.4,2.))*.7;
      float grain=h(floor(vX*140.)+floor((y+1.)*6.)+floor(uT*30.))*.25;
      vec3 c=vec3(.42,.08,1.)*sheath*(flow+grain)+vec3(.6,.35,1.)*corona
        +vec3(.85,.7,1.)*core*(1.2+knots)+vec3(1.)*pow(core,3.)*1.8+vec3(.7,.4,1.)*rings;
      gl_FragColor=vec4(c*t*uA,1.);
    }`,
  })));
      beam.frustumCulled = false;
      beam.visible = false;
      root.add(beam);
      const glowUniforms = { uO: { value: 0 } };
      const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.2, 0.2)), keep(new THREE.ShaderMaterial({
        ...additive, uniforms: glowUniforms,
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'varying vec2 vUv;uniform float uO;void main(){float r=length(vUv-.5)*2.;float e=exp(-r*r*6.),c=exp(-r*r*40.);gl_FragColor=vec4(mix(vec3(.55,.15,1.),vec3(1.,.95,1.),c)*e*2.4,e*uO);}',
      })));
      glow.position.set(x, y, z - 0.004);
      glow.visible = false;
      root.add(glow);
      const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.92, 1, 96)), keep(new THREE.MeshBasicMaterial({ ...additive, color: new THREE.Color(0.7, 0.3, 1).multiplyScalar(2) })));
      ring.position.set(x, y, z - 0.004);
      ring.visible = false;
      root.add(ring);
      return { uniforms, beam, glow, glowUniforms, ring, base: -(z - 0.002) };
    });
    let state: ChargeState = 'ready';
    let charge = 0;
    let sinceFire = 0;
    let cooldown = 0;
    const hud: WeaponHud = { charge: 0, state: 'ready', cooldown: 0 };
    const update = (dt: number, seconds: number, camera: THREE.Camera, hold: boolean) => {
      if (state === 'ready' || state === 'charging' || state === 'full') {
        if (hold) {
          charge = Math.min(1, charge + dt / cfg.chargeSeconds);
          state = charge >= 1 ? 'full' : 'charging';
        } else if (state === 'full') {
          state = 'firing';
          sinceFire = -0.4 * k;
        } else {
          charge = Math.max(0, charge - dt * 1.6);
          state = charge > 0 ? 'charging' : 'ready';
        }
      } else if (state === 'firing') {
        sinceFire += dt;
        if (sinceFire > cfg.beamSeconds) { state = 'cooling'; cooldown = cfg.cooldownSeconds; charge = 0; }
      } else if (state === 'cooling') {
        cooldown -= dt;
        if (cooldown <= 0) { state = 'ready'; cooldown = 0; }
      }
      hud.charge = charge; hud.state = state; hud.cooldown = cooldown;
      const tg = state === 'firing' ? sinceFire : -1;
      const charging = state === 'charging' || state === 'full';
      const gather = charging ? charge * charge * (state === 'full' ? 0.7 + 0.3 * Math.abs(Math.sin(seconds * 18)) : 0.6 + 0.4 * Math.abs(Math.sin(seconds * 50))) : tg < 0 && state === 'firing' ? Math.pow(1 + tg / (0.4 * k), 2) : 0;
      const afterFlash = tg >= 0 ? Math.exp(-tg * 3 / k) : 0;
      const level = Math.min(1, gather + afterFlash);
      const alpha = tg < 0 || tg > cfg.beamSeconds ? 0 : 1 - smooth(tg, 1.4 * k, 1.8 * k);
      const wave = tg >= 0 ? smooth(tg, 0, 0.9 * k) : 0;
      for (const part of parts) {
        part.glow.visible = level > 0.01;
        part.glowUniforms.uO.value = level;
        part.glow.scale.setScalar((0.4 + level * 1.2) * scale);
        part.glow.lookAt(camera.position);
        part.beam.visible = alpha > 0.01;
        const u = part.uniforms;
        u.uA.value = alpha;
        u.uTf.value = smooth(tg, 1.2 * k, 1.5 * k);
        u.uT.value = seconds;
        u.uX0.value = part.base + cfg.reach * smooth(tg, 1.2 * k, 1.8 * k);
        u.uX1.value = part.base + cfg.reach * Math.min(1, Math.max(0, tg) / 0.12);
        u.uTh.value = width * (1.6 * Math.exp(-Math.max(0, tg) * 3 / k) + 1 * Math.exp(-Math.max(0, tg) * 0.6 / k));
        u.uCam.value.copy(local);
        part.ring.visible = tg >= 0 && wave < 1;
        part.ring.scale.setScalar((0.01 + wave * 0.5) * scale);
        (part.ring.material as THREE.MeshBasicMaterial).opacity = 1 - wave;
        part.ring.lookAt(camera.position);
        part.ring.quaternion.identity();
      }
      return state !== 'ready' || charge > 0;
    };
    return { update, hud, busy: () => state !== 'ready' || charge > 0 };
  };

  let fireLevel = 0;
  const local = new THREE.Vector3();
  const tint = new THREE.Color();
  const medium = chargedGun(layout.medium.map(([x, y, z]) => [x, y, z] as const), Math.max(0.004, layout.medium[0]?.[3] ?? 0.008) * 1.1, MEDIUM);
  const big = chargedGun([layout.bore], layout.boreRadius * 1.6, BIG);
  const readout: BatteryHud = { medium: medium.hud, big: big.hud };

  const update = (dt: number, seconds: number, camera: THREE.Camera, input: BatteryInput) => {
    // Small guns.
    fireLevel = input.small ? Math.min(1, fireLevel + dt * 12) : Math.max(0, fireLevel - dt * 4);
    root.updateWorldMatrix(true, false);
    local.copy(camera.position);
    root.worldToLocal(local);
    medium.update(dt, seconds, camera, input.medium);
    big.update(dt, seconds, camera, input.big);
    const active = fireLevel > 0.01 || medium.busy() || big.busy();
    root.visible = active;
    if (!active) return;
    shellUniforms.uCam.value.copy(local);
    shellUniforms.uT.value = seconds;
    shellUniforms.uLevel.value = fireLevel;
    for (let index = 0; index < COUNT; index += 1) {
      const age = (((seconds - delay[index]) % CYCLE) + CYCLE) % CYCLE;
      const f = fireLevel * (age < 0.09 ? 1 - age / 0.09 : 0);
      flashes.setColorAt(index, tint.setRGB(0.12 * fireLevel + f * 5.4, 0.03 * fireLevel + f * 3, 0.25 * fireLevel + f * 6));
    }
    if (flashes.instanceColor) flashes.instanceColor.needsUpdate = true;
  };

  return {
    update,
    hud: () => readout,
    dispose: () => { root.removeFromParent(); },
  };
}
