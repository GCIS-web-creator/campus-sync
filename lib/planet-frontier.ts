// Environments for the 44 planets that are not temperate.

export type Landform =
  | 'meadow' | 'twilight' | 'islands' | 'plateau' | 'rift' | 'faults' | 'rings' | 'gravity' | 'dunes' | 'flats'
  | 'moon' | 'basin' | 'basalt' | 'ice' | 'floating' | 'skydeck' | 'cavern' | 'cloudsea' | 'glow';
export type Habitat =
  | 'timber' | 'stilt' | 'adobe' | 'salt' | 'glass' | 'dome' | 'heavy' | 'heatpod' | 'thermopod' | 'skyraft' | 'crystal' | 'carbon' | 'glowshell';
export type Flora =
  | 'trees' | 'palms' | 'coral' | 'crystals' | 'fungi' | 'succulents' | 'metal' | 'frost' | 'vents' | 'floaters' | 'moss';
export type Liquid = 'water' | 'lava' | 'sulfur' | 'methane' | 'ammonia' | 'boil' | 'cloud';

export type FrontierWorld = {
  landform: Landform;
  habitat: Habitat;
  flora: Flora[];
  /** Two foliage or organism colours. */
  life: [string, string];
  /** Low ground, high ground, accent. */
  ground: [string, string, string];
  /** Zenith, horizon, cloud. */
  sky: [string, string, string];
  /** Cloud cover, 0 to 1. */
  cover: number;
  sun: { color: string; height: number; azimuth: number; power: number };
  secondSun?: string;
  stars?: number;
  liquid?: { kind: Liquid; level: number; deep: string; bright: string };
  /** Haze thickness. */
  fog: number;
  ring?: string;
  aurora?: boolean;
  /** Cloud bands of a giant planet. */
  bands?: boolean;
  /** Glowing cracks in the ground. */
  veins?: string;
  /** A large neighbouring body in the sky. */
  companion?: string;
  plumes?: string;
};

type Part = Partial<FrontierWorld> & Pick<FrontierWorld, 'ground' | 'sky'>;
const sun = (color = '#fff0d0', height = 0.55, azimuth = -0.7, power = 2.4) => ({ color, height, azimuth, power });
const world = (base: Pick<FrontierWorld, 'landform' | 'habitat' | 'flora' | 'life'>, part: Part): FrontierWorld =>
  ({ ...base, cover: 0.4, sun: sun(), fog: 0.35, ...part });
const kind = (landform: Landform, habitat: Habitat, flora: Flora[], life: [string, string]) => ({ landform, habitat, flora, life });
const liquid = (name: Liquid, level: number, deep: string, bright: string) => ({ kind: name, level, deep, bright });

// Hot worlds: heat-proof pods on islands floating above the molten or boiling surface.
const hot = (life: [string, string], flora: Flora[], part: Part) => world(kind('floating', 'heatpod', flora, life), { fog: 0.4, ...part });
// Cold worlds: insulated, thermos-like pods.
const cold = (flora: Flora[], life: [string, string], part: Part) => world(kind('ice', 'thermopod', flora, life), part);
// Giant planets: no ground at all, so everything floats.
const giant = (life: [string, string], part: Part) => world(kind('skydeck', 'skyraft', ['floaters'], life), { bands: true, cover: 0.55, fog: 0.3, ...part });

export const FRONTIER_WORLDS: Record<string, FrontierWorld> = {
  'planet-003': world(kind('dunes', 'adobe', ['succulents'], ['#6f8a3a', '#d98a4a']), { ground: ['#b8672f', '#e0a45c', '#7a3f24'], sky: ['#7a8fb8', '#f0bd86', '#fbe3c4'], cover: 0.15, sun: sun('#ffe0b0', 0.4), fog: 0.35 }),
  'planet-004': cold(['frost'], ['#bfeaff', '#6fb8e8'], { ground: ['#9fc4de', '#f2f8ff', '#2b5d88'], sky: ['#1c3358', '#b8d8f0', '#e8f4ff'], veins: '#2f9fd8', sun: sun('#ffd8c8', 0.22, -0.5, 1.8) }),
  'planet-005': hot(['#ff8a30', '#40201a'], ['vents', 'crystals'], { ground: ['#2a1a16', '#4a2c22', '#ff6a20'], sky: ['#1a0a0c', '#a83a18', '#3a2020'], cover: 0.7, liquid: liquid('lava', -34, '#200804', '#ff6a10'), veins: '#ff5a14', sun: sun('#ff9a60', 0.4, -0.8, 1.4), plumes: '#4a3838' }),
  'planet-007': giant(['#ffd59a', '#c86a40'], { ground: ['#b08a64', '#e8d0a8', '#8a5a3a'], sky: ['#5a4a6a', '#f2c98c', '#fbe6c0'], ring: '#f0dcb4', liquid: liquid('cloud', -48, '#a8703f', '#f6dcae') }),
  'planet-008': giant(['#9ff0ff', '#4a90c8'], { ground: ['#4a7a9a', '#a8d8e8', '#2d57a4'], sky: ['#0d2c5c', '#7fd0e0', '#d8f8ff'], ring: '#7a8898', liquid: liquid('cloud', -48, '#2f6f9f', '#bdeef4'), sun: sun('#e8f6ff', 0.25) }),
  'planet-009': world(kind('cavern', 'crystal', ['crystals', 'fungi'], ['#b48cff', '#6ff0ff']), { ground: ['#2a1c4a', '#5a3c8a', '#8fe8ff'], sky: ['#07040f', '#1c1038', '#2a1850'], veins: '#7fe8ff', fog: 0.4, sun: sun('#c8b0ff', 0.9, 0, 0.7) }),
  'planet-010': world(kind('moon', 'dome', ['crystals'], ['#cfd8e8', '#8a94a8']), { ground: ['#4c4846', '#a29a8c', '#cfc8b6'], sky: ['#000002', '#05060a', '#101018'], cover: 0, stars: 1, fog: 0, companion: '#5a8ad0', sun: sun('#ffffff', 0.35, -1.1, 3.2) }),
  'planet-011': world(kind('twilight', 'timber', ['trees', 'moss'], ['#4f8a3a', '#2f6a4a']), { ground: ['#5a7a38', '#b4673a', '#d2e4f2'], sky: ['#1c2450', '#ff9a58', '#ffd0a8'], sun: sun('#ffa860', 0.07, -0.85, 2.2), liquid: liquid('water', -1.4, '#0c3a48', '#5ab8c0'), stars: 0.35 }),
  'planet-012': world(kind('cavern', 'carbon', ['crystals', 'metal'], ['#e8fbff', '#8ac8e0']), { ground: ['#121418', '#33383f', '#bfefff'], sky: ['#020304', '#0d1116', '#1a2028'], veins: '#bff4ff', fog: 0.35, sun: sun('#dff4ff', 0.9, 0, 0.8) }),
  'planet-013': cold(['frost', 'fungi'], ['#ffb060', '#8a4a20'], { ground: ['#5a3a1c', '#b47a38', '#14100d'], sky: ['#6a3c14', '#e8a04c', '#c87a30'], cover: 0.75, fog: 0.75, liquid: liquid('methane', -1.2, '#070504', '#6a4218'), sun: sun('#ffc070', 0.35, -0.6, 1.5) }),
  'planet-014': cold(['frost'], ['#e8f8d8', '#8ac8b8'], { ground: ['#a8c0b0', '#eef4e8', '#31525e'], sky: ['#22384a', '#c8dcd0', '#f1ecc8'], liquid: liquid('ammonia', -1.2, '#0c2028', '#6a9aa0'), plumes: '#e8f4f0', sun: sun('#ffd8b0', 0.2, -0.6, 1.7) }),
  'planet-015': world(kind('flats', 'heavy', ['metal'], ['#d8e0ea', '#a8643a']), { ground: ['#5a6068', '#aab2bc', '#7a4a38'], sky: ['#04050a', '#3a4050', '#6a7080'], cover: 0.05, stars: 0.8, veins: '#5a9aff', sun: sun('#fff4e0', 0.3, -0.8, 2.1) }),
  'planet-016': world(kind('gravity', 'heavy', ['moss', 'metal'], ['#6a7a3a', '#a8905a']), { ground: ['#4a4038', '#8a7662', '#3d6674'], sky: ['#4a4450', '#d0a878', '#e8d0b0'], cover: 0.65, fog: 0.7, sun: sun('#ffd8a8', 0.3) }),
  'planet-017': giant(['#ffd0f0', '#b8a0f0'], { ground: ['#c8a8d8', '#f6e0f0', '#9a88c8'], sky: ['#58489c', '#e8b4d4', '#fff0f8'], cover: 0.8, fog: 0.32, liquid: liquid('cloud', -40, '#c8a0d8', '#fff0f8') }),
  'planet-018': hot(['#ff4a6a', '#4a80ff'], ['crystals'], { ground: ['#3a1428', '#7a2040', '#1f5fc0'], sky: ['#180a38', '#d05a9a', '#ffd8ee'], liquid: liquid('lava', -36, '#2a0418', '#ff3a6a'), veins: '#6a9aff' }),
  'planet-019': hot(['#ffd060', '#ff6a20'], ['vents'], { ground: ['#1c0e0a', '#38180e', '#ffb040'], sky: ['#240804', '#e8601c', '#5a2410'], cover: 0.5, liquid: liquid('lava', -28, '#5a1002', '#ffa820'), veins: '#ff8a20', sun: sun('#ffb070', 0.3, -0.5, 1.6), plumes: '#6a3a28' }),
  'planet-020': hot(['#f0e040', '#4a90ff'], ['vents', 'fungi'], { ground: ['#a8902a', '#e2cf45', '#8a2a12'], sky: ['#4a4a18', '#e8d860', '#f4ecb0'], cover: 0.55, fog: 0.5, liquid: liquid('sulfur', -30, '#7a3a06', '#ffd020'), plumes: '#f4f0c8' }),
  'planet-021': hot(['#7ae0c8', '#d8c24a'], ['vents', 'moss'], { ground: ['#5a6a58', '#b8b078', '#d8c24a'], sky: ['#7a98a8', '#eef4f4', '#ffffff'], cover: 0.9, fog: 0.75, liquid: liquid('boil', -26, '#0a5a60', '#a8f0e8'), plumes: '#ffffff' }),
  'planet-022': giant(['#ffffff', '#8aa0c8'], { ground: ['#a8b0c0', '#f0f0ec', '#7a879b'], sky: ['#34486a', '#dce6f0', '#ffffff'], liquid: liquid('cloud', -48, '#8a98b0', '#f8f8f4') }),
  'planet-023': world(kind('plateau', 'adobe', ['trees', 'succulents'], ['#7a9a3a', '#a8b04a']), { ground: ['#8a5a34', '#cf9a5e', '#f0d8b0'], sky: ['#2f6ab0', '#e8d8c0', '#fff4e0'], cover: 0.5, liquid: liquid('water', -52, '#123c4c', '#4ab0c0') }),
  'planet-024': world(kind('flats', 'salt', ['crystals', 'succulents'], ['#ffd8e0', '#4ab8a8']), { ground: ['#b4a898', '#e4dccc', '#c8687e'], sky: ['#2a5898', '#dcc8bc', '#fff4ec'], fog: 0.18, cover: 0.25, liquid: liquid('water', -0.62, '#1f7a78', '#a8f0dc'), sun: sun('#fff6e0', 0.5, -0.6, 2.2) }),
  'planet-025': cold(['frost'], ['#d0f4ff', '#a0785a'], { ground: ['#b0d4e4', '#f0fafd', '#7a5638'], sky: ['#06102a', '#6a9ac8', '#c0e0f0'], cover: 0.15, stars: 0.7, companion: '#c89a78', plumes: '#e8f8ff', veins: '#3a8ab8', sun: sun('#ffd0c0', 0.25, -0.7, 1.7) }),
  'planet-026': world(kind('floating', 'timber', ['trees', 'crystals'], ['#2f9a78', '#7a6ad8']), { ground: ['#1c2c3a', '#2f6a5a', '#4be0a0'], sky: ['#02061c', '#16405a', '#2a5a70'], cover: 0.1, stars: 1, aurora: true, fog: 0.15, sun: sun('#a8d8ff', 0.5, -0.7, 1.4), liquid: liquid('cloud', -70, '#0c1c34', '#3a6a80') }),
  'planet-027': world(kind('meadow', 'timber', ['trees', 'moss'], ['#d8702a', '#e8b83a']), { ground: ['#7a6a34', '#b5532e', '#b9c8b0'], sky: ['#4a5aa8', '#f0c8d0', '#fff0f4'], liquid: liquid('water', -1.3, '#1c3a50', '#78b0d0'), sun: sun('#ffe0c0', 0.18, -0.8, 2.4) }),
  'planet-028': world(kind('islands', 'stilt', ['palms', 'trees'], ['#3f8a3a', '#8ab040']), { ground: ['#e0c890', '#5a7a34', '#c76a3a'], sky: ['#1f6ab8', '#b8e4ec', '#ffffff'], cover: 0.55, liquid: liquid('water', 0, '#06484c', '#3ac8b0'), plumes: '#c8c0b8' }),
  'planet-029': giant(['#7affe8', '#1f8878'], { ground: ['#1f5a58', '#5ac0b0', '#0e4048'], sky: ['#062a34', '#58c0b0', '#d0fff4'], liquid: liquid('cloud', -48, '#0e5058', '#8ae0d0'), sun: sun('#e0fff4', 0.3) }),
  'planet-030': world(kind('cloudsea', 'dome', ['moss', 'fungi'], ['#7a9a80', '#c8d0b0']), { ground: ['#4a4438', '#8a806a', '#527a70'], sky: ['#6a7088', '#d8dccc', '#f4f4ec'], cover: 0.95, fog: 0.9, liquid: liquid('cloud', -9, '#9aa0a0', '#eef0e8'), sun: sun('#f0ecd8', 0.4, -0.6, 1.4) }),
  'planet-031': world(kind('dunes', 'glass', ['crystals'], ['#c0fff4', '#5ac8c8']), { ground: ['#145a68', '#68b4b0', '#0a3c50'], sky: ['#123a6c', '#84b8cc', '#e0f8ff'], cover: 0.3, fog: 0.16, sun: sun('#ffe8c8', 0.24, -0.5, 1.8) }),
  'planet-032': cold(['moss', 'crystals'], ['#8a6a50', '#586277'], { landform: 'basalt', ground: ['#14181e', '#313843', '#7a5a48'], sky: ['#1a2234', '#a88070', '#c8b0a8'], cover: 0.45, sun: sun('#ffb090', 0.16, -0.7, 2) }),
  'planet-033': world(kind('islands', 'stilt', ['coral', 'palms'], ['#f08a82', '#ffc060']), { ground: ['#c0a468', '#4a8038', '#d8605a'], sky: ['#0c5ca8', '#78c4dc', '#ffffff'], cover: 0.45, fog: 0.14, sun: sun('#fff0d0', 0.5, -0.7, 1.9), liquid: liquid('water', 0.35, '#046078', '#28c0b0') }),
  'planet-034': world(kind('gravity', 'dome', ['moss', 'crystals'], ['#a88a5a', '#d6a85a']), { ground: ['#4e4540', '#98846f', '#d6a85a'], sky: ['#050a1c', '#6a7aa0', '#b2c7e8'], cover: 0.12, stars: 0.8, ring: '#e8cfa4', fog: 0.2, sun: sun('#fff0d8', 0.35, -0.9, 2.8) }),
  'planet-035': giant(['#8ab8ff', '#cfe0ff'], { ground: ['#1c3a8a', '#4a7ad8', '#102a78'], sky: ['#040f40', '#4a80e0', '#cfe0ff'], liquid: liquid('cloud', -48, '#102a78', '#6a9af0') }),
  'planet-036': giant(['#e8d0ff', '#fffbe8'], { ground: ['#6a52a0', '#b49ad8', '#fffbe8'], sky: ['#1c1048', '#c0a8e8', '#fffbe8'], ring: '#d8c8ff', stars: 0.4, liquid: liquid('cloud', -48, '#5a4498', '#d8c4f4') }),
  'planet-037': world(kind('rift', 'adobe', ['trees', 'moss'], ['#5a8a34', '#8aa840']), { ground: ['#6a4a30', '#b98a52', '#e0b87a'], sky: ['#1a5ab0', '#b8d8f0', '#ffffff'], cover: 0.35, fog: 0.3, liquid: liquid('water', -2.2, '#0c3a4c', '#3a9ab8'), sun: sun('#fff0d0', 0.85, -0.5, 2.8) }),
  'planet-038': world(kind('glow', 'glowshell', ['trees', 'fungi', 'coral'], ['#2affd0', '#ff4ad8']), { ground: ['#0c141c', '#1c2c38', '#2affd0'], sky: ['#02040c', '#0c2438', '#16384a'], cover: 0.2, stars: 0.8, veins: '#2affd0', fog: 0.25, sun: sun('#6aa8d0', 0.5, -0.7, 0.5), liquid: liquid('water', -1.4, '#021820', '#18e0c0') }),
  'planet-039': cold(['frost'], ['#ffffff', '#b8b8d0'], { ground: ['#8a8c9a', '#eee8e8', '#4a4e5c'], sky: ['#1c1830', '#c8b0c0', '#f4e8ec'], plumes: '#f4f4ff', sun: sun('#ffc8b8', 0.14, -0.7, 1.9), stars: 0.3 }),
  'planet-040': world(kind('faults', 'adobe', ['trees', 'succulents'], ['#6a8a30', '#b8902a']), { ground: ['#7a5228', '#c88a3a', '#566a2c'], sky: ['#34669c', '#e8d4b0', '#fff0d8'], cover: 0.45, veins: '#ff7a20', liquid: liquid('water', -26, '#102830', '#3a8090') }),
  'planet-042': world(kind('meadow', 'timber', ['trees', 'fungi'], ['#4a1250', '#8a1830']), { ground: ['#2a0c24', '#58184a', '#ff3a2a'], sky: ['#16040c', '#c8402c', '#ff9a78'], sun: sun('#ff6a48', 0.16, -0.55, 2.6), stars: 0.35, liquid: liquid('water', -1.3, '#1c0418', '#8a2858') }),
  'planet-043': cold(['frost', 'crystals'], ['#ffc04a', '#6a8ab8'], { ground: ['#0c1424', '#2a3c5c', '#ff6a1a'], sky: ['#000104', '#050c1c', '#101828'], cover: 0, stars: 1, veins: '#ff6a1a', fog: 0.15, sun: sun('#8aa0d8', 0.7, -0.3, 0.45) }),
  'planet-044': world(kind('meadow', 'timber', ['trees', 'moss'], ['#4a9050', '#8ab050']), { ground: ['#6a8a48', '#d8a84a', '#6a80b0'], sky: ['#34408a', '#e8c0c8', '#fff0e8'], sun: sun('#ffc060', 0.26, -0.55, 2.1), secondSun: '#8ab0ff', liquid: liquid('water', -1.3, '#14304c', '#6aa8d8') }),
  'planet-045': world(kind('gravity', 'heavy', ['metal', 'moss'], ['#a89a60', '#d8c890']), { ground: ['#5a3e20', '#c8b070', '#fff6e6'], sky: ['#3a6aa0', '#e8dcc0', '#fff6e6'], cover: 0.7, bands: true, fog: 0.45, sun: sun('#fff0d0', 0.3) }),
  'planet-046': world(kind('rings', 'crystal', ['crystals', 'fungi'], ['#ffb0d0', '#f6e8c0']), { ground: ['#2c2c70', '#b02a5a', '#f6e8c0'], sky: ['#140c40', '#b890e0', '#f6e8c0'], cover: 0.25, stars: 0.5, veins: '#ffd890' }),
  'planet-047': cold(['frost', 'crystals'], ['#d8f4ff', '#2a80d0'], { ground: ['#6ab0e8', '#eef8ff', '#2a80d0'], sky: ['#020a24', '#8ac0f0', '#ffffff'], cover: 0.1, stars: 0.75, plumes: '#c8ecff', sun: sun('#e8f4ff', 0.3, -0.5, 2) }),
  'planet-048': world(kind('basin', 'dome', ['moss', 'crystals'], ['#a8885e', '#f4e4c4']), { ground: ['#46261a', '#a8885e', '#f4e4c4'], sky: ['#0c0a18', '#d88a60', '#f0c8a0'], cover: 0.2, stars: 0.6, fog: 0.2, sun: sun('#ffd0a0', 0.4, -0.9, 2.8) }),
};

export function getFrontierWorld(planetAssetId: string): FrontierWorld | null {
  return FRONTIER_WORLDS[planetAssetId] ?? null;
}
