'use strict';
// ゲームの数値・品目・設備の定義。バランス調整はこのファイルだけで済む。

const MAP = 80;              // マップ一辺のタイル数
const TICK = 1 / 60;         // シミュレーション1ステップの秒数
const GAP = 1 / 3;           // ベルト上の品物の最小間隔(タイル)
const BELT_SPEED = 2;        // ベルト速度(タイル/秒)
const PORTAL_RANGE = 6;      // 転送陣の入口から出口までの最大距離
const HUB_POWER = 100;       // 交易所が標準で供給する魔力
const WASTE_CAP = 4;         // 残りかすがこれを超えてたまるなら、次を作らずに止まる
const FERT_TIME = 15;        // 肥料1個でゴーレムの採取が2倍になる秒数(薬草と火吹き茸だけ)
const CRYSTAL_TIME = 5;      // 魔石1個で魔力炉がフル稼働できる秒数
const COST_UP = 0.1;         // 2マス以上の設備は、同じ種類が1台増えるごとに基本価格の1割ずつ高くなる
const SPRAY_RANGE = 5;       // 噴霧塔の外周から霧が届くタイル数
const SPRAY_TIME = 20;       // ポーション1本で霧が続く秒数
const HOLD = 60;             // 量産の依頼で、指定の量を保つ秒数

// 向き: 0=右 1=下 2=左 3=上
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

const ITEMS = {
  herb:     { name: '薬草',         price: 1 },
  redcap:   { name: '火吹き茸',     price: 1 },
  crystal:  { name: '魔石',         price: 1 },
  sand:     { name: '白砂',         price: 1 },
  greenEx:  { name: '緑のエキス',   price: 3 },
  redEx:    { name: '赤のエキス',   price: 3 },
  bottle:   { name: '小瓶',         price: 3 },
  quint:    { name: '精髄',         price: 10 },
  stardust: { name: '星屑',         price: 2 },
  dregs:    { name: '残りかす',     price: -2 },   // 交易所に送ると引き取り料がかかる
  fertilizer: { name: '肥料',       price: 6 },
  heal:     { name: '回復薬',       price: 13 },
  fire:     { name: '火炎薬',       price: 13 },
  haste:    { name: '疾風薬',       price: 28 },
  bounty:   { name: '豊穣薬',       price: 45 },
  elixir:   { name: 'エリクサー',   price: 160 },
};

// at: 使えるようになる依頼の達成数  waste: 1回作るたびに出る残りかすの数
const RECIPES = {
  greenEx:  { by: 'still',    in: { herb: 1 },                  out: 1, time: 1, at: 1 },
  bottle:   { by: 'still',    in: { sand: 1 },                  out: 1, time: 1, at: 1 },
  redEx:    { by: 'still',    in: { redcap: 1 },                out: 1, time: 1, at: 3 },
  quint:    { by: 'still',    in: { greenEx: 2, crystal: 1 },   out: 1, time: 2, at: 5, waste: 1 },
  fertilizer: { by: 'still',  in: { dregs: 2 },                 out: 1, time: 2, at: 5 },
  heal:     { by: 'cauldron', in: { greenEx: 2, bottle: 1 },    out: 1, time: 2, at: 2 },
  fire:     { by: 'cauldron', in: { redEx: 2, bottle: 1 },      out: 1, time: 2, at: 4 },
  stardust: { by: 'cauldron', in: { crystal: 1 },               out: 2, time: 1, at: 6 },
  haste:    { by: 'cauldron', in: { fire: 1, stardust: 2 },     out: 1, time: 2, at: 6, waste: 1 },
  bounty:   { by: 'cauldron', in: { heal: 1, quint: 1, stardust: 1 }, out: 1, time: 3, at: 7 },
  elixir:   { by: 'cauldron', in: { haste: 1, bounty: 1, quint: 2 },  out: 1, time: 6, at: 8, waste: 2 },
};

// 蒸留器は入ってきた材料でレシピが決まる
const SMELT_BY = {};
for (const id in RECIPES) {
  if (RECIPES[id].by === 'still') for (const k in RECIPES[id].in) SMELT_BY[k] = id;
}

// 噴霧塔でまいたときの効果。同じ効果は重ならない
const EFFECTS = {
  save:  { text: '魔力の消費 -50%' },
  gen:   { text: '魔力炉の出力 +50%' },
  speed: { text: '採取と加工の速度 +50%' },
  bonus: { text: '4回に1回、製品がもう1回分できる' },
};
const SPRAY = { heal: ['save'], fire: ['gen'], haste: ['speed'], bounty: ['bonus'], elixir: ['save', 'gen', 'speed', 'bonus'] };

const BUILDINGS = {
  belt:     { name: 'ベルト',   size: 1, cost: 1,   at: 0, desc: 'ドラッグでL字に敷く。ゴーレムや大釜から引き始めると、その出口も自動で向く。' },
  golem:    { name: 'ゴーレム', size: 2, cost: 60,  at: 0, power: 8,  desc: '群生地の上で素材を採る。群生地のマスを多く覆うほど速い。薬草と火吹き茸は、肥料を送ると2倍速く採れる。' },
  still:    { name: '蒸留器',   size: 2, cost: 100, at: 1, power: 14, desc: '薬草をエキスに、白砂を小瓶に、残りかすを肥料にする。入れた素材に合わせて自動で切り替わる。' },
  cauldron: { name: '大釜',     size: 3, cost: 300, at: 2, power: 30, desc: 'レシピを選んでポーションを調合する。材料はどの面からでも入る。' },
  splitter: { name: '分岐器',   size: 1, cost: 10,  at: 3, desc: '緑の矢印の面から入れ、前・左・右へ均等に分ける。' },
  portal:   { name: '転送陣',   size: 1, cost: 10,  at: 3, desc: '入口、出口の順に置くと、間の5マスまでを飛び越える。' },
  reactor:  { name: '魔力炉',   size: 2, cost: 250, at: 3, gen: 90,   desc: '魔石を溶かして魔力を90供給する。魔力は工房全体に届く。' },
  sprayer:  { name: '噴霧塔',   size: 2, cost: 500, at: 4, desc: 'ポーションを霧にして、周囲5マスの設備を強化する。効果は薬の種類で変わる。' },
  sorter:   { name: '選別器',   size: 1, cost: 15,  at: 5, desc: '緑の矢印の面から入れ、選んだ品目は前へ、それ以外は左右へ流す。' },
  hub:      { name: '交易所',   size: 4, cost: 0,   at: 0, desc: '届いた品物をすべて買い取る。' },
};
const TOOLBAR = ['belt', 'golem', 'still', 'cauldron', 'splitter', 'portal', 'reactor', 'sprayer', 'sorter'];

// qty: 合計の個数を納めれば達成  rate: 毎分の納品数を HOLD 秒保てば達成
const ORDERS = [
  { item: 'herb',    qty: 20,  reward: 100,  hint: '緑の群生地にゴーレムを置き、ゴーレムから交易所までベルトをドラッグします。' },
  { item: 'greenEx', qty: 40,  reward: 200,  hint: 'ゴーレムと交易所の間に蒸留器を挟むと、薬草がエキスになります。' },
  { item: 'heal',    qty: 40,  reward: 300,  hint: '白砂を蒸留器で小瓶にします。大釜で「回復薬」を選び、エキスと小瓶を別々の面から入れます。' },
  { item: 'redEx',   qty: 100, reward: 400,  hint: '火吹き茸の群生地にもラインを引きます。魔力が足りなくなったら、魔力炉に魔石を送ります。' },
  { item: 'fire',    rate: 55, reward: 600,  hint: 'ここからは量産です。大釜1台で作れる火炎薬は毎分30個まで。同じ設備は増やすほど高くなるので、研究や噴霧塔で速くする手もあります。' },
  { item: 'quint',   rate: 80, reward: 900,  hint: '蒸留器に緑のエキスと魔石を入れると精髄になります。2本のベルトで別々の面から入れると詰まりません。',
    waste: '残りかすも混ざって出るので、選別器で分けましょう。別の蒸留器に送ると肥料になります。' },
  { item: 'haste',   rate: 80, reward: 1300, hint: '魔石を大釜で星屑に砕き、火炎薬と調合します。噴霧塔でまくと設備が速くなります。',
    waste: '疾風薬からも残りかすが出ます。' },
  { item: 'bounty',  rate: 55, reward: 2000, hint: '回復薬・精髄・星屑の3種類を、大釜の別々の面から入れます。1台で毎分20個までです。' },
  { item: 'elixir',  rate: 40, reward: 5000, hint: '疾風薬・豊穣薬・精髄を合わせます。1台で毎分10個まで。研究と噴霧塔を合わせると、3倍以上に伸びます。',
    waste: '材料の精髄と疾風薬は、残りかすを除いてから入れます。' },
];
// 全依頼の達成後に届く、追加の依頼の基準量(毎分)
const LATE_ORDERS = { heal: 90, fire: 90, quint: 100, haste: 90, bounty: 70, elixir: 45 };

// 研究: 1段階ごとに per ずつ速くなる
const UPGRADES = {
  belt:  { name: 'ベルト速度', per: 0.2,  base: 600, max: 5 },
  mine:  { name: '採取速度',   per: 0.25, base: 800, max: 5 },
  craft: { name: '加工速度',   per: 0.25, base: 1000, max: 5 },
  gen:   { name: '魔力炉の出力', per: 0.3, base: 800, max: 5 },
};
const upgradeCost = (id, lv) => Math.round(UPGRADES[id].base * Math.pow(1.9, lv) / 50) * 50;
