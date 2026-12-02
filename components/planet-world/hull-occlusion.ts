import * as THREE from 'three';

// Where each part of a hull is shut in by the rest of it. The ship never changes
// shape, so it is measured once on the GPU: depth maps from twelve directions,
// packed into one atlas, all in ship lengths.

const COLUMNS = 4;
const ROWS = 3;
const TILE = 768;
/** Half-width covered by each map, in ship lengths. */
const REACH = 0.66;

const GOLDEN = (1 + Math.sqrt(5)) / 2;
const DIRECTIONS = [[-1, GOLDEN, 0], [1, GOLDEN, 0], [-1, -GOLDEN, 0], [1, -GOLDEN, 0], [0, -1, GOLDEN], [0, 1, GOLDEN],
  [0, -1, -GOLDEN], [0, 1, -GOLDEN], [GOLDEN, 0, -1], [GOLDEN, 0, 1], [-GOLDEN, 0, -1], [-GOLDEN, 0, 1]]
  .map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());

const AXES = DIRECTIONS.map((direction) => {
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction);
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  return { direction, right, up: new THREE.Vector3().crossVectors(direction, right) };
});

const glsl = (v: THREE.Vector3) => `vec3(${v.x.toFixed(6)}, ${v.y.toFixed(6)}, ${v.z.toFixed(6)})`;

/** `hullOpen(point, normal)`: 1 on open plating, toward 0 deep inside gaps. */
export const OCCLUSION_GLSL = /* glsl */ `
  uniform sampler2D uOcclusion;
  float hullOpen(vec3 point, vec3 normal) {
    float seen = 0.0;
    float total = 0.0;
    vec3 from = point + normal * 0.0042;
    float weight;
    vec2 at;
${AXES.map(({ direction, right, up }, index) => `    weight = max(dot(normal, ${glsl(direction)}), 0.0);
    at = clamp(vec2(dot(from, ${glsl(right)}), dot(from, ${glsl(up)})) / ${(REACH * 2).toFixed(4)} + 0.5, 0.002, 0.998);
    seen += weight * smoothstep(-0.0045, -0.0005, dot(from, ${glsl(direction)}) - texture2D(uOcclusion, (at + vec2(${index % COLUMNS}.0, ${Math.floor(index / COLUMNS)}.0)) / vec2(${COLUMNS}.0, ${ROWS}.0)).r);
    total += weight;`).join('\n')}
    return seen / max(total, 1e-4);
  }
`;

/** `casters` must already be placed in ship-length coordinates. */
export function bakeHullOcclusion(renderer: THREE.WebGLRenderer, casters: THREE.Object3D[], tile = TILE) {
  const target = new THREE.WebGLRenderTarget(COLUMNS * tile, ROWS * tile, { type: THREE.HalfFloatType, depthBuffer: true });
  target.texture.generateMipmaps = false;
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uToward: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      uniform vec3 uToward;
      varying float vHeight;
      void main() {
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          local = instanceMatrix * local;
        #endif
        vec4 placed = modelMatrix * local;
        vHeight = dot(placed.xyz, uToward);
        gl_Position = projectionMatrix * viewMatrix * placed;
      }`,
    fragmentShader: /* glsl */ `
      varying float vHeight;
      void main() { gl_FragColor = vec4(vHeight, 0.0, 0.0, 1.0); }`,
  });
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  scene.overrideMaterial = material;
  casters.forEach(caster => scene.add(caster));
  const camera = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 0.01, 4);

  const previousTarget = renderer.getRenderTarget();
  const previousColor = renderer.getClearColor(new THREE.Color());
  const previousAlpha = renderer.getClearAlpha();
  const previousAutoClear = renderer.autoClear;
  renderer.autoClear = false;
  // Empty texels sit far behind the ship, so nothing there blocks the sky.
  renderer.setClearColor(new THREE.Color(-10, 0, 0), 1);
  target.scissorTest = true;
  AXES.forEach(({ direction, up }, index) => {
    const x = (index % COLUMNS) * tile;
    const y = Math.floor(index / COLUMNS) * tile;
    target.viewport.set(x, y, tile, tile);
    target.scissor.set(x, y, tile, tile);
    renderer.setRenderTarget(target);
    renderer.clear(true, true, false);
    camera.position.copy(direction).multiplyScalar(2);
    camera.up.copy(up);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    material.uniforms.uToward.value.copy(direction);
    renderer.render(scene, camera);
  });
  renderer.setRenderTarget(previousTarget);
  renderer.setClearColor(previousColor, previousAlpha);
  renderer.autoClear = previousAutoClear;
  material.dispose();
  return target;
}
