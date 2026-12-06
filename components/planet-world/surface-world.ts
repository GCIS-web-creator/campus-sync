import * as THREE from 'three';
import { makeGothicGate } from './gothic-gate';
import { makeFacadeMaterial, type CityUniforms } from '@/components/planet-world/city-shaders';
import { loadEarthlikeTexture } from '@/components/planet-world/earthlike-surface';
import { makeGlowFactory } from '@/components/planet-world/ship-self-lighting';
import { HALL_LEVEL, PIT, rampDrop } from '@/lib/planet-harbor';
import { buildCityLayout, type CityShape } from '@/lib/planet-city';
import { FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM, type Vector3Km } from '@/lib/planet-free-flight-physics';
import {
  AIM_POINT_KM, CANAL, LAND_RUNWAY, GLIDE_ANGLE, HARBOR_ALONG_KM, toHarborFrame, HILL_WAVES, MOUNTAIN_WAVES, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM, TERRAIN_SHAPE,
  terrainHeightKm, type Airport,
} from '@/lib/planet-spaceport';

// Everything seen below the top of the atmosphere, drawn in kilometres around the
// camera: sky, curved ground, the spaceport and the city of the ground view.

type Resources = Array<{ dispose: () => void }>;
const R = FREE_FLIGHT_REFERENCE_PLANET_RADIUS_KM;
/** Centre of the city, this far north of the waterway. */
const CITY_NORTH_KM = TERRAIN_SHAPE.cityNorthKm;
/** Size of the street blocks, shared by the ground paint and the outer buildings. */
const BLOCK_KM = 0.32;
/** The liquid surface stands this far above the ground. */
const LIQUID_LIFT = 0.006;

const vector = (v: Vector3Km) => new THREE.Vector3(v.x, v.y, v.z);
const number = (value: number) => value.toFixed(5);

const NOISE = /* glsl */ `
  float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sHash(i), sHash(i + vec2(1, 0)), f.x), mix(sHash(i + vec2(0, 1)), sHash(i + vec2(1, 1)), f.x), f.y);
  }
`;

// Air colour toward a direction, shared by the sky and by distance haze on the ground.
const AIR = /* glsl */ `
  uniform float uDay;
  uniform float uAltitude;
  uniform vec3 uSun;
  uniform vec3 uUp;
  uniform vec3 uAir;
  vec3 horizonColor(vec3 direction) {
    float toward = pow(max(dot(direction, uSun), 0.0), 5.0);
    vec3 day = mix(vec3(0.62, 0.76, 0.9), uAir, 0.28) + vec3(0.28, 0.18, 0.06) * toward;
    vec3 night = mix(vec3(0.016, 0.022, 0.055), uAir * 0.09, 0.4);
    return mix(night, day, uDay);
  }
`;

/** The same land as terrainHeightKm, written for the shaders. */
function terrainChunk() {
  const waves = (name: string, list: readonly (readonly [number, number, number, number])[]) => `float ${name}(vec3 point) {
    float sum = 0.0;
    ${list.map(([x, y, z, phase]) => `sum += sin(dot(point, vec3(${number(x)}, ${number(y)}, ${number(z)})) + ${number(phase)});`).join('\n    ')}
    return sum / ${number(list.length)};
  }`;
  const shape = TERRAIN_SHAPE;
  const pair = ([a, b]: readonly [number, number]) => `${number(a)}, ${number(b)}`;
  return /* glsl */ `
    uniform vec3 uAirportUp;
    uniform vec3 uAirportEast;
    uniform vec3 uAirportNorth;
    uniform sampler2D uRelief;
    ${waves('hillWave', HILL_WAVES)}
    ${waves('mountainWave', MOUNTAIN_WAVES)}
    // spacing_ is the mesh spacing in km: detail finer than the mesh can show is faded out so the relief stays put.
    float terrain(vec3 direction, float spacing_) {
      vec3 offset = direction - uAirportUp;
      float distance_ = ${number(R)} * length(offset);
      float east = ${number(R)} * dot(offset, uAirportEast);
      float north = ${number(R)} * dot(offset, uAirportNorth);
      float corridor = (1.0 - smoothstep(${pair(shape.corridorKm)}, abs(north))) * (1.0 - smoothstep(${pair(shape.corridorEndKm)}, abs(east)));
      float basin = 1.0 - smoothstep(${pair(shape.cityFlatKm)}, length(vec2(east, north - ${number(shape.cityNorthKm)})));
      float reach = (1.0 - corridor) * (1.0 - basin) * (1.0 - smoothstep(${pair(shape.fadeKm)}, distance_));
      if (reach <= 0.0) return 0.0;
      vec3 point = direction * ${number(R)};
      vec2 mapUv = vec2(fract(atan(direction.z, -direction.x) / 6.2831853), 0.5 + asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265);
      float relief = textureLod(uRelief, mapUv, 0.0).r;
      float hills = pow(max(hillWave(point) + 0.22, 0.0), 1.6) * ${number(shape.hillKm)} * (0.3 + relief * 0.28) * (1.0 - smoothstep(0.35, 1.1, spacing_));
      float grain = mix(0.55 + 0.9 * max(mountainWave(point) + 0.5, 0.0), 1.0, smoothstep(1.2, 4.0, spacing_));
      float mountains = relief * grain * smoothstep(${pair(shape.mountainKm)}, distance_);
      return (hills + mountains) * reach;
    }`;
}

function terrainMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform vec3 uUp;
      uniform vec3 uTangent;
      uniform vec3 uBitangent;
      uniform float uAltitude;
      uniform float uMaxArc;
      uniform vec2 uGrid;
      varying vec3 vView;
      varying vec3 vDirection;
      varying float vHeight;
      ${terrainChunk()}
      void main() {
        // position.x is the angle around the point below the camera, position.y the reach.
        float arc = position.y * position.y * position.y * uMaxArc;
        vec3 side = uTangent * cos(position.x) + uBitangent * sin(position.x);
        vec3 direction = normalize(uUp * cos(arc) + side * sin(arc));
        float spacing = max(3.0 * position.y * position.y * uMaxArc / uGrid.x, arc * 6.2831853 / uGrid.y) * ${number(R)};
        float height = terrain(direction, spacing);
        float half_ = sin(arc * 0.5);
        // Written relative to the camera so that nearby ground does not jitter.
        vec3 relative = uUp * (-2.0 * half_ * half_ * ${number(R)} - uAltitude) + side * (sin(arc) * ${number(R)}) + direction * height;
        vView = relative;
        vDirection = direction;
        vHeight = height;
        gl_Position = projectionMatrix * viewMatrix * vec4(relative, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D uSurface;
      varying vec3 vView;
      varying vec3 vDirection;
      varying float vHeight;
      ${terrainChunk()}
      ${AIR}
      ${NOISE}
      // Street lamps: round pools of light scattered over a grid, averaging out in the distance.
      vec3 lamps(vec2 q, float spacing, float share, float pixel) {
        vec2 cell = floor(q / spacing);
        vec2 at = fract(q / spacing) - 0.5 - (vec2(sHash(cell + 3.0), sHash(cell + 11.0)) - 0.5) * 0.5;
        float d = length(at) * spacing;
        float seen = 1.0 - smoothstep(spacing * 0.15, spacing * 0.6, pixel);
        float spot = (exp(-d * d / 0.00012) + exp(-d * d / 0.0012) * 0.28) * step(1.0 - share, sHash(cell));
        vec3 tint = mix(vec3(1.0, 0.66, 0.32), vec3(0.55, 0.8, 1.0), step(0.72, sHash(cell + 9.0)));
        return mix(vec3(0.85, 0.66, 0.5) * share * 0.075, tint * spot, seen);
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vDirection);
        {
          // The open pit of the underground ramp is cut out of the ground.
          vec3 off = d - uAirportUp;
          float pitEast = ${number(R)} * dot(off, uAirportNorth);
          float pitNorth = ${number(HARBOR_ALONG_KM)} - ${number(R)} * dot(off, uAirportEast) - ${number(CANAL.portalAcrossKm - 0.4)};
          if (abs(pitEast) < ${number(PIT.halfWidthKm)} && pitNorth < 0.0 && pitNorth > ${number(-PIT.lengthKm)}) discard;
        }
        vec2 uv = vec2(fract(atan(d.z, -d.x) / 6.2831853), 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265);
        vec3 base = texture2D(uSurface, uv).rgb;
        float water = smoothstep(0.0, 0.06, base.b - max(base.r, base.g));
        // Kilometres east and north of the spaceport.
        vec2 q = vec2(dot(d - uAirportUp, uAirportEast), dot(d - uAirportUp, uAirportNorth)) * ${number(R)};
        float range = length(q);
        float distance_ = length(vView);
        float pixel = max(length(fwidth(q)), 1e-5);
        float broad = sNoise(q * 0.08) * 0.6 + sNoise(q * 0.31) * 0.4;
        float fine = sNoise(q * 2.1) * 0.6 + sNoise(q * 9.0) * 0.4;
        float fineSeen = 1.0 - smoothstep(0.08, 0.4, pixel);
        // Irregular holdings: a bent, tilted grid whose cells are split unevenly, with hedges between.
        vec2 bent = q + vec2(sNoise(q * 0.23), sNoise(q * 0.19 + 5.0)) * 2.6;
        vec2 plot = mat2(0.86, 0.5, -0.5, 0.86) * bent / vec2(1.1, 0.75);
        plot.x += sHash(vec2(floor(plot.y), 2.0)) * 3.0;
        plot.x *= 1.0 + step(0.55, sHash(floor(plot) + 7.0));
        float plotSeen = 1.0 - smoothstep(0.15, 0.7, pixel);
        float crop = sHash(floor(plot));
        vec2 hedge = abs(fract(plot) - 0.5);
        float border = smoothstep(0.44, 0.49, max(hedge.x, hedge.y)) * plotSeen;
        // Close to the spaceport the coarse planet map gives way to open country.
        vec3 ground = mix(vec3(0.085, 0.13, 0.055), base, smoothstep(45.0, 160.0, range));
        float region = sNoise(q * 0.011 + 3.0) * 0.65 + sNoise(q * 0.034) * 0.35;
        ground *= mix(vec3(0.7, 0.82, 0.72), vec3(1.35, 1.18, 0.92), region);
        vec3 land = ground * (0.78 + broad * 0.45) * (1.0 + (fine - 0.5) * 0.35 * fineSeen);
        vec3 field = mix(vec3(0.075, 0.14, 0.045), vec3(0.2, 0.2, 0.085), crop);
        field *= 1.0 + sin(dot(plot, vec2(0.0, 55.0))) * 0.07 * (1.0 - smoothstep(0.008, 0.03, pixel));
        field = mix(field, vec3(0.03, 0.065, 0.025), border * 0.75);
        float farmed = smoothstep(80.0, 35.0, range) * smoothstep(0.2, 0.36, broad);
        land = mix(land, field * (0.85 + fine * 0.3), farmed * 0.7 * mix(0.5, 1.0, plotSeen));
        float forest = smoothstep(0.58, 0.7, sNoise(q * 0.55 + 31.0) + (fine - 0.5) * 0.28 + (sNoise(q * 3.7) - 0.5) * 0.16);
        land = mix(land, vec3(0.025, 0.07, 0.025) * (0.7 + fine * 0.6), forest * (1.0 - farmed) * smoothstep(500.0, 200.0, range));
        vec3 color = mix(land, base * 0.8, water * smoothstep(30.0, 120.0, range));
        // Where the map shows dry yellow-green country, bare steppe and desert.
        float dryLand = (1.0 - water) * smoothstep(0.42, 0.58, base.r) * smoothstep(50.0, 200.0, range);
        vec3 sand = mix(vec3(0.46, 0.36, 0.21), vec3(0.74, 0.6, 0.37), sNoise(q * 0.45) * 0.7 + sNoise(q * 3.1) * 0.3) * (0.82 + fine * 0.3);
        color = mix(color, sand, dryLand * 0.92);

        // Slope of the land, worked out per pixel so that ridges stay crisp.
        vec3 normal = d;
        float slope = 0.0;
        if (vHeight > 0.0005) {
          vec3 sideways = normalize(cross(d, uAirportNorth));
          vec3 onward = cross(sideways, d);
          const float STEP = 0.12;
          float here = terrain(d, 0.0);
          vec2 rise = vec2(terrain(normalize(d + sideways * (STEP / ${number(R)})), 0.0) - here,
            terrain(normalize(d + onward * (STEP / ${number(R)})), 0.0) - here) / STEP;
          // Gullies finer than the ground mesh.
          float rough = smoothstep(0.02, 0.35, vHeight) * (1.0 - smoothstep(0.1, 0.5, pixel));
          float centre = sNoise(q * 1.7);
          rise += vec2(sNoise((q + vec2(0.06, 0.0)) * 1.7) - centre, sNoise((q + vec2(0.0, 0.06)) * 1.7) - centre) * 2.2 * rough;
          normal = normalize(d - sideways * rise.x - onward * rise.y);
          slope = length(rise);
        }
        // Woods on the slopes, bare rock where it is steep or high, snow on the summits.
        float wooded = smoothstep(0.015, 0.12, vHeight) * smoothstep(0.34, 0.62, sNoise(q * 0.8 + 7.0) + (sNoise(q * 4.3) - 0.5) * 0.35);
        color = mix(color, vec3(0.03, 0.082, 0.03) * (0.7 + fine * 0.7), wooded * (1.0 - dryLand) * (1.0 - smoothstep(1.8, 2.6, vHeight)));
        vec3 rock = mix(vec3(0.16, 0.13, 0.11), vec3(0.3, 0.26, 0.22), sNoise(q * 1.3 + vHeight * 9.0)) * (0.75 + fine * 0.5);
        color = mix(color, rock, max(smoothstep(0.55, 1.1, slope) * smoothstep(0.08, 0.3, vHeight), smoothstep(1.7, 3.0, vHeight + broad * 0.5)));
        color = mix(color, vec3(0.82, 0.86, 0.92), smoothstep(3.4, 4.3, vHeight + broad * 0.7 - slope * 0.3));

        // The city thins out gradually into suburbs, villages and the roads between them.
        vec2 fromCity = q - vec2(0.0, ${number(CITY_NORTH_KM)});
        float reachOut = length(fromCity * vec2(0.75, 1.0));
        float low = 1.0 - smoothstep(0.08, 0.4, vHeight);
        float offField = max(smoothstep(1.7, 3.6, abs(q.y)), smoothstep(14.0, 18.0, abs(q.x)));
        float town = (1.0 - smoothstep(6.0, 23.0, reachOut + (broad - 0.5) * 9.0)) * offField * low;
        float cluster = smoothstep(0.52, 0.8, sNoise(q * 0.21 + 17.0) * 0.7 + sNoise(q * 0.9) * 0.3);
        float village = cluster * (1.0 - smoothstep(25.0, 90.0, reachOut)) * offField * low;
        float built = clamp(max(smoothstep(0.0, 0.75, town), village * 0.65), 0.0, 1.0);
        vec2 block = q / ${number(BLOCK_KM)};
        vec2 street = abs(fract(block) - 0.5);
        float blockSeen = 1.0 - smoothstep(0.04, 0.18, pixel);
        float road = max(smoothstep(0.38, 0.44, max(street.x, street.y)) * blockSeen, 0.18 * (1.0 - blockSeen));
        float lot = sHash(floor(block * 3.0));
        vec3 roofs = mix(vec3(0.12, 0.14, 0.17), vec3(0.42, 0.42, 0.42), mix(0.4, lot, blockSeen));
        // Away from the centre, more of each block is garden.
        roofs = mix(roofs, vec3(0.06, 0.11, 0.05), step(lot, 0.75 - town) * blockSeen);
        color = mix(color, mix(roofs, vec3(0.055, 0.06, 0.07), road), built);
        // Trunk roads out of the city and two ring roads.
        float angle = atan(fromCity.y, fromCity.x);
        float centreDistance = length(fromCity);
        float spoke = abs(sin(angle * 4.0 + sin(centreDistance * 0.11) * 0.7)) * centreDistance / 4.0;
        float ring = min(abs(centreDistance - 13.0 - sin(angle * 5.0)), abs(centreDistance - 27.0 - sin(angle * 3.0) * 2.0));
        float highway = (1.0 - smoothstep(0.035, 0.035 + pixel, min(spoke, ring))) * min(1.0, 0.09 / pixel)
          * (1.0 - smoothstep(55.0, 110.0, centreDistance)) * smoothstep(3.0, 6.0, centreDistance) * offField * (1.0 - smoothstep(0.2, 0.7, vHeight));
        color = mix(color, vec3(0.09, 0.095, 0.1), highway);
        float apron = (1.0 - smoothstep(13.6, 14.8, abs(q.x))) * (1.0 - smoothstep(3.4, 5.2, abs(q.y + 1.2)));
        color = mix(color, vec3(0.16, 0.17, 0.17) * (0.85 + fine * 0.3), apron);

        float sunlit = clamp(dot(normal, uSun), 0.0, 1.0);
        float skylit = 0.75 + 0.25 * dot(normal, d);
        // At night the open ground keeps a blue moonlight and the glow thrown back by the city.
        vec3 moonDirection = normalize(uAirportUp + uAirportEast * 0.7 + uAirportNorth * 0.25);
        float moon = 0.45 + 0.75 * clamp(dot(normal, moonDirection), 0.0, 1.0);
        vec3 night = (color * 0.75 + 0.035) * vec3(0.2, 0.3, 0.55) * moon;
        night += (color + 0.05) * vec3(0.5, 0.3, 0.34) * (built * 0.35 + (1.0 - smoothstep(8.0, 45.0, reachOut)) * 0.14);
        vec3 lit = mix(night, color * (0.35 * skylit + sunlit * 1.05), uDay);
        vec3 glow = lamps(q, 0.075, 0.45, pixel) * built * mix(0.45, 1.0, max(road, 1.0 - blockSeen));
        glow += lamps(q + 31.0, 0.21, 0.12, pixel) * (1.0 - built) * (1.0 - smoothstep(30.0, 100.0, reachOut)) * low * offField;
        glow += vec3(1.0, 0.7, 0.38) * (road * built * blockSeen * 0.1 + highway * 0.5);
        glow += lamps(q, 0.45, 0.8, pixel) * apron * 0.8 + vec3(0.1, 0.16, 0.24) * apron * 0.12;
        lit += glow * (1.0 - uDay);

        // Haze thickens with distance and thins out as the camera climbs.
        float thickness = mix(0.0075, 0.0007, smoothstep(2.0, 90.0, uAltitude));
        float haze = 1.0 - exp(-distance_ * thickness);
        gl_FragColor = vec4(mix(lit, horizonColor(normalize(vView)), clamp(haze, 0.0, 0.96)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function skyMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position * 3000.0, 1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      varying vec3 vDirection;
      ${AIR}
      ${NOISE}
      void main() {
        #include <logdepthbuf_fragment>
        vec3 d = normalize(vDirection);
        float dip = -sqrt(max(0.0, 2.0 * uAltitude / ${number(R)}));
        float above = dot(d, uUp) - dip;
        float air = exp(-max(uAltitude, 0.0) / 38.0);
        float spread = mix(0.035, 0.5, air);
        float band = exp(-max(above, 0.0) / spread);
        vec3 zenith = mix(vec3(0.0015, 0.002, 0.007), mix(vec3(0.08, 0.28, 0.66), uAir * 0.6, 0.25), air * uDay);
        vec3 color = mix(zenith, horizonColor(d), clamp(band * mix(0.75, 1.0, air), 0.0, 1.0));
        vec3 cell = floor(d * 420.0);
        float star = step(0.9965, sHash(cell.xy + cell.z * 17.0)) * sHash(cell.yz);
        color += vec3(star) * (1.0 - air * uDay) * smoothstep(0.0, 0.08, above);
        float sun = max(dot(d, uSun), 0.0);
        color += vec3(1.0, 0.9, 0.72) * (smoothstep(0.99993, 0.99996, sun) * 8.0 + pow(sun, 300.0) * 0.5) * uDay * step(0.0, above);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** A ring grid: x is the angle, y the 0–1 reach, finest under the camera. */
function groundGrid(rings: number, segments: number) {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    for (let segment = 0; segment <= segments; segment += 1) positions.push(segment / segments * Math.PI * 2, ring / rings, 0);
  }
  for (let ring = 0; ring < rings; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const a = ring * (segments + 1) + segment;
      const b = a + segments + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** How far the round ground falls away from the flat airport plane, in km. */
const drop = (east: number, north: number) => (east * east + north * north) / (2 * R);

/**
 * The landing waterway: a non-conducting liquid that mirrors the sky, with guide
 * lights under the surface and the wake of the ship that floats on it.
 */
function liquidMaterial(uniforms: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vView;
      varying vec2 vPlace;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vView = world.xyz;
        vPlace = vec2(position.x, -position.z);
        gl_Position = projectionMatrix * viewMatrix * world;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uTime;
      uniform vec3 uEast;
      uniform vec3 uNorth;
      uniform vec4 uShip;
      uniform float uWake;
      varying vec3 vView;
      varying vec2 vPlace;
      ${AIR}
      ${NOISE}
      float ripple(vec2 p) {
        return sNoise(p * 14.0 + vec2(uTime * 0.7, uTime * 0.31)) * 0.5 + sNoise(p * 37.0 - vec2(uTime * 0.9, uTime * 1.3)) * 0.25
          + sNoise(p * 3.1 + uTime * 0.12) * 1.4;
      }
      void main() {
        #include <logdepthbuf_fragment>
        float pixel = max(length(fwidth(vPlace)), 1e-5);
        // The ship: x east, y north, zw its heading.
        vec2 from = vPlace - uShip.xy;
        float behind = -dot(from, uShip.zw);
        float beside = abs(from.x * uShip.w - from.y * uShip.z);
        float spread = 0.17 + max(behind, 0.0) * 0.3;
        float arms = exp(-pow((beside - spread) / (0.025 + max(behind, 0.0) * 0.035), 2.0)) * smoothstep(-0.35, 0.1, behind);
        float churn = exp(-pow(beside / (0.07 + max(behind, 0.0) * 0.05), 2.0)) * smoothstep(0.3, 0.5, behind);
        float hullRing = exp(-pow((length(vec2(beside * 2.1, behind)) - 0.52) / 0.06, 2.0));
        float fade = exp(-max(behind, 0.0) / 1.8);
        float wake = (arms + churn * 0.8) * fade * uWake;
        float foam = clamp(wake * (0.35 + sNoise(vPlace * 60.0 - uShip.zw * uTime * 3.0)) + hullRing * uWake * 0.35, 0.0, 1.0);

        float centre = ripple(vPlace);
        float calm = 1.0 - smoothstep(0.02, 0.25, pixel);
        vec2 tilt = vec2(ripple(vPlace + vec2(0.012, 0.0)) - centre, ripple(vPlace + vec2(0.0, 0.012)) - centre);
        float swell = sin((beside - spread) * 120.0) * arms * fade * uWake;
        tilt = tilt * (0.09 * calm) + vec2(uShip.w, -uShip.z) * swell * 0.12;
        vec3 normal = normalize(uUp - uEast * tilt.x - uNorth * tilt.y);
        vec3 view = normalize(vView);
        vec3 mirrored = reflect(view, normal);
        float height = max(dot(mirrored, uUp), 0.0);
        vec3 zenith = mix(vec3(0.012, 0.018, 0.055), vec3(0.09, 0.28, 0.62), uDay);
        vec3 sky = mix(horizonColor(mirrored), zenith, smoothstep(0.0, 0.45, height));
        // The city to the north lights the surface at night.
        float cityward = pow(max(dot(mirrored, uNorth), 0.0), 3.0) * (1.0 - smoothstep(0.02, 0.3, height));
        sky += mix(vec3(0.5, 0.24, 0.5), vec3(0.0), uDay) * cityward * (0.4 + sNoise(vec2(dot(mirrored, uEast) * 90.0, 2.0)));
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(-view, normal), 0.0), 4.0);
        vec3 deep = mix(vec3(0.004, 0.022, 0.038), vec3(0.008, 0.085, 0.105), uDay);
        vec3 color = mix(deep, sky, clamp(fresnel * 1.05, 0.0, 1.0));
        float toward = max(dot(mirrored, uSun), 0.0);
        color += vec3(1.0, 0.88, 0.66) * (pow(toward, 900.0) * 5.0 + pow(toward, 60.0) * 0.12) * uDay;

        // Guide lights below the surface: a dashed centre line and the two edges.
        float canal = step(${number(RUNWAY_LENGTH_KM / 2 + 0.001)}, vPlace.x);
        float acrossLane = vPlace.y;
        float alongLane = vPlace.x;
        float half_ = mix(${number(RUNWAY_WIDTH_KM / 2)}, ${number(CANAL.halfWidthKm)}, canal);
        float soft = max(pixel, 0.012);
        float dash = step(fract(alongLane / 0.6), 0.45);
        float centreLine = (1.0 - smoothstep(0.006, 0.006 + soft, abs(acrossLane))) * dash;
        float edgeLine = 1.0 - smoothstep(0.012, 0.012 + soft, abs(abs(acrossLane) - half_ + 0.09));
        float aim = (1.0 - canal) * (1.0 - smoothstep(0.06, 0.06 + soft, abs(abs(vPlace.x) - ${number(RUNWAY_LENGTH_KM / 2 - AIM_POINT_KM)})))
          * (1.0 - smoothstep(0.09, 0.09 + soft, abs(abs(vPlace.y) - 0.42)));
        float nightBoost = mix(1.0, 0.4, uDay);
        color += (vec3(0.5, 0.85, 1.0) * centreLine * 0.55 + vec3(0.06, 0.75, 0.9) * edgeLine * 0.6 + vec3(1.0, 0.75, 0.3) * aim * 0.6) * nightBoost;
        color += vec3(0.05, 0.2, 0.25) * exp(-pow((abs(acrossLane) - half_) / 0.28, 2.0)) * (1.0 - uDay * 0.7);
        color = mix(color, mix(vec3(0.16, 0.26, 0.34), vec3(0.86, 0.93, 0.96), uDay), foam * 0.85);

        float thickness = mix(0.0075, 0.0007, smoothstep(2.0, 90.0, uAltitude));
        float haze = 1.0 - exp(-length(vView) * thickness);
        gl_FragColor = vec4(mix(color, horizonColor(view), clamp(haze, 0.0, 0.96)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

function makeAirportModel(resources: Resources, liquid: THREE.Material) {
  const group = new THREE.Group();
  const keep = <T extends { dispose: () => void }>(resource: T) => { resources.push(resource); return resource; };
  const standard = (color: string, metalness = 0.4, roughness = 0.55, emissive = '#000000') =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive }));
  // The harbour is drawn in its own frame and stood on the end of the runway (see HARBOR_ALONG_KM).
  let harbour = false;
  const at = (east: number, north: number): [number, number] => harbour ? [HARBOR_ALONG_KM - north, east - CANAL.alongKm] : [east, north];
  // A flat slab bent to follow the planet. x runs along the runway, -z is north.
  const slab = (east: number, north: number, width: number, depth: number, lift: number, material: THREE.Material) => {
    const geometry = keep(new THREE.PlaneGeometry(width, depth, Math.max(1, Math.ceil(width * 4)), 2).rotateX(-Math.PI / 2));
    const position = geometry.getAttribute('position');
    for (let index = 0; index < position.count; index += 1) {
      const [ax, an] = at(position.getX(index) + east, north - position.getZ(index));
      position.setXYZ(index, ax, lift - drop(ax, an), -an);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const half = RUNWAY_LENGTH_KM / 2;
  const edgeAcross = RUNWAY_WIDTH_KM / 2;
  const canalEnd = CANAL.portalAcrossKm - 0.4;
  slab(0, 0, RUNWAY_LENGTH_KM, RUNWAY_WIDTH_KM, LIQUID_LIFT, liquid);
  harbour = true;
  slab(CANAL.alongKm, (canalEnd - edgeAcross) / 2, CANAL.halfWidthKm * 2, -canalEnd - edgeAcross, LIQUID_LIFT, liquid);
  // Stone quays around the water, open where the canal leaves.
  const quay = standard('#69727c', 0.2, 0.75, '#10151b');
  const west = CANAL.alongKm - CANAL.halfWidthKm;
  const eastBank = CANAL.alongKm + CANAL.halfWidthKm;
  for (const bank of [west - 0.08, eastBank + 0.08]) slab(bank, (canalEnd - edgeAcross - 0.16) / 2, 0.16, -canalEnd - edgeAcross - 0.16, 0.016, quay);
  harbour = false;
  slab(0, edgeAcross + 0.08, RUNWAY_LENGTH_KM + 0.32, 0.16, 0.016, quay);
  slab(0, -edgeAcross - 0.08, RUNWAY_LENGTH_KM + 0.32, 0.16, 0.016, quay);
  slab(-(half + 0.08), 0, 0.16, RUNWAY_WIDTH_KM, 0.016, quay);
  // The east end of the strip is open: only the corners beside the canal mouth are walled.
  for (const side of [-1, 1]) slab(half + 0.08, side * (CANAL.halfWidthKm + 0.15 + (edgeAcross - CANAL.halfWidthKm) / 2), 0.16, edgeAcross - CANAL.halfWidthKm - 0.14, 0.016, quay);
  // The fighters' land runway: 3 km by 60 m at real size, parallel to the waterway on its north side.
  const strip = LAND_RUNWAY;
  const asphalt = standard('#2c2f34', 0.1, 0.9);
  slab(strip.alongKm, strip.acrossKm, strip.lengthKm, strip.widthKm, 0.005, asphalt);
  slab(strip.alongKm, strip.acrossKm + strip.widthKm / 2 + 0.008, strip.lengthKm, 0.012, 0.0055, standard('#8a8f96', 0.2, 0.8));
  slab(strip.alongKm, strip.acrossKm - strip.widthKm / 2 - 0.008, strip.lengthKm, 0.012, 0.0055, standard('#8a8f96', 0.2, 0.8));
  const marking = keep(new THREE.MeshBasicMaterial({ color: '#e8e8e0' }));
  for (let along = -strip.lengthKm / 2 + 0.2; along < strip.lengthKm / 2 - 0.1; along += 0.1) slab(strip.alongKm + along, strip.acrossKm, 0.05, 0.002, 0.006, marking);
  for (const end of [-1, 1]) for (let bar = -4; bar <= 4; bar += 1) slab(strip.alongKm + end * (strip.lengthKm / 2 - 0.035), strip.acrossKm + bar * 0.0055, 0.04, 0.0025, 0.006, marking);
  // The taxiway links the strip to the waterside.
  slab(strip.alongKm - strip.lengthKm / 2 - 0.08, (strip.acrossKm + edgeAcross) / 2, 0.03, strip.acrossKm - edgeAcross, 0.0052, asphalt);
  slab(0, -3.7, 12, 2.4, 0.004, standard('#43474d', 0.1, 0.85));
  const paint = keep(new THREE.MeshBasicMaterial({ color: '#d8a92a' }));
  for (let east = -5; east <= 5; east += 2) slab(east, -3.7, 0.02, 2.2, 0.0065, paint);

  const box = keep(new THREE.BoxGeometry(1, 1, 1));
  const put = (geometry: THREE.BufferGeometry, material: THREE.Material, east: number, north: number, height: number, size: [number, number, number]) => {
    const mesh = new THREE.Mesh(geometry, material);
    const [ax, an] = at(east, north);
    mesh.position.set(ax, height - drop(ax, an), -an);
    if (harbour) mesh.rotation.y = Math.PI / 2;
    mesh.scale.set(...size);
    group.add(mesh);
    return mesh;
  };
  const hull = standard('#aeb8c4', 0.75, 0.35, '#0a0e14');
  const dark = standard('#161b24', 0.6, 0.5);
  const glass = standard('#2c5a78', 0.9, 0.12, '#0d3a52');
  const lamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fe6ff').multiplyScalar(1.4), toneMapped: false }));
  // The way down: a gothic gate over an open ramp pit, so the berths can be seen below the ground.
  const mouthNorth = canalEnd;
  const archGlow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#58e6ff').multiplyScalar(1.8), toneMapped: false }));
  const amberLamp = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb85a').multiplyScalar(1.8), toneMapped: false }));
  const warning = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb238').multiplyScalar(1.6), toneMapped: false }));
  const stone = standard('#59628f', 0.15, 0.7, '#171d3a');
  const stoneDark = standard('#232843', 0.2, 0.8, '#070914');
  const gold = standard('#d2a94f', 0.85, 0.35, '#5c4112');
  const iron = standard('#14171f', 0.7, 0.4, '#05060a');
  const deck = standard('#2b323d', 0.5, 0.45, '#080c12');
  const point = (east: number, north: number, y: number): [number, number, number] => { const [ax, an] = at(east, north); return [ax, y - drop(ax, an), -an]; };
  const rampFloor = (centre: number, halfWide: number, lift: number, material: THREE.Material, segments = 40) => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let step = 0; step <= segments; step += 1) {
      const d = (PIT.lengthKm * step) / segments;
      const north = mouthNorth - d;
      for (const x of [centre - halfWide, centre + halfWide]) positions.push(...point(x, north, lift - rampDrop(d)));
    }
    for (let step = 0; step < segments; step += 1) {
      const i = step * 2;
      indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const rampWall = (x: number, material: THREE.Material, segments = 40) => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let step = 0; step <= segments; step += 1) {
      const d = (PIT.lengthKm * step) / segments;
      const north = mouthNorth - d;
      positions.push(...point(x, north, 0.004), ...point(x, north, -rampDrop(d)));
    }
    for (let step = 0; step < segments; step += 1) {
      const i = step * 2;
      indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    const geometry = keep(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const doubleSided = (material: THREE.MeshStandardMaterial) => { material.side = THREE.DoubleSide; return material; };
  const pitWall = doubleSided(standard('#4a5272', 0.3, 0.65, '#10152a'));
  harbour = true;
  rampFloor(CANAL.alongKm, PIT.halfWidthKm, LIQUID_LIFT, liquid);
  rampFloor(CANAL.alongKm, 0.035, LIQUID_LIFT + 0.003, archGlow);
  for (const side of [-1, 1]) {
    rampWall(CANAL.alongKm + side * PIT.halfWidthKm, pitWall);
    rampFloor(CANAL.alongKm + side * 0.58, 0.02, LIQUID_LIFT + 0.003, archGlow);
    // Lamps and ribs down the walls, so the ramp reads in the dark.
    for (let d = 0.1; d < PIT.lengthKm; d += 0.2) {
      const north = mouthNorth - d;
      put(box, d % 0.4 < 0.2 ? amberLamp : archGlow, CANAL.alongKm + side * (PIT.halfWidthKm - 0.012), north, 0.3 - rampDrop(d), [0.02, 0.14, 0.06]);
      put(box, stoneDark, CANAL.alongKm + side * (PIT.halfWidthKm + 0.05), north, 0.02, [0.1, 0.05, 0.12]);
    }
    // Coping on the lip of the pit.
    put(box, gold, CANAL.alongKm + side * (PIT.halfWidthKm + 0.03), mouthNorth - PIT.lengthKm / 2, 0.012, [0.06, 0.024, PIT.lengthKm]);
  }
  // End face with the tunnel mouth into the berth hall.
  const faceNorth = mouthNorth - PIT.lengthKm;
  const face = new THREE.Shape();
  face.moveTo(-PIT.halfWidthKm - 0.4, 0);
  face.lineTo(PIT.halfWidthKm + 0.4, 0);
  face.lineTo(PIT.halfWidthKm + 0.4, PIT.depthKm - 0.02);
  face.lineTo(-PIT.halfWidthKm - 0.4, PIT.depthKm - 0.02);
  face.closePath();
  const mouth = new THREE.Path();
  mouth.moveTo(-0.7, 0);
  mouth.lineTo(-0.7, 0.13);
  mouth.absarc(0, 0.13, 0.7, Math.PI, 0, true);
  mouth.lineTo(0.7, 0);
  mouth.closePath();
  face.holes.push(mouth);
  put(keep(new THREE.ExtrudeGeometry(face, { depth: 0.12, bevelEnabled: false, curveSegments: 32 })), stone, CANAL.alongKm, faceNorth - 0.12, -PIT.depthKm, [1, 1, 1]);
  const arch = keep(new THREE.TorusGeometry(0.715, 0.014, 8, 48, Math.PI));
  for (let d = PIT.lengthKm; d < PIT.lengthKm + HALL_RUN_KM; d += 0.25) {
    put(arch, d % 0.5 < 0.25 ? archGlow : amberLamp, CANAL.alongKm, mouthNorth - d, 0.13 - PIT.depthKm, [1, 1, 1]);
    for (const side of [-1, 1]) put(box, archGlow, CANAL.alongKm + side * 0.715, mouthNorth - d, 0.065 - PIT.depthKm, [0.022, 0.13, 0.012]);
  }
  // The passage runs on, level and lit, to the berth hall: its far end glows so the hall can be seen from the ground.
  const hallFar = mouthNorth - PIT.lengthKm - HALL_RUN_KM;
  put(box, deck, CANAL.alongKm, (mouthNorth - PIT.lengthKm + hallFar) / 2, -PIT.depthKm + 0.002, [1.4, 0.004, HALL_RUN_KM]);
  put(box, iron, CANAL.alongKm, (mouthNorth - PIT.lengthKm + hallFar) / 2, -PIT.depthKm + 0.86, [1.5, 0.04, HALL_RUN_KM]);
  for (const side of [-1, 1]) put(box, stoneDark, CANAL.alongKm + side * 0.76, (mouthNorth - PIT.lengthKm + hallFar) / 2, -PIT.depthKm + 0.43, [0.04, 0.86, HALL_RUN_KM]);
  const hallLight = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#dff4ff').multiplyScalar(2.2), toneMapped: false }));
  const hallDeck = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color('#5d8aa6').multiplyScalar(1.1), toneMapped: false }));
  // Hall: glowing floor, ceiling strips above each berth, lit back wall and the berthed ships' silhouettes.
  const hallMid = hallFar - 2.6;
  const hallFloor = -PIT.depthKm + HALL_LEVEL;
  put(box, hallDeck, CANAL.alongKm, hallMid, hallFloor, [6.2, 0.003, 5.2]);
  put(box, hallLight, CANAL.alongKm, hallMid - 2.58, hallFloor + 0.4, [6.2, 0.8, 0.02]);
  for (let berth = -2; berth <= 2; berth += 1) {
    const x = CANAL.alongKm + berth * 1.05;
    put(box, hallLight, x, hallMid, hallFloor + 0.8, [0.05, 0.02, 5]);
    put(box, archGlow, x + 0.52, hallMid, hallFloor + 0.012, [0.03, 0.01, 4.6]);
    put(box, dark, x, hallFar - 3.8, hallFloor + 0.16, [0.34, 0.2, 1.5]);
  }
  for (const side of [-1, 1]) put(box, archGlow, CANAL.alongKm + side * 3.1, hallMid, hallFloor + 0.4, [0.02, 0.5, 5.2]);
  // The gate: cut-stone facade, wrought-iron leaves that swing open as a ship nears, lit windows.
  const gothic = makeGothicGate({ openingKm: PIT.halfWidthKm * 2, resources });
  gothic.group.rotation.y = Math.PI * 1.5;
  {
    const [gx, gn] = at(CANAL.alongKm, mouthNorth);
    gothic.group.position.set(gx, -drop(gx, gn), -gn);
  }
  group.add(gothic.group);
  const gateLight = new THREE.PointLight('#ffb255', 0, 0, 2);
  void gateLight;
  // Lamps along the approach.
  const chevrons: THREE.Mesh[] = [];
  const post = keep(new THREE.CylinderGeometry(0.012, 0.018, 0.62, 8));
  const lantern = keep(new THREE.SphereGeometry(0.045, 12, 10));
  for (let step = 0; step < 6; step += 1) {
    for (const side of [-1, 1]) {
      const x = CANAL.alongKm + side * (CANAL.halfWidthKm + 0.14);
      const north = mouthNorth + 0.6 + step * 0.75;
      put(post, iron, x, north, 0.31, [1, 1, 1]);
      put(lantern, amberLamp, x, north, 0.66, [1, 1.3, 1]);
      put(box, gold, x, north, 0.6, [0.1, 0.1, 0.012]);
    }
  }
  for (let step = 0; step < 14; step += 1) {
    for (const side of [-1, 1]) {
      chevrons.push(put(box, archGlow, CANAL.alongKm + side * (CANAL.halfWidthKm - 0.05), canalEnd + 0.35 + step * 0.4, 0.035, [0.06, 0.03, 0.14]));
    }
  }
  const pulse = amberLamp;
  void warning;

  harbour = false;
  // Terminal and control tower.
  put(box, hull, 0, -5.4, 0.11, [3.4, 0.22, 0.7]);
  put(box, glass, 0, -5.04, 0.12, [3.2, 0.13, 0.04]);
  const round = keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 24));
  const cone = keep(new THREE.CylinderGeometry(0.34, 0.5, 1, 24));
  put(cone, hull, 2.2, -4.6, 0.3, [0.22, 0.6, 0.22]);
  put(round, glass, 2.2, -4.6, 0.64, [0.3, 0.09, 0.3]);
  put(round, hull, 2.2, -4.6, 0.7, [0.34, 0.03, 0.34]);
  put(round, lamp, 2.2, -4.6, 0.78, [0.012, 0.14, 0.012]);
  for (let index = 0; index < 14; index += 1) {
    const east = -9 + index * 0.52 + (index > 6 ? 11.4 : 0);
    put(box, index % 3 ? hull : dark, east, -3.9 - (index % 2) * 0.8, 0.05 + (index % 4) * 0.015, [0.34, 0.1 + (index % 4) * 0.03, 0.4]);
  }
  for (const east of [-6.4, -1.9, 1.5, 6.4]) put(round, hull, east, -6.4, 0.09, [0.42, 0.18, 0.42]);

  // Runway, approach and threshold lights.
  const bulb = keep(new THREE.SphereGeometry(1, 6, 4));
  const lights = (color: string, radius: number, points: Array<[number, number]>) => {
    const material = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), toneMapped: false }));
    const mesh = keep(new THREE.InstancedMesh(bulb, material, points.length));
    const matrix = new THREE.Matrix4();
    points.forEach(([east, north], index) => {
      const [ax, an] = at(east, north);
      mesh.setMatrixAt(index, matrix.makeScale(radius, radius, radius).setPosition(ax, 0.024 - drop(ax, an), -an));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const edge: Array<[number, number]> = [];
  for (let east = -half; east <= half; east += 0.25) {
    edge.push([east, edgeAcross + 0.05], [east, -edgeAcross - 0.05]);
  }
  lights('#fff2c4', 0.012, edge);
  harbour = true;
  const bank: Array<[number, number]> = [];
  for (let north = -edgeAcross - 0.25; north > canalEnd; north -= 0.2) bank.push([west - 0.05, north], [eastBank + 0.05, north]);
  lights('#fff2c4', 0.012, bank);
  harbour = false;
  const ends: Array<[number, number]> = [];
  const approach: Array<[number, number]> = [];
  for (const side of [-1]) {
    for (let north = -1; north <= 1.001; north += 0.1) ends.push([side * (half + 0.1), north]);
    for (let step = 1; step <= 24; step += 1) {
      const wide = step % 6 === 0 ? 5 : 1;
      for (let bar = -wide; bar <= wide; bar += 1) approach.push([side * (half + step * 0.25), bar * 0.09]);
    }
  }
  lights('#3dff8a', 0.016, ends);
  lights('#ffffff', 0.014, approach);

  // Four glide-path lamps beside each aiming point: two white and two red on the correct path.
  const glidePaths = [-1, 1].map((side) => {
    const east = side * (half - AIM_POINT_KM);
    const lamps = [0, 1, 2, 3].map((index) => {
      const material = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
      put(bulb, material, east, RUNWAY_WIDTH_KM / 2 + 0.16 + index * 0.09, 0.04, [0.022, 0.022, 0.022]);
      return material;
    });
    return { east, side, lamps };
  });
  return { group, glidePaths, chevrons, pulse, gate: { ...gothic, north: mouthNorth, east: CANAL.alongKm } };
}

/**
 * Buildings around the central districts, thinning and getting lower with
 * distance, so that the city fades into the country. Metres in the city frame.
 */
function outskirts(airport: Airport, frameNorthKm: number, tiles: number, count: number) {
  let seed = 20_261_201;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const coreEast = tiles * 0.825;
  const coreNorth = [frameNorthKm - 0.4, frameNorthKm + (tiles - 1) * 1.6 + 1.2];
  const list: Array<{ x: number; y: number; z: number; width: number; height: number; depth: number; seed: number; style: number; tier: number }> = [];
  for (let attempt = 0; attempt < count * 12 && list.length < count; attempt += 1) {
    const angle = random() * Math.PI * 2;
    const reach = 1.5 + random() ** 0.85 * 20;
    // Snapped inside a street block, clear of the roads painted on the ground.
    const east = (Math.floor(Math.cos(angle) * reach / 0.75 / BLOCK_KM) + 0.28 + random() * 0.44) * BLOCK_KM;
    const north = (Math.floor((CITY_NORTH_KM + Math.sin(angle) * reach) / BLOCK_KM) + 0.28 + random() * 0.44) * BLOCK_KM;
    if (Math.abs(east) < coreEast && north > coreNorth[0] && north < coreNorth[1]) continue;
    if (north < 3 && north > -7 && Math.abs(east) < 15) continue;
    const away = Math.hypot(east * 0.75, north - CITY_NORTH_KM);
    const dense = Math.max(0, 1 - away / 21);
    // Clumps, like districts grown round their own centres.
    const clump = 0.5 + 0.5 * Math.sin(east * 1.35 + Math.sin(north * 0.8) * 2) * Math.sin(north * 1.1 + 1.7);
    if (random() > dense ** 1.3 * (0.35 + clump)) continue;
    const direction = { x: airport.up.x + (airport.east.x * east + airport.north.x * north) / R,
      y: airport.up.y + (airport.east.y * east + airport.north.y * north) / R,
      z: airport.up.z + (airport.east.z * east + airport.north.z * north) / R };
    const size = Math.hypot(direction.x, direction.y, direction.z);
    const ground = terrainHeightKm(airport, { x: direction.x / size, y: direction.y / size, z: direction.z / size });
    if (ground > 0.3) continue;
    const tower = random() < dense * dense * 0.16;
    const height = tower ? 140 + random() * 320 * dense : 16 + random() ** 2 * 150 * (0.25 + dense);
    const width = tower ? 55 + random() * 50 : 34 + random() * 62;
    const south = frameNorthKm - north;
    list.push({
      x: east * 1_000,
      y: (ground - (east * east + south * south) / (2 * R)) * 1_000 - 4,
      z: south * 1_000,
      width, height, depth: 34 + random() * 62, seed: random(), style: Math.floor(random() * 4), tier: tower ? 2 : height > 55 ? 1 : 0,
    });
  }
  return list;
}

function makeCity(planetNumber: number, stage: number, uniforms: CityUniforms, viewer: THREE.IUniform<THREE.Vector3>, tiles: number, around: ReturnType<typeof outskirts>, resources: Resources) {
  const group = new THREE.Group();
  // The street-view facade, retargeted to city-local metres and an airborne viewer.
  const facade = makeFacadeMaterial(uniforms);
  facade.uniforms = { ...facade.uniforms, uViewer: viewer };
  facade.vertexShader = '#include <common>\n#include <logdepthbuf_pars_vertex>\n' + facade.vertexShader.replace(
    /vec4 world = modelMatrix[\s\S]*gl_Position = projectionMatrix \* viewMatrix \* world;/,
    [
      'vec4 local = instanceMatrix * vec4(position, 1.0);',
      'vWorld = local.xyz;',
      'vNormalW = normalize(mat3(instanceMatrix) * (normal / (instanceSize * instanceSize)));',
      'gl_Position = projectionMatrix * modelViewMatrix * local;',
      '#include <logdepthbuf_vertex>',
    ].join('\n'));
  facade.fragmentShader = '#include <logdepthbuf_pars_fragment>\nuniform vec3 uViewer;\n' + facade.fragmentShader
    .replace('length(world - cameraPosition)', 'length(world - cameraPosition) * 0.012')
    .replaceAll('cameraPosition', 'uViewer')
    .replace(/void main\(\) \{/, 'void main() {\n#include <logdepthbuf_fragment>')
    .replace(/(gl_FragColor = vec4\(applyHaze\(color, vWorld\), 1\.0\);)/, '$1\ngl_FragColor.rgb *= mix(1.0, 0.5, uDay);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>');
  resources.push(facade);

  const layout = buildCityLayout(planetNumber, stage);
  const solids: Record<CityShape, THREE.BufferGeometry> = {
    box: new THREE.BoxGeometry(1, 1, 1),
    round: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    taper: new THREE.CylinderGeometry(0.34, 0.5 * Math.SQRT2, 1, 4).rotateY(Math.PI / 4),
  };
  // Copies of the district, side by side; every other one is turned round.
  const places: Array<[number, number, boolean]> = [];
  for (let row = 0; row < tiles; row += 1) {
    for (let column = 0; column < tiles; column += 1) {
      places.push([(column - (tiles - 1) / 2) * 1_650, -row * 1_600, (row + column) % 2 === 1]);
    }
  }
  const dummy = new THREE.Object3D();
  (Object.keys(solids) as CityShape[]).forEach((shape) => {
    // Only one landmark spire; the other districts keep to ordinary towers.
    const list = places.flatMap(([x, z, turned], place) => layout.buildings
      .filter(building => building.shape === shape && (building.tier !== 'landmark' || place === Math.floor(places.length / 2)))
      .map(building => ({ ...building, x: x + (turned ? -building.x : building.x), z: z + (turned ? -900 - building.z : building.z), seed: (building.seed + place * 0.137) % 1 })));
    if (shape === 'box') {
      for (const { tier, ...building } of around) list.push({ ...building, shape, tier: tier === 0 ? 'frontage' : tier === 1 ? 'midtown' : 'tower' });
    }
    const geometry = solids[shape].translate(0, 0.5, 0);
    resources.push(geometry);
    if (!list.length) return;
    const size = new Float32Array(list.length * 3);
    const info = new Float32Array(list.length * 3);
    const mesh = new THREE.InstancedMesh(geometry, facade, list.length);
    list.forEach((building, index) => {
      dummy.position.set(building.x, building.y, building.z);
      dummy.scale.set(building.width, building.height, building.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      size.set([building.width, building.height, building.depth], index * 3);
      const tier = building.tier === 'frontage' ? 0 : building.tier === 'midtown' ? 1 : building.tier === 'tower' ? 2 : 3;
      info.set([building.seed, building.style, tier], index * 3);
    });
    geometry.setAttribute('instanceSize', new THREE.InstancedBufferAttribute(size, 3));
    geometry.setAttribute('instanceInfo', new THREE.InstancedBufferAttribute(info, 3));
    mesh.frustumCulled = false;
    group.add(mesh);
    resources.push(mesh);
  });
  return group;
}

/** Length of the level passage between the pit and the berth hall, as seen from the ground. */
const HALL_RUN_KM = 6.3;

export type SurfaceFrame = {
  camera: Vector3Km;
  day: boolean;
  seconds: number;
  /** The ship over or on the water: runway coordinates, unit heading east/north, strength of its wake. */
  ship?: { along: number; across: number; east: number; north: number; wake: number };
};

export function makeSurfaceWorld(options: {
  airport: Airport;
  surfaceUrl: string;
  atmosphereColor: string;
  planetNumber: number;
  stage: number;
  compact: boolean;
  relief: THREE.Texture;
  resources: Resources;
}) {
  const { airport, resources } = options;
  const scene = new THREE.Scene();
  const up = vector(airport.up);
  const east = vector(airport.east);
  const north = vector(airport.north);
  const sunDirection = up.clone().multiplyScalar(0.62).addScaledVector(east, -0.45).addScaledVector(north, -0.64).normalize();

  const surface = loadEarthlikeTexture(options.surfaceUrl);
  surface.generateMipmaps = false;
  surface.minFilter = THREE.LinearFilter;
  resources.push(surface);

  const air = {
    uDay: { value: 1 },
    uAltitude: { value: 10 },
    uSun: { value: sunDirection },
    uUp: { value: up.clone() },
    uAir: { value: new THREE.Color(options.atmosphereColor) },
  };
  const ground = terrainMaterial({
    ...air,
    uSurface: { value: surface },
    uTangent: { value: east.clone() },
    uBitangent: { value: north.clone() },
    uAirportUp: { value: up },
    uAirportEast: { value: east },
    uAirportNorth: { value: north },
    uRelief: { value: options.relief },
    uMaxArc: { value: 0.1 },
    uGrid: { value: new THREE.Vector2(options.compact ? 170 : 240, options.compact ? 192 : 288) },
  });
  const groundGeometry = groundGrid(options.compact ? 170 : 240, options.compact ? 192 : 288);
  const groundMesh = new THREE.Mesh(groundGeometry, ground);
  groundMesh.frustumCulled = false;
  const skyGeometry = new THREE.SphereGeometry(1, 48, 32);
  const sky = new THREE.Mesh(skyGeometry, skyMaterial(air));
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky, groundMesh);
  resources.push(groundGeometry, ground, skyGeometry, sky.material as THREE.Material);

  const sunlight = new THREE.DirectionalLight('#fff1dc', 2.2);
  sunlight.position.copy(sunDirection);
  const fill = new THREE.HemisphereLight('#a9cdf0', '#39402f', 0.9);
  fill.position.copy(up);
  scene.add(sunlight, fill);

  // Local frame at a surface point: x east, y up, z south.
  const frameAt = (northKm: number) => {
    const direction = up.clone().addScaledVector(north, Math.tan(northKm / R)).normalize();
    const south = new THREE.Vector3().crossVectors(east, direction).normalize();
    return {
      origin: direction.clone().multiplyScalar(R),
      rotation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, direction, south)),
    };
  };
  const liquidUniforms = {
    ...air,
    uTime: { value: 0 },
    uEast: { value: east },
    uNorth: { value: north },
    uShip: { value: new THREE.Vector4(0, 0, 1, 0) },
    uWake: { value: 0 },
  };
  const liquid = liquidMaterial(liquidUniforms);
  resources.push(liquid);
  const port = makeAirportModel(resources, liquid);
  const portFrame = frameAt(0);
  port.group.quaternion.copy(portFrame.rotation);
  scene.add(port.group);

  const color = (hex: string) => new THREE.Color(hex);
  const cityUniforms: CityUniforms = {
    uTime: { value: 0 }, uDay: air.uDay,
    uHaze: { value: color('#9cc8ea') }, uHazeLow: { value: color('#d4e8ee') },
    uSkyNightMid: { value: color('#0c1048') }, uSkyNightTop: { value: color('#02030f') },
    uSkyDayLow: { value: color('#9ed1f2') }, uSkyDayTop: { value: color('#1045b8') },
    uSunDirection: { value: new THREE.Vector3() },
    uAccentA: { value: color('#ff35d0') }, uAccentB: { value: color('#22d8ff') }, uAccentC: { value: color('#7a5cff') },
  };
  const viewer = { value: new THREE.Vector3() };
  const cityFrame = frameAt(CITY_NORTH_KM - 5.2);
  const city = makeCity(options.planetNumber, options.stage, cityUniforms, viewer, options.compact ? 3 : 5,
    outskirts(airport, CITY_NORTH_KM - 5.2, options.compact ? 3 : 5, options.compact ? 3_500 : 9_000), resources);
  city.scale.setScalar(0.001);
  city.quaternion.copy(cityFrame.rotation);
  scene.add(city);
  const toCity = cityFrame.rotation.clone().invert();
  cityUniforms.uSunDirection.value.copy(sunDirection).applyQuaternion(toCity);

  const glow = makeGlowFactory(resources);
  const beacon = glow('#ff4638', 0.35, 0.9);
  scene.add(beacon);
  const beaconAt = new THREE.Vector3(2.2, 0.86, 4.6).applyQuaternion(portFrame.rotation).add(portFrame.origin);

  let gateOpen = 0;
  let gateClock = 0;
  const camera = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const update = ({ camera: at, day, seconds, ship }: SurfaceFrame) => {
    liquidUniforms.uTime.value = seconds;
    liquidUniforms.uWake.value = ship?.wake ?? 0;
    if (ship) liquidUniforms.uShip.value.set(ship.along, ship.across, ship.east, ship.north);
    camera.set(at.x, at.y, at.z);
    const altitude = Math.max(0.002, camera.length() - R);
    const here = camera.clone().normalize();
    air.uAltitude.value = altitude;
    air.uUp.value.copy(here);
    air.uDay.value = day ? 1 : 0;
    const tangent = (ground.uniforms.uTangent.value as THREE.Vector3).crossVectors(north, here).normalize();
    (ground.uniforms.uBitangent.value as THREE.Vector3).crossVectors(here, tangent).normalize();
    // Reach a little beyond the horizon, so that mountains behind it still show.
    ground.uniforms.uMaxArc.value = (Math.sqrt(2 * R * altitude) + 230) / R;
    sunlight.intensity = day ? 2.4 : 0.18;
    fill.intensity = day ? 0.95 : 0.3;
    // Everything is placed relative to the camera, which stays at the origin.
    port.group.position.copy(portFrame.origin).sub(camera);
    city.position.copy(cityFrame.origin).sub(camera);
    viewer.value.copy(camera).sub(cityFrame.origin).applyQuaternion(toCity).multiplyScalar(1_000);
    cityUniforms.uTime.value = seconds;
    cityUniforms.uHaze.value.set(day ? '#7fa8c8' : '#10163a');
    cityUniforms.uHazeLow.value.set(day ? '#8fb2c4' : '#1d1440');
    beacon.position.copy(beaconAt).sub(camera);
    beacon.material.opacity = seconds % 1.4 < 0.15 ? 0.95 : 0.1;
    port.chevrons.forEach((mesh, index) => {
      const lit = ((Math.floor(index / 2) + Math.floor(seconds * 7)) % 14) < 3;
      mesh.visible = lit;
    });
    {
      offset.copy(camera).sub(portFrame.origin).applyQuaternion(portFrame.rotation.clone().invert());
      const [laneNow, northNow] = toHarborFrame(offset.x, -offset.z);
      const gateAway = Math.hypot(laneNow - port.gate.east, northNow - port.gate.north);
      const want = 1 - THREE.MathUtils.smoothstep(gateAway, 3, 8);
      const dt = Math.min(0.1, Math.max(0, seconds - gateClock));
      gateClock = seconds;
      gateOpen += Math.sign(want - gateOpen) * Math.min(Math.abs(want - gateOpen), dt * 0.45);
      port.gate.setOpen(gateOpen);
      port.gate.tick(seconds);
    }
    port.pulse.color.set('#ffb85a').multiplyScalar(seconds % 1.6 < 0.9 ? 1.9 : 1.3);
    for (const path of port.glidePaths) {
      offset.copy(camera).sub(portFrame.origin).applyQuaternion(portFrame.rotation.clone().invert());
      const away = Math.max(0.05, (offset.x - path.east) * path.side);
      const angle = Math.atan2(offset.y + drop(offset.x, -offset.z), Math.hypot(away, offset.z));
      path.lamps.forEach((material, index) => {
        const white = angle > GLIDE_ANGLE + (index - 1.5) * 0.9 * Math.PI / 180;
        material.color.set(white ? '#ffffff' : '#ff1e14').multiplyScalar(2.2);
      });
    }
  };

  return { scene, update, portFrame };
}
