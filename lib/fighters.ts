// Every fighter in the hangar. Lengths are metres; agility compares turning with the spaceships.
export const FIGHTERS = [
  { id: 'zephyros', name: 'ゼフィロス（制空戦闘機）', length: 19, agility: 3.6, afterburner: true },
  { id: 'kazekiri', name: '風切（多用途戦闘機）', length: 19, agility: 3.2, afterburner: true },
  { id: 'boreas', name: 'ボレアス（重戦闘機）', length: 19, agility: 3.8, afterburner: true },
  { id: 'aardvark', name: 'F-111 アードバーク', length: 22.4, agility: 2.2, afterburner: true },
  { id: 'falcon', name: 'F-16 ファイティング・ファルコン', length: 15, agility: 3.7, afterburner: true },
  { id: 'thunderbolt', name: 'A-10 サンダーボルトII', length: 16.3, agility: 2.4, afterburner: false },
  { id: 'nighthawk', name: 'F-117 ナイトホーク', length: 20, agility: 2, afterburner: false },
  { id: 'tomcat', name: 'F-14 トムキャット', length: 19.1, agility: 3, afterburner: true },
] as const;
export type FighterId = (typeof FIGHTERS)[number]['id'];
export const findFighter = (id: string) => FIGHTERS.find((fighter) => fighter.id === id) ?? null;
