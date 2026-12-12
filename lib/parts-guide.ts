// Plain-language guide to every weapon and piece of equipment, for someone who has never played.
// The text explains the idea; the numbers shown next to it are read live from the current settings.
import { WEAPON_KINDS, type Params, type WeaponId } from './fighter-params.ts';

/** How a weapon travels, used to draw the little sketch of its path. */
export type PathKind = 'straight' | 'loft' | 'dive' | 'skim' | 'fall' | 'guidedfall' | 'volley' | 'cluster' | 'rapid';

export type Guide = {
  /** One line: what it is for. */
  role: string;
  /** Who or what it can hit. */
  targets: string;
  /** In everyday words: what happens after it leaves the aircraft. */
  flight: string;
  pathKind: PathKind;
  good: string[];
  bad: string[];
  /** Steps for a first-time player. */
  howTo: string[];
};

export const WEAPON_GUIDE: Record<WeaponId, Guide> = {
  gun: {
    role: '弾が切れにくい、近距離の機関砲',
    targets: '空の相手にも地上の相手にも使えます（遠くには届きません）',
    flight: 'ほぼまっすぐ飛びます。誘導はないので、機首を相手に向けた方向にそのまま撃ちます。',
    pathKind: 'rapid',
    good: ['ロックオンが要らない', 'ミサイルが尽きても撃てる', '敵のフレアに影響されない'],
    bad: ['近くでしか当たらない', '狙いは自分で合わせる', '1発の威力は小さい'],
    howTo: ['相手に近づく', '機首を相手に向ける', 'M を押し続けて撃つ'],
  },
  aam: {
    role: '空の敵を追いかける、いちばん基本のミサイル',
    targets: '空にいる敵（飛行機・ヘリ・風船など）',
    flight: '熱を目印に、敵を追いかけながら曲がります。燃料が切れると速度が落ち、最後は失速します。',
    pathKind: 'straight',
    good: ['ロックまでが速く扱いやすい', '初心者はまずこれ', '近〜中距離でよく当たる'],
    bad: ['敵がフレアを撒くとそれて外れることがある', '遠すぎるとロックできない'],
    howTo: ['敵に機首を向ける', '「ロック中」→「LOCK ON」になるのを待つ', 'J を押して発射'],
  },
  viper: {
    role: '近くの敵を逃さない、小回り重視のミサイル',
    targets: '空にいる敵（とくに近くで旋回して逃げる相手）',
    flight: '発射直後から鋭く向きを変えます。視野がとても広く、機首から大きく外れた敵も追えます。短時間で燃え尽きます。',
    pathKind: 'straight',
    good: ['ロックが一瞬', '真横や後ろ寄りの敵にも撃てる', '急旋回する敵にも食いつく'],
    bad: ['射程が短い', '飛んでいる時間が短い', '威力はやや控えめ'],
    howTo: ['敵がすぐ近くまで来たら選ぶ', '機首を向けきらなくても LOCK ON になる', 'J で発射。外れても追いかけ直します'],
  },
  swarm: {
    role: '1回で4発、まとめて撃つミサイル',
    targets: '空にいる敵（避けるのが上手い相手に）',
    flight: '4発が少し広がって飛び、左右に蛇行しながら同じ敵を追います。1発ずつは小さな威力です。',
    pathKind: 'volley',
    good: ['1発外れても他が当たる', '蛇行するので回避されにくい', 'フレアを撒かれても数で押せる'],
    bad: ['1発ごとの威力は小さい', '弾数の減りが速い', '射程は中くらい'],
    howTo: ['敵を LOCK ON にする', 'J を1回押すと4発出る', '全部当たれば大きなダメージ'],
  },
  lraam: {
    role: '遠くの敵を撃つ、長距離のレーダー誘導ミサイル',
    targets: '空にいる敵',
    flight: '最初は自機のレーダーに導かれて飛び、近づくと自分の目で追います（撃ちっ放し）。長く飛べます。',
    pathKind: 'straight',
    good: ['射程が長い', 'レーダー誘導なのでフレアに騙されにくい', '威力が高い'],
    bad: ['ロックに時間がかかる', '近すぎる敵には向かない', '弾数が少ない'],
    howTo: ['遠くの敵を機首の方向に入れる', 'LOCK ON を待つ', 'J で発射したら、機体は自由に動かしてよい'],
  },
  hawk: {
    role: '山なりに高く飛んで、遠くの敵に届く長距離ミサイル',
    targets: '空にいる敵（遠い・高い位置の敵）',
    flight: 'いったん高く打ち上がり、空気の薄い高い所を速く飛んで、最後に敵へ急降下します。',
    pathKind: 'loft',
    good: ['射程が長い', '高い所を飛ぶので速度が落ちにくい', '最後の追尾が強い'],
    bad: ['至近距離では山なりの意味がない', 'ロックに時間がかかる', '弾数が少ない'],
    howTo: ['遠い敵を捕捉する', 'LOCK ON で J を押す', 'ミサイルが上がって降りてくるのを待つ（ミサイル視点がおすすめ）'],
  },
  phoenix: {
    role: '最大で4つの敵を同時に狙える超長距離ミサイル',
    targets: '空にいる敵（複数の敵を一度に）',
    flight: '1回押すと、ロックできる敵（最大4機）へ1発ずつ同時に飛びます。レーダーで導かれて長く飛び、近づくと自分で追います。',
    pathKind: 'straight',
    good: ['射程が最長クラス', '威力が高い', '1回の発射で複数の敵を同時に狙える'],
    bad: ['特定の機体（トムキャット）しか積めない', '近すぎる敵には向かない'],
    howTo: ['複数の敵を、機首の前方・射程内に入れる', 'J を1回押す', '最大4発が、それぞれ別の敵へ飛んでいく'],
  },
  agm: {
    role: '地上・海上の目標を撃つ、基本の対地ミサイル',
    targets: '地上・海上の目標（戦車・車列・施設・艦船）',
    flight: '目標へまっすぐ向かい、直前で少し修正して当たります。',
    pathKind: 'straight',
    good: ['威力が高い', '扱いやすい', '動く目標にも当たる'],
    bad: ['空の敵には使えない', '防空ミサイルに近づきすぎると危ない'],
    howTo: ['機首を地上の目標に向ける', 'LOCK ON を待つ', 'J で発射'],
  },
  diver: {
    role: '目標の真上から落ちてくる対地ミサイル',
    targets: '地上の目標（とくに屋根が弱い戦車・施設）',
    flight: 'いったん高く上がって、目標の真上から急降下します。',
    pathKind: 'dive',
    good: ['威力が大きい', '壁や障害物の影の目標にも届く', '当たる角度が深い'],
    bad: ['飛ぶ時間が長い', '動き回る目標にはずれやすい'],
    howTo: ['地上の目標をロック', 'J で発射', '上がって降りてくるのを待つ'],
  },
  skimmer: {
    role: '地面すれすれを這って飛ぶ、遠距離の対地ミサイル',
    targets: '地上・海上の目標（遠い所にいる敵）',
    flight: '低く飛んで地形の影を使い、最後に目標へ向かいます。長い距離を飛べます。',
    pathKind: 'skim',
    good: ['射程が長い', '威力が最大クラス', '地形の影に隠れて近づける'],
    bad: ['弾数が少ない', '低く飛ぶので、機体の高さによっては届きにくい', '積める機体が限られる'],
    howTo: ['遠くの目標をロック', 'J で発射', '発射したら自機は安全な方へ離れる'],
  },
  bloom: {
    role: '空中で子弾に分かれて広い範囲を撃つミサイル',
    targets: '地上の目標（車列や、かたまった施設）',
    flight: '目標の近くで10個の子弾に分かれ、まとめて降り注ぎます。',
    pathKind: 'cluster',
    good: ['広い範囲に当たる', '密集した目標に強い', '狙いが少しずれても当たる'],
    bad: ['1つの硬い目標には向かない', '1発あたりの威力は小さい'],
    howTo: ['かたまった目標の中心をロック', 'J で発射', '子弾が降るので、広がる様子を見る'],
  },
  rocket: {
    role: '地上の車列や施設をまとめて薙ぎ払う、誘導なしの連射兵器',
    targets: '地上・海上の目標（車列・戦車・艇・レーダーや燃料タンクなど）。低く遅い空の目標にも当たります',
    flight: '誘導はありません。機首の向きに2発ずつ少し広がって飛び、少しずつ落ちていきます。',
    pathKind: 'rapid',
    good: ['ロックが要らず、フレアやECMの影響も受けない', '2発ずつ連射でき、ミサイルより弾数が多い', '車列や施設には、ミサイルを使わずに近づいて壊せる'],
    bad: ['自分で狙いを合わせる（緑の○に標的を重ねる）', '遠くでは当たらない', '硬い目標や空母には向かない'],
    howTo: ['地上の目標に向かって高度を下げる', '緑の○が目標に重なったら J を押し続ける', '発射しながら少し機首を動かすと、列をなぞるように当てられます'],
  },
  bomb: {
    role: '真下へ落とす、誘導なしの大型爆弾',
    targets: '地上・海上の目標（大きな施設・艦船・かたまった車両）',
    flight: '切り離されたあと、自機の速度を引き継いで前へ進みながら、重力で落ちていきます。誘導はありません。',
    pathKind: 'fall',
    good: ['威力と爆発の範囲が大きい', 'ロックが要らない', '弾が安定して落ちる'],
    bad: ['自分で狙いを合わせる', '動く目標には当てにくい', '低すぎると自分も危ない'],
    howTo: [
      '緑の「○」が、今落としたときの着弾点です',
      '目標の手前から水平に飛び、○を目標に重ねる',
      '重なった瞬間に J を押す。爆弾は真下ではなく前に飛ぶので、目標の真上に来る前に落とします',
    ],
  },
  lgb: {
    role: '目標を捉えて自分で曲がる、誘導爆弾',
    targets: '地上・海上の目標（固い施設など、確実に当てたいもの）',
    flight: '落ちながら、ロックした目標の方向へ向きを少しずつ修正します。',
    pathKind: 'guidedfall',
    good: ['狙いが少しずれても当たる', '威力が大きい', '遠くから落とせる'],
    bad: ['ロックが必要（ロックに時間がかかる）', '曲がれる量は小さい', '弾数が少ない'],
    howTo: ['地上の目標を LOCK ON にする', '目標に近づきすぎない位置で J', '爆弾が目標へ寄っていくのを見届ける'],
  },
  enemy: {
    role: '敵が撃ってくるミサイル（調整専用）',
    targets: '自機',
    flight: '敵機・対空砲から自機を追ってきます。フレアや回避で振り切れます。',
    pathKind: 'straight',
    good: ['フレアで避けられる', '強さを調整して練習できる'],
    bad: ['自分では撃てません'],
    howTo: ['この画面では「敵」タブで強さを変えられます', '自機は C でフレアを撒いて避ける'],
  },
};

export type GearGuide = { name: string; role: string; detail: string; how: string };

export const GEAR_GUIDE: GearGuide[] = [
  { name: 'フレア（C）', role: '熱で追ってくるミサイルを欺く囮（成功は確実ではありません）', detail: 'ミサイルが2km以内に来たときに撒くと、フレアの方へ曲がることがあります。ミサイルに対して真横を向いているほどよく効き、真後ろへ逃げながらや正面では効きにくくなります。近すぎても間に合いません。', how: 'ミサイルが近づいたら、機首をミサイルと直角に向けるよう旋回しながら C を押す' },
  { name: 'ECM', role: '敵のミサイルを惑わす電波妨害装置', detail: '積んでいると、フレアで敵ミサイルをそらせる確率が上がります（旋回して撒く必要は変わりません）。', how: '積むだけで自動的に効きます' },
  { name: '増槽', role: '燃料を増やす外付けタンク', detail: '長く飛べるようになります。', how: '積むだけで効きます' },
  { name: '照準ポッド', role: '地上目標を探しやすくする装置', detail: '対地ミサイルや誘導爆弾が、より遠くから・より広い角度から・速くロックできます。', how: '地上目標をロックするとき自動で効きます' },
  { name: '機関砲ポッド', role: '機関砲の弾を増やす', detail: '機関砲の弾数が増えます。', how: '積むだけで効きます' },
];

export const FIRST_STEPS = [
  '右上のメニューで「標的」を選び、状況（例：空の標的）を決めます',
  '上の「使う武器」で武器を選びます（まずは「短距離ミサイル」がおすすめ）',
  '矢印（スマホは左下のスティック）で機首を標的に向けると LOCK ON',
  'J（スマホは「発射」）で撃つ。結果は上に表示されます',
  '「計測」で、距離ごとの命中率を自動で調べられます',
];

/** A 1–5 rating of `value` against the largest value among all weapons. */
export const rate = (value: number, max: number) => Math.max(1, Math.min(5, Math.round((value / Math.max(max, 1e-9)) * 5)));

export type Stat = { label: string; text: string; stars: number | null };

const guidedAndFalling = () => (Object.keys(WEAPON_KINDS) as WeaponId[]).filter((id) => id !== 'enemy' && id !== 'gun');

/** The numbers of one weapon, shown as plain words and a 1–5 rating. */
export function weaponStats(params: Params, id: WeaponId): Stat[] {
  const w = params.weapons[id];
  const all = guidedAndFalling().map((key) => params.weapons[key]);
  const guided = WEAPON_KINDS[id].seeks !== null;
  const falls = WEAPON_KINDS[id].falls;
  const stats: Stat[] = [];
  if (guided) stats.push({ label: '見つけられる距離', text: `${w.lockRange} km`, stars: rate(w.lockRange, Math.max(...all.map((x) => x.lockRange))) });
  if (!falls) stats.push({ label: '最高の速さ', text: `${Math.round(w.maxSpeed * 3600).toLocaleString('ja-JP')} km/h`, stars: rate(w.maxSpeed, Math.max(...all.map((x) => x.maxSpeed))) });
  stats.push({ label: '威力', text: `${w.damage}${w.salvo > 1 ? `（×${w.salvo}発）` : ''}`, stars: rate(w.damage * Math.max(1, w.salvo), Math.max(...all.map((x) => x.damage * Math.max(1, x.salvo)))) });
  stats.push({ label: '爆発の広さ', text: `${Math.round(w.blast * 1000)} m`, stars: rate(w.blast, Math.max(...all.map((x) => x.blast))) });
  if (guided && !falls) stats.push({ label: '曲がる力', text: `${w.turnDeg}°/秒`, stars: rate(w.turnDeg, Math.max(...all.map((x) => x.turnDeg))) });
  if (!falls) stats.push({ label: '飛べる時間', text: `${w.life} 秒`, stars: rate(w.life, Math.max(...all.map((x) => x.life))) });
  stats.push({ label: '次を撃てるまで', text: `${w.interval} 秒`, stars: null });
  if (w.cluster > 0) stats.push({ label: '子弾の数', text: `${w.cluster} 個`, stars: null });
  if (guided && WEAPON_KINDS[id].radar) stats.push({ label: '誘導', text: 'レーダー（フレアに強い）', stars: null });
  else if (guided && w.flareResist > 0) stats.push({ label: 'フレアに騙されにくさ', text: `${Math.round(w.flareResist * 100)}%`, stars: null });
  return stats;
}
