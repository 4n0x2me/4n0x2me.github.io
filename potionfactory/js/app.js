'use strict';
// 入力・画面・保存・ゲームループ

const $ = id => document.getElementById(id);
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const gold = n => Math.floor(n).toLocaleString('ja-JP') + ' G';
const SAVE_KEY = 'kobin-to-ogama-v1';

let game, R;
const ui = { tool: null, dir: 0, hover: null, selected: null, ghost: null, speed: 1, lastSpeed: 1, panel: null, lastRecipe: null, mouse: null, sound: true, plan: null, paste: null, select: null, line: null, lastPaste: null };
const MODES = { remove: 1, copy: 1, paste: 1 };   // 設備を持たない道具

// ---- 音 ----
let ac = null;
function beep(freq, dur, type, vol, delay) {
  if (!ui.sound) return;
  try {
    ac = ac || new AudioContext();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + (delay || 0);
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || .03, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  } catch { /* 音が出せない環境では無音で続ける */ }
}
const sfx = {
  place: () => beep(190, .07, 'square', .035), remove: () => beep(110, .1, 'sawtooth', .03), bad: () => beep(90, .14, 'square', .03),
  done: () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .28, 'triangle', .09, i * .11)),
};

function toast(text, cls, ms) {
  const box = $('toasts');
  for (const t of box.children) if (t.textContent === text) return;
  const t = el('div', { className: 'toast ' + (cls || ''), textContent: text });
  box.append(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), ms || 2200);
  return t;
}

// ---- 保存 ----
function save(quiet) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...game.save(), sound: ui.sound })); if (!quiet) toast('保存しました'); }
  catch { toast('保存できませんでした。ブラウザの保存領域を確認してください', '', 4000); }
}
// 自動保存と同じ中身を、日時つきの名前のファイルにして渡す
function exportSave() {
  const t = new Date(), p = n => String(n).padStart(2, '0');
  const name = `kobin-to-ogama-${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(game.save())], { type: 'application/json' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast(`${name} に書き出しました`, '', 4000);
}
// ファイルを選ぶ → 中身を見せて確認 → 入れ替え
function importButton() {
  const btn = el('button', { textContent: 'ファイルから読み込む' });
  const pick = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  btn.onclick = () => pick.click();
  pick.onchange = async () => {
    const f = pick.files[0]; pick.value = '';
    if (!f) return;
    let g;
    try { g = Game.fromText(await f.text()); }
    catch (err) { console.warn(err); toast('読み込めませんでした。このゲームで書き出したファイルを選んでください', '', 5000); sfx.bad(); return; }
    const old = $('importAsk'); if (old) old.remove();
    const ask = el('div', { className: 'recipes', id: 'importAsk' },
      el('p', { textContent: `読み込む工房: 依頼 No.${g.orderIdx + 1}、${gold(g.money)}、設備${g.ents.length - 1}個` }),
      el('p', { textContent: 'いまの工房と入れ替わります。残したいときは、先に「ファイルに書き出す」を押してください。' }),
      el('div', { className: 'acts' }, el('button', { textContent: 'やめる', onclick: () => ask.remove() }),
        el('button', { textContent: '入れ替える', className: 'danger', onclick: () => { startGame(g); save(true); toast('読み込みました'); } })));
    btn.parentNode.after(ask);
    ask.scrollIntoView({ block: 'nearest' });
  };
  return [btn, pick];
}
function startGame(g) {
  game = g; ui.selected = ui.hover = ui.ghost = ui.plan = ui.lastPaste = null;
  // 交易所と、最初の目標になる一番近い薬草の群生地の両方が見える位置から始める
  let near = null;
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) if (game.ore[y * MAP + x] === 'herb') {
    const d = Math.hypot(x - MAP / 2, y - MAP / 2); if (!near || d < near.d) near = { x, y, d };
  }
  const t = 1.25 / 2;
  R.cam = { x: MAP / 2 + (near.x - MAP / 2) * t, y: MAP / 2 + (near.y - MAP / 2) * t, z: window.innerWidth < 700 ? 22 : 36 };
  R.floats = []; R.puffs = [];
  R.bakeTerrain(game);
  setTool(null); closePanel(); buildToolbar(); drawOrder(); hud();
}

// ---- ツールバー ----
function buildToolbar() {
  const bar = $('toolbar'); bar.textContent = '';
  [...TOOLBAR, 'remove'].forEach((id, i) => {
    const b = BUILDINGS[id], ok = !b || game.unlocked(id);
    const btn = el('button', { disabled: !ok, title: ok ? '' : `依頼 No.${b.at} の達成で使えます` }, el('kbd', { textContent: (i + 1) % 10 }),
      icon('build', id === 'portal' ? 'portalin' : id, 34), el('span', { textContent: b ? b.name : '撤去' }), el('small', { textContent: !b ? '全額返却' : ok ? gold(game.cost(id)) : `No.${b.at}で解放` }));
    btn.dataset.tool = id;
    btn.onclick = () => { setTool(ui.tool === id ? null : id); btn.blur(); };
    btn.setAttribute('aria-pressed', ui.tool === id);
    bar.append(btn);
  });
}
function setTool(id) {
  if (id && !MODES[id] && !game.unlocked(id)) { toast(`依頼 No.${BUILDINGS[id].at} の達成で使えます`); return; }
  ui.tool = id;
  if (id && ui.panel === 'inspect') closePanel();
  for (const b of $('toolbar').children) b.setAttribute('aria-pressed', b.dataset.tool === id);
  $('copy').setAttribute('aria-pressed', id === 'copy' || id === 'paste');
  ui.paste = ui.select = null;
  $('view').style.cursor = id ? 'crosshair' : 'grab';
  updateGhost();
}

// 設備の説明。ベルトの運搬量と魔力炉の消費量は、実際の数値から求めて添える
function describe(type) {
  const d = BUILDINGS[type].desc;
  if (type === 'reactor') return `${d}フル稼働で毎分${60 / CRYSTAL_TIME}個の魔石を使う。`;
  return type === 'belt' ? `1本で毎分${Math.round(BELT_SPEED * game.mult('belt') / GAP * 60)}個まで運べる。${d}` : d;
}

function updateGhost() {
  if (!drag || drag.kind !== 'remove') ui.erase = null;
  if (!drag || drag.kind !== 'line') ui.line = null;
  ui.ghost = null;
  const tip = $('tip'); let text = '', bad = false;
  const m = ui.mouse;
  if (m) { const [wx, wy] = R.toWorld(m.x, m.y); ui.hover = game.at(Math.floor(wx), Math.floor(wy)); }
  if (drag && drag.kind === 'line' && m) [text, bad] = updateLine(m);
  else if (ui.erase) text = '撤去しています。代金は全額戻ります。';
  else if (ui.tool === 'remove') text = 'クリックかドラッグで撤去します。代金は全額戻ります。';
  else if (ui.tool === 'copy') text = ui.plan ? '複製したい範囲をドラッグで囲みます。前に選んだ範囲は V で貼り付けられます。' : '複製したい範囲をドラッグで囲みます。';
  else if (ui.tool === 'paste') [text, bad] = pasteTip(m);
  else if (ui.tool) {
    text = describe(ui.tool);
    const onMachine = ui.tool === 'belt' && ui.hover && !BELTLIKE[ui.hover.type];
    if (onMachine) text = ui.hover.type === 'hub' ? 'ベルトをここまで引くと納品できます。' : 'ここからドラッグすると、引いた方向が出口になります。';
    if (m && m.over && !onMachine) {
      const h = anchor(ui.tool, m.x, m.y);
      h.dir = placeDir(ui.tool, h.x, h.y);
      if (ui.tool === 'portal') h.mode = game.portalMode(h.x, h.y, h.dir);
      const why = game.whyNot(ui.tool, h.x, h.y);
      h.bad = !!why; ui.ghost = h;
      if (why) { text = why; bad = true; }
      else if (ui.tool === 'golem') { const o = game.oreUnder(h.x, h.y); text = `${ITEMS[o.item].name}を毎秒${game.golemRate(o.tiles).toFixed(2)}個採取(群生地 ${o.tiles}/4マス)`; }
      else if (ui.tool === 'portal') text = h.mode === 'in' ? '入口を置きます。黄色い印の範囲に出口を置いてください。' : '出口を置きます。';
    }
  } else if (ui.hover && ui.hover.type !== 'hub' && m && m.over) text = `${BUILDINGS[ui.hover.type].name}${ui.hover.status ? ' — ' + STATUS[ui.hover.status][0] : ''}`;
  if (tip.textContent !== text) tip.textContent = text;
  tip.className = bad ? 'bad' : '';
}
// 貼り付け先を更新し、案内文を返す。指を離しても、最後の位置に下書きを残す
function pasteTip(m) {
  const p = ui.plan;
  if (m && m.over) { const [wx, wy] = R.toWorld(m.x, m.y); ui.pasteAt = [Math.round(wx - p.w / 2), Math.round(wy - p.h / 2)]; }
  const c = ui.paste = game.checkPlan(p, ...ui.pasteAt);
  if (c.done) return ['複製する場所を選んでください。R で回転、Esc で終わり。', false];
  if (c.why) return [c.why + (c.why.startsWith('資金') ? `(必要 ${gold(c.cost)})` : c.skip && !c.put ? '。ゴーレムは同じ素材の群生地に置きます' : ''), true];
  return [`${gold(c.cost)}で複製します。R で回転、Esc で終わり。` + (c.skip ? `同じ素材の群生地にないゴーレム${c.skip}台は置きません。` : ''), false];
}
function doPaste() {
  const c = ui.paste;
  if (!c) return;
  const made = game.pastePlan(ui.plan, c.x, c.y);
  if (!made) { toast(c.why); sfx.bad(); return; }
  ui.lastPaste = made; sfx.place();
  for (const b of document.querySelectorAll('.toast button')) b.parentNode.remove();   // 取り消せるのは最後の1回だけ
  toast(`${made.length}個を複製しました`, '', 6000).append(el('button', { textContent: '取り消す', title: 'Z', onclick: e => { e.target.parentNode.remove(); undoPaste(); } }));
  hud();
}
function undoPaste() {
  const live = (ui.lastPaste || []).filter(e => game.at(e.x, e.y) === e);
  ui.lastPaste = null;
  if (!live.length) { toast('取り消せる複製はありません'); return; }
  for (const e of live.reverse()) { game.remove(e); if (ui.selected === e) closePanel(); }
  sfx.remove(); toast('複製を取り消しました'); hud();
}
function startPaste() {
  if (!ui.plan) { toast('先に、複製したい範囲を選んでください'); setTool('copy'); return; }
  ui.pasteAt = ui.pasteAt || [Math.round(R.cam.x - ui.plan.w / 2), Math.round(R.cam.y - ui.plan.h / 2)];
  setTool('paste');
}
function finishSelect() {
  const s = ui.select; ui.select = null;
  const plan = s && game.copyArea(s.x0, s.y0, s.x1, s.y1);
  if (!plan) { toast('範囲の中に設備がありません'); return; }
  ui.plan = plan;
  ui.pasteAt = [Math.round((s.x0 + s.x1 + 1 - plan.w) / 2), Math.round((s.y0 + s.y1 + 1 - plan.h) / 2)];
  setTool('paste');
}

// カーソルが設備の中央に来るように左上のマスを決める
function anchor(type, sx, sy) {
  const s = BUILDINGS[type].size, [wx, wy] = R.toWorld(sx, sy);
  return { type, x: Math.round(wx - s / 2), y: Math.round(wy - s / 2) };
}
// 敷いてあるベルトに重ねる設備は、ベルトの向きに合わせる
function placeDir(type, x, y) {
  const o = game.at(x, y);
  return BELTLIKE[type] && type !== 'belt' && o && BELTLIKE[o.type] ? o.dir : ui.dir;
}

// ---- 建設の操作 ----
let drag = null;
function tryPlace(type, x, y, dir, quiet) {
  const why = game.whyNot(type, x, y);
  if (why) { if (!quiet) { toast(why); sfx.bad(); } return null; }
  const e = game.place(type, x, y, dir);
  if (type === 'cauldron') {
    if (ui.lastRecipe) game.setRecipe(e, ui.lastRecipe);
    inspect(e);
  } else if (type === 'sorter') inspect(e);
  sfx.place();
  return e;
}
// ベルトの下書きをカーソルの位置まで伸ばす。最初に動かした向きへ先に進み、R で入れ替える
function updateLine(m) {
  const { x, y } = eraseSpot(1, m.x, m.y), dx = x - drag.x, dy = y - drag.y;
  if (!dx !== !dy) drag.axis = dx ? 'h' : 'v';
  else if (dx && !drag.axis) drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
  else if (!dx && !dy) drag.axis = null;
  const l = ui.line = game.beltPlan(drag.x, drag.y, x, y, drag.axis || 'h', ui.dir);
  if (l.why) return [l.why, true];
  const n = l.parts.filter(p => p.state === 'new').length;
  return [`ベルト${n}本、${gold(l.cost)}。` + (l.turns ? `既にあるベルト${l.turns}本の向きが変わります。` : '') + (dx && dy ? 'R で曲がる順番を入れ替え、' : '') + 'Esc でやめる。', false];
}
function finishLine() {
  const l = ui.line; ui.line = null;
  if (!l) return;
  if (!game.applyBeltPlan(l)) { toast(l.why); sfx.bad(); return; }
  if (l.parts.length) ui.dir = l.parts[l.parts.length - 1].dir;
  if (l.cost || l.turns || l.source) sfx.place();
  hud();
}
function toolDown(sx, sy) {
  const [wx, wy] = R.toWorld(sx, sy), x = Math.floor(wx), y = Math.floor(wy);
  if (ui.tool === 'copy') { drag = { kind: 'copy' }; ui.select = { x0: x, y0: y, x1: x, y1: y }; return; }
  if (ui.tool === 'paste') { drag = { kind: 'none' }; updateGhost(); doPaste(); return; }
  if (ui.tool === 'remove') { drag = { kind: 'remove', s: 1, x, y }; removeArea(drag); return; }
  if (ui.tool === 'belt' && !ui.shift) { drag = { kind: 'line', x, y, axis: null }; return; }
  if (ui.tool === 'belt') {   // Shift を押している間は、なぞったとおりに敷く
    drag = { kind: 'belt', x, y, first: true };
    if (!game.at(x, y)) { if (!tryPlace('belt', x, y, ui.dir)) drag = null; }
    return;
  }
  const h = anchor(ui.tool, sx, sy);
  // 転送陣と分岐器はドラッグでは連続設置しない
  drag = { kind: BELTLIKE[ui.tool] ? 'none' : 'multi' };
  tryPlace(ui.tool, h.x, h.y, placeDir(ui.tool, h.x, h.y));
}
function toolMove(sx, sy) {
  if (!drag) return;
  const { x, y } = eraseSpot(drag.s || 1, sx, sy);
  if (drag.kind === 'multi') { const h = anchor(ui.tool, sx, sy); if (!game.whyNot(ui.tool, h.x, h.y)) tryPlace(ui.tool, h.x, h.y, ui.dir, true); return; }
  if (drag.kind === 'none' || drag.kind === 'line') return;   // line は updateGhost が下書きを更新する
  if (drag.kind === 'copy') { ui.select.x1 = x; ui.select.y1 = y; return; }
  while (drag && (drag.x !== x || drag.y !== y)) {   // 速く動かしても途切れないよう1マスずつ進む
    const dx = x - drag.x, dy = y - drag.y;
    const d = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3);
    if (drag.kind === 'belt') beltStep(d);
    else { drag.x += DX[d]; drag.y += DY[d]; removeArea(drag); }
  }
}
function beltStep(d) {
  const from = game.at(drag.x, drag.y), nx = drag.x + DX[d], ny = drag.y + DY[d], to = game.at(nx, ny);
  if (from && from === to) { drag.x = nx; drag.y = ny; return; }   // 設備の内側を移動中
  if (from && from.type === 'belt') game.setDir(from, d);
  else if (from && drag.first && !BELTLIKE[from.type]) game.setDir(from, d);
  ui.dir = d;
  drag.first = false; drag.x = nx; drag.y = ny;
  if (!to) {
    const why = game.whyNot('belt', nx, ny);
    if (why) { toast(why); sfx.bad(); drag = null; return; }
    tryPlace('belt', nx, ny, d);
  }
}
// カーソルを中心にした s×s の範囲の左上のマス
function eraseSpot(s, sx, sy) {
  const [wx, wy] = R.toWorld(sx, sy);
  return { x: Math.round(wx - s / 2), y: Math.round(wy - s / 2) };
}
function removeArea({ x, y, s }) {
  ui.erase = { x, y, s };
  let any = false;
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const e = game.at(x + i, y + j);
    if (e && game.remove(e)) { any = true; if (ui.selected === e) closePanel(); }
  }
  if (any) sfx.remove();
}
function rotate() {
  if (drag && drag.kind === 'line') { if (drag.axis) drag.axis = drag.axis === 'h' ? 'v' : 'h'; updateGhost(); return; }
  if (ui.tool === 'paste') { ui.plan = Game.rotatePlan(ui.plan); updateGhost(); return; }
  const e = !ui.tool && (ui.hover && ui.hover.type !== 'hub' ? ui.hover : ui.selected);
  if (e) game.setDir(e, (e.dir + 1) % 4); else ui.dir = (ui.dir + 1) % 4;
  updateGhost();
}

// ---- ポインター ----
function bindInput() {
  const cv = $('view'), pts = new Map();
  let pan = null, pinch = null;
  let tap = null;   // 指で触れた位置。ピンチの1本目かもしれないので、動くか離れるまで建設しない
  const setMouse = (e, over) => { ui.mouse = { x: e.clientX, y: e.clientY, over }; };
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    cv.setPointerCapture(e.pointerId);
    ui.shift = e.shiftKey;
    pts.set(e.pointerId, [e.clientX, e.clientY]); setMouse(e, !(ui.tool === 'paste' && e.pointerType === 'touch'));
    if (pts.size === 2) { drag = pan = tap = ui.select = null; pinch = pinchState(); return; }
    if (pts.size > 2) return;
    if (e.button === 2) {
      // 設備を手に持っているときは、その設備と同じ大きさで撤去する
      const s = BUILDINGS[ui.tool] ? BUILDINGS[ui.tool].size : 1;
      drag = { kind: 'remove', s, ...eraseSpot(s, e.clientX, e.clientY) };
      removeArea(drag);
    }
    else if (e.button === 1 || !ui.tool) { pan = { x: e.clientX, y: e.clientY, moved: 0, btn: e.button }; if (e.button === 1) e.preventDefault(); cv.style.cursor = 'grabbing'; }
    else if (e.pointerType === 'touch') tap = [e.clientX, e.clientY];
    else toolDown(e.clientX, e.clientY);
    updateGhost();
  });
  const pinchState = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  cv.addEventListener('pointermove', e => {
    setMouse(e, !(tap && ui.tool === 'paste' && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 8));
    if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pts.size === 2) {
      const n = pinchState();
      R.cam.x -= (n.x - pinch.x) / R.cam.z; R.cam.y -= (n.y - pinch.y) / R.cam.z;
      zoomAt(n.x, n.y, n.d / pinch.d); pinch = n; return;
    }
    if (tap) {
      if (Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 8) return;
      if (ui.tool === 'paste') { tap = null; updateGhost(); return; }
      toolDown(...tap); tap = null;
    }
    if (pan) {
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      pan.moved += Math.abs(dx) + Math.abs(dy); pan.x = e.clientX; pan.y = e.clientY;
      R.cam.x -= dx / R.cam.z; R.cam.y -= dy / R.cam.z; R.clampCam();
    } else toolMove(e.clientX, e.clientY);
    updateGhost();
  });
  const up = e => {
    pts.delete(e.pointerId);
    if (pan && pan.moved < 6 && pan.btn === 0 && e.type === 'pointerup') {
      const [wx, wy] = R.toWorld(e.clientX, e.clientY), t = game.at(Math.floor(wx), Math.floor(wy));
      if (t) inspect(t); else closePanel();
    }
    if (tap && e.type === 'pointerup') {
      if (ui.tool !== 'paste') toolDown(...tap);
      else {
        const [wx, wy] = R.toWorld(...tap), c = ui.paste;
        if (c && wx >= c.x && wy >= c.y && wx <= c.x + c.w && wy <= c.y + c.h) doPaste();
        else { ui.mouse.over = true; updateGhost(); }   // 外側をタップしたら、下書きをそこへ動かす
      }
    }
    if (drag && drag.kind === 'line' && e.type === 'pointerup') { setMouse(e, true); updateGhost(); finishLine(); }
    if (drag && drag.kind === 'copy') { if (e.type === 'pointerup') finishSelect(); else ui.select = null; }
    if (pts.size < 2) pinch = null;
    pan = drag = tap = null;
    cv.style.cursor = ui.tool ? 'crosshair' : 'grab';
    if (e.pointerType === 'touch' && ui.mouse) ui.mouse.over = false;
    updateGhost();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('pointerleave', () => { if (ui.mouse) ui.mouse.over = false; updateGhost(); });
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0014)); updateGhost(); }, { passive: false });
  function zoomAt(x, y, f) {
    const [ax, ay] = R.toWorld(x, y); R.cam.z *= f; R.clampCam();
    const [bx, by] = R.toWorld(x, y); R.cam.x += ax - bx; R.cam.y += ay - by; R.clampCam();
  }

  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.altKey || ((e.ctrlKey || e.metaKey) && !'cvz'.includes(k))) return;
    if (e.ctrlKey || e.metaKey) e.preventDefault();
    if (k === 'c') setTool(ui.tool === 'copy' ? null : 'copy');
    else if (k === 'v') startPaste();
    else if (k === 'z') undoPaste();
    else if (/^[0-9]$/.test(k)) { const id = [...TOOLBAR, 'remove'][(+k + 9) % 10]; setTool(ui.tool === id ? null : id); }
    else if (k === 'r') rotate();
    else if (k === 'escape') { if (drag && drag.kind === 'line') { drag = null; updateGhost(); } else if (ui.tool) setTool(null); else closePanel(); }
    else if (k === 'x') setTool(ui.tool === 'remove' ? null : 'remove');
    else if (k === 'q') { const h = ui.hover; if (h && h.type !== 'hub') { if (h.type === 'cauldron' && h.recipe) ui.lastRecipe = h.recipe; ui.dir = h.dir; setTool(h.type); } else setTool(null); }
    else if (k === ' ') { if (e.target.tagName === 'BUTTON') return; e.preventDefault(); setSpeed(ui.speed ? 0 : ui.lastSpeed); }
    else keys.add(k);
  });
  window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', () => R.resize());
  window.addEventListener('pagehide', () => save(true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(true); });
  $('rotate').onclick = rotate;
  $('copy').onclick = () => { setTool(ui.tool === 'copy' || ui.tool === 'paste' ? null : 'copy'); $('copy').blur(); };
  $('panelClose').onclick = closePanel;
  for (const b of $('speeds').children) b.onclick = () => { setSpeed(+b.dataset.s); b.blur(); };
  for (const b of $('tabs').children) b.onclick = () => { ui.panel === b.dataset.p ? closePanel() : openPanel(b.dataset.p); b.blur(); };
}
const keys = new Set();
function setSpeed(s) {
  ui.speed = s; if (s) ui.lastSpeed = s;
  for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.s === s);
}

// ---- 右側のパネル ----
const STATUS = {
  work: ['稼働中', 'work'], idle: ['待機中', ''], noinput: ['材料待ち', 'warn'],
  full: ['出口が詰まっています', 'bad'], waste: ['残りかすがたまって止まっています', 'bad'], norecipe: ['レシピが未設定です', 'warn'],
};
function closePanel() { ui.panel = null; ui.selected = null; $('panel').hidden = true; tabState(); }
function tabState() { for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.p === ui.panel); }
function openPanel(p) {
  ui.panel = p; if (p !== 'inspect') ui.selected = null;
  $('panel').hidden = false; $('panelBody').textContent = ''; $('panelBody').scrollTop = 0;
  $('panelTitle').textContent = { kaizen: '研究', ledger: '生産の記録(直近1分)', menu: '操作・設定', inspect: ui.selected && BUILDINGS[ui.selected.type].name }[p];
  ({ kaizen: buildKaizen, ledger: () => {}, menu: buildMenu, inspect: buildInspect })[p]($('panelBody'));
  tabState(); refreshPanel();
}
function inspect(e) { ui.selected = e; openPanel('inspect'); }

function buildInspect(box) {
  const e = ui.selected;
  if (e.type === 'hub') { box.append(el('p', { textContent: BUILDINGS.hub.desc + `標準で${HUB_POWER}の魔力も供給します。` }), el('div', { id: 'live' })); return; }
  box.append(el('div', { id: 'live', className: 'stock' }));
  if (e.type === 'cauldron') {
    const list = el('div', { className: 'recipes' });
    for (const id in RECIPES) {
      const r = RECIPES[id];
      if (r.by !== 'cauldron' || !game.recipeUnlocked(id)) continue;
      const b = el('button', {}, icon('item', id, 30), el('span', {}, ITEMS[id].name + (r.out > 1 ? ` ×${r.out}` : ''),
        el('small', { textContent: Object.entries(r.in).map(([k, n]) => `${ITEMS[k].name}${n}`).join(' + ')  + ` / ${r.time}秒` + (game.byproducts && r.waste ? `、残りかす${r.waste}` : '') })));
      b.setAttribute('aria-pressed', e.recipe === id);
      b.onclick = () => { game.setRecipe(e, id); ui.lastRecipe = id; for (const o of list.children) o.setAttribute('aria-pressed', o === b); refreshPanel(); };
      list.append(b);
    }
    box.append(el('h3', { textContent: 'レシピ' }), list);
  }
  if (e.type === 'sorter') {
    const list = el('div', { className: 'filters' });
    for (const k in ITEMS) {
      const b = el('button', { title: ITEMS[k].name }, icon('item', k, 26));
      b.setAttribute('aria-label', ITEMS[k].name); b.setAttribute('aria-pressed', e.filter === k);
      b.onclick = () => { e.filter = e.filter === k ? null : k; for (const o of list.children) o.setAttribute('aria-pressed', o === b && e.filter === k); refreshPanel(); };
      list.append(b);
    }
    box.append(el('h3', { textContent: '前へ通す品目' }), list);
  }
  box.append(el('div', { className: 'acts' },
    ...(EMITS[e.type] || BELTLIKE[e.type] ? [e] : []).map(() => el('button', { textContent: '回転', onclick: () => game.setDir(e, (e.dir + 1) % 4) })),
    el('button', { textContent: '撤去', className: 'danger', onclick: () => { game.remove(e); sfx.remove(); closePanel(); } })));
}
function stockRow(k, text) { return el('div', {}, icon('item', k, 22), el('span', { textContent: ITEMS[k].name }), el('b', { textContent: text })); }

function sprayRows(e) {
  const rows = [];
  if (e.active) rows.push(stockRow(e.active, `残り${Math.ceil(Math.max(0, e.left))}秒`));
  if (e.stock) rows.push(el('p', { textContent: `在庫: ${ITEMS[e.kind].name} ${e.stock}/3本` }));
  rows.push(el('p', { textContent: `範囲内の設備 ${e.targets ? e.targets.length : 0}台` }), el('h3', { textContent: `まける薬と効果(1本${SPRAY_TIME}秒)` }));
  for (const k in SPRAY) rows.push(el('div', { className: 'spray' + (e.active === k ? ' on' : '') }, icon('item', k, 26),
    el('span', {}, ITEMS[k].name, el('small', { textContent: SPRAY[k].length > 1 ? '4種類すべての効果' : EFFECTS[SPRAY[k][0]].text }))));
  return rows;
}

function buildKaizen(box) {
  for (const id in UPGRADES) {
    const u = UPGRADES[id], b = el('button', {});
    b.dataset.up = id;
    b.onclick = () => { if (game.buyUpgrade(id)) { beep(660, .15, 'triangle', .07); refreshPanel(); hud(); } };
    box.append(el('div', { className: 'up' }, el('strong', { textContent: u.name }), el('small', { id: 'up-' + id }), b));
  }
}
function buildMenu(box) {
  const d = (k, v) => [el('dt', { textContent: k }), el('dd', { textContent: v })];
  box.append(el('dl', {}, ...d('左クリック', '建設、設備を調べる'), ...d('左ドラッグ', 'ベルトをL字に敷く、何も持っていないときは移動'), ...d('Shift+ドラッグ', 'なぞったとおりにベルトを敷く'), ...d('右ドラッグ', '撤去(設備を選んでいるときは、その大きさで)'),
    ...d('R', '回転'), ...d('C', '範囲を選んでラインを複製'), ...d('V', '同じ複製をもう一度'), ...d('Z', '最後の複製を取り消す'), ...d('Q', 'カーソル下の設備を手に持つ'), ...d('1〜9、0', '設備を選ぶ'), ...d('WASD・矢印', '移動'), ...d('ホイール', '拡大・縮小'), ...d('Space', '一時停止'), ...d('Esc', '手を空ける')));
  const snd = el('button', { textContent: ui.sound ? '効果音: 入' : '効果音: 切' });
  snd.onclick = () => { ui.sound = !ui.sound; snd.textContent = ui.sound ? '効果音: 入' : '効果音: 切'; };
  box.append(el('div', { className: 'acts' }, snd, el('button', { textContent: '今すぐ保存', onclick: () => save() })));
  const by = el('button', { textContent: `残りかす: ${game.byproducts ? '出る' : '出ない'}` });
  by.onclick = () => { game.byproducts = !game.byproducts; save(true); drawOrder(); openPanel('menu'); };
  box.append(el('div', { className: 'acts' }, by), el('p', { textContent: game.byproducts ? '精髄・疾風薬・エリクサーを作ると、残りかすも出ます。' : '「出る」にすると、精髄などのラインには選別器が必要になります。' }));
  box.append(el('h3', { textContent: 'セーブデータ' }), el('div', { className: 'acts' }, el('button', { textContent: 'ファイルに書き出す', onclick: exportSave }), ...importButton()));
  const nw = el('button', { textContent: '新しい工房を始める', className: 'danger' });
  nw.onclick = () => {
    const ask = el('div', { className: 'recipes' }, el('p', { textContent: 'いまの工房は消えます。元には戻せません。' }), el('div', { className: 'acts' },
      el('button', { textContent: 'やめる', onclick: () => ask.replaceWith(nw) }),
      el('button', { textContent: '消して始める', className: 'danger', onclick: () => { startGame(new Game(Math.random() * 2 ** 32)); save(true); } })));
    nw.replaceWith(ask);
  };
  box.append(el('p', { textContent: '15秒ごとにこのブラウザへ自動保存します。' }), nw);
}

const sum = a => a.reduce((x, y) => x + y, 0);
function refreshPanel() {
  const box = $('panelBody');
  if (ui.panel === 'inspect') {
    const e = ui.selected, live = $('live'), rows = [];
    if (e.type === 'hub') {
      const s = Object.keys(ITEMS).filter(k => sum(game.stats.sold[k]));
      rows.push(el('h3', { textContent: '直近1分の買取' }), ...(s.length ? s.map(k => stockRow(k, `${sum(game.stats.sold[k])}個`)) : [el('p', { textContent: 'まだ何も届いていません。' })]));
      live.className = 'stock';
    } else {
      if (e.status) {
        const st = STATUS[e.status], slow = e.status === 'work' && game.power.sat < 1 && BUILDINGS[e.type].power;
        const text = e.type === 'still' && e.status === 'norecipe' ? '材料待ち' : e.type === 'reactor' && e.status === 'noinput' ? '魔石待ち' : e.type === 'reactor' && e.status === 'idle' ? '待機中(魔力は足りています)'
          : e.type === 'sprayer' && e.status === 'noinput' ? 'ポーション待ち' : e.type === 'sprayer' && e.status === 'idle' ? '範囲内に強化できる設備がありません' : st[0];
        rows.push(el('p', { className: 'state ' + (slow ? 'bad' : st[1]), textContent: slow ? `魔力不足で速度${Math.round(game.power.sat * 100)}%` : text }));
      } else rows.push(el('p', { textContent: describe(e.type) }));
      if (e.type === 'golem') rows.push(stockRow(e.item, `毎秒${game.golemRate(e.tiles).toFixed(2)}個`));
      if (e.type === 'golem' && Game.growable(e.item)) rows.push(stockRow('fertilizer', e.boost > 0 ? `2倍速 残り${Math.ceil(e.boost)}秒(在庫${e.fert})` : e.fert ? `在庫${e.fert}` : 'なし'));
      if (e.type === 'reactor') rows.push(stockRow('crystal', `${e.crystal}/5`), el('p', { textContent: `最大出力 ${Math.round(game.reactorPower(e))}` }),
        el('p', { textContent: `魔石の消費 毎分${+(e.status === 'work' ? game.power.load * 60 / CRYSTAL_TIME : 0).toFixed(1)}個(フル稼働で${60 / CRYSTAL_TIME}個)` }));
      if (e.type === 'sprayer') rows.push(...sprayRows(e));
      const fx = Object.keys(EFFECTS).filter(f => game.has(e, f) && (f === 'gen') === (e.type === 'reactor'));
      if (fx.length) rows.push(el('p', { className: 'fx', textContent: '霧の効果: ' + fx.map(f => EFFECTS[f].text).join('、') }));
      if (e.recipe) {
        const r = RECIPES[e.recipe];
        for (const k in r.in) rows.push(stockRow(k, `${e.stock[k] || 0} / 必要${r.in[k]}`));
        rows.push(el('h3', { textContent: `製品(最大 毎秒${(r.out / r.time * game.mult('craft')).toFixed(2)}個)` }), stockRow(e.recipe, `${e.out}個`));
        if (e.waste || (game.byproducts && r.waste)) rows.push(stockRow('dregs', `${e.waste || 0} / 最大${WASTE_CAP}`), el('p', { textContent: '残りかすは製品と同じ出口から出ます。選別器で分けられます。' }));
      }
    }
    live.replaceChildren(...rows);
  } else if (ui.panel === 'kaizen') {
    for (const b of box.querySelectorAll('[data-up]')) {
      const id = b.dataset.up, u = UPGRADES[id], lv = game.up[id], max = lv >= u.max, pc = n => Math.round((1 + n * u.per) * 100) + '%';
      $('up-' + id).textContent = max ? `${pc(lv)}(最大)` : `${pc(lv)} → ${pc(lv + 1)}`;
      b.textContent = max ? '完了' : gold(upgradeCost(id, lv)); b.disabled = max || game.money < upgradeCost(id, lv);
    }
  } else if (ui.panel === 'ledger') {
    const t = el('table', {}, el('tr', {}, ...['', '生産', '消費', '納品'].map(x => el('th', { textContent: x }))));
    let any = false;
    for (const k in ITEMS) {
      const [m, u, s] = ['made', 'used', 'sold'].map(g => sum(game.stats[g][k]));
      if (!m && !u && !s) continue;
      any = true;
      t.append(el('tr', {}, el('td', {}, icon('item', k, 20), ITEMS[k].name), ...[m, u, s].map((v, i) => el('td', { textContent: v || '–', className: i === 1 && u > m ? 'neg' : '' }))));
    }
    box.replaceChildren(any ? t : el('p', { textContent: '採取を始めると、品目ごとの生産・消費・納品の数がここに並びます。' }));
  }
}

// ---- 常時表示 ----
function drawOrder() {
  const o = game.order(), i = game.orderIdx;
  $('orderNo').textContent = i < ORDERS.length ? `依頼 No.${i + 1}` : `追加の依頼 ${i - ORDERS.length + 1}`;
  $('orderIcon').replaceChildren(icon('item', o.item, 44));
  $('orderName').textContent = `${ITEMS[o.item].name}を${o.rate ? '量産' : '納品'}`;
  $('orderQty').textContent = o.rate ? `/ ${o.rate}個(毎分)` : `/ ${o.qty}個`;
  $('orderHold').hidden = !o.rate;
  $('orderHint').textContent = o.hint + (game.byproducts && o.waste || '');
  const news = unlocks(i + 1);
  $('orderReward').textContent = `報酬 ${gold(o.reward)}` + (news.length ? `、解放: ${news.join('・')}` : '');
}
const unlocks = n => [...TOOLBAR.filter(b => BUILDINGS[b].at === n).map(b => BUILDINGS[b].name),
  ...Object.keys(RECIPES).filter(r => RECIPES[r].at === n && n > 1).map(r => ITEMS[r].name)];

function hud() {
  const P = game.power;
  $('money').textContent = gold(game.money);
  $('income').textContent = `${gold(sum(game.stats.income))}/分`;
  $('powerBar').style.width = Math.min(100, P.demand / P.supply * 100) + '%';
  $('powerText').textContent = `${Math.round(P.demand)} / ${Math.round(P.supply)}`;
  $('powerBox').classList.toggle('low', P.sat < 1);
  const o = game.order(), sold = o.rate ? game.soldPerMin(o.item) : 0;
  $('orderProg').textContent = o.rate ? sold : game.orderProg;
  $('orderBar').style.width = game.orderProg / (o.qty || HOLD) * 100 + '%';
  if (o.rate) {
    $('orderHold').textContent = sold >= o.rate ? `この量をあと${HOLD - game.orderProg}秒保つと達成` : `毎分${o.rate}個を${HOLD}秒保つと達成`;
    $('orderHold').classList.toggle('on', sold >= o.rate);
  }
  if (ui.panel) refreshPanel();
  // 値段は台数で変わるので、表示も合わせる
  for (const b of $('toolbar').children) {
    const id = b.dataset.tool;
    if (id === 'remove' || b.disabled) continue;
    const c = game.cost(id), t = b.querySelector('small');
    if (t.textContent !== gold(c)) t.textContent = gold(c);
    t.classList.toggle('short', c > game.money);
  }
  updateGhost();
}

let sold = 0, lastLow = -1e9;
function handleEvents() {
  for (const ev of game.events) {
    if (ev.t === 'sell') sold += ev.price;
    else {
      const n = unlocks(ev.idx);
      toast(ev.idx === ORDERS.length ? '全9件の依頼を達成しました。ここからは追加の依頼に応えていきます' : `${ITEMS[ev.order.item].name}の依頼を達成 +${gold(ev.order.reward)}` + (n.length ? ` / ${n.join('・')}を解放` : ''), 'done', 6000);
      sfx.done(); buildToolbar(); drawOrder();
      if (ui.panel === 'inspect') openPanel('inspect');
      save(true);
    }
  }
  game.events.length = 0;
  if (game.power.sat < 1 && performance.now() - lastLow > 60000) {
    lastLow = performance.now();
    toast(game.unlocked('reactor') ? '魔力が足りず、設備が遅くなっています。魔力炉に魔石を送ってください' : '魔力が足りず、設備が遅くなっています', '', 5000);
  }
}

// ---- ループ ----
let prev = 0, acc = 0, hudT = 0, floatT = 0, saveT = 0;
function step(dt) {
  acc = Math.min(acc + dt * ui.speed, .25);
  while (acc >= TICK) { game.tick(); acc -= TICK; }
  handleEvents();
  const v = dt * 700 / R.cam.z, on = (...k) => k.some(x => keys.has(x));
  if (keys.size) {
    R.cam.x += ((on('d', 'arrowright') ? 1 : 0) - (on('a', 'arrowleft') ? 1 : 0)) * v;
    R.cam.y += ((on('s', 'arrowdown') ? 1 : 0) - (on('w', 'arrowup') ? 1 : 0)) * v;
    R.clampCam();
  }
  if ((floatT += dt) > .6) { floatT = 0; if (sold) { R.floats.push({ x: MAP / 2 + (Math.random() - .5) * 2, y: MAP / 2 - 1.6, s: (sold > 0 ? '+' : '') + gold(sold), t: 0 }); sold = 0; } }
  if ((hudT += dt) > .2) { hudT = 0; hud(); }
  if ((saveT += dt) > 15) { saveT = 0; save(true); }
}
function frame(now) {
  const dt = Math.min(.1, (now - prev) / 1000 || 0); prev = now;
  step(dt); R.draw(game, ui, dt);
  requestAnimationFrame(frame);
}

R = new Renderer($('view'));
bindInput();
(() => {
  let g = null;
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) { const s = JSON.parse(raw); g = Game.load(s); ui.sound = s.sound !== false; }
  } catch (err) {
    console.error(err);
    // 読めないデータも消さずに退避しておく
    try { localStorage.setItem(SAVE_KEY + '-broken', localStorage.getItem(SAVE_KEY)); } catch { /* 退避できなくても続行 */ }
    setTimeout(() => toast('保存データを読み込めなかったため、新しい工房で始めました', '', 6000), 300);
  }
  startGame(g || new Game(Math.random() * 2 ** 32));
  setSpeed(1);
})();
requestAnimationFrame(frame);
