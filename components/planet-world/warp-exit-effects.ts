import * as THREE from 'three';

// What happens when the vessel breaks out of 8-dimensional space.

type Resources = Array<{ dispose: () => void }>;

const noise = (index: number, salt: number) => {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/** Space splitting like glass, spreading from the end of the tunnel. Drawn over everything. */
export function makeSpaceCracks(resources: Resources) {
  const uniforms = { uPower: { value: 0 }, uAspect: { value: 1 }, uCentre: { value: new THREE.Vector2() } };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      uniform float uAspect;
      uniform vec2 uCentre;
      varying vec2 vUv;
      vec2 hash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }
      // Distance between the two nearest cell points: zero exactly on a fracture.
      // period: how many cells go round before repeating, so the angle has no seam.
      vec2 fracture(vec2 p, float period) {
        vec2 cell = floor(p);
        vec2 local = fract(p);
        float first = 8.0;
        float second = 8.0;
        float id = 0.0;
        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 offset = vec2(float(x), float(y));
            vec2 seed = hash2(vec2(mod(cell.x + offset.x, period), cell.y + offset.y));
            float d = length(offset + seed - local);
            if (d < first) { second = first; first = d; id = seed.x; }
            else if (d < second) { second = d; }
          }
        }
        return vec2(second - first, id);
      }
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        p.x *= uAspect;
        p -= uCentre;
        float r = length(p);
        float angle = atan(p.y, p.x);
        // Polar cells make long radial splits joined by rings, like a struck pane.
        vec2 polar = vec2(angle * 2.8647890, log(r + 0.08) * 3.4);
        vec2 large = fracture(polar, 18.0);
        vec2 fine = fracture(p * 7.0, 4096.0);
        float reach = uPower * (uAspect + 1.0);
        float inside = smoothstep(reach, reach - 0.35, r);
        float line = exp(-large.x * 26.0) + exp(-fine.x * 40.0) * 0.45 * smoothstep(reach * 0.65, 0.0, r);
        float front = exp(-pow((r - reach) * 9.0, 2.0)) * 0.8;
        float pane = step(0.78, large.y) * 0.22 * uPower;
        vec3 color = vec3(0.75, 0.9, 1.0) * line * 1.25 + vec3(0.55, 0.4, 1.0) * (pane + front);
        color += vec3(1.0, 0.96, 0.92) * exp(-r * r * mix(60.0, 3.0, uPower * uPower)) * uPower * 1.4;
        gl_FragColor = vec4(color * inside * smoothstep(0.0, 0.12, uPower), 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  resources.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return { mesh, uniforms };
}

/** Splinters of the broken boundary, thrown forward out of the exit. */
export function makeShards(origin: THREE.Vector3, count: number, resources: Resources) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.12, 0, 0.62, 0, 0.04, -0.18, 0.2, -0.03], 3));
  const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
  resources.push(geometry, material);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  resources.push(mesh);
  const palette = ['#8fd8ff', '#b987ff', '#5dffb0', '#ffc46a', '#f2f6ff'].map((color) => new THREE.Color(color));
  const shards = Array.from({ length: count }, (_, index) => {
    const angle = noise(index, 1) * Math.PI * 2;
    const spread = 0.25 + noise(index, 2) * 0.95;
    mesh.setColorAt(index, palette[index % palette.length]);
    return {
      direction: new THREE.Vector3(1, Math.sin(angle) * spread, Math.cos(angle) * spread).normalize(),
      speed: 6 + noise(index, 3) * 26,
      size: 0.12 + Math.pow(noise(index, 4), 3) * 1.1,
      spin: new THREE.Vector3(noise(index, 5), noise(index, 6), noise(index, 7)).multiplyScalar(9),
    };
  });
  const dummy = new THREE.Object3D();
  return {
    mesh,
    /** seconds since the breakout */
    update(seconds: number) {
      const visible = seconds >= 0 && seconds < 2.4;
      mesh.visible = visible;
      if (!visible) return;
      material.opacity = Math.min(1, seconds * 8) * (1 - Math.max(0, (seconds - 0.8) / 1.6));
      // Fast at first, then drifting.
      const travelled = (1 - Math.exp(-seconds * 1.9)) / 1.9;
      shards.forEach((shard, index) => {
        dummy.position.copy(origin).addScaledVector(shard.direction, shard.speed * travelled);
        dummy.rotation.set(shard.spin.x * travelled, shard.spin.y * travelled, shard.spin.z * travelled);
        dummy.scale.setScalar(shard.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** A thin expanding ring of compressed space. Lies in the XY plane. */
export function makeShockwave(color: string, resources: Resources) {
  const uniforms = { uPower: { value: 0 }, uColor: { value: new THREE.Color(color) } };
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uPower;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float angle = atan(p.y, p.x);
        float ripple = 0.8 + 0.2 * sin(angle * 23.0) * sin(angle * 9.0 + 2.0);
        float edge = exp(-pow((r - 0.88) * 38.0, 2.0));
        float wake = smoothstep(0.35, 0.88, r) * step(r, 0.88) * 0.22;
        vec3 color = mix(uColor, vec3(1.0), edge * 0.6) * (edge * ripple * 1.5 + wake);
        gl_FragColor = vec4(color * uPower, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  resources.push(geometry, material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}
