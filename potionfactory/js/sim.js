'use strict';
// 画面に依存しないシミュレーション本体。Nodeのテストからもそのまま動かす。

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BELTLIKE = { belt: 1, splitter: 1, sorter: 1, portal: 1 };

class Game {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.grid = new Array(MAP * MAP).fill(null);
    this.ents = [];
    this.counts = {};           // 種類ごとの台数
    this.n = 0;                 // 経過ティック
    this.nextId = 1;
    this.version = 0;           // 設備の配置が変わるたびに増える
    this.money = 400;
    this.earned = 0;
    this.byproducts = true;     // 残りかすが出るか(設定で切り替え)
    this.orderIdx = 0;
    this.orderProg = 0;
    this.up = { belt: 0, mine: 0, craft: 0, gen: 0 };
    this.power = { supply: HUB_POWER, demand: 0, sat: 1, load: 0 };
    this.events = [];
    this.stats = { made: {}, used: {}, sold: {}, income: new Array(60).fill(0) };
    for (const k in ITEMS) for (const s of ['made', 'used', 'sold']) this.stats[s][k] = new Array(60).fill(0);
    this.genTerrain();
    const c = MAP / 2 - 2;
    this.hub = this.addEnt('hub', c, c, 0);
  }

  // ---- 地形 ----
  genTerrain() {
    const rng = makeRng(this.seed), C = MAP / 2;
    this.ore = new Array(MAP * MAP).fill(null);
    this.water = new Uint8Array(MAP * MAP);
    const blob = (cx, cy, r, fn) => {
      const p1 = rng() * 6.28, p2 = rng() * 6.28;
      for (let y = Math.floor(cy - r * 1.5); y <= cy + r * 1.5; y++) {
        for (let x = Math.floor(cx - r * 1.5); x <= cx + r * 1.5; x++) {
          if (x < 0 || y < 0 || x >= MAP || y >= MAP) continue;
          const a = Math.atan2(y - cy, x - cx);
          const rr = r * (1 + 0.18 * Math.sin(a * 2 + p1) + 0.12 * Math.sin(a * 5 + p2));
          if (Math.hypot(x - cx, y - cy) <= rr) fn(x, y);
        }
      }
    };
    for (let i = 0; i < 11; i++) {
      const a = rng() * 6.28, d = 21 + rng() * 22;
      blob(C + Math.cos(a) * d, C + Math.sin(a) * d, 2 + rng() * 3, (x, y) => { this.water[y * MAP + x] = 1; });
    }
    const put = (k, cx, cy, r) => {
      // 周囲に水が残るとゴーレムを置けないので、群生地より一回り広く埋める
      blob(cx, cy, r + 2, (x, y) => { this.water[y * MAP + x] = 0; });
      blob(cx, cy, r, (x, y) => { if (!this.ore[y * MAP + x]) this.ore[y * MAP + x] = k; });
    };
    // 序盤の4資源は必ず交易所の近くに散らす
    const near = [['herb', 11, 3.6], ['redcap', 14, 3.4], ['crystal', 14, 3.2], ['sand', 12, 3]];
    const slots = [0, 1, 2, 3];
    for (let i = 3; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const base = rng() * 6.28;
    near.forEach(([k, d, r], i) => {
      const a = base + slots[i] * Math.PI / 2 + (rng() - 0.5) * 0.5;
      put(k, C + Math.cos(a) * d, C + Math.sin(a) * d, r);
    });
    // 遠くには大きめの群生地
    const far = ['herb', 'redcap', 'crystal', 'sand', 'herb', 'redcap', 'crystal', 'herb'];
    far.forEach((k, i) => {
      const a = base + (i / far.length) * 6.28 + 0.4, d = 25 + rng() * 8;
      put(k, C + Math.cos(a) * d, C + Math.sin(a) * d, 3.8 + rng() * 1.4);
    });
  }

  // ---- 参照 ----
  at(x, y) { return x < 0 || y < 0 || x >= MAP || y >= MAP ? null : this.grid[y * MAP + x]; }
  size(e) { return BUILDINGS[e.type].size; }
  unlocked(id) { return this.orderIdx >= BUILDINGS[id].at; }
  recipeUnlocked(id) { return this.orderIdx >= RECIPES[id].at; }
  mult(id) { return 1 + this.up[id] * UPGRADES[id].per; }
  order() {
    if (this.orderIdx < ORDERS.length) return ORDERS[this.orderIdx];
    // 全依頼の達成後は追加の依頼が続く
    const i = this.orderIdx - ORDERS.length;
    const rng = makeRng(this.seed + i * 7919);
    const pool = Object.keys(LATE_ORDERS), item = pool[Math.floor(rng() * pool.length)];
    const rate = Math.round(LATE_ORDERS[item] * Math.min(4, 1 + i * 0.15) / 5) * 5;
    return { item, rate, reward: Math.round(rate * ITEMS[item].price * 1.5 / 100) * 100, hint: 'ここからは依頼が続きます。求められる量は少しずつ増えていきます。' };
  }

  // 次の1台の値段。撤去時は、その1台を買ったときの値段が戻る
  cost(type, n = this.counts[type] || 0) {
    const b = BUILDINGS[type];
    return b.size > 1 ? Math.round(b.cost * (1 + COST_UP * n)) : b.cost;
  }

  oreUnder(x, y) {
    const cnt = {};
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = x + i < MAP && y + j < MAP && x + i >= 0 && y + j >= 0 && this.ore[(y + j) * MAP + x + i];
      if (k) cnt[k] = (cnt[k] || 0) + 1;
    }
    let best = null;
    for (const k in cnt) if (!best || cnt[k] > cnt[best]) best = k;
    return best ? { item: best, tiles: cnt[best] } : null;
  }

  // ---- 建設 ----
  // 置けない場合は理由を返し、置ける場合は null
  whyNot(type, x, y) {
    const b = BUILDINGS[type], s = b.size;
    if (!this.unlocked(type)) return 'まだ使えない設備です';
    if (x < 0 || y < 0 || x + s > MAP || y + s > MAP) return 'マップの外です';
    let refund = 0;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      if (this.water[(y + j) * MAP + x + i]) return '水の上には置けません';
      const o = this.at(x + i, y + j);
      if (o) {
        if (BELTLIKE[type] && BELTLIKE[o.type]) refund += BUILDINGS[o.type].cost;
        else return 'ほかの設備と重なっています';
      }
    }
    if (type === 'golem' && !this.oreUnder(x, y)) return 'ゴーレムは群生地の上に置きます';
    if (this.money + refund < this.cost(type)) return '資金が足りません';
    return null;
  }

  place(type, x, y, dir, opt) {
    if (this.whyNot(type, x, y)) return null;
    const old = this.at(x, y);
    let mode = null;
    if (type === 'portal') mode = this.portalMode(x, y, dir);
    if (old) this.remove(old);
    this.money -= this.cost(type);
    return this.addEnt(type, x, y, dir, Object.assign(mode ? { mode } : {}, opt));
  }

  addEnt(type, x, y, dir, opt) {
    const e = { id: this.nextId++, type, x, y, dir };
    if (BELTLIKE[type]) Object.assign(e, { items: [], wait: [-9, -9, -9, -9], last: [0, 0, 0, 0], rr: 0 });
    if (type === 'golem') Object.assign(e, this.oreUnder(x, y), { prog: 0, out: 0, rr: 0, fert: 0, boost: 0, status: 'work' });
    if (type === 'still' || type === 'cauldron') {
      Object.assign(e, { recipe: null, stock: {}, busy: false, prog: 0, out: 0, waste: 0, rr: 0, status: 'norecipe' });
    }
    if (type === 'reactor') Object.assign(e, { crystal: 0, fuel: 0, status: 'noinput' });
    // kind=在庫の薬 active=いま霧になっている薬 left=霧の残り秒数
    if (type === 'sprayer') Object.assign(e, { kind: null, stock: 0, active: null, left: 0, status: 'noinput' });
    if (type === 'sorter') e.filter = null;
    Object.assign(e, opt);
    if (e.recipe && e.status === 'norecipe') e.status = 'noinput';   // レシピつきで置いた(複製など)
    const s = BUILDINGS[type].size;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) this.grid[(y + j) * MAP + x + i] = e;
    this.ents.push(e);
    this.counts[type] = (this.counts[type] || 0) + 1;
    this.version++;
    return e;
  }

  remove(e) {
    if (!e || e.type === 'hub' || !this.ents.includes(e)) return false;
    const s = this.size(e);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) this.grid[(e.y + j) * MAP + e.x + i] = null;
    this.ents.splice(this.ents.indexOf(e), 1);
    this.counts[e.type]--;
    this.money += this.cost(e.type);   // 全額返却。試行錯誤を罰しない
    this.version++;
    return true;
  }

  setDir(e, dir) {
    if (e.type === 'hub' || e.dir === dir) return;
    e.dir = dir;
    this.version++;
  }

  setRecipe(e, id) {
    if (e.recipe === id) return;
    e.recipe = id;
    e.stock = {}; e.busy = false; e.prog = 0; e.out = 0; e.waste = 0;
    e.status = id ? 'noinput' : 'norecipe';   // 一時停止中は tick が来ないので、ここで状態も変える
  }

  // ---- ベルトをL字に敷く ----
  // (x0,y0)から(x1,y1)まで。axis は先に進む向き('h'=横 'v'=縦)、dir は1マスだけのときの向き
  // state: new=新しく敷く turn=既にあるベルトの向きを変える keep=そのまま bad=ここから先は敷けない
  beltPlan(x0, y0, x1, y1, axis, dir) {
    const cells = [[x0, y0]], start = this.at(x0, y0);
    let x = x0, y = y0;
    for (const a of axis === 'h' ? 'hv' : 'vh') {
      while (a === 'h' ? x !== x1 : y !== y1) { if (a === 'h') x += Math.sign(x1 - x); else y += Math.sign(y1 - y); cells.push([x, y]); }
    }
    const heading = i => { const [ax, ay] = cells[i], [bx, by] = cells[i + 1]; return bx > ax ? 0 : bx < ax ? 2 : by > ay ? 1 : 3; };
    const plan = { parts: [], cost: 0, turns: 0, why: null, source: null, to: null };
    for (let i = 0; i < cells.length; i++) {
      const [cx, cy] = cells[i], last = i === cells.length - 1, o = this.at(cx, cy);
      const from = i ? heading(i - 1) : null, d = last ? (from ?? dir) : heading(i);
      if (o && !BELTLIKE[o.type]) {
        if (o === start) { if (!last && o.type !== 'hub') plan.source = { ent: o, dir: d }; continue; }   // 出発した設備の中
        plan.to = o; break;                                                    // 別の設備に着いたらそこまで
      }
      const p = { x: cx, y: cy, dir: d, from: from ?? d, state: 'new' };
      if (!o) {
        if (cx < 0 || cy < 0 || cx >= MAP || cy >= MAP || this.water[cy * MAP + cx]) { p.state = 'bad'; plan.parts.push(p); plan.why = '水やマップの外には敷けません'; break; }
        plan.cost += this.cost('belt');
      } else if (o.type !== 'belt' || last || o.dir === d) { p.state = 'keep'; p.dir = o.dir; }   // 終点が既存のベルトなら合流
      else { p.state = 'turn'; plan.turns++; }
      plan.parts.push(p);
    }
    if (!plan.why && plan.cost > this.money) plan.why = '資金が足りません';
    return plan;
  }

  applyBeltPlan(plan) {
    if (plan.why) return false;
    if (plan.source) this.setDir(plan.source.ent, plan.source.dir);
    for (const p of plan.parts) {
      if (p.state === 'new') this.place('belt', p.x, p.y, p.dir);
      else if (p.state === 'turn') this.setDir(this.at(p.x, p.y), p.dir);
    }
    return true;
  }

  // ---- ラインの複製 ----
  // 四角の範囲に少しでも掛かる設備の写しを作る。運んでいる品物や在庫は含めない
  copyArea(ax, ay, bx, by) {
    const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
    const es = this.ents.filter(e => { const s = this.size(e); return e.type !== 'hub' && e.x <= x1 && e.x + s > x0 && e.y <= y1 && e.y + s > y0; });
    if (!es.length) return null;
    const ox = Math.min(...es.map(e => e.x)), oy = Math.min(...es.map(e => e.y));
    const parts = es.map(e => {
      const p = { type: e.type, x: e.x - ox, y: e.y - oy, dir: e.dir };
      if (e.type === 'cauldron') p.recipe = e.recipe;
      if (e.type === 'sorter') p.filter = e.filter;
      if (e.type === 'portal') p.mode = e.mode;
      if (e.type === 'golem') p.item = e.item;
      return p;
    });
    return { w: Math.max(...es.map(e => e.x + this.size(e))) - ox, h: Math.max(...es.map(e => e.y + this.size(e))) - oy, parts };
  }

  // 時計回りに90度
  static rotatePlan(plan) {
    return { w: plan.h, h: plan.w, parts: plan.parts.map(p => ({ ...p, x: plan.h - p.y - BUILDINGS[p.type].size, y: p.x, dir: (p.dir + 1) % 4 })) };
  }

  // 貼り付けたらどうなるか。state は ok=置く same=同じ物が既にある skip=素材がないので省く bad=置けない
  checkPlan(plan, x, y) {
    const extra = {};
    let cost = 0, bad = 0, skip = 0, put = 0;
    const parts = plan.parts.map(p => {
      const px = x + p.x, py = y + p.y, s = BUILDINGS[p.type].size, here = this.at(px, py);
      let state = 'ok';
      if (here && here.type === p.type && here.x === px && here.y === py && here.dir === p.dir && here.mode === p.mode) state = 'same';
      else {
        for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
          const cx = px + i, cy = py + j;
          if (cx < 0 || cy < 0 || cx >= MAP || cy >= MAP || this.water[cy * MAP + cx] || this.at(cx, cy)) state = 'bad';
        }
        if (p.type === 'golem') { const o = this.oreUnder(px, py); if (!o || o.item !== p.item) state = 'skip'; }
      }
      if (state === 'ok') { const n = extra[p.type] || 0; cost += this.cost(p.type, (this.counts[p.type] || 0) + n); extra[p.type] = n + 1; put++; }
      if (state === 'bad') bad++;
      if (state === 'skip') skip++;
      return { ...p, x: px, y: py, state };
    });
    const done = parts.every(p => p.state === 'same');
    const why = done ? 'ここには同じラインがあります' : bad ? '赤いところに置けません' : !put ? '置ける設備がありません' : cost > this.money ? '資金が足りません' : null;
    return { x, y, w: plan.w, h: plan.h, parts, cost, put, skip, done, why };
  }

  // 置いた設備の一覧を返す。1つでも置けない所があれば何も置かずに null
  pastePlan(plan, x, y) {
    const c = this.checkPlan(plan, x, y);
    if (c.why) return null;
    return c.parts.filter(p => p.state === 'ok').map(p => {
      const opt = {};
      for (const k of ['recipe', 'filter', 'mode']) if (p[k] !== undefined) opt[k] = p[k];
      return this.place(p.type, p.x, p.y, p.dir, opt);
    });
  }

  // ---- 転送陣 ----
  portalExit(e) {
    for (let i = 1; i <= PORTAL_RANGE; i++) {
      const o = this.at(e.x + DX[e.dir] * i, e.y + DY[e.dir] * i);
      if (o && o.type === 'portal' && o.dir === e.dir) return o.mode === 'out' ? { ent: o, dist: i } : null;
    }
    return null;
  }
  portalMode(x, y, dir) {
    for (let i = 1; i <= PORTAL_RANGE; i++) {
      const o = this.at(x - DX[dir] * i, y - DY[dir] * i);
      if (o && o.type === 'portal' && o.dir === dir) {
        if (o.mode === 'out') return 'in';
        const ex = this.portalExit(o);
        return !ex || ex.dist >= i ? 'out' : 'in';
      }
    }
    return 'in';
  }

  // ---- 受け渡し ----
  // 進行方向 d で品物 k を渡す。受け取れたら true
  accept(e, k, d, over) {
    switch (e.type) {
      case 'belt': return d !== (e.dir + 2) % 4 && this.enqueue(e, k, d, over);
      case 'splitter':
      case 'sorter': return d === e.dir && this.enqueue(e, k, d, over);
      case 'portal': return e.mode === 'in' && d === e.dir && this.enqueue(e, k, d, over);
      case 'hub': this.deliver(k); return true;
      case 'reactor':
        if (k !== 'crystal' || e.crystal >= 5) return false;
        e.crystal++; return true;
      case 'golem':
        if (k !== 'fertilizer' || !Game.growable(e.item) || e.fert >= 3) return false;
        e.fert++; return true;
      case 'sprayer':
        if (!SPRAY[k] || (e.stock > 0 && e.kind !== k) || e.stock >= 3) return false;
        e.kind = k; e.stock++; return true;
      case 'still': {
        const id = SMELT_BY[k];
        if (!id || !this.recipeUnlocked(id)) return false;
        if (e.recipe !== id) {
          if (e.busy || e.out > 0 || e.waste > 0 || Object.values(e.stock).some(v => v > 0)) return false;
          e.recipe = id; e.stock = {};
        }
        return this.stockIn(e, k);
      }
      case 'cauldron': return !!e.recipe && this.stockIn(e, k);
    }
    return false;
  }

  stockIn(e, k) {
    const need = RECIPES[e.recipe].in[k];
    if (!need || (e.stock[k] || 0) >= need * 2 + 1) return false;
    e.stock[k] = (e.stock[k] || 0) + 1;
    return true;
  }

  enqueue(e, k, d, over) {
    const n = this.n, q = e.items, tail = q[q.length - 1];
    e.wait[d] = n;
    // 合流は「最後に通ってから一番長く待っている側」を優先する
    for (let o = 0; o < 4; o++) if (o !== d && n - e.wait[o] <= 1 && e.last[o] < e.last[d]) return false;
    if (tail && tail.p < GAP - 1e-6) return false;
    e.last[d] = n; e.wait[d] = -9;
    q.push({ k, p: Math.max(0, tail ? Math.min(over, tail.p - GAP) : over), d });
    return true;
  }

  deliver(k) {
    const price = ITEMS[k].price, s = this.sec();
    this.money = Math.max(0, this.money + price); this.earned += price;
    this.stats.sold[k][s]++;
    this.stats.income[s] += price;
    this.events.push({ t: 'sell', k, price });
    const o = this.order();
    if (o.qty && o.item === k && ++this.orderProg >= o.qty) this.finishOrder(o);
  }

  finishOrder(o) {
    this.money += o.reward; this.earned += o.reward;
    this.orderProg = 0; this.orderIdx++;
    this.events.push({ t: 'order', order: o, idx: this.orderIdx });
  }

  soldPerMin(k) { let n = 0; for (const v of this.stats.sold[k]) n += v; return n; }

  // 量産の依頼。直近1分の納品数が足りている秒数を数え、足りない間は同じ速さで減らす
  tickRateOrder() {
    const o = this.order();
    if (!o.rate) return;
    this.orderProg = Math.max(0, this.orderProg + (this.soldPerMin(o.item) >= o.rate ? 1 : -1));
    if (this.orderProg >= HOLD) this.finishOrder(o);
  }

  // ---- 噴霧塔 ----
  sprayTargets(x, y) {
    const R = SPRAY_RANGE;
    return this.ents.filter(o => {
      const s = this.size(o);
      return (BUILDINGS[o.type].power || o.type === 'reactor') && o.x < x + 2 + R && o.x + s > x - R && o.y < y + 2 + R && o.y + s > y - R;
    });
  }
  // 効果は「最後に霧を浴びたティック」で持ち、霧が切れれば自然に消える
  has(e, fx) { return !!e.fx && e.fx[fx] >= this.n - 1; }

  tickSprayer(e) {
    if (e.targetsV !== this.version) { e.targets = this.sprayTargets(e.x, e.y); e.targetsV = this.version; }
    if (!e.targets.length) { e.status = 'idle'; return; }   // 届く設備がなければ薬を使わない
    if (e.left <= 0) {
      if (!e.stock) { e.active = null; e.status = 'noinput'; return; }
      e.stock--; e.active = e.kind; e.left += SPRAY_TIME;
      this.stats.used[e.kind][this.sec()]++;
    }
    e.left -= TICK; e.status = 'work';
    for (const o of e.targets) { o.fx = o.fx || {}; for (const f of SPRAY[e.active]) o.fx[f] = this.n; }
  }

  // ---- 1ステップ進める ----
  sec() { return Math.floor(this.n * TICK) % 60; }

  tick() {
    this.n++;
    if (this.n % 60 === 0) {
      this.tickRateOrder();   // 1分前の区画を消す前に数えると、ちょうど60秒分になる
      const s = this.sec();
      this.stats.income[s] = 0;
      for (const g of ['made', 'used', 'sold']) for (const k in ITEMS) this.stats[g][k][s] = 0;
    }
    this.tickPower();
    const v = BELT_SPEED * this.mult('belt') * TICK;
    let demand = 0;
    for (const e of this.ents) if (e.type === 'sprayer') this.tickSprayer(e);
    for (const e of this.ents) {
      switch (e.type) {
        case 'belt': case 'splitter': case 'sorter': this.moveQueue(e, 1, v); break;
        case 'portal': {
          const ex = e.mode === 'in' ? this.portalExit(e) : null;
          e.link = ex && ex.ent;
          this.moveQueue(e, ex ? ex.dist : 1, v); break;
        }
        case 'golem': this.tickGolem(e); break;
        case 'still': case 'cauldron': this.tickMachine(e); break;
      }
      if (e.status === 'work' && BUILDINGS[e.type].power) demand += BUILDINGS[e.type].power * (this.has(e, 'save') ? 0.5 : 1);
    }
    this.power.demand = demand;
  }

  reactorPower(e) { return BUILDINGS.reactor.gen * this.mult('gen') * (this.has(e, 'gen') ? 1.5 : 1); }

  tickPower() {
    const P = this.power;
    let extra = 0;
    for (const e of this.ents) if (e.type === 'reactor' && (e.fuel > 0 || e.crystal > 0)) extra += this.reactorPower(e);
    P.supply = HUB_POWER + extra;
    P.sat = P.demand > P.supply ? P.supply / P.demand : 1;
    const load = P.load = extra ? Math.min(1, Math.max(0, (P.demand - HUB_POWER) / extra)) : 0;
    for (const e of this.ents) {
      if (e.type !== 'reactor') continue;
      if (e.fuel <= 0 && e.crystal > 0 && load > 0) { e.crystal--; e.fuel += CRYSTAL_TIME; this.stats.used.crystal[this.sec()]++; }
      if (e.fuel > 0) e.fuel -= TICK * load;
      e.status = e.fuel > 0 || e.crystal > 0 ? (load > 0 ? 'work' : 'idle') : 'noinput';
    }
  }

  // 1回分できあがったときの個数。豊穣の霧の中では4回に1回、倍になる
  yieldOf(e, n) {
    if (!this.has(e, 'bonus')) return n;
    e.bonus = (e.bonus || 0) + 1;
    if (e.bonus < 4) return n;
    e.bonus = 0;
    return n * 2;
  }

  static growable(item) { return item === 'herb' || item === 'redcap'; }

  golemRate(tiles) { return tiles * 0.25 * this.mult('mine'); }

  tickGolem(e) {
    if (e.out > 0 && this.emit(e, e.item)) e.out--;
    if (e.out >= 3) { e.status = 'full'; return; }
    e.status = 'work';
    if (e.boost <= 0 && e.fert > 0) { e.fert--; e.boost = FERT_TIME; this.stats.used.fertilizer[this.sec()]++; }
    const fed = e.boost > 0 ? 2 : 1;
    if (e.boost > 0) e.boost -= TICK;
    e.prog += fed * this.golemRate(e.tiles) * TICK * this.power.sat * (this.has(e, 'speed') ? 1.5 : 1);
    if (e.prog >= 1) { const n = this.yieldOf(e, 1); e.prog -= 1; e.out += n; this.stats.made[e.item][this.sec()] += n; }
  }

  tickMachine(e) {
    // 製品と残りかすは同じ出口から出る。片方だけが続かないよう、試す順番を入れ替える
    const first = e.flip ? 'waste' : 'out';
    for (const slot of [first, first === 'out' ? 'waste' : 'out']) {
      if (e[slot] > 0 && this.emit(e, slot === 'out' ? e.recipe : 'dregs')) { e[slot]--; e.flip = slot === 'out'; break; }
    }
    if (!e.recipe) { e.status = 'norecipe'; return; }
    const r = RECIPES[e.recipe], waste = this.byproducts && r.waste || 0;
    if (!e.busy) {
      if (waste && e.waste + waste > WASTE_CAP) { e.status = 'waste'; return; }
      if (e.out + r.out > Math.max(4, r.out * 2)) { e.status = 'full'; return; }
      for (const k in r.in) if ((e.stock[k] || 0) < r.in[k]) { e.status = 'noinput'; return; }
      for (const k in r.in) { e.stock[k] -= r.in[k]; this.stats.used[k][this.sec()] += r.in[k]; }
      e.busy = true;
    }
    e.status = 'work';
    e.prog += TICK * this.mult('craft') * this.power.sat * (this.has(e, 'speed') ? 1.5 : 1) / r.time;
    if (e.prog >= 1) {
      const n = this.yieldOf(e, r.out);
      e.prog = 0; e.busy = false; e.out += n;
      this.stats.made[e.recipe][this.sec()] += n;
      if (waste) { e.waste += waste; this.stats.made.dregs[this.sec()] += waste; }
    }
  }

  // 機械は、向いている面のどのマスからでも送り出せる
  emit(e, k) {
    const s = this.size(e), d = e.dir;
    // 残りかすが出る設備は、出口に接した選別器があればそこにだけ送る。隣のベルトへ漏れて混ざるのを防ぐ
    if (e.recipe && RECIPES[e.recipe].waste) {
      let found = false;
      for (let t = 0; t < s; t++) {
        const x = d === 0 ? e.x + s : d === 2 ? e.x - 1 : e.x + t, y = d === 1 ? e.y + s : d === 3 ? e.y - 1 : e.y + t, o = this.at(x, y);
        if (!o || o.type !== 'sorter' || o.dir !== d) continue;
        found = true;
        if (this.accept(o, k, d, 0)) return true;
      }
      if (found) return false;
    }
    for (let i = 0; i < s; i++) {
      const t = (e.rr + i) % s;
      const x = d === 0 ? e.x + s : d === 2 ? e.x - 1 : e.x + t;
      const y = d === 1 ? e.y + s : d === 3 ? e.y - 1 : e.y + t;
      const o = this.at(x, y);
      if (o && this.accept(o, k, d, 0)) { e.rr = (t + 1) % s; return true; }
    }
    return false;
  }

  moveQueue(e, len, v) {
    const q = e.items;
    for (let i = 0; i < q.length; i++) {
      const it = q[i];
      if (i > 0) { it.p = Math.max(it.p, Math.min(it.p + v, q[i - 1].p - GAP)); continue; }
      let lim = len;
      if (e.type === 'belt' || (e.type === 'portal' && e.mode === 'out')) {
        const nx = this.at(e.x + DX[e.dir], e.y + DY[e.dir]);
        if (nx && nx.items && nx.items.length) lim = Math.min(len, len + nx.items[nx.items.length - 1].p - GAP);
      }
      const np = it.p + v;
      it.p = Math.max(it.p, Math.min(np, lim));
      // 合流点の直前まで来たら順番待ちに並ぶ(並ばないと片側だけが流れ続ける)
      if (lim < len && it.p >= len - 2 * v) this.at(e.x + DX[e.dir], e.y + DY[e.dir]).wait[e.dir] = this.n;
      if (it.p >= len - 1e-6 && this.pass(e, it, Math.max(0, np - len))) { q.shift(); i--; }
    }
  }

  pass(e, it, over) {
    if (e.type === 'portal' && e.mode === 'in') return !!e.link && this.enqueue(e.link, it.k, e.dir, over);
    const send = d => {
      const o = this.at(e.x + DX[d], e.y + DY[d]);
      return !!o && this.accept(o, it.k, d, over);
    };
    if (e.type === 'belt' || e.type === 'portal') return send(e.dir);
    const L = (e.dir + 3) % 4, R = (e.dir + 1) % 4;
    let outs = [e.dir, L, R];
    if (e.type === 'sorter') outs = !e.filter || e.filter === it.k ? [e.dir] : [L, R];
    for (let i = 0; i < outs.length; i++) {
      const j = (e.rr + i) % outs.length;
      if (send(outs[j])) { e.rr = (j + 1) % outs.length; return true; }
    }
    return false;
  }

  buyUpgrade(id) {
    const lv = this.up[id];
    if (lv >= UPGRADES[id].max || this.money < upgradeCost(id, lv)) return false;
    this.money -= upgradeCost(id, lv);
    this.up[id]++;
    return true;
  }

  // ---- 保存 ----
  save() {
    const ents = this.ents.filter(e => e.type !== 'hub').map(e => {
      const { id, wait, last, link, shape, shapeV, fx, targets, targetsV, spin, ...rest } = e;
      if (rest.items) rest.items = rest.items.map(i => [i.k, +i.p.toFixed(3), i.d]);
      return rest;
    });
    return { v: 1, rules: 2, byproducts: this.byproducts, sold: this.stats.sold, seed: this.seed, n: this.n, money: this.money, earned: this.earned, orderIdx: this.orderIdx, orderProg: this.orderProg, up: this.up, ents };
  }

  // ファイルから読み込む。途中で止まる工房を開かないよう、中身を調べてから組み立てる。だめなら例外
  static fromText(text) {
    const s = JSON.parse(text), num = Number.isFinite, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const need = ok => { if (!ok) throw new Error('保存データの中身が正しくありません'); };
    const obj = o => o !== null && typeof o === 'object' && !Array.isArray(o);
    need(obj(s) && s.v === 1 && Array.isArray(s.ents) && obj(s.up));
    need(['seed', 'n', 'money', 'earned', 'orderIdx', 'orderProg'].every(k => num(s[k])));
    need(Number.isInteger(s.orderIdx) && s.orderIdx >= 0 && s.money >= 0);
    need(Object.keys(s.up).every(k => own(UPGRADES, k) && Number.isInteger(s.up[k]) && s.up[k] >= 0 && s.up[k] <= UPGRADES[k].max));
    if (s.sold !== undefined) need(obj(s.sold) && Object.values(s.sold).every(a => Array.isArray(a) && a.length === 60 && a.every(num)));
    const used = new Set(), hub = new Game(s.seed).hub, item = k => k == null || own(ITEMS, k);
    for (let j = 0; j < BUILDINGS.hub.size; j++) for (let i = 0; i < BUILDINGS.hub.size; i++) used.add((hub.y + j) * MAP + hub.x + i);
    for (const e of s.ents) {
      need(obj(e) && e.type !== 'hub' && own(BUILDINGS, e.type) && [e.x, e.y, e.dir].every(Number.isInteger));
      const z = BUILDINGS[e.type].size;
      need(e.dir >= 0 && e.dir < 4 && e.x >= 0 && e.y >= 0 && e.x + z <= MAP && e.y + z <= MAP);
      for (let j = 0; j < z; j++) for (let i = 0; i < z; i++) { const c = (e.y + j) * MAP + e.x + i; need(!used.has(c)); used.add(c); }
      need(item(e.item) && item(e.filter) && item(e.kind) && item(e.active));
      if (e.type === 'golem') need(e.item && num(e.tiles));
      if (e.recipe != null) need(own(RECIPES, e.recipe) && RECIPES[e.recipe].by === e.type);
      if (e.type === 'still' || e.type === 'cauldron') need(obj(e.stock) && Object.keys(e.stock).every(k => own(ITEMS, k) && num(e.stock[k])));
      if (BELTLIKE[e.type]) need(Array.isArray(e.items) && e.items.every(i => Array.isArray(i) && own(ITEMS, i[0]) && num(i[1]) && [0, 1, 2, 3].includes(i[2])));
    }
    const trial = Game.load(JSON.parse(text));   // 1秒だけ動かし、例外が出ないことを見る
    for (let i = 0; i < 60; i++) trial.tick();
    need(num(trial.money));
    return Game.load(s);
  }

  static load(s) {
    if (!s || s.v !== 1) throw new Error('保存データの形式が違います');
    const g = new Game(s.seed);
    for (const k of ['n', 'money', 'earned', 'orderIdx', 'orderProg']) g[k] = s[k];
    Object.assign(g.up, s.up);
    g.byproducts = !!s.byproducts;   // 副産物がなかった頃の工房は、ラインが詰まらないよう出さない
    if (s.sold) for (const k in ITEMS) if (s.sold[k]) g.stats.sold[k] = [...s.sold[k]];
    // 旧ルールの途中経過(合計の個数)は、量産の依頼の秒数としては使えない
    if (s.rules !== 2 && g.order().rate) g.orderProg = 0;
    for (const d of s.ents) {
      const { type, x, y, dir, ...rest } = d;
      if (type === 'golem') { rest.fert = rest.fert || 0; rest.boost = rest.boost || 0; }
      if (rest.items) rest.items = rest.items.map(([k, p, dd]) => ({ k, p, d: dd }));
      g.addEnt(type, x, y, dir, rest);
    }
    return g;
  }
}
