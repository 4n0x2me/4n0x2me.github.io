'use strict';
// 品物と設備の絵。画像ファイルは使わず、すべて図形で描く。
// 座標は「1マス=1」。sprite() が拡大済みの画像をキャッシュする。

const C = {
  ink: '#241f33', paper: '#f4f1e4', brass: '#d3a344', brassL: '#f0cf80', brassD: '#8a6425',
  copper: '#c8764a', copperL: '#eba679', copperD: '#7d4128', stone: '#8d8a9c', stoneL: '#b3b0c0', stoneD: '#5b586c',
  wood: '#7a5636', woodL: '#9c7248', woodD: '#4a3324', iron: '#3b384a', ironL: '#625e76', violet: '#8a63d2',
  belt: '#523a28', rail: '#96703f', red: '#d8433f', moss: '#7fa35f', shadow: 'rgba(16,20,28,.34)',
};
// 液体の色。大釜の中身・蒸留器の窓・霧に使う
const LIQUID = {
  greenEx: '#5cc46a', redEx: '#e2503c', bottle: '#cfe9ea', quint: '#b8e6ff', stardust: '#f3dc7a', fertilizer: '#8d6b3d',
  heal: '#4fd07a', fire: '#ff7a2e', haste: '#4cc3f0', bounty: '#f2bf30', elixir: '#c86bf0',
};

function rr(c, x, y, w, h, r, fill, stroke, lw) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.04; c.stroke(); }
}
function disc(c, x, y, r, fill, stroke, lw) {
  c.beginPath(); c.arc(x, y, r, 0, 6.2832);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.04; c.stroke(); }
}
function poly(c, pts, fill, stroke, lw) {
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.04; c.lineJoin = 'round'; c.stroke(); }
}

// ---- 品物(中心0,0・幅およそ1) ----
const ITEM_ART = {
  herb: c => {
    c.strokeStyle = C.ink; c.lineWidth = .1; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, .42); c.lineTo(0, -.1); c.stroke();
    for (const [x, y, a, col] of [[-.2, .1, -.7, '#4f9e4a'], [.2, .1, .7, '#4f9e4a'], [0, -.18, 0, '#7ed065']]) leaf(c, x, y, a, .3, col);
  },
  redcap: c => {
    rr(c, -.13, -.02, .26, .42, .1, '#f3e6cf', C.ink, .06);
    c.beginPath(); c.arc(0, .04, .42, Math.PI, 0); c.closePath(); c.fillStyle = '#e04a34'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
    disc(c, -.18, -.12, .07, '#ffe9c9'); disc(c, .08, -.22, .08, '#ffe9c9'); disc(c, .24, -.06, .05, '#ffe9c9');
  },
  crystal: c => {
    poly(c, [[-.4, .3], [-.3, -.08], [-.12, .3]], '#7a55c4', C.ink, .06); poly(c, [[.4, .3], [.32, -.14], [.1, .3]], '#7a55c4', C.ink, .06);
    poly(c, [[-.18, .36], [-.18, -.2], [0, -.44], [.18, -.2], [.18, .36]], '#a27cf0', C.ink, .06); poly(c, [[-.1, .28], [-.1, -.16], [0, -.3], [0, .28]], '#d9c6ff');
  },
  sand: c => {
    c.beginPath(); c.moveTo(-.44, .28); c.quadraticCurveTo(-.2, -.36, .04, -.26); c.quadraticCurveTo(.26, -.14, .44, .28); c.closePath();
    c.fillStyle = '#efe3c0'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
    for (const [x, y] of [[-.12, 0], [.1, -.05], [0, .16], [.22, .15], [-.24, .18]]) disc(c, x, y, .035, '#b79f68');
  },
  greenEx: c => drop(c, LIQUID.greenEx, '#c4f3bd'),
  redEx: c => drop(c, LIQUID.redEx, '#ffb9a3'),
  bottle: c => flask(c, 'round', null),
  quint: c => {
    star(c, 0, 0, .46, 4, .3); c.fillStyle = '#7fcdf5'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
    star(c, 0, 0, .28, 4, .35); c.fillStyle = '#f2fcff'; c.fill();
  },
  stardust: c => {
    for (const [x, y, r] of [[-.16, .12, .3], [.2, -.14, .24], [.24, .28, .15]]) { star(c, x, y, r, 5, .46); c.fillStyle = '#f7dc6a'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .05; c.lineJoin = 'round'; c.stroke(); }
  },
  dregs: c => {
    c.beginPath(); c.moveTo(-.44, .3); c.bezierCurveTo(-.46, .02, -.26, .04, -.2, -.12); c.bezierCurveTo(-.12, -.34, .14, -.34, .2, -.1); c.bezierCurveTo(.26, .06, .46, .02, .44, .3); c.closePath();
    c.fillStyle = '#6d6259'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
    disc(c, -.08, -.02, .07, '#a89a86'); disc(c, .16, .14, .05, '#a89a86'); disc(c, -.22, .17, .05, '#443b36');
  },
  fertilizer: c => {
    c.beginPath(); c.moveTo(-.2, -.24); c.bezierCurveTo(-.46, 0, -.44, .42, -.28, .42); c.lineTo(.28, .42); c.bezierCurveTo(.44, .42, .46, 0, .2, -.24); c.lineTo(.27, -.42); c.lineTo(-.27, -.42); c.closePath();
    c.fillStyle = '#c79a5e'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
    rr(c, -.22, -.29, .44, .09, .04, '#7a4f28'); leaf(c, -.08, .12, -.5, .17, '#4f9e4a'); leaf(c, .1, .12, .5, .17, '#7ed065');
  },
  heal: c => { flask(c, 'round', LIQUID.heal); c.fillStyle = '#fff'; c.fillRect(-.045, .02, .09, .27); c.fillRect(-.135, .11, .27, .09); },
  fire: c => { flask(c, 'cone', LIQUID.fire); c.beginPath(); c.moveTo(0, -.06); c.quadraticCurveTo(.17, .16, .07, .28); c.lineTo(-.07, .28); c.quadraticCurveTo(-.17, .16, 0, -.06); c.fillStyle = '#ffe58a'; c.fill(); },
  haste: c => { flask(c, 'tall', LIQUID.haste); poly(c, [[.05, -.1], [-.1, .13], [0, .13], [-.05, .33], [.11, .07], [.01, .07]], '#fff'); },
  bounty: c => { flask(c, 'square', LIQUID.bounty); leaf(c, -.09, .14, -.5, .17, '#4f8f36'); leaf(c, .09, .14, .5, .17, '#4f8f36'); },
  elixir: c => {
    flask(c, 'heart', LIQUID.elixir); star(c, 0, .06, .16, 4, .35); c.fillStyle = '#fff'; c.fill();
    rr(c, -.17, -.47, .34, .13, .04, C.brass, C.ink, .05);
  },
};
function star(c, x, y, r, n, inner) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  c.closePath();
}
function leaf(c, x, y, ang, r, col) {
  c.save(); c.translate(x, y); c.rotate(ang); c.beginPath(); c.moveTo(0, r * .8); c.quadraticCurveTo(-r, 0, 0, -r); c.quadraticCurveTo(r, 0, 0, r * .8);
  c.fillStyle = col; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .05; c.stroke(); c.restore();
}
function drop(c, col, hi) {
  c.beginPath(); c.moveTo(0, -.44); c.bezierCurveTo(.1, -.2, .34, -.02, .34, .14); c.arc(0, .14, .34, 0, Math.PI); c.bezierCurveTo(-.34, -.02, -.1, -.2, 0, -.44); c.closePath();
  c.fillStyle = col; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
  c.beginPath(); c.ellipse(-.13, .12, .07, .13, .3, 0, 6.2832); c.fillStyle = hi; c.fill();
}
// 薬ごとに瓶の形を変え、色が見分けにくい人にも区別できるようにする
function flaskPath(c, shape) {
  const P = {
    round: () => { c.moveTo(-.1, -.3); c.lineTo(-.1, -.16); c.arc(0, .13, .31, -1.9, -1.24, true); c.lineTo(.1, -.3); },
    cone: () => { c.moveTo(-.1, -.3); c.lineTo(-.1, -.12); c.lineTo(-.37, .34); c.quadraticCurveTo(-.38, .43, -.28, .43); c.lineTo(.28, .43); c.quadraticCurveTo(.38, .43, .37, .34); c.lineTo(.1, -.12); c.lineTo(.1, -.3); },
    tall: () => { c.moveTo(-.09, -.3); c.lineTo(-.09, -.22); c.quadraticCurveTo(-.2, -.18, -.2, -.05); c.lineTo(-.2, .36); c.quadraticCurveTo(-.2, .44, -.12, .44); c.lineTo(.12, .44); c.quadraticCurveTo(.2, .44, .2, .36); c.lineTo(.2, -.05); c.quadraticCurveTo(.2, -.18, .09, -.22); c.lineTo(.09, -.3); },
    square: () => { c.moveTo(-.1, -.3); c.lineTo(-.1, -.17); c.lineTo(-.32, -.12); c.lineTo(-.32, .43); c.lineTo(.32, .43); c.lineTo(.32, -.12); c.lineTo(.1, -.17); c.lineTo(.1, -.3); },
    heart: () => { c.moveTo(-.09, -.34); c.lineTo(-.09, -.24); c.bezierCurveTo(-.5, -.34, -.5, .16, 0, .46); c.bezierCurveTo(.5, .16, .5, -.34, .09, -.24); c.lineTo(.09, -.34); },
  };
  c.beginPath(); P[shape](); c.closePath();
}
function flask(c, shape, col) {
  flaskPath(c, shape); c.fillStyle = '#dff1f1'; c.fill();
  if (col) { c.save(); flaskPath(c, shape); c.clip(); c.fillStyle = col; c.fillRect(-.5, -.1, 1, .6); c.fillStyle = 'rgba(255,255,255,.45)'; c.fillRect(-.5, -.1, 1, .05); c.restore(); }
  flaskPath(c, shape); c.strokeStyle = C.ink; c.lineWidth = .06; c.lineJoin = 'round'; c.stroke();
  if (shape !== 'heart') rr(c, -.13, -.45, .26, .17, .04, '#b98552', C.ink, .05);
}

// ---- 設備(左上0,0) ----
function slab(c, s, col, light, dark) {
  rr(c, .08, .13, s - .1, s - .1, .16, C.shadow);
  rr(c, .05, .05, s - .1, s - .1, .15, dark, C.ink, .045);
  rr(c, .07, .06, s - .14, s - .2, .13, col);
  rr(c, .12, .08, s - .24, .06, .03, light);
}
function studs(c, s, col) { for (const x of [.2, s - .2]) for (const y of [.21, s - .28]) disc(c, x, y, .05, col, C.ink, .025); }

const BUILD_ART = {
  // 石のゴーレム。目と腕は render.js で動かす
  golem: c => {
    rr(c, .08, .13, 1.9, 1.9, .16, C.shadow);
    c.fillStyle = 'rgba(58,40,28,.55)'; c.beginPath(); c.ellipse(1, 1.1, .92, .82, 0, 0, 6.2832); c.fill();
    rr(c, .4, .3, 1.2, 1.36, .42, C.stoneD, C.ink, .05); rr(c, .44, .32, 1.12, 1.18, .4, C.stone); rr(c, .6, .37, .8, .1, .05, C.stoneL);
    for (const [x, y, r] of [[.58, .56, .13], [.72, .44, .1], [1.42, 1.3, .12]]) disc(c, x, y, r, C.moss);
    c.strokeStyle = C.stoneD; c.lineWidth = .035; c.beginPath(); c.moveTo(1.3, .5); c.lineTo(1.2, .64); c.lineTo(1.28, .74); c.stroke();
    rr(c, .64, .57, .72, .28, .12, '#2b2838', C.ink, .03); disc(c, .84, .71, .075, '#8ff5d2'); disc(c, 1.16, .71, .075, '#8ff5d2');
  },
  still: c => {
    slab(c, 2, C.wood, C.woodL, C.woodD); studs(c, 2, C.brass);
    c.strokeStyle = C.ink; c.lineWidth = .24; c.lineCap = 'round'; c.beginPath(); c.moveTo(1, .5); c.quadraticCurveTo(1.72, .3, 1.66, 1.2); c.stroke();
    c.strokeStyle = C.copperL; c.lineWidth = .15; c.stroke();
    disc(c, .92, 1, .66, C.copperD, C.ink, .05); disc(c, .92, .97, .59, C.copper); disc(c, .74, .74, .15, C.copperL);
    disc(c, .92, 1, .36, '#2b2030', C.brass, .07);
    rr(c, 1.48, 1.22, .36, .42, .08, '#dff1f1', C.ink, .045);
  },
  cauldron: c => {
    slab(c, 3, C.stone, C.stoneL, C.stoneD); studs(c, 3, C.brass);
    c.strokeStyle = C.stoneD; c.lineWidth = .04; c.beginPath(); for (const q of [[.1, .9, .5, .9], [2.5, .8, 2.9, .8], [.1, 2, .45, 2], [2.55, 2.1, 2.9, 2.1], [.9, .1, .9, .4], [2.1, 2.5, 2.1, 2.85]]) { c.moveTo(q[0], q[1]); c.lineTo(q[2], q[3]); } c.stroke();
    disc(c, 1.5, 1.52, 1.2, C.shadow); disc(c, 1.5, 1.46, 1.17, C.iron, C.ink, .06); disc(c, 1.5, 1.46, 1.05, C.ironL); disc(c, 1.5, 1.48, .93, '#1c1927', C.ink, .04);
    for (const x of [.27, 2.73]) { disc(c, x, 1.46, .2, null, C.ink, .16); disc(c, x, 1.46, .2, null, C.brass, .08); }
  },
  reactor: c => {
    slab(c, 2, C.stoneD, C.stone, '#3d3a4d'); studs(c, 2, C.violet);
    disc(c, 1, .97, .7, '#2a2440', C.ink, .05); disc(c, 1, .97, .6, null, C.brass, .06);
    c.strokeStyle = C.brassD; c.lineWidth = .035; star(c, 1, .97, .58, 3, .5); c.stroke();
  },
  sprayer: c => {
    slab(c, 2, '#4f6f78', '#7fa1a8', '#2f474f'); studs(c, 2, C.brass);
    for (let i = 0; i < 4; i++) { c.save(); c.translate(1, .97); c.rotate(i * Math.PI / 2 + Math.PI / 4); rr(c, .4, -.1, .46, .2, .05, C.brass, C.ink, .04); c.restore(); }
    disc(c, 1, .97, .58, C.brassD, C.ink, .05); disc(c, 1, .96, .52, C.brass); disc(c, 1, .97, .4, '#20303a', C.ink, .04);
  },
  hub: c => {
    rr(c, .12, .22, 3.86, 3.8, .14, C.shadow);
    rr(c, .04, .04, 3.92, 3.92, .14, C.woodD, C.ink, .05); rr(c, .14, .12, 3.72, 3.7, .1, C.wood);
    // 瓦屋根
    c.save(); c.beginPath(); c.roundRect(.26, .24, 3.48, 2.42, .08); c.clip(); c.fillStyle = '#4b3f86'; c.fillRect(0, 0, 4, 3);
    for (let y = 0; y < 6; y++) for (let x = -1; x < 9; x++) disc(c, x * .5 + (y % 2) * .25 + .1, .2 + y * .42, .27, (x * 3 + y * 5) % 4 ? '#5a4d9c' : '#6c5fb2', '#362d66', .035);
    c.restore(); rr(c, .26, .24, 3.48, 2.42, .08, null, C.ink, .045);
    // 日よけ
    for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(.2 + i * .45, 2.62); c.lineTo(.65 + i * .45, 2.62); c.lineTo(.65 + i * .45, 2.92); c.arc(.425 + i * .45, 2.92, .225, 0, Math.PI); c.closePath(); c.fillStyle = i % 2 ? C.paper : '#b8433f'; c.fill(); c.strokeStyle = C.ink; c.lineWidth = .035; c.stroke(); }
    // 看板。中の絵は、いまの依頼の品目を render.js で描く
    disc(c, 2, 1.34, .84, C.brassD, C.ink, .05); disc(c, 2, 1.32, .77, C.paper, C.brass, .06);
    rr(c, 1.02, 3.22, 1.96, .54, .06, C.paper, C.ink, .04);
    c.fillStyle = C.ink; c.font = '700 .38px "BIZ UDPMincho","Yu Mincho",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('交易所', 2, 3.505);
  },
  // 以下は右向き。描画時に回転させる
  splitter: c => {
    hood(c, C.brass, C.brassD);
    c.strokeStyle = C.ink; c.lineWidth = .08; c.lineCap = 'round'; c.beginPath();
    c.moveTo(.24, .5); c.lineTo(.74, .5); c.moveTo(.42, .5); c.lineTo(.5, .28); c.moveTo(.42, .5); c.lineTo(.5, .72); c.stroke();
    tri(c, .8, .5, 0); tri(c, .51, .22, 3); tri(c, .51, .78, 1);
    inlet(c);
  },
  sorter: c => {
    hood(c, '#a78be0', '#5b4397'); inlet(c);
    tri(c, .9, .5, 0); tri(c, .5, .1, 3); tri(c, .5, .9, 1);
    disc(c, .5, .5, .29, C.paper, C.ink, .04);
  },
  portalin: c => { c.fillStyle = C.belt; c.fillRect(0, .13, .4, .74); circle(c, '#7a55e0', '#d5c2ff'); tri(c, .52, .5, 0, '#fff'); },
  portalout: c => { c.fillStyle = C.belt; c.fillRect(.6, .13, .4, .74); circle(c, '#1f9a94', '#aef3e6'); tri(c, .52, .5, 0, '#fff'); },
  belt: c => {
    c.fillStyle = C.rail; c.fillRect(0, .06, 1, .88); c.fillStyle = C.belt; c.fillRect(0, .13, 1, .74);
    for (const x of [.25, .75]) chevron(c, x, .5, 0);
  },
  remove: c => {
    rr(c, .1, .1, .8, .8, .12, C.red, C.ink, .05);
    c.strokeStyle = '#fff'; c.lineWidth = .13; c.lineCap = 'round'; c.beginPath(); c.moveTo(.32, .32); c.lineTo(.68, .68); c.moveTo(.68, .32); c.lineTo(.32, .68); c.stroke();
  },
};
// 分岐器と選別器の入口。ベルトが差し込まれた形にして、中へ向かう緑の矢印を付ける
function inlet(c) {
  c.fillStyle = C.ink; c.fillRect(0, .13, .25, .74);
  c.fillStyle = C.belt; c.fillRect(0, .17, .21, .66);
  poly(c, [[.03, .3], [.19, .5], [.03, .7]], '#8ff5d2', C.ink, .035);
}
function circle(c, col, hi) {
  disc(c, .5, .5, .47, C.stoneD, C.ink, .04); disc(c, .5, .5, .4, col); disc(c, .5, .5, .33, null, hi, .035);
  for (let i = 0; i < 6; i++) disc(c, .5 + Math.cos(i * 1.047) * .37, .5 + Math.sin(i * 1.047) * .37, .035, hi);
}
function hood(c, col, dark) {
  c.fillStyle = C.belt; c.fillRect(0, .13, 1, .74);
  rr(c, .04, .04, .92, .92, .16, dark, C.ink, .04); rr(c, .08, .06, .84, .82, .14, col);
}
function tri(c, x, y, d, col) {
  const s = .1, a = [[s, 0], [-s * .7, s], [-s * .7, -s]];
  poly(c, a.map(([px, py]) => { for (let i = 0; i < d; i++) [px, py] = [-py, px]; return [x + px, y + py]; }), col || C.ink);
}
function chevron(c, x, y, ang) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.strokeStyle = '#b48b55'; c.lineWidth = .07; c.lineCap = 'butt'; c.lineJoin = 'miter';
  c.beginPath(); c.moveTo(-.07, -.17); c.lineTo(.07, 0); c.lineTo(-.07, .17); c.stroke(); c.restore();
}

const sprites = {};
function sprite(kind, name) {
  const key = kind + name;
  if (sprites[key]) return sprites[key];
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  if (kind === 'item') {
    cv.width = cv.height = 64; c.translate(32, 32); c.scale(60, 60); ITEM_ART[name](c);
  } else {
    const s = BUILDINGS[name] ? BUILDINGS[name].size : 1, px = 96;
    cv.width = cv.height = s * px; c.scale(px, px); BUILD_ART[name](c);
  }
  return (sprites[key] = cv);
}
// DOM用のアイコン
function icon(kind, name, size) {
  const src = sprite(kind, name), cv = document.createElement('canvas');
  cv.width = cv.height = size * 2; cv.style.width = cv.style.height = size + 'px'; cv.className = 'ico';
  cv.setAttribute('aria-hidden', 'true');
  cv.getContext('2d').drawImage(src, 0, 0, size * 2, size * 2);
  return cv;
}
