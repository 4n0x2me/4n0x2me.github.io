'use strict';
// キャンバスへの描画。ゲームの状態は読むだけで変更しない。

const EMITS = { golem: 1, still: 1, cauldron: 1 };   // 出口の矢印を持つ設備
const TPX = 48;   // 地形を焼き込む解像度(1マスのピクセル数)

class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.cam = { x: MAP / 2, y: MAP / 2, z: 40 };
    this.floats = []; this.puffs = []; this.t = 0;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * this.dpr); this.cv.height = Math.round(this.h * this.dpr);
  }
  toWorld(sx, sy) { return [(sx - this.w / 2) / this.cam.z + this.cam.x, (sy - this.h / 2) / this.cam.z + this.cam.y]; }
  toScreen(x, y) { return [(x - this.cam.x) * this.cam.z + this.w / 2, (y - this.cam.y) * this.cam.z + this.h / 2]; }
  clampCam() {
    const c = this.cam;
    c.z = Math.min(100, Math.max(12, c.z));
    c.x = Math.min(MAP, Math.max(0, c.x)); c.y = Math.min(MAP, Math.max(0, c.y));
  }

  bakeTerrain(g) {
    const cv = this.ground = document.createElement('canvas');
    cv.width = cv.height = MAP * TPX;
    const c = cv.getContext('2d'), rng = makeRng(g.seed ^ 0x5bd1);
    c.scale(TPX, TPX);
    c.fillStyle = '#54775f'; c.fillRect(0, 0, MAP, MAP);
    for (let i = 0; i < 260; i++) {   // 土のむら
      const x = rng() * MAP, y = rng() * MAP, r = 2 + rng() * 5, rgb = rng() < .5 ? '58,92,82' : '118,146,100';
      const gr = c.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${rgb},.4)`); gr.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = gr; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.lineWidth = .045; c.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {   // 草
      const x = rng() * MAP, y = rng() * MAP;
      c.strokeStyle = rng() < .5 ? '#41604f' : '#7a9c72';
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - .07, y - .13); c.moveTo(x + .03, y); c.lineTo(x + .1, y - .15); c.stroke();
    }
    const each = (arr, fn) => { for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) if (arr[y * MAP + x]) fn(x + .5, y + .5, arr[y * MAP + x]); };
    each(g.water, (x, y) => disc(c, x, y, .82, '#8f9c78'));
    each(g.water, (x, y) => disc(c, x, y, .7, '#2f6f86'));
    each(g.water, (x, y) => { if (g.water[(y - 1.5) * MAP + x - .5] && rng() < .3) rr(c, x - .3, y, .45, .05, .02, '#7fb9c6'); });
    const tint = { herb: '#3f6b3f', redcap: '#7a5a4a', crystal: '#4d4a70', sand: '#d8c99a' };
    each(g.ore, (x, y, k) => disc(c, x, y, .74, tint[k]));
    // 素材ごとに生え方を変える。並びが機械的に見えないよう、位置と大きさを散らす
    each(g.ore, (x, y, k) => {
      for (let i = 0; i < 3; i++) {
        const px = x - .28 + i * .28 + (rng() - .5) * .16, py = y + [-.2, .22, -.05][i] + (rng() - .5) * .2, z = .3 + rng() * .14;
        if (k === 'sand') {
          c.strokeStyle = rng() < .5 ? '#f3e9c6' : '#b9a671'; c.lineWidth = .05; c.beginPath(); c.arc(px, py + .1, .14 + rng() * .08, 3.6, 5.8); c.stroke();
          if (i === 0) disc(c, px, py, .04, '#fffbe8');
          continue;
        }
        c.fillStyle = 'rgba(14,22,24,.32)'; c.beginPath(); c.ellipse(px, py + z * .42, z * .4, z * .15, 0, 0, 6.2832); c.fill();
        c.save(); c.translate(px, py); c.rotate((rng() - .5) * .4); c.scale(z, z); ITEM_ART[k](c); c.restore();
      }
    });
  }

  // ベルトの形。真後ろから入らず片側からだけ入るときは曲がり角になる
  shape(g, e) {
    if (e.shapeV === g.version) return e.shape;
    const feeds = d => {   // 進行方向 d で e に流し込む設備があるか
      const o = g.at(e.x - DX[d], e.y - DY[d]);
      if (!o || o.type === 'hub' || o.type === 'reactor' || o.type === 'sprayer') return false;
      if (o.type === 'splitter' || o.type === 'sorter') return d !== (o.dir + 2) % 4;
      if (o.type === 'portal') return o.mode === 'out' && o.dir === d;
      return o.dir === d;
    };
    const l = (e.dir + 1) % 4, r = (e.dir + 3) % 4;
    const fl = feeds(l), fr = feeds(r);
    e.shape = !feeds(e.dir) && fl !== fr ? (fl ? l : r) : e.dir;
    e.shapeV = g.version;
    return e.shape;
  }
  // 入口方向 a・出口方向 b の経路上の位置
  path(a, b, t) {
    const u = 1 - t, k0 = u * u, k2 = t * t;
    const x = .5 - DX[a] * .5 * k0 + DX[b] * .5 * k2, y = .5 - DY[a] * .5 * k0 + DY[b] * .5 * k2;
    return [x, y, Math.atan2(DY[a] * u + DY[b] * t, DX[a] * u + DX[b] * t)];
  }

  // 直線ベルトへ横から合流する経路。すばやく中央に寄せ、詰まっても列が乱れて見えないようにする
  merge(a, b, t) {
    const q = Math.max(0, 1 - t * 3), side = .5 * q * q, along = .5 * Math.pow(t, 1.15);
    return [.5 - DX[a] * side + DX[b] * along, .5 - DY[a] * side + DY[b] * along];
  }

  draw(g, ui, dt) {
    const c = this.c, z = this.cam.z, k = this.dpr;
    this.t += dt * ui.speed;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = '#2c433c'; c.fillRect(0, 0, this.w, this.h);
    const ox = this.w / 2 - this.cam.x * z, oy = this.h / 2 - this.cam.y * z;
    c.setTransform(k * z, 0, 0, k * z, k * ox, k * oy);
    const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(this.w, this.h);
    const sx = Math.max(0, x0), sy = Math.max(0, y0), ex = Math.min(MAP, x1), ey = Math.min(MAP, y1);
    if (ex > sx && ey > sy) c.drawImage(this.ground, sx * TPX, sy * TPX, (ex - sx) * TPX, (ey - sy) * TPX, sx, sy, ex - sx, ey - sy);

    if (ui.tool) {
      c.strokeStyle = 'rgba(235,245,225,.13)'; c.lineWidth = 1 / z; c.beginPath();
      for (let x = Math.ceil(sx); x <= ex; x++) { c.moveTo(x, sy); c.lineTo(x, ey); }
      for (let y = Math.ceil(sy); y <= ey; y++) { c.moveTo(sx, y); c.lineTo(ex, y); }
      c.stroke();
    }

    const vis = g.ents.filter(e => { const s = g.size(e); return e.x + s > x0 - 1 && e.y + s > y0 - 1 && e.x < x1 + 1 && e.y < y1 + 1; });
    const belts = vis.filter(e => e.type === 'belt'), hoods = vis.filter(e => BELTLIKE[e.type] && e.type !== 'belt'), mach = vis.filter(e => !BELTLIKE[e.type]);
    const beltT = (this.beltPhase = ((this.beltPhase || 0) + dt * ui.speed * BELT_SPEED * g.mult('belt')) % 1);

    for (const e of belts) this.drawBelt(g, e);
    if (z > 20) for (const e of belts) for (let i = 0; i < 2; i++) {
      const [px, py, a] = this.path(e.shape, e.dir, (beltT + i * .5) % 1);
      chevron(c, e.x + px, e.y + py, a);
    }
    const is = .46;
    for (const e of belts) for (const it of e.items) {
      const [px, py] = it.d === e.dir || it.d === e.shape ? this.path(it.d, e.dir, it.p) : this.merge(it.d, e.dir, it.p);
      if (z > 24) disc(c, e.x + px + .03, e.y + py + .06, is * .42, 'rgba(0,0,0,.28)');
      c.drawImage(sprite('item', it.k), e.x + px - is / 2, e.y + py - is / 2, is, is);
    }
    for (const e of hoods) {
      this.rot(e.type === 'portal' ? 'portal' + e.mode : e.type, e.x, e.y, e.dir);
      if (e.type === 'sorter' && e.filter) c.drawImage(sprite('item', e.filter), e.x + .27, e.y + .27, .46, .46);
    }
    for (const e of mach) if (e.type === 'sprayer' && e.status === 'work') this.drawMist(e);
    for (const e of mach) this.drawMachine(g, e, dt * ui.speed);
    this.drawPuffs(dt * ui.speed);
    if (z > 16) for (const e of mach) this.drawAlert(g, e);
    this.drawSelection(g, ui);
    this.drawGhost(g, ui);

    c.setTransform(k, 0, 0, k, 0, 0);
    this.floats = this.floats.filter(f => (f.t += dt) < 1.1);
    c.font = '700 17px "BIZ UDPMincho","Yu Mincho",serif'; c.textAlign = 'center';
    for (const f of this.floats) {
      const [px, py] = this.toScreen(f.x, f.y - f.t * .7);
      c.globalAlpha = Math.min(1, 2.2 - f.t * 2); c.lineWidth = 4; c.strokeStyle = '#241f33'; c.strokeText(f.s, px, py);
      c.fillStyle = '#ffdb74'; c.fillText(f.s, px, py);
    }
    c.globalAlpha = 1;
  }

  rot(name, x, y, dir) {
    const c = this.c;
    c.save(); c.translate(x + .5, y + .5); c.rotate(dir * Math.PI / 2);
    c.drawImage(sprite('build', name), -.5, -.5, 1, 1); c.restore();
  }

  drawBelt(g, e) {
    const c = this.c, a = this.shape(g, e), b = e.dir;
    if (a === b) {
      const v = b % 2, x = e.x, y = e.y;
      c.fillStyle = C.rail; v ? c.fillRect(x + .06, y, .88, 1) : c.fillRect(x, y + .06, 1, .88);
      c.fillStyle = C.belt; v ? c.fillRect(x + .13, y - .005, .74, 1.01) : c.fillRect(x - .005, y + .13, 1.01, .74);
      return;
    }
    // 曲がり角: 入口辺と出口辺が交わる角を中心にした円弧
    const cx = e.x + .5 - DX[a] * .5 + DX[b] * .5, cy = e.y + .5 - DY[a] * .5 + DY[b] * .5;
    const s = Math.atan2(-DY[b], -DX[b]), t = Math.atan2(DY[a], DX[a]);
    const ccw = ((t - s + 6.2832) % 6.2832) > Math.PI;
    for (const [w, col] of [[.88, C.rail], [.74, C.belt]]) { c.beginPath(); c.arc(cx, cy, .5, s, t, ccw); c.lineWidth = w; c.lineCap = 'butt'; c.strokeStyle = col; c.stroke(); }
  }

  drawMachine(g, e, dt) {
    const c = this.c, s = g.size(e), on = e.status === 'work', T = 6.2832;
    c.drawImage(sprite('build', e.type), e.x, e.y, s, s);
    if (on) e.spin = (e.spin || 0) + dt * g.power.sat * (g.has(e, 'speed') ? 1.5 : 1);
    const a = e.spin || 0, mx = e.x + s / 2, my = e.y + s / 2 - .03;
    if (e.type === 'golem') {
      // 両腕で交互に地面を掘る
      for (const q of [-1, 1]) {
        const k = Math.sin(a * 6 + (q > 0 ? 0 : Math.PI)), hx = mx + q * .68, hy = my + .2 + k * .24;
        c.strokeStyle = C.ink; c.lineWidth = .3; c.lineCap = 'round'; c.beginPath(); c.moveTo(mx + q * .5, my - .12); c.lineTo(hx, hy); c.stroke();
        c.strokeStyle = C.stoneD; c.lineWidth = .2; c.stroke(); disc(c, hx, hy, .2, C.stoneL, C.ink, .045);
      }
      rr(c, mx - .36, my - .4, .72, .28, .12, '#2b2838', C.ink, .03);
      if (e.boost > 0) for (const q of [-1, 1]) leaf(c, mx + q * .12, my - .52, q * .6, .17, '#7ed065');   // 肥料が効いている間は芽が出る
      const eye = on ? '#8ff5d2' : '#5d6b73';
      disc(c, mx - .16, my - .26, .075, eye); disc(c, mx + .16, my - .26, .075, eye);
      if (e.item) c.drawImage(sprite('item', e.item), mx - .25, my + .02, .5, .5);
    } else if (e.type === 'still') {
      const cx = e.x + .92, cy = e.y + 1, col = LIQUID[e.recipe];
      if (col) {
        disc(c, cx, cy, .31, col); c.globalAlpha = .55;
        if (on) for (let i = 0; i < 3; i++) { const t = (a * 1.3 + i / 3) % 1; disc(c, cx + Math.cos(i * 2.1 + e.id) * .16, cy + .16 - t * .3, .04 + .05 * t, '#fff'); }
        c.globalAlpha = 1;
        const h = .3 * Math.min(1, e.busy ? e.prog : e.out / 4); c.fillStyle = col; c.fillRect(e.x + 1.51, e.y + 1.61 - h, .3, h);
        c.drawImage(sprite('item', e.recipe), e.x + .08, e.y + 1.4, .5, .5);
      }
      if (on && dt && Math.random() < dt * 1.2) this.puffs.push({ x: e.x + 1.62, y: e.y + .4, t: 0 });
    } else if (e.type === 'cauldron') {
      const col = LIQUID[e.recipe], cy = my + .01;
      if (col) {
        disc(c, mx, cy, .9, col);
        c.save(); c.beginPath(); c.arc(mx, cy, .9, 0, T); c.clip();
        c.strokeStyle = 'rgba(255,255,255,.32)'; c.lineWidth = .07; c.lineCap = 'round';
        for (let i = 0; i < 3; i++) { const q = a * 1.6 + i * 2.09; c.beginPath(); c.arc(mx, cy, .76, q, q + 1.1); c.stroke(); }
        if (on) for (let i = 0; i < 6; i++) { const t = (a * .9 + i * .37) % 1, q = i * 2.4 + Math.floor(a * .9 + i * .37); disc(c, mx + Math.cos(q) * .72, cy + Math.sin(q) * .72, .05 + t * .09, `rgba(255,255,255,${.6 * (1 - t)})`); }
        c.restore();
        disc(c, mx, cy, .56, 'rgba(36,31,51,.35)'); c.drawImage(sprite('item', e.recipe), mx - .5, cy - .5, 1, 1);
        if (e.busy) { c.beginPath(); c.arc(mx, my - .01, .99, -T / 4, -T / 4 + e.prog * T); c.strokeStyle = C.brassL; c.lineWidth = .1; c.lineCap = 'butt'; c.stroke(); }
        if (on && dt && Math.random() < dt * 1.2) this.puffs.push({ x: mx + (Math.random() - .5), y: my - .5, t: 0, col });
      }
    } else if (e.type === 'reactor') {
      if (on) { disc(c, mx, my, .54, `rgba(150,105,240,${.35 + .15 * Math.sin(a * 4)})`); disc(c, mx, my, .36, 'rgba(205,175,255,.45)'); }
      const f = on ? Math.sin(a * 3) * .05 : .04;
      c.globalAlpha = e.fuel > 0 || e.crystal > 0 ? 1 : .35; c.drawImage(sprite('item', 'crystal'), mx - .42, my - .44 + f, .84, .84); c.globalAlpha = 1;
      if (on) for (let i = 0; i < 3; i++) disc(c, mx + Math.cos(a * 2 + i * 2.09) * .6, my + Math.sin(a * 2 + i * 2.09) * .6, .06, '#e3d3ff');
    } else if (e.type === 'sprayer') {
      const k = e.active || (e.stock ? e.kind : null);
      if (k) { disc(c, mx, my, .37, LIQUID[k]); c.drawImage(sprite('item', k), mx - .32, my - .32, .64, .64); }
      if (e.active) { c.beginPath(); c.arc(mx, my, .47, -T / 4, -T / 4 + T * Math.max(0, e.left) / SPRAY_TIME); c.strokeStyle = C.paper; c.lineWidth = .07; c.stroke(); }
    }
    if (e.type === 'hub') { c.save(); c.translate(e.x + 2, e.y + 1.31); c.scale(1.08, 1.08); ITEM_ART[g.order().item](c); c.restore(); }
    if (EMITS[e.type]) this.portArrow(e.x, e.y, s, e.dir);
  }

  // 噴霧塔の霧。範囲の四角を薄く塗り、外へ広がる輪を重ねる
  drawMist(e) {
    const c = this.c, r = SPRAY_RANGE, x = e.x - r, y = e.y - r, s = 2 + r * 2, col = LIQUID[e.active], t = (this.t * .35) % 1;
    c.globalAlpha = .13; rr(c, x, y, s, s, 1.2, col);
    c.globalAlpha = .4 * (1 - t); const q = s * t; rr(c, e.x + 1 - q / 2, e.y + 1 - q / 2, q, q, 1.2 * t, null, col, .14);
    c.globalAlpha = 1;
  }
  portArrow(x, y, s, d) {
    const c = this.c, px = x + s / 2 + DX[d] * (s / 2 - .08), py = y + s / 2 + DY[d] * (s / 2 - .08);
    c.save(); c.translate(px, py); c.rotate(d * Math.PI / 2);
    poly(c, [[-.12, -.24], [.14, 0], [-.12, .24]], C.brassL, C.ink, .045); c.restore();
  }

  drawPuffs(dt) {
    this.puffs = this.puffs.filter(p => (p.t += dt) < 1.6).slice(-200);
    for (const p of this.puffs) {
      this.c.globalAlpha = .45 * (1 - p.t / 1.6);
      disc(this.c, p.x + p.t * .25, p.y - p.t * .7, .09 + p.t * .16, p.col || '#f1eef8');
    }
    this.c.globalAlpha = 1;
  }

  // 人の対応が要る状態だけを知らせる
  drawAlert(g, e) {
    const s = g.size(e);
    let sym = null;
    if (e.status === 'norecipe' && e.type === 'cauldron') sym = ['?', C.brassL, C.ink];
    else if (e.status === 'full') sym = ['■', C.red, '#fff'];
    else if (e.status === 'noinput') sym = ['…', '#fff', C.ink];
    else if (e.status === 'waste') sym = ['', C.red, '#fff'];
    if (!sym) return;
    const c = this.c, x = e.x + s - .22, y = e.y + .2;
    disc(c, x, y, .25, sym[1], C.ink, .045);
    if (e.status === 'waste') { c.drawImage(sprite('item', 'dregs'), x - .18, y - .18, .36, .36); return; }
    c.fillStyle = sym[2]; c.font = '700 .34px "BIZ UDPGothic",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (sym[0] === '■') c.fillRect(x - .09, y - .09, .18, .18); else c.fillText(sym[0], x, y + .01);
  }

  outline(x, y, s, col) { rr(this.c, x - .04, y - .04, s + .08, s + .08, .12, null, col, Math.max(.06, 2.5 / this.cam.z)); }

  sprayArea(g, x, y) {
    rr(this.c, x - SPRAY_RANGE, y - SPRAY_RANGE, 2 + SPRAY_RANGE * 2, 2 + SPRAY_RANGE * 2, .3, 'rgba(240,207,128,.1)', C.brassL, 2 / this.cam.z);
    for (const o of g.sprayTargets(x, y)) this.outline(o.x, o.y, g.size(o), C.brassL);
  }

  drawSelection(g, ui) {
    if (ui.selected && ui.selected.type === 'sprayer') this.sprayArea(g, ui.selected.x, ui.selected.y);
    if (ui.selected) this.outline(ui.selected.x, ui.selected.y, g.size(ui.selected), '#8ff5d2');
    const e = ui.hover;
    if (!e) return;
    if (ui.tool === 'remove') { if (e.type !== 'hub') { this.outline(e.x, e.y, g.size(e), C.red); } }
    else if (!ui.tool && e !== ui.selected) this.outline(e.x, e.y, g.size(e), '#fff');
    if (e.type === 'portal' && e.mode === 'in' && e.link) {
      const c = this.c; c.setLineDash([.2, .15]); c.strokeStyle = C.brassL; c.lineWidth = .08; c.beginPath();
      c.moveTo(e.x + .5, e.y + .5); c.lineTo(e.link.x + .5, e.link.y + .5); c.stroke(); c.setLineDash([]);
    }
  }

  // 複製の範囲選択と、貼り付け前の下書き
  drawPlan(g, ui) {
    const c = this.c, lw = 2 / this.cam.z;
    if (ui.line) {
      for (const p of ui.line.parts) {
        if (p.state === 'bad') { rr(c, p.x, p.y, 1, 1, .1, 'rgba(216,67,63,.6)', C.red, lw); continue; }
        if (p.state !== 'keep') {
          c.globalAlpha = .8;
          this.drawBelt(g, { x: p.x, y: p.y, dir: p.dir, shape: p.from, shapeV: g.version });
          const [px, py, a] = this.path(p.from, p.dir, .5); chevron(c, p.x + px, p.y + py, a);
          c.globalAlpha = 1;
        }
        c.fillStyle = ui.line.why ? 'rgba(216,67,63,.3)' : p.state === 'turn' ? 'rgba(240,207,128,.5)' : 'rgba(143,245,210,.22)';
        c.fillRect(p.x, p.y, 1, 1);
      }
      for (const e of [ui.line.source && ui.line.source.ent, ui.line.to]) if (e) this.outline(e.x, e.y, g.size(e), '#8ff5d2');
      if (ui.line.source) this.portArrow(ui.line.source.ent.x, ui.line.source.ent.y, g.size(ui.line.source.ent), ui.line.source.dir);
    }
    if (ui.erase) { const r = ui.erase; rr(c, r.x, r.y, r.s, r.s, .1, 'rgba(216,67,63,.3)', C.red, lw); return; }
    if (ui.select) {
      const s = ui.select, x = Math.min(s.x0, s.x1), y = Math.min(s.y0, s.y1), w = Math.abs(s.x1 - s.x0) + 1, h = Math.abs(s.y1 - s.y0) + 1;
      rr(c, x, y, w, h, .1, 'rgba(143,245,210,.14)', '#8ff5d2', lw);
      for (const e of g.ents) { const q = g.size(e); if (e.type !== 'hub' && e.x < x + w && e.x + q > x && e.y < y + h && e.y + q > y) rr(c, e.x, e.y, q, q, .1, 'rgba(143,245,210,.25)', '#8ff5d2', lw / 2); }
    }
    const p = ui.paste;
    if (!p) return;
    for (const e of p.parts) {
      const s = BUILDINGS[e.type].size;
      c.globalAlpha = e.state === 'skip' ? .25 : .75;
      if (s === 1) this.rot(e.type === 'portal' ? 'portal' + e.mode : e.type, e.x, e.y, e.dir);
      else { c.drawImage(sprite('build', e.type), e.x, e.y, s, s); if (EMITS[e.type]) this.portArrow(e.x, e.y, s, e.dir); }
      const k = e.recipe || e.filter || e.item, q = s === 1 ? .46 : s / 3;
      if (k) c.drawImage(sprite('item', k), e.x + (s - q) / 2, e.y + (s - q) / 2, q, q);
      c.globalAlpha = 1;
      if (e.state === 'bad') { c.fillStyle = 'rgba(216,67,63,.6)'; c.fillRect(e.x, e.y, s, s); }
    }
    rr(c, p.x, p.y, p.w, p.h, .1, p.why && !p.done ? 'rgba(216,67,63,.1)' : 'rgba(143,245,210,.12)', p.why && !p.done ? C.red : '#8ff5d2', lw);
  }

  drawGhost(g, ui) {
    this.drawPlan(g, ui);
    const h = ui.ghost;
    if (!h) return;
    const c = this.c, s = BUILDINGS[h.type].size;
    if (h.type === 'sprayer') this.sprayArea(g, h.x, h.y);
    c.globalAlpha = .75;
    if (s === 1) this.rot(h.type === 'portal' ? 'portal' + h.mode : h.type, h.x, h.y, h.dir);
    else {
      c.drawImage(sprite('build', h.type), h.x, h.y, s, s);
      if (EMITS[h.type]) this.portArrow(h.x, h.y, s, h.dir);
    }
    c.globalAlpha = 1;
    rr(c, h.x, h.y, s, s, .1, h.bad ? 'rgba(210,69,47,.38)' : 'rgba(143,245,210,.2)', h.bad ? C.red : '#8ff5d2', 2 / this.cam.z);
    if (h.type === 'portal' && h.mode === 'in') {
      c.fillStyle = 'rgba(240,207,128,.4)';
      for (let i = 1; i <= PORTAL_RANGE; i++) c.fillRect(h.x + DX[h.dir] * i + .3, h.y + DY[h.dir] * i + .3, .4, .4);
    }
  }
}
