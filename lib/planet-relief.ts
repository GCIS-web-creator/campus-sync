// Large-scale land relief read from a planet's surface map, so that the ground a
// ship flies over follows the map it saw from orbit: highlands and ranges where the
// map shows dark forest far from the sea, flat country where it shows dry plains.
// The grid is equirectangular with row 0 at the south pole (the texture's v axis).

export const RELIEF_WIDTH = 256;
export const RELIEF_HEIGHT = 128;
/** Highest ground the map can give. */
export const RELIEF_MAX_KM = 5.5;

export type Relief = { data: Float32Array };

export const createRelief = (): Relief => ({ data: new Float32Array(RELIEF_WIDTH * RELIEF_HEIGHT) });

let active: Relief | null = null;
export const setActiveRelief = (relief: Relief | null) => { active = relief; };
export const getActiveRelief = () => active;

const smooth = (low: number, high: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

function blur(source: Float32Array, radius: number) {
  const pass = (input: Float32Array, horizontal: boolean) => {
    const output = new Float32Array(input.length);
    const span = radius * 2 + 1;
    for (let y = 0; y < RELIEF_HEIGHT; y += 1) {
      for (let x = 0; x < RELIEF_WIDTH; x += 1) {
        let total = 0;
        for (let step = -radius; step <= radius; step += 1) {
          const sx = horizontal ? (x + step + RELIEF_WIDTH) % RELIEF_WIDTH : x;
          const sy = horizontal ? y : Math.min(RELIEF_HEIGHT - 1, Math.max(0, y + step));
          total += input[sy * RELIEF_WIDTH + sx];
        }
        output[y * RELIEF_WIDTH + x] = total / span;
      }
    }
    return output;
  };
  return pass(pass(source, true), false);
}

/** Smooth value noise in 0..1 that wraps in x. */
function landNoise(x: number, y: number) {
  const hash = (ix: number, iy: number) => {
    const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const octave = (scale: number) => {
    const period = Math.round(RELIEF_WIDTH / scale);
    const px = (x / RELIEF_WIDTH) * period;
    const py = (y / RELIEF_HEIGHT) * Math.round(RELIEF_HEIGHT / scale);
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const wrap = (i: number) => ((i % period) + period) % period;
    const a = hash(wrap(x0), y0);
    const b = hash(wrap(x0 + 1), y0);
    const c = hash(wrap(x0), y0 + 1);
    const d = hash(wrap(x0 + 1), y0 + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  return octave(24) * 0.6 + octave(12) * 0.3 + octave(6) * 0.1;
}

/**
 * Reads the map (RGBA bytes, row 0 at the top) into the relief grid, in place.
 * Dark green far from the sea becomes highland with ridge lines, bright dry colours
 * become low open plains, teal wetland becomes basin, ice an even sheet.
 */
export function fillRelief(relief: Relief, rgba: ArrayLike<number>, width: number, height: number) {
  const cells = RELIEF_WIDTH * RELIEF_HEIGHT;
  const land = new Float32Array(cells);
  const dark = new Float32Array(cells);
  const dry = new Float32Array(cells);
  const wet = new Float32Array(cells);
  const ice = new Float32Array(cells);
  for (let row = 0; row < RELIEF_HEIGHT; row += 1) {
    const top = Math.floor((1 - (row + 1) / RELIEF_HEIGHT) * height);
    const bottom = Math.max(top + 1, Math.floor((1 - row / RELIEF_HEIGHT) * height));
    for (let column = 0; column < RELIEF_WIDTH; column += 1) {
      const left = Math.floor((column / RELIEF_WIDTH) * width);
      const right = Math.max(left + 1, Math.floor(((column + 1) / RELIEF_WIDTH) * width));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let y = top; y < Math.min(height, bottom); y += 1) {
        for (let x = left; x < Math.min(width, right); x += 1) {
          const at = (y * width + x) * 4;
          r += rgba[at]; g += rgba[at + 1]; b += rgba[at + 2];
          count += 1;
        }
      }
      if (!count) continue;
      r /= count * 255; g /= count * 255; b /= count * 255;
      const index = row * RELIEF_WIDTH + column;
      const frozen = smooth(0.6, 0.78, Math.min(r, g, b)) ;
      const sea = smooth(-0.02, 0.04, b - g) * (1 - smooth(0.3, 0.5, r)) * (1 - frozen);
      const lightness = (r + g + b) / 3;
      ice[index] = frozen;
      land[index] = (1 - sea) * (1 - frozen);
      dark[index] = land[index] * (1 - smooth(0.2, 0.42, lightness));
      dry[index] = land[index] * smooth(0.4, 0.58, r);
      // Teal-green country that nearly reads as water: marsh and lake basins.
      wet[index] = land[index] * smooth(0.0, 0.05, b - g + 0.02) * (1 - dry[index]);
    }
  }
  const inland = blur(land, 3);
  const highlands = blur(dark, 2);
  const plains = blur(dry, 2);
  const basins = blur(wet, 1);
  const raw = new Float32Array(cells);
  for (let row = 0; row < RELIEF_HEIGHT; row += 1) {
    for (let column = 0; column < RELIEF_WIDTH; column += 1) {
      const index = row * RELIEF_WIDTH + column;
      if (land[index] < 0.5 && ice[index] < 0.5) continue;
      if (ice[index] >= 0.5) { raw[index] = 0.12; continue; }
      const far = smooth(0.5, 1.0, inland[index]);
      const noise = landNoise(column, row);
      // Ranges follow the ridge lines of the noise, wherever the map is dark highland.
      const ridge = 1 - Math.abs(noise * 2 - 1);
      const range = highlands[index] * far * smooth(0.82, 0.98, ridge) ** 1.1;
      // A broad swell lifts whole regions into plateau and leaves others as lowland.
      const swell = smooth(0.35, 0.7, landNoise(column + 97, row + 31)) * far * (1 - plains[index]);
      const rolling = 0.03 + swell * 0.12 + (1 - plains[index]) * far * 0.03;
      raw[index] = Math.max(0, rolling + range * 0.9 - plains[index] * 0.03 - basins[index] * 0.04) * RELIEF_MAX_KM;
    }
  }
  const smoothed = blur(raw, 1);
  for (let index = 0; index < cells; index += 1) {
    relief.data[index] = land[index] + ice[index] < 0.05 ? 0 : Math.min(RELIEF_MAX_KM, smoothed[index]);
  }
}

/** Height of the land in the direction of a unit vector (planet frame of the map). */
export function reliefKmAt(relief: Relief | null, x: number, y: number, z: number) {
  if (!relief) return 0;
  const u = Math.atan2(z, -x) / (Math.PI * 2);
  const v = 0.5 + Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI;
  const px = (u - Math.floor(u)) * RELIEF_WIDTH - 0.5;
  const py = Math.min(RELIEF_HEIGHT - 1, Math.max(0, v * RELIEF_HEIGHT - 0.5));
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const fx = px - x0;
  const fy = py - y0;
  const at = (ix: number, iy: number) => relief.data[Math.min(RELIEF_HEIGHT - 1, iy) * RELIEF_WIDTH + ((ix % RELIEF_WIDTH) + RELIEF_WIDTH) % RELIEF_WIDTH];
  const a = at(x0, y0);
  const b = at(x0 + 1, y0);
  const c = at(x0, y0 + 1);
  const d = at(x0 + 1, y0 + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
