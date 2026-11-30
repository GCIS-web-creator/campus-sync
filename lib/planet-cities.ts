// Cities and nations shown as night-side lights. These are fictional, deterministic
// simulation values derived from the planet and its civilization stage; nothing is stored.
import { PLANET_CITY_SITES, PLANET_LAND_PERCENT } from './planet-city-sites.ts';
import { getFrontierWorld, type Habitat } from './planet-frontier.ts';
import { getGroundClimate } from './planet-ground-climate.ts';

export type PlanetCity = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Radius of the lit area in degrees of arc. It never reaches beyond dry ground. */
  radius: number;
  population: number;
  capital: boolean;
  nationId: string;
  nationName: string;
  setting: string;
  habitability: number;
};

export type PlanetNation = { id: string; name: string; capitalName: string; cityCount: number; population: number };

export type PlanetCivilizationMap = {
  cities: PlanetCity[];
  nations: PlanetNation[];
  population: number;
  habitability: number;
  habitabilityNote: string;
  environment: string;
  /** null for planets without any solid ground. */
  landPercent: number | null;
  union: string | null;
};

export const CITY_COUNT_BY_STAGE = [0, 4, 9, 16, 26, 40] as const;
const NATIONS_BY_STAGE = [0, 2, 3, 5, 5, 5] as const;
const CAPITAL_POPULATION_BY_STAGE = [0, 900, 26_000, 420_000, 4_600_000, 14_000_000] as const;
const NATION_FORMS = [[''], ['の里連合'], ['王国', '公国', '都市同盟'], ['王国', '共和国', '連邦'], ['共和国', '連邦', '合衆国'], ['自治圏']];

type Habitability = { score: number; environment: string; note: string; setting: string | null };

const TEMPERATE: Habitability = { score: 86, environment: '温暖な地表', note: '穏やかな気温と液体の水があり、地表でそのまま暮らせます。沿岸と中緯度に都市が集まります。', setting: null };
const HABITATS: Record<Habitat, Habitability> = {
  timber: { score: 66, environment: '気候にかたよりのある地表', note: '場所を選べば地表で暮らせます。穏やかな地域に都市が集まります。', setting: null },
  stilt: { score: 72, environment: '島と浅い海', note: '陸地が少ないため、島の高台や水辺の高床に街を築きます。', setting: '高床の島都市' },
  adobe: { score: 52, environment: '乾燥・起伏の大きい地表', note: '水の確保が課題です。厚い壁の建物で寒暖差をしのぎます。', setting: '土造りの都市' },
  salt: { score: 40, environment: '塩の平原', note: '塩分が強く、飲み水と農地は人工的に確保します。', setting: '塩殻の都市' },
  glass: { score: 36, environment: 'ガラス質の砂漠', note: '照り返しが強いため、耐熱ガラスの居住棟で暮らします。', setting: 'ガラス居住棟都市' },
  dome: { score: 26, environment: '呼吸に適さない地表', note: '空気を保つドームの中で暮らします。', setting: 'ドーム都市' },
  heavy: { score: 24, environment: '高重力・高速自転などの厳しい力学環境', note: 'タングステンなどの重金属で補強した建物が必要です。', setting: '重金属補強都市' },
  heatpod: { score: 12, environment: '灼熱の地表', note: '地表には住めないため、浮遊する耐熱ポッドで暮らします。', setting: '耐熱浮遊都市' },
  thermopod: { score: 20, environment: '極寒の地表', note: '熱を逃がさない保温ポッドで暮らします。', setting: '保温ポッド都市' },
  skyraft: { score: 15, environment: '固い地面のない巨大惑星', note: '大気中に浮かぶ居住台で暮らします。', setting: '空中浮遊都市' },
  crystal: { score: 34, environment: '結晶の地下空洞', note: '地下で暮らします。夜側の光は地上への採光口と出入口のものです。', setting: '地下都市' },
  carbon: { score: 28, environment: '炭素質の地下空洞', note: '地下で暮らします。夜側の光は地上への採光口と出入口のものです。', setting: '地下都市' },
  glowshell: { score: 55, environment: '生物発光の地表', note: '発光する生態系と共存しながら暮らします。', setting: '発光共生都市' },
};

export function getPlanetHabitability(planetAssetId: string): Habitability {
  if (getGroundClimate(planetAssetId) === 'temperate') return TEMPERATE;
  const world = getFrontierWorld(planetAssetId);
  return world ? HABITATS[world.habitat] : TEMPERATE;
}

function seeded(seed: number) {
  let value = (seed >>> 0) || 1;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HEAD = ['ア', 'イ', 'エ', 'オ', 'カ', 'キ', 'ク', 'ケ', 'コ', 'サ', 'シ', 'セ', 'ソ', 'タ', 'テ', 'ト', 'ナ', 'ネ', 'ノ', 'ハ', 'フ', 'ヘ', 'ホ', 'マ', 'ミ', 'メ', 'モ', 'ラ', 'リ', 'ル', 'レ', 'ロ', 'ヴェ', 'ファ', 'ディ', 'ガ', 'ベ', 'ド'];
const BODY = ['ル', 'リ', 'ラ', 'レ', 'ロ', 'ン', 'ス', 'ミ', 'ナ', 'ネ', 'ヴィ', 'テ', 'ド', 'シ', 'カ', 'マ', 'ー', 'ゼ', 'ベ', 'ティ'];
const TAIL = ['ア', 'ス', 'ン', 'ナ', 'ム', 'ル', 'ド', 'ラ', 'リア', 'ノス', 'ポリス', 'ハイム', 'グラード', 'ヴィル'];

function makeName(random: () => number, used: Set<string>, tails: readonly string[]) {
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  for (;;) {
    let body = pick(BODY);
    const head = pick(HEAD);
    if (body === 'ー' && head.length > 1) body = 'ル';
    const name = head + body + (random() < 0.35 ? pick(BODY.filter((part) => part !== 'ー' && part !== 'ン')) : '') + pick(tails);
    if (!used.has(name) && !/ンン|ーー/.test(name)) {
      used.add(name);
      return name;
    }
  }
}

/** Angle between two surface points, in degrees. */
export function surfaceAngle(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180;
  const cos = Math.sin(a.lat * rad) * Math.sin(b.lat * rad) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((a.lon - b.lon) * rad);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / rad;
}

const roundPopulation = (value: number) => {
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 2);
  return Math.max(10, Math.round(value / unit) * unit);
};

export function getPlanetCivilizationMap(planetAssetId: string, planetName: string, stage: number): PlanetCivilizationMap {
  const level = Math.max(0, Math.min(5, Math.floor(Number(stage) || 0)));
  const number = Number.parseInt(planetAssetId.slice(-3), 10) || 1;
  const habitat = getPlanetHabitability(planetAssetId);
  const sites = (PLANET_CITY_SITES[planetAssetId] ?? []).slice(0, CITY_COUNT_BY_STAGE[level]);
  const land = PLANET_LAND_PERCENT[planetAssetId] ?? 0;
  const base = {
    habitability: habitat.score,
    habitabilityNote: habitat.note,
    environment: habitat.environment,
    landPercent: land > 0 ? land : null,
    union: level === 5 ? planetName + '惑星連合' : null,
  };

  // Names are drawn in a fixed order so that a city keeps its name as the planet grows.
  const names = seeded(number * 3571 + 17);
  const used = new Set<string>();
  const nationRoots = Array.from({ length: 5 }, () => makeName(names, used, ['ア', 'ン', 'リア', 'ス', 'ド']));
  const cityNames = Array.from({ length: CITY_COUNT_BY_STAGE[5] }, () => makeName(names, used, TAIL));

  const nationCount = Math.min(NATIONS_BY_STAGE[level], 3 + (number % 3), sites.length);
  const forms = NATION_FORMS[level];
  const nationName = (index: number) => nationRoots[index] + forms[(number + index) % forms.length];
  const points = sites.map(([lat, lon]) => ({ lat, lon }));

  const cities: PlanetCity[] = sites.map(([lat, lon, clear, coast, score], index) => {
    // The first sites are the capitals; every other city belongs to the nearest one.
    let nation = index;
    if (index >= nationCount) {
      nation = 0;
      for (let other = 1; other < nationCount; other += 1) {
        if (surfaceAngle(points[index], points[other]) < surfaceAngle(points[index], points[nation])) nation = other;
      }
    }
    const capital = index < nationCount;
    const random = seeded(number * 131 + index * 977 + 5);
    const livable = 0.2 + habitat.score / 100;
    const size = capital ? 1 - index * 0.09 : (0.5 / (1 + (index - nationCount) * 0.09)) * (0.6 + score / 120) * (0.75 + random() * 0.45);
    const population = roundPopulation(CAPITAL_POPULATION_BY_STAGE[level] * livable * size * (0.92 + random() * 0.16));
    return {
      id: planetAssetId + '-city-' + (index + 1),
      name: cityNames[index],
      lat,
      lon,
      radius: Math.min(Math.max(0.5, clear - 0.35), 0.5 + Math.log10(population) * (capital ? 0.46 : 0.36)),
      population,
      capital,
      nationId: 'nation-' + (nation + 1),
      nationName: nationName(nation),
      setting: habitat.setting ?? (coast ? '沿岸都市' : '内陸都市'),
      habitability: Math.max(3, Math.min(98, Math.round(habitat.score + (score - 60) * 0.25))),
    };
  });

  // A capital is always the largest city of its nation.
  for (let index = 0; index < nationCount; index += 1) {
    const capital = cities[index];
    const largest = Math.max(0, ...cities.filter((city) => !city.capital && city.nationId === capital.nationId).map((city) => city.population));
    if (capital.population <= largest) capital.population = roundPopulation(largest * 1.25);
  }

  const nations: PlanetNation[] = Array.from({ length: nationCount }, (_, index) => {
    const members = cities.filter((city) => city.nationId === 'nation-' + (index + 1));
    return {
      id: 'nation-' + (index + 1),
      name: nationName(index),
      capitalName: cities[index].name,
      cityCount: members.length,
      population: members.reduce((total, city) => total + city.population, 0),
    };
  });

  return { ...base, cities, nations, population: cities.reduce((total, city) => total + city.population, 0) };
}
