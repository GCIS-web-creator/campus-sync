/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { makeVessel } from '@/components/planet-world/vessel-factory';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { makeAtmosphereShell, makeDeepSky } from '@/components/planet-world/space-effects';
import { makeHyperspace } from '@/components/planet-world/warp-effects';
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

/** The ship is built to the film's own scale: about 57 units from stern to bow. */
const SHIP_LENGTH = 57;
/** Departure ends in the warp; the 8-D tunnel follows; the arrival film starts under the white-out. */
const WARP_AT = 6.3;
const ENTER = 8.5;
const WHITE_IN = 13.2;
const ARRIVAL_AT = 14.1;
const SUN_DIRECTION = new THREE.Vector3(0.3, 0.7, -0.65).normalize();
/** Arrival: the far point the ship leaps from, where it stops dead, and its speed. */
const FAR = -215;
const STOP = -5;
const SPEED = 3600;
const LEAP = 1.15;
const STOP_AT = LEAP + (STOP - FAR) / SPEED;

const smooth = (from: number, to: number, value: number) => {
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
};
const swell = (time: number, peak: number, rise: number, fall: number) => (
  time < peak ? smooth(peak - rise, peak, time) : 1 - smooth(peak, peak + fall, time)
);
const hash = (x: number) => { const v = Math.sin(x * 12.9898) * 43758.5453; return v - Math.floor(v); };

const FLAT_VERTEX = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const RING_VERTEX = 'varying vec2 vUv;varying vec3 vN,vV;void main(){vUv=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}';
const RING_HEAD = 'varying vec2 vUv;varying vec3 vN,vV;uniform float uT,uA,uHot,uSp;uniform vec3 uC;';
const TUBE_FRAGMENT = RING_HEAD + `void main(){float d=abs(dot(normalize(vN),normalize(vV)));float core=pow(d,2.5);float u=vUv.x;
float pulse=pow(.5+.5*cos(u*12.566-uT*uSp*2.),10.);
float run=pow(.5+.5*sin(u*226.-uT*uSp*5.),4.)*.35;
float tip=exp(-pow((u-.25)*16.,2.))+.5*exp(-pow((u-.75)*16.,2.));
vec3 col=uC*(1.+run+pulse*1.2)*(.5+2.2*core);
col+=mix(vec3(1.,.5,.2),vec3(1.,.9,.7),core)*(core*core*(.6+pulse*1.5)+tip*core*2.)*(.5+uHot*1.5);
gl_FragColor=vec4(col,uA);}`;
const HALO_FRAGMENT = RING_HEAD + `void main(){float d=abs(dot(normalize(vN),normalize(vV)));float a=pow(d,1.8);float u=vUv.x;
float pulse=pow(.5+.5*cos(u*12.566-uT*uSp*2.),6.);
gl_FragColor=vec4(uC*a*(1.+pulse),a*uA*.4);}`;
const DISC_FRAGMENT = RING_HEAD + `void main(){vec2 p=vUv-.5;float r=length(p)*2.;float a=atan(p.y,p.x);
float rim=pow(smoothstep(.3,1.,r),3.);
float ln=exp(-pow((r-.965)*70.,2.))+.7*exp(-pow((r-.92)*60.,2.))+.5*exp(-pow((r-.86)*50.,2.))+.3*exp(-pow((r-.76)*40.,2.));
float fl=pow(sin(a*18.+r*6.-uT*uSp*3.)*.5+.5,3.)*smoothstep(.4,1.,r);
float sc=pow(sin(r*26.-uT*uSp*2.)*.5+.5,10.)*.25*r;
float k=rim*.5+ln*1.1+fl*.35+sc;
vec3 col=uC*k*1.4+vec3(1.,.5,.25)*ln*uHot*.6;
gl_FragColor=vec4(col,min(k*.55,1.)*uA);}`;
const PORTAL_FRAGMENT = `varying vec2 vUv;uniform float uT;void main(){vec2 p=vUv-.5;float r=length(p)*2.;float a=atan(p.y,p.x);float z=1./(r+.12);
float sw=pow(sin(a*7.+z*2.5-uT*5.)*.5+.5,3.);float rg=sin(z*6.-uT*8.)*.5+.5;float n=sin(a*17.-z*4.+uT*3.)*.5+.5;
vec3 c=mix(vec3(.01,.03,.1),vec3(.15,.5,1.),sw*(.3+.7*rg)*smoothstep(.05,.85,r)*(.6+.4*n));
c*=.25+.75*smoothstep(0.,.45,r);c+=vec3(.2,.4,.9)*exp(-pow((r-.12)*9.,2.))*.5;
c+=vec3(.75,.9,1.)*pow(r,5.)*1.8;gl_FragColor=vec4(c,.97);}`;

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
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.72;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010206);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 9000);
    const sky = makeDeepSky(31, resources);
    scene.add(sky);
    const hyperspace = makeHyperspace(resources);
    scene.add(hyperspace.mesh);

    scene.add(new THREE.AmbientLight(0x5a6a8a, 0.5));
    const key = new THREE.DirectionalLight(0xbcd0ff, 2.2);
    key.position.set(-30, 40, 30);
    const rim = new THREE.DirectionalLight(0xff3040, 0.8);
    rim.position.set(40, -10, -20);
    scene.add(key, rim);

    // The world being left: a planet low in the frame, or the distant sun it is leaving from.
    const originMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    const originGeometry = new THREE.SphereGeometry(70, 96, 64);
    const originPlanet = new THREE.Mesh(originGeometry, originMaterial);
    originPlanet.position.set(-95, -140, -170);
    originMaterial.visible = false;
    if (originKind === 'star') {
      originMaterial.color.set('#ffb15a');
      originMaterial.emissive.set('#ff8a2a');
      originMaterial.emissiveIntensity = 1.4;
      originMaterial.visible = true;
    } else {
      new THREE.TextureLoader().load(getPlanetSurfaceTextureUrl(originAssetId), (texture) => {
        if (finished) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        originMaterial.map = texture;
        originMaterial.visible = true;
        originMaterial.needsUpdate = true;
        resources.push(texture);
      }, undefined, () => {});
    }
    scene.add(originPlanet);
    resources.push(originGeometry, originMaterial);

    // The vessel: our own model at the film's scale, nose toward +X.
    const ship = new THREE.Group();
    const craft = makeVessel(renderer, resources);
    craft.scale.setScalar(SHIP_LENGTH / VOYAGE_SCALE.spacecraftLength);
    craft.rotation.y = -Math.PI / 2;
    ship.add(craft);
    scene.add(ship);
    const glow = makeGlowFactory(resources);
    const driveGlow = [-9, 9].map((z) => {
      const sprite = glow('#b27cff', 9, 0);
      sprite.position.set(-SHIP_LENGTH * 0.5, -0.5, z * 0.3);
      ship.add(sprite);
      return sprite;
    });
    const bridgeLight = new THREE.PointLight(0xff2030, 300, 40, 2);
    bridgeLight.position.set(14, 2, 6);
    ship.add(bridgeLight);

    // ---- the two warp rings: thin hoops with a translucent face and a halo ----
    const additive = (color: THREE.ColorRepresentation, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ringMaterial = (fragment: string, color: THREE.Color) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uA: { value: 1 }, uHot: { value: 0 }, uSp: { value: 1 }, uC: { value: color.clone() } },
      vertexShader: RING_VERTEX, fragmentShader: fragment,
    });
    const makeRing = (radius: number, tube: number, color: THREE.Color) => {
      const group = new THREE.Group();
      const materials = [ringMaterial(TUBE_FRAGMENT, color), ringMaterial(HALO_FRAGMENT, color), ringMaterial(DISC_FRAGMENT, color)];
      const geometries = [new THREE.TorusGeometry(radius, tube, 16, 200), new THREE.TorusGeometry(radius, tube * 5, 16, 200), new THREE.CircleGeometry(radius, 128)];
      geometries.forEach((geometry, index) => group.add(new THREE.Mesh(geometry, materials[index])));
      group.userData.materials = materials;
      scene.add(group);
      resources.push(...geometries, ...materials);
      return group;
    };
    const setRing = (group: THREE.Group, alpha: number, hot: number, time: number, speed: number) => {
      for (const material of group.userData.materials as THREE.ShaderMaterial[]) {
        const u = material.uniforms;
        u.uA.value = alpha; u.uHot.value = hot; u.uT.value = time; u.uSp.value = speed;
      }
    };
    const bigRing = makeRing(20, 0.22, new THREE.Color(1, 0.05, 0.12));
    const midRing = makeRing(14, 0.16, new THREE.Color(1, 0.08, 0.1));
    const ringLightA = new THREE.PointLight(0xff2050, 0, 70, 2);
    const ringLightB = new THREE.PointLight(0xff9040, 0, 60, 2);
    scene.add(ringLightA, ringLightB);

    // ---- the warp hole ahead ----
    const portal = new THREE.Group();
    portal.rotation.y = -0.95;
    scene.add(portal);
    const portalGeometries = [new THREE.TorusGeometry(10, 0.9, 24, 96), new THREE.TorusGeometry(10.9, 2.4, 16, 96), new THREE.CircleGeometry(10, 96)];
    const portalRim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfeeff).multiplyScalar(3.2) });
    const portalHalo = additive(new THREE.Color(0.25, 0.55, 1).multiplyScalar(1.2), 0.35);
    const portalFace = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 } }, vertexShader: FLAT_VERTEX, fragmentShader: PORTAL_FRAGMENT });
    portal.add(new THREE.Mesh(portalGeometries[0], portalRim), new THREE.Mesh(portalGeometries[1], portalHalo), new THREE.Mesh(portalGeometries[2], portalFace));
    resources.push(...portalGeometries, portalRim, portalHalo, portalFace);

    // ---- the instant of the warp: white flash, red funnel, long red lines ----
    const flat = (fragment: string, extra: Record<string, THREE.IUniform> = {}) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uO: { value: 0 }, uT: { value: 0 }, ...extra }, vertexShader: FLAT_VERTEX, fragmentShader: fragment,
    });
    const flashMaterial = flat('varying vec2 vUv;uniform float uO;void main(){float r=length(vUv-.5)*2.;float e=exp(-r*r*5.);gl_FragColor=vec4(vec3(1.,.85,.8)*e*2.5,e*uO);}');
    const flashGeometry = new THREE.PlaneGeometry(40, 40);
    const flashMesh = new THREE.Mesh(flashGeometry, flashMaterial);
    const funnelMaterial = flat('varying vec2 vUv;uniform float uO,uT;void main(){float a=vUv.x*6.2832;float s=pow(abs(sin(a*34.+sin(a*7.+uT*25.)*3.)),10.);float k=vUv.y;vec3 c=vec3(1.,.12,.22)+vec3(0.,.5,.5)*k*k;gl_FragColor=vec4(c*1.8,s*(.15+k)*uO);}');
    const funnelGeometry = new THREE.CylinderGeometry(1, 17, 95, 64, 1, true);
    const funnel = new THREE.Mesh(funnelGeometry, funnelMaterial);
    funnel.rotation.z = -Math.PI / 2;
    const lineMaterial = flat('varying vec2 vUv;uniform float uO;void main(){float e=exp(-pow((vUv.y-.5)*2.*2.2,2.));float u=smoothstep(0.,.08,vUv.x)*smoothstep(1.,.92,vUv.x);vec3 c=mix(vec3(1.,.06,.1),vec3(1.,.65,.65),pow(e,8.));gl_FragColor=vec4(c*e*2.2,e*u*uO);}');
    const lines: THREE.Mesh[] = [];
    const lineGeometries: THREE.PlaneGeometry[] = [];
    for (const [height, y, z] of [[1.4, 2, -6], [7, 2, -6], [0.5, 3.4, -8], [0.4, 0.8, -4], [0.3, 4.2, -9]] as const) {
      const geometry = new THREE.PlaneGeometry(700, height);
      const mesh = new THREE.Mesh(geometry, lineMaterial);
      mesh.position.set(0, y, z);
      mesh.userData.y = y - 2;
      lines.push(mesh);
      lineGeometries.push(geometry);
      scene.add(mesh);
    }
    scene.add(flashMesh, funnel);
    resources.push(flashGeometry, flashMaterial, funnelGeometry, funnelMaterial, lineMaterial, ...lineGeometries);

    // ---- the destination, with its star rising behind it ----
    const arrivalGroup = new THREE.Group();
    const worldMaterial = new THREE.MeshStandardMaterial({ color: '#8897ad', roughness: 0.95, metalness: 0 });
    const worldGeometry = new THREE.SphereGeometry(70, 128, 96);
    const world = new THREE.Mesh(worldGeometry, worldMaterial);
    new THREE.TextureLoader().load(getPlanetSurfaceTextureUrl(destinationAssetId), (texture) => {
      if (finished) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      worldMaterial.map = texture;
      worldMaterial.color.set('#ffffff');
      worldMaterial.needsUpdate = true;
      resources.push(texture);
    }, undefined, () => {});
    arrivalGroup.add(world, makeAtmosphereShell(70, getPlanetSystemSpec(destinationAssetId).atmosphereColor, SUN_DIRECTION, resources));
    arrivalGroup.position.set(-70, -62, -190);
    scene.add(arrivalGroup);
    resources.push(worldGeometry, worldMaterial);

    // ---- arrival effects: a flicker far away, a streak, the ship, red ghosts and trails ----
    const spotMaterial = flat('varying vec2 vUv;uniform float uO;void main(){float r=length(vUv-.5)*2.;float e=exp(-r*r*6.);float c=exp(-r*r*60.);gl_FragColor=vec4(mix(vec3(.5,.7,1.),vec3(1.,.95,.9),c)*e*2.5,e*uO);}');
    const streakMaterial = flat('varying vec2 vUv;uniform float uO;void main(){float e=exp(-pow((vUv.y-.5)*28.,2.))*pow(1.-abs(vUv.x-.5)*2.,2.);gl_FragColor=vec4(vec3(.6,.8,1.)*e*2.,e*uO);}');
    const quad = new THREE.PlaneGeometry(40, 40);
    const spot = new THREE.Mesh(quad, spotMaterial);
    const streak = new THREE.Mesh(quad, streakMaterial);
    spot.position.set(FAR, 0, 0);
    streak.position.set(FAR, 0, 0);
    scene.add(spot, streak);
    const trailMaterial = flat('varying vec2 vUv;uniform float uO;void main(){float e=exp(-pow((vUv.y-.5)*4.8,2.));float h=pow(vUv.x,2.5);vec3 c=mix(vec3(1.,.08,.12),vec3(1.,.8,.75),pow(e,6.)*h);gl_FragColor=vec4(c*e*h*2.4,e*h*uO);}');
    const trailGeometry = new THREE.PlaneGeometry(1, 1);
    const trails = ([[0, 6, 1], [0, 1.6, 1], [4, 0.5, 0.8], [-3.5, 0.4, 0.7], [7, 0.3, 0.6]] as const).map(([y, h, m]) => {
      const mesh = new THREE.Mesh(trailGeometry, trailMaterial);
      mesh.userData = { y, h, m };
      scene.add(mesh);
      return mesh;
    });
    const ghostMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.35, 0.3), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const ghosts = [1, 2, 3].map((index) => {
      const copy = ship.clone(true);
      const stale: THREE.Object3D[] = [];
      copy.traverse((object) => {
        if ((object as THREE.Light).isLight || (object as THREE.Sprite).isSprite) stale.push(object);
        else if ((object as THREE.Mesh).isMesh) (object as THREE.Mesh).material = ghostMaterial;
      });
      stale.forEach((object) => object.parent?.remove(object));
      copy.userData.index = index;
      scene.add(copy);
      return copy;
    });
    const arrivalLight = new THREE.PointLight(0xffd8d0, 0, 90, 2);
    scene.add(arrivalLight);
    resources.push(spotMaterial, streakMaterial, quad, trailMaterial, trailGeometry, ghostMaterial);

    // ---- post: ripple while arriving, bloom throughout ----
    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(pixelRatio);
    composer.addPass(new RenderPass(scene, camera));
    const ripple = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uC: { value: new THREE.Vector2(0.5, 0.5) }, uS: { value: 0 }, uT: { value: 0 }, uA: { value: 1.78 } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vUv;uniform sampler2D tDiffuse;uniform vec2 uC;uniform float uS,uT,uA;
void main(){vec2 d=vUv-uC;d.x*=uA;float r=length(d);vec2 n=d/(r+1e-4);n.x/=uA;
float rip=sin(r*70.-uT*40.)*exp(-r*9.);
vec2 uv=vUv+n*(rip*.012-exp(-r*r*50.)*.05)*uS;
float ca=uS*exp(-r*6.)*.006;
gl_FragColor=vec4(texture2D(tDiffuse,uv+n*ca).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-n*ca).b,1.);}`,
    });
    composer.addPass(ripple);
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.9, 0.8, 0.5);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    let distanceScale = 1;
    let aspect = 1.78;
    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      composer.setSize(width, height);
      hyperspace.uniforms.uAspect.value = aspect;
      distanceScale = Math.max(1, 1.78 / aspect);
    };
    resize();
    window.addEventListener('resize', resize);

    const hyperLook = new THREE.Vector3(-10, 0, 0);
    let shownPhase = '';
    let frame = 0;
    const startedAt = performance.now();
    const render = () => {
      const time = Math.min(WARP_FILM_SECONDS, (performance.now() - startedAt) / 1000);
      const departing = time < ENTER;
      const inHyper = time >= ENTER && time < ARRIVAL_AT + 0.35;
      const arriving = time >= ARRIVAL_AT;
      const T = time; // departure clock, as in the reference
      const A = T < 2.3;
      const B = !A && T < WARP_AT + 0.15;
      const warp = smooth(WARP_AT, WARP_AT + 0.06, T);
      const flashLevel = smooth(WARP_AT, WARP_AT + 0.1, T) * (1 - smooth(WARP_AT + 0.1, WARP_AT + 0.9, T));
      const lineLevel = smooth(WARP_AT, WARP_AT + 0.1, T) * (1 - smooth(WARP_AT + 1.6, WARP_AT + 2.5, T));

      // ---- departure ----
      const sx = A ? -16 + T * 4.5 : -5.65 + (T - 2.3) * 5.5;
      if (departing) {
        ship.position.set(sx - 5 + warp * warp * 3000, 0, 0);
        ship.rotation.set(0, 0, 0);
      }
      const farLimit = distanceScale;
      if (departing) {
        if (A) {
          camera.position.set(sx + 26, 20 - T * 0.8, 30);
          camera.lookAt(sx - 8 + T * 0.5, 0, 0);
        } else if (B) {
          camera.position.set(0, 4, 108 * farLimit);
          camera.lookAt(0, 4, 0);
        } else {
          camera.position.set(0, 0, 60);
          camera.lookAt(0, -8, -100);
        }
      }
      const fade = A ? 0.12 + 0.88 * smooth(0.3, 2, T) : 1;
      const out = 1 - smooth(WARP_AT, WARP_AT + 0.2, T);
      const wBig = A ? 0.9 : 0.22;
      const wMid = A ? 0.75 : 0.12 + (0.05 - 0.12) * Math.min(1, Math.max(0, (T - 2.3) / 4));
      bigRing.rotation.set(0, Math.PI / 2 - wBig, 0);
      midRing.rotation.set(0, Math.PI / 2 - wMid, 0);
      const bx = A ? sx - 14 : -31 - (T - 2.3) * 4.4;
      const mx = A ? sx - 6 : -17 - (T - 2.3) * 4.4;
      bigRing.position.set(bx, 3, 0);
      midRing.position.set(mx, 3, 0);
      setRing(bigRing, fade * out * (0.85 + 0.15 * Math.sin(T * 3)), 0.3, T, 1);
      setRing(midRing, fade * out, 1 - smooth(2.3, 4.8, T), T, 1.6);
      bigRing.visible = midRing.visible = departing && !(T >= WARP_AT + 0.2);
      ringLightA.position.set(bx, 3, 10);
      ringLightB.position.set(mx, 3, 10);
      ringLightA.intensity = departing ? 700 * fade * out : 0;
      ringLightB.intensity = departing ? 500 * fade * out : 0;
      // The warp hole ahead grows from the right edge of the frame.
      const portalScale = (0.03 + (0.55 - 0.03) * smooth(2.8, 6.1, T)) * (1 - smooth(WARP_AT + 0.2, WARP_AT + 0.9, T) * 0.85);
      portal.visible = departing && ((B && T > 2.8) || (!A && !B && T < WARP_AT + 0.9));
      if (!A && !B) { portal.position.set(-19, -13, -25); portal.scale.setScalar(Math.max(0.01, 0.1 * (1 - smooth(WARP_AT + 0.3, WARP_AT + 1.1, T)))); }
      else { portal.position.set(58, 4, 0); portal.scale.setScalar(Math.max(0.01, portalScale)); }
      portalFace.uniforms.uT.value = T;
      flashMesh.position.set(56, 4, 5);
      flashMesh.lookAt(camera.position);
      flashMesh.visible = departing && B && flashLevel > 0.01;
      flashMaterial.uniforms.uO.value = flashLevel;
      funnel.position.set(11, 4, 0);
      funnel.visible = departing && B && T < WARP_AT + 0.6;
      funnelMaterial.uniforms.uO.value = (1 - smooth(WARP_AT + 0.2, WARP_AT + 0.6, T)) * smooth(WARP_AT, WARP_AT + 0.06, T);
      funnelMaterial.uniforms.uT.value = T;
      lineMaterial.uniforms.uO.value = departing ? lineLevel : 0;
      lines.forEach((mesh) => {
        mesh.visible = departing && lineLevel > 0.01 && T >= WARP_AT;
        mesh.position.x = camera.position.x;
        mesh.position.y = mesh.userData.y + 2 + (!A && !B ? -6 : 0);
        mesh.scale.y = 1 + 0.12 * Math.sin(T * 40);
      });
      bridgeLight.intensity = 300 * (0.8 + 0.2 * Math.sin(T * 9));
      const thrust = departing ? 0.35 + 0.65 * smooth(WARP_AT - 0.6, WARP_AT, T) : 1;
      craft.userData.setThrust(thrust);

      // ---- the 8-D tunnel: the ship rides it beside the camera ----
      if (inHyper && !arriving) {
        const drift = time - ENTER;
        ship.position.set(Math.sin(drift * 1.7) * 1.2, Math.sin(drift * 1.9) * 1.1, 0);
        ship.rotation.set(Math.sin(time * 1.3) * 0.12, 0, 0);
        camera.position.set(-86 + Math.sin(drift * 0.7) * 6, 8 + Math.sin(drift * 1.1) * 3, 26 + Math.cos(drift * 0.55) * 5);
        camera.lookAt(hyperLook);
      }
      // ---- arrival ----
      const R = time - ARRIVAL_AT;
      if (arriving) {
        const leaping = R >= LEAP && R < STOP_AT;
        const since = Math.max(0, R - STOP_AT);
        const x = R < LEAP ? FAR : leaping ? STOP - SPEED * (STOP_AT - R) : STOP + since * 3 + 1.6 * Math.exp(-since * 18) * Math.sin(since * 42);
        ship.position.set(x - 5 + 5, 0, 0);
        ship.rotation.set(0, 0, 0);
        ship.visible = R >= LEAP;
        const impact = R >= STOP_AT ? 1 - smooth(STOP_AT, STOP_AT + 0.35, R) : 0;
        const flicker = R < LEAP ? smooth(0.5, 0.56, R) * (hash(Math.floor(R * 26)) > 0.45 ? 1 : 0.12) * (0.25 + 0.75 * smooth(0.5, LEAP, R)) : 0;
        const burst = R >= LEAP ? 1 - smooth(LEAP, LEAP + 0.25, R) : 0;
        const level = flicker + burst * 1.2;
        spot.scale.setScalar(0.14 + 0.12 * flicker + 0.5 * burst);
        spotMaterial.uniforms.uO.value = Math.min(1, level);
        streak.scale.set(0.5 + 4 * level, 0.4 + 0.5 * level, 1);
        streakMaterial.uniforms.uO.value = Math.min(1, level);
        const trailOpacity = R < LEAP ? 0 : R < STOP_AT ? 1 : 1 - smooth(STOP_AT, STOP_AT + 0.35, R);
        const length = 40 + Math.min(520, (x - FAR) * 4);
        trailMaterial.uniforms.uO.value = trailOpacity;
        trails.forEach((mesh) => {
          mesh.visible = trailOpacity > 0.01;
          const l = length * mesh.userData.m;
          mesh.scale.set(l, mesh.userData.h, 1);
          mesh.position.set(x + 28 - l / 2, mesh.userData.y, 0);
        });
        const shake = calm ? 0 : 1.3 * impact;
        camera.position.set(-35 + 80 * distanceScale + (Math.random() - 0.5) * shake, 12 + (Math.random() - 0.5) * shake, 60 * distanceScale);
        camera.lookAt(-35, 2, 0);
        spot.lookAt(camera.position);
        streak.lookAt(camera.position);
        const ghostLevel = R >= LEAP ? Math.max(0, 1 - (R - LEAP) / (STOP_AT - LEAP + 0.12)) : 0;
        ghosts.forEach((ghost) => {
          ghost.visible = ghostLevel > 0.01;
          ghost.position.set(x - 5 - 22 * ghost.userData.index, 0, 0);
        });
        ghostMaterial.opacity = 0.22 * ghostLevel;
        const rippleLevel = R >= LEAP ? 1 - smooth(LEAP, LEAP + 0.5, R) : 0;
        const projected = new THREE.Vector3(FAR, 0, 0).project(camera);
        ripple.uniforms.uC.value.set(projected.x * 0.5 + 0.5, projected.y * 0.5 + 0.5);
        ripple.uniforms.uA.value = aspect;
        ripple.uniforms.uS.value = Math.min(1.5, flicker * 0.5 + rippleLevel * 1.3);
        ripple.uniforms.uT.value = R;
        arrivalLight.position.set(x, 8, 18);
        arrivalLight.intensity = 1400 * impact;
        bloom.strength = 0.9 + burst * 0.8 + impact * 0.3;
        craft.userData.setThrust(R < STOP_AT ? 1 : 0.45);
      } else {
        spot.visible = streak.visible = false;
        trails.forEach((mesh) => { mesh.visible = false; });
        ghosts.forEach((ghost) => { ghost.visible = false; });
        ripple.uniforms.uS.value = 0;
        arrivalLight.intensity = 0;
        bloom.strength = inHyper ? 0.45 : A ? 0.5 + 0.4 * smooth(1.6, 2.3, T) : 0.9 + lineLevel * 0.3;
      }
      if (arriving) { spot.visible = streak.visible = true; }
      driveGlow.forEach((sprite) => { (sprite.material as THREE.SpriteMaterial).opacity = departing ? smooth(WARP_AT - 0.8, WARP_AT, T) * 0.9 : 0.9; });

      // Visibility of the scenes
      arrivalGroup.visible = arriving;
      world.rotation.y = 1.9 + time * 0.012;
      originPlanet.visible = departing;
      sky.visible = departing || arriving;
      hyperspace.mesh.visible = inHyper && !arriving;
      ship.visible = arriving ? R >= LEAP : true;
      scene.background = new THREE.Color().setRGB(0.004 + flashLevel * 0.05 + lineLevel * 0.05, 0.004, 0.008 + lineLevel * 0.008);
      if (arriving) key.position.copy(SUN_DIRECTION).multiplyScalar(60);
      else key.position.set(-30, 40, 30);

      // Hyperspace uniforms
      hyperspace.uniforms.uTime.value = (time - ENTER) * (calm ? 0.45 : 1);
      hyperspace.uniforms.uPower.value = inHyper ? 1 : 0;
      hyperspace.uniforms.uCentre.value.set(0.34 + Math.sin(time * 0.8) * 0.16, 0.08 + Math.cos(time * 1.15) * 0.12);
      const axes = hyperspace.uniforms.uAxes.value;
      for (let axis = 0; axis < 8; axis += 1) {
        axes[axis] = Math.sin(time * (0.31 + axis * 0.097) + axis * 1.7) + 0.35 * Math.sin(time * (0.9 + axis * 0.21));
      }

      // Overlay: a soft flash into the tunnel, then the white-out that hands over to the arrival.
      const whiteOut = smooth(WHITE_IN, ARRIVAL_AT, time) * (1 - smooth(ARRIVAL_AT, ARRIVAL_AT + 0.7, time));
      const flash = Math.max(swell(time, ENTER, 0.35, 0.6) * 0.9, whiteOut, smooth(WARP_FILM_SECONDS - 0.45, WARP_FILM_SECONDS, time));
      if (flashRef.current) {
        const ending = time > WARP_FILM_SECONDS - 0.5;
        flashRef.current.style.opacity = String(calm && !ending ? flash * 0.45 : flash);
        flashRef.current.style.backgroundColor = '#ffffff';
      }
      const label = getWarpPhaseLabel(time);
      if (label !== shownPhase && phaseRef.current) { shownPhase = label; phaseRef.current.textContent = label; }
      const travel = smooth(ENTER, ARRIVAL_AT, time);
      if (distanceRef.current) distanceRef.current.textContent = (WARP_DISTANCE_LIGHT_YEARS * travel).toFixed(1);
      if (barRef.current) barRef.current.style.width = (time / WARP_FILM_SECONDS) * 100 + '%';
      if (axesRef.current) {
        axesRef.current.style.opacity = inHyper && !arriving ? '1' : '0';
        if (inHyper && !arriving) Array.from(axesRef.current.children).forEach((child, axis) => { child.textContent = 'X' + (axis + 1) + ' ' + (axes[axis] >= 0 ? '+' : '−') + Math.abs(axes[axis]).toFixed(3); });
      }
      mount.dataset.warpTime = time.toFixed(2);

      composer.render();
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
      composer.dispose();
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
