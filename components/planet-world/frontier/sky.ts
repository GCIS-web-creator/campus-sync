import * as THREE from 'three';
import { addEnvironment, NOISE_GLSL } from '../ground/kit';
import type { Frontier } from './shared';

export function sunDirection(height: number, azimuth: number) {
  const flat = Math.sqrt(Math.max(0, 1 - height * height));
  return new THREE.Vector3(Math.sin(azimuth) * flat, height, -Math.cos(azimuth) * flat);
}

/** Sky dome with clouds, stars, suns, rings, aurora and giant-planet bands, plus matching light. */
export function addFrontierSky(frontier: Frontier) {
  const { context, kit, world, updates } = frontier;
  const { scene } = context;
  const [zenith, horizon, cloud] = world.sky;
  const toSun = sunDirection(world.sun.height, world.sun.azimuth);
  const second = sunDirection(world.sun.height + 0.16, world.sun.azimuth + 0.55);
  // The ring is a great circle that crosses the view from low on one side to high on the other.
  const ringAxis = new THREE.Vector3(0, 0.55, -0.83).normalize().cross(new THREE.Vector3(0.93, -0.12, -0.34).normalize()).normalize();
  const thin = context.planetNumber === 8;

  const material = kit.keep(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(zenith) },
      uHorizon: { value: new THREE.Color(horizon) },
      uCloud: { value: new THREE.Color(cloud) },
      uCover: { value: world.cover },
      uStars: { value: world.stars ?? 0 },
      uSun: { value: toSun },
      uSunColor: { value: new THREE.Color(world.sun.color) },
      uSunPower: { value: world.landform === 'cavern' || context.planetNumber === 43 ? 0 : Math.min(1, world.sun.power / 2) },
      uSecond: { value: second },
      uSecondColor: { value: new THREE.Color(world.secondSun ?? '#000000') },
      uRing: { value: world.ring ? 1 : 0 },
      uRingColor: { value: new THREE.Color(world.ring ?? '#000000') },
      uRingAxis: { value: ringAxis },
      uRingWidth: { value: thin ? 0.035 : 0.13 },
      uAurora: { value: world.aurora ? 1 : 0 },
      uBands: { value: world.bands ? 1 : 0 },
      uDrift: { value: context.planetNumber === 45 ? 0.11 : 0.005 },
    },
    vertexShader: 'varying vec3 vDirection; void main(){ vDirection = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uCover, uStars, uSunPower, uRing, uRingWidth, uAurora, uBands, uDrift;
      uniform vec3 uZenith, uHorizon, uCloud, uSun, uSunColor, uSecond, uSecondColor, uRingColor, uRingAxis;
      varying vec3 vDirection;
      ${NOISE_GLSL}
      vec3 sunLight(vec3 d, vec3 dir, vec3 tone, float disc) {
        float s = max(dot(d, dir), 0.0);
        return tone * (pow(s, 8.0) * 0.2 + pow(s, 900.0) * 0.6 + smoothstep(disc, disc + 0.000012, s) * 6.0);
      }
      void main() {
        vec3 d = normalize(vDirection);
        float up = max(d.y, 0.0);
        vec3 color = mix(uHorizon, uZenith, pow(smoothstep(-0.02, 0.75, up), 0.62));
        float azimuth = atan(d.x, -d.z);
        if (uBands > 0.5) {
          float warp = fbm(vec2(azimuth * 2.0 + uTime * 0.006, up * 7.0));
          float bands = fbm(vec2(warp * 1.6 + azimuth * 0.4, up * 22.0 + warp * 3.0));
          color = mix(color, uCloud * 0.85, smoothstep(0.42, 0.75, bands) * 0.55 * (1.0 - smoothstep(0.35, 0.8, up)));
        }
        float starMask = 1.0;
        vec2 cell = floor(d.xz / (abs(d.y) + 0.35) * 480.0);
        vec3 stars = vec3(step(0.9968, hash21(cell))) * (0.4 + hash21(cell + 5.0)) * uStars * smoothstep(0.03, 0.25, up);
        if (uStars > 0.55) {
          float lane = exp(-pow(dot(d, normalize(vec3(0.55, 0.5, 0.67))) * 4.0, 2.0));
          color += mix(vec3(0.05, 0.06, 0.13), vec3(0.14, 0.09, 0.16), fbm(d.xy * 9.0)) * lane * fbm(d.xz * 14.0) * uStars;
          stars += vec3(step(0.992, hash21(cell * 1.7 + 3.0))) * lane * 0.5;
        }
        if (uRing > 0.5) {
          float s = dot(d, uRingAxis) / uRingWidth;
          if (abs(s) < 1.0 && d.y > -0.02) {
            float lanes = noise21(vec2(s * 14.0, 0.5)) * 0.6 + noise21(vec2(s * 47.0, 3.5)) * 0.4;
            float grain = noise21(vec2(azimuth * 160.0, s * 60.0));
            float gap = smoothstep(0.03, 0.09, abs(s - 0.22));
            float density = smoothstep(1.0, 0.82, abs(s)) * (0.25 + lanes) * gap * (0.82 + grain * 0.35);
            float amount = clamp(density, 0.0, 0.95) * smoothstep(-0.02, 0.14, d.y);
            color = mix(color, uRingColor * (0.62 + lanes * 0.65), amount);
            starMask -= amount;
          }
        }
        color += stars * starMask;
        if (uAurora > 0.5 && d.y > 0.0) {
          for (int i = 0; i < 3; i++) {
            float k = float(i);
            float sweep = fbm(vec2(azimuth * 2.4 + k * 5.0, uTime * 0.035 + k));
            float base = 0.1 + k * 0.13 + (sweep - 0.5) * 0.42;
            float h = d.y - base;
            float curtain = smoothstep(0.0, 0.018, h) * exp(-max(h, 0.0) * (7.5 - k));
            float rays = 0.35 + pow(noise21(vec2(azimuth * 46.0 + sweep * 18.0 + k * 11.0, uTime * 0.22)), 2.0) * 1.3;
            vec3 tone = mix(vec3(0.12, 1.0, 0.55), vec3(0.62, 0.22, 1.0), clamp(h * 5.5 + k * 0.18, 0.0, 1.0));
            color += tone * curtain * rays * (0.85 - k * 0.16);
          }
        }
        vec2 plane = d.xz / (up * 1.4 + 0.24) * vec2(1.2, uBands > 0.5 ? 3.4 : 1.5) + vec2(uTime * uDrift, 0.0);
        float body = fbm(plane + fbm(plane * 2.3) * 0.7);
        float start = mix(0.86, 0.3, uCover);
        float clouds = smoothstep(start, start + 0.24, body) * smoothstep(0.0, 0.1, d.y) * step(0.001, uCover);
        float lit = clamp(0.55 + (body - fbm(plane + uSun.xz * 0.16 + fbm(plane * 2.3) * 0.7)) * 3.5, 0.0, 1.0);
        color = mix(color, mix(mix(uHorizon, uZenith, 0.45), uCloud, lit), clouds * 0.92);
        color += sunLight(d, uSun, uSunColor, 0.999975) * uSunPower * (1.0 - clouds * 0.75);
        color += sunLight(d, uSecond, uSecondColor, 0.999988) * (1.0 - clouds * 0.75);
        color = mix(color, uHorizon, 1.0 - smoothstep(-0.06, 0.06, d.y));
        gl_FragColor = vec4(color, 1.0);
      }`,
  }));
  const dome = new THREE.Mesh(kit.keep(new THREE.SphereGeometry(1_500, 64, 40)), material);
  dome.renderOrder = -10;
  scene.add(dome);
  updates.push((time) => { material.uniforms.uTime.value = time; });

  // A fast-spinning world: dust streaks race past on the wind.
  if (context.planetNumber === 45) {
    const { between } = kit;
    const streak = kit.keep(new THREE.BoxGeometry(1, 0.07, 0.07));
    const dust = new THREE.InstancedMesh(streak, kit.keep(new THREE.MeshBasicMaterial({ color: cloud, transparent: true, opacity: 0.5, depthWrite: false })), context.compact ? 160 : 280);
    const grains = Array.from({ length: dust.count }, () => ({ x: between(-140, 140), y: between(1, 38), z: -between(-5, 170), length: between(3, 14), speed: between(45, 90) }));
    const dummy = new THREE.Object3D();
    const blow = (time: number) => {
      grains.forEach((grain, index) => {
        dummy.position.set(((grain.x + time * grain.speed + 140) % 280) - 140, grain.y, grain.z);
        dummy.scale.set(grain.length, 1, 1);
        dummy.updateMatrix();
        dust.setMatrixAt(index, dummy.matrix);
      });
      dust.instanceMatrix.needsUpdate = true;
    };
    blow(0);
    dust.frustumCulled = false;
    scene.add(dust);
    kit.keep(dust);
    updates.push(blow);
  }

  if (world.companion) {
    const body = new THREE.Mesh(kit.keep(new THREE.SphereGeometry(95, 48, 32)), kit.keep(new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(world.companion) }, uSun: { value: toSun } },
      vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(mat3(modelMatrix) * normal); vP = position / 95.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uSun; varying vec3 vN; varying vec3 vP;
        ${NOISE_GLSL}
        void main() {
          float land = fbm(vP.xy * 4.0 + vP.z * 3.0) * 0.6 + fbm(vP.yz * 9.0) * 0.4;
          vec3 surface = mix(uColor * 0.45, uColor * 1.25, smoothstep(0.35, 0.68, land));
          surface = mix(surface, vec3(0.9), smoothstep(0.62, 0.8, fbm(vP.xy * vec2(3.0, 9.0) + 4.0)) * 0.6);
          float light = clamp(dot(vN, normalize(uSun + vec3(0.2, 0.1, 0.8))), 0.03, 1.0);
          gl_FragColor = vec4(surface * light + uColor * pow(1.0 - abs(vN.z), 3.0) * 0.5, 1.0);
        }`,
    })));
    body.position.set(330, 430, -1_050);
    scene.add(body);
  }

  // Lighting matched to the sky.
  const cavern = world.landform === 'cavern';
  const horizonColor = new THREE.Color(horizon);
  const skyFill = cavern ? new THREE.Color(world.life[0]) : new THREE.Color(zenith).lerp(horizonColor, 0.65);
  const groundFill = new THREE.Color(world.liquid && ['lava', 'sulfur'].includes(world.liquid.kind) ? world.liquid.bright : world.ground[0]);
  const dim = world.landform === 'glow' || context.planetNumber === 43;
  scene.add(new THREE.HemisphereLight(skyFill, groundFill, cavern ? 0.75 : dim ? 0.55 : 1.15));
  const fill = new THREE.DirectionalLight(horizonColor, dim ? 0.2 : 0.55);
  fill.position.set(0.35, 0.45, 1);
  scene.add(fill);
  addEnvironment(context, '#' + skyFill.getHexString(), '#' + groundFill.getHexString(), [
    { color: world.sun.color, position: [toSun.x * 30, Math.max(6, toSun.y * 30), toSun.z * 30], size: 3 },
    { color: world.life[0], position: [-22, 8, 26], size: 2.4 },
  ]);
  const hazeColor = cavern ? new THREE.Color(world.sky[1]) : horizonColor;
  scene.fog = new THREE.FogExp2(hazeColor, 0.0007 + world.fog * world.fog * 0.0062);
  return { toSun, haze: hazeColor };
}
