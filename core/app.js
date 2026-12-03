/* So 2048! · 界面层：渲染、皮肤、音效、特效、输入、存档、Telegram */
(() => {
'use strict';
const S = window.So2048;
const VERSION = '0.3.1';

/* ====== 配置：以后主要改这里 ====== */
const CONFIG = {
  DONATE_URL: '',   // 填捐赠页网址，例如 'https://tembinli.github.io/donate/'；留空则不显示按钮
  FREE_UNDOS: 3,    // 每局免费撤销次数
  SHOP_TEST_MODE: true, // 测试模式：所有角色/商品直接可用（接入 Stars 支付前保持 true）
};

/* 世界列表：新增主题时在这里加一行，soon:true 表示“即将推出” */
const WORLDS = [
  { id:'classic', src:'themes/classic.js',   icon:'🔢', name:{zh:'经典',en:'Classic'},      tag:{zh:'原汁原味的 2048',en:'The original'} },
  { id:'pcb',     src:'themes/pcb/theme.js', icon:'🔌', name:{zh:'PCB 世界',en:'PCB World'}, tag:{zh:'从电阻到计算机',en:'Resistor to computer'} },
  { id:'history',  soon:true, icon:'📜', name:{zh:'世界历史',en:'World History'} },
  { id:'language', soon:true, icon:'🌍', name:{zh:'语言',en:'Languages'} },
  { id:'food',     soon:true, icon:'🍜', name:{zh:'美食',en:'Food'} },
  { id:'animals',  soon:true, icon:'🐼', name:{zh:'保护动物',en:'Wildlife'} },
  { id:'art',      soon:true, icon:'🖼️', name:{zh:'名画',en:'Masterpieces'} },
  { id:'anime',    soon:true, icon:'✨', name:{zh:'二次元',en:'Anime'} },
];

/* ====== Telegram ====== */
const tg = (window.Telegram && window.Telegram.WebApp) || null;
const ver = v => { try { return !!(tg && tg.isVersionAtLeast(v)); } catch (e) { return false; } };
const isIOS = !!(tg && tg.platform === 'ios');
const cloudOK = () => ver('6.9') && !!tg.CloudStorage;

/* ====== 多语言 ====== */
const LANG = (() => {
  const code = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code) || navigator.language || 'en';
  return /^zh/i.test(code) ? 'zh' : 'en';
})();
const TEXT = {
  zh: { score:'分数', best:'最佳', newGame:'新游戏', undo:'撤销', donate:'☕ 支持作者', skins:'皮肤', haptics:'触感反馈', sound:'音效',
        worlds:'选择世界', achievements:'成就', soon:'即将推出', hint:'滑动或方向键 · 相同方块相撞即合并',
        winTitle:'2048！', winText:'太强了，你合成了 2048 🎉', keepGoing:'继续挑战', overTitle:'无路可走', overText:'本局得分 {score}',
        tryAgain:'再来一局', loading:'加载中…', loadFail:'加载失败，请检查网络', noAch:'这个世界暂无成就',
        mascots:'看板娘', mascotOn:'显示看板娘', mascotText:'显示台词', motion:'动画强度', motionOff:'关', motionLow:'低', motionFull:'正常',
        testFree:'测试免费', lockAch:'成就解锁' },
  en: { score:'Score', best:'Best', newGame:'New', undo:'Undo', donate:'☕ Support', skins:'Skins', haptics:'Haptics', sound:'Sound',
        worlds:'Choose a world', achievements:'Achievements', soon:'Coming soon', hint:'Swipe or use arrow keys · equal tiles merge',
        winTitle:'2048!', winText:'You made 2048 🎉', keepGoing:'Keep going', overTitle:'Game over', overText:'Score {score}',
        tryAgain:'Try again', loading:'Loading…', loadFail:'Failed to load, check your network', noAch:'No achievements here yet',
        mascots:'Companions', mascotOn:'Show companion', mascotText:'Show dialogue', motion:'Animation', motionOff:'Off', motionLow:'Low', motionFull:'Full',
        testFree:'Free (test)', lockAch:'Achievement' },
};
const t = k => TEXT[LANG][k] || TEXT.en[k] || k;
const L = o => (!o ? '' : typeof o === 'string' ? o : o[LANG] || o.en || '');

/* ====== 皮肤（按等级配色，与主题无关） ====== */
const SKINS = {
  classic: { name:{zh:'经典',en:'Classic'}, header:{light:'#faf8ef',dark:'#16151b'}, preview:{light:'#bbada0',dark:'#2a2733'} },
  glass:   { name:{zh:'晶透',en:'Crystal'}, header:'#0c1230', preview:'linear-gradient(135deg,#ff4fa3,#5a6cff 55%,#2fd3ff)' },
  neon:    { name:{zh:'霓虹',en:'Neon'},    header:'#07060f', preview:'#0c0a1d' },
};
const CLASSIC = ['#eee4da','#ede0c8','#f2b179','#f59563','#f67c5f','#f65e3b','#edcf72','#edcc61','#edc850','#edc53f','#edc22e'];
const NEON_HUES = [190,165,135,95,55,30,0,330,300,270,240];
function tileStyle(skin, lv) {
  const i = Math.max(1, Math.round(lv));
  if (skin === 'glass') {
    const h = (200 + (i - 1) * 32) % 360;
    return { bg:`linear-gradient(145deg,hsla(${h},95%,74%,.9),hsla(${(h+30)%360},90%,58%,.8))`, fg:'#fff',
             glow:`hsla(${h},95%,60%,.45)`, solid:`hsl(${h},95%,72%)` };
  }
  if (skin === 'neon') {
    const h = i <= 11 ? NEON_HUES[i - 1] : (240 - (i - 11) * 30 + 720) % 360;
    return { bg:`hsla(${h},100%,55%,.12)`, fg:`hsl(${h},100%,80%)`, glow:`hsl(${h},100%,60%)`, solid:`hsl(${h},100%,65%)` };
  }
  const bg = i <= 11 ? CLASSIC[i - 1] : '#3c3a32';
  return { bg, fg: i <= 2 ? '#776e65' : '#f9f6f2',
           glow: i >= 7 ? `rgba(243,215,116,${Math.min(.25 + (i - 7) * .1, .65)})` : 'transparent', solid: bg };
}
const fontScale = s => { const n = String(s).length; return n <= 2 ? .46 : n === 3 ? .38 : n === 4 ? .31 : .25; };

/* ====== DOM ====== */
const $ = id => document.getElementById(id);
const body = document.body, root = document.documentElement;
const stage = $('stage'), board = $('board'), tilesLayer = $('tiles'), fxLayer = $('fx'), decor = $('decor');
const scoreEl = $('score'), bestEl = $('best'), scoreBox = $('scoreBox');
const btnUndo = $('btnUndo'), undoLeft = $('undoLeft'), overlay = $('overlay');
const sheets = [$('sheetWorlds'), $('sheetSettings')], backdrop = $('backdrop');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ====== 音效（WebAudio 合成，无需音频文件） ====== */
const Sound = (() => {
  let ac = null, on = true;
  const last = {};
  function ctx() {
    if (!ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ac = new AC(); }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(f, d, o = {}) {
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (o.at || 0), osc = a.createOscillator(), g = a.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(f, t0);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + d);
    g.gain.setValueAtTime(.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.v || .05, t0 + .01);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
    osc.connect(g).connect(a.destination);
    osc.start(t0); osc.stop(t0 + d + .02);
  }
  function noise(d, o = {}) {
    const a = ctx(); if (!a) return;
    const len = Math.ceil(a.sampleRate * d), buf = a.createBuffer(1, len, a.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = o.hp || 2500; g.gain.value = o.v || .05;
    src.connect(f).connect(g).connect(a.destination); src.start();
  }
  const P = {
    pop:    () => tone(520, .09, { to:780, v:.05 }),
    win:    () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .25, { v:.05, at:i * .09 })),
    down:   () => tone(392, .35, { to:196, v:.04 }),
    ach:    () => { tone(988, .12, { v:.04 }); tone(1319, .22, { v:.04, at:.1 }); },
    click:  () => noise(.025, { v:.05, hp:3200 }),
    pulse:  () => tone(880, .05, { type:'square', v:.02 }),
    beep:   () => tone(1320, .12, { type:'square', v:.025 }),
    boot:   () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .08, { type:'square', v:.02, at:i * .07 })),
    clock:  () => [0, 1, 2].forEach(i => tone(1760, .03, { type:'square', v:.02, at:i * .12 })),
    power:  () => { tone(110, .6, { type:'sawtooth', v:.025, to:440 }); [523, 784, 1047].forEach((f, i) => tone(f, .4, { v:.04, at:.3 + i * .08 })); },
    halt:   () => tone(440, .5, { type:'square', v:.025, to:110 }),
    reboot: () => tone(220, .35, { type:'square', v:.02, to:880 }),
  };
  return {
    play(n) {
      if (!on || !n || !P[n]) return;
      const now = performance.now();
      if (now - (last[n] || 0) < 60) return; // 同一帧多次合并只响一次
      last[n] = now;
      try { P[n](); } catch (e) {}
    },
    set on(v) { on = v; },
    unlock() { if (on) ctx(); },
  };
})();

function haptic(kind, style) {
  if (!settings.haptics) return;
  try {
    if (tg && ver('6.1') && tg.HapticFeedback) {
      if (kind === 'impact') tg.HapticFeedback.impactOccurred(style);
      else if (kind === 'notify') tg.HapticFeedback.notificationOccurred(style);
      else tg.HapticFeedback.selectionChanged();
    } else if (navigator.vibrate) navigator.vibrate(kind === 'notify' ? 30 : 8);
  } catch (e) {}
}

/* ====== 状态 ====== */
let theme = null, game = null, world = WORLDS[0];
let settings = { skin:'classic', haptics:true, sound:true, world:'classic', mascot:'nono', mascotOn:true, mascotText:true, motion:1 };
let ach = new Set(), seen = {};
const tileEls = new Map();
let busy = false, pending = null, M = { board:0, gap:0, cell:0 };

/* ====== 尺寸 ====== */
function fit() {
  const w = stage.clientWidth, h = stage.clientHeight;
  const b = Math.max(220, Math.floor(Math.min(w, h, 560)));
  const gap = Math.max(6, Math.round(b * 0.03));
  M = { board:b, gap, cell:(b - gap * 5) / 4 };
  root.style.setProperty('--board', b + 'px');
  root.style.setProperty('--gap', gap + 'px');
  root.style.setProperty('--cell', M.cell + 'px');
}
const center = (r, c) => [M.gap + c * (M.cell + M.gap) + M.cell / 2, M.gap + r * (M.cell + M.gap) + M.cell / 2];

/* ====== 外观 ====== */
function scheme() {
  if (tg && tg.colorScheme) return tg.colorScheme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applySkin() {
  if (!SKINS[settings.skin]) settings.skin = 'classic';
  body.dataset.skin = settings.skin;
  body.dataset.scheme = scheme();
  const h = SKINS[settings.skin].header, color = typeof h === 'string' ? h : h[scheme()];
  document.querySelector('meta[name=theme-color]').content = color;
  if (ver('6.1')) { try { tg.setHeaderColor(color); tg.setBackgroundColor(color); } catch (e) {} }
  if (ver('7.10')) { try { tg.setBottomBarColor(color); } catch (e) {} }
  if (theme) tileEls.forEach(el => fillTile(el, el._k));
}

/* ====== 方块渲染（图片 → SVG → 文字，逐级备用） ====== */
function refreshKey(tid, k) { if (theme && theme.id === tid) tileEls.forEach(el => { if (el._k === k) fillTile(el, k); }); }
function fillTile(el, k) {
  const s = tileStyle(settings.skin, theme.level(k)), d = theme.tile(k) || { text:String(k) }, inn = el.firstChild;
  inn.style.setProperty('--bg', s.bg);
  inn.style.setProperty('--fg', s.fg);
  inn.style.setProperty('--glow', s.glow);
  inn.textContent = '';
  el._k = k;
  let url = null;
  if (d.img) {
    const tid = theme.id;
    S.Assets.want(d.img, e => { if (e.state === 'ok') refreshKey(tid, k); });
    url = S.Assets.url(d.img);
  }
  if (!url && !d.svg) { inn.textContent = d.text != null ? d.text : String(k); inn.style.setProperty('--fs', fontScale(inn.textContent)); return; }
  const ico = document.createElement('div');
  ico.className = 'ico';
  if (url) { const im = new Image(); im.alt = ''; im.draggable = false; im.src = url; ico.appendChild(im); }
  else ico.innerHTML = d.svg;
  inn.appendChild(ico);
  if (d.badge != null) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = d.badge; inn.appendChild(b); }
}
function setPos(el, r, c) { el.style.setProperty('--r', r); el.style.setProperty('--c', c); }
function createTile(tile, r, c, cls) {
  const el = document.createElement('div');
  el.className = 'tile' + (cls ? ' ' + cls : '');
  el.appendChild(document.createElement('div')).className = 'in';
  setPos(el, r, c);
  fillTile(el, tile.k);
  tilesLayer.appendChild(el);
  tileEls.set(tile.id, el);
}
function clearTiles() { tilesLayer.innerHTML = ''; tileEls.clear(); }
function renderAll(cls) { clearTiles(); game.each((r, c, x) => x && createTile(x, r, c, cls)); }

/* ====== 特效接口（主题可调用） ====== */
const fx = {
  burst(r, c, color, n = 12, spread = 1) {
    if (reduced) return;
    const [x, y] = center(r, c);
    for (let k = 0; k < n; k++) {
      const p = document.createElement('span');
      const a = Math.random() * Math.PI * 2, d = M.cell * (.55 + Math.random() * .6) * spread;
      p.className = 'p';
      p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;` +
                        `--s:${3 + Math.random() * 4}px;--d:${450 + Math.random() * 350}ms;--pc:${color}`;
      fxLayer.appendChild(p);
      setTimeout(() => p.remove(), 850);
    }
  },
  ring(r, c, color, o = {}) {
    if (reduced) return;
    const [x, y] = center(r, c), count = o.count || 1, step = o.step || 120, sc = o.scale || 1.5;
    for (let i = 0; i < count; i++) setTimeout(() => {
      const el = document.createElement('span');
      el.className = 'ring';
      el.style.cssText = `left:${x}px;top:${y}px;--pc:${color};--sc:${sc}`;
      fxLayer.appendChild(el);
      setTimeout(() => el.remove(), 650);
    }, i * step);
  },
  flash(r, c, color) {
    if (reduced) return;
    const [x, y] = center(r, c), el = document.createElement('span');
    el.className = 'tflash';
    el.style.cssText = `left:${x}px;top:${y}px;--pc:${color}`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 750);
  },
  boardFlash(color) {
    if (reduced) return;
    const el = document.createElement('div');
    el.className = 'bflash';
    el.style.setProperty('--pc', color);
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 950);
  },
  traces(mode) {
    if (!decor.firstChild) return;
    decor.classList.remove(mode); void decor.offsetWidth; decor.classList.add(mode);
    clearTimeout(decor['_' + mode]);
    decor['_' + mode] = setTimeout(() => decor.classList.remove(mode), mode === 'power' ? 1600 : 700);
  },
  bump() { board.classList.remove('bumped'); void board.offsetWidth; board.classList.add('bumped'); },
  sound: n => Sound.play(n),
  haptic,
  toast: (title, sub) => toast(title, sub),
  color: lv => tileStyle(settings.skin, lv).solid,
  defaultMerge(ev) {
    const color = tileStyle(settings.skin, ev.level).solid;
    if (ev.level >= 3) fx.burst(ev.r, ev.c, color, Math.min(6 + (ev.level - 3) * 2, 22));
    if (ev.level >= 6) fx.ring(ev.r, ev.c, color);
    fx.sound(snd('merge'));
  },
};
const DEFAULT_SND = { merge:'pop', win:'win', over:'down', move:null, newGame:null };
const snd = name => (theme && theme.sounds && name in theme.sounds ? theme.sounds[name] : DEFAULT_SND[name]);

function nudge(dir) {
  if (reduced || !board.animate) return;
  const v = [[0,-1],[1,0],[0,1],[-1,0]][dir];
  board.animate([{ transform:'none' }, { transform:`translate(${v[0] * 5}px,${v[1] * 5}px)` }, { transform:'none' }], { duration:160, easing:'ease-out' });
}
function celebrate() {
  const color = tileStyle(settings.skin, 11).solid;
  for (let k = 0; k < 6; k++) setTimeout(() => { const r = Math.random() * 4 | 0, c = Math.random() * 4 | 0; fx.burst(r, c, color, 26, 2); fx.ring(r, c, color, { scale:2 }); }, k * 120);
}
function showGain(n) {
  const g = document.createElement('span');
  g.className = 'gain'; g.textContent = '+' + n;
  scoreBox.appendChild(g);
  setTimeout(() => g.remove(), 800);
  scoreEl.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.classList.add('bump');
}

/* 提示条队列 */
const toastQ = [];
let toastBusy = false;
function toast(title, sub) { toastQ.push([title, sub]); if (!toastBusy) nextToast(); }
function nextToast() {
  const it = toastQ.shift();
  if (!it) { toastBusy = false; return; }
  toastBusy = true;
  const el = document.createElement('div'), b = document.createElement('b');
  el.className = 'toast'; b.textContent = it[0]; el.appendChild(b);
  if (it[1]) { const s = document.createElement('small'); s.textContent = it[1]; el.appendChild(s); }
  $('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); nextToast(); }, 300); }, 2200);
}

/* ====== 游戏流程 ====== */
let bestAtStart = 0, bestToldThisGame = false;
const nameOf = k => { const i = theme.info && theme.info(k); return i ? L(i.name) : String(k); };
function startNew(manual) {
  game.reset(); busy = false; pending = null;
  bestAtStart = game.best; bestToldThisGame = false;
  clearTiles(); hideOverlay();
  for (let k = 0; k < 2; k++) { const n = game.spawn(); createTile(n.tile, n.r, n.c, 'new'); }
  updateUI(); save();
  if (manual) {
    haptic('impact', 'light');
    if (theme.onNewGame) theme.onNewGame(fx);
    fx.sound(snd('newGame'));
    mascot.emit('newGame');
  }
}

function doMove(dir) {
  if (!game || !overlay.hidden || sheetOpen()) return;
  if (busy) { pending = dir; return; }
  mascot.poke();
  const res = game.move(dir);
  if (!res) { nudge(dir); return; }
  busy = true;
  let top = 0;
  for (const op of res.ops) {
    if (op.type === 'move') { const el = tileEls.get(op.id); if (el) setPos(el, op.r, op.c); continue; }
    const ea = tileEls.get(op.a), eb = tileEls.get(op.b);
    tileEls.delete(op.a); tileEls.delete(op.b);
    if (ea) setPos(ea, op.r, op.c);
    setTimeout(() => { ea && ea.remove(); eb && eb.remove(); }, 115);
    createTile(op.m, op.r, op.c, 'merged');
  }
  if (res.spawned) createTile(res.spawned.tile, res.spawned.r, res.spawned.c, 'new');

  if (theme.onMove) theme.onMove(fx, res); else fx.sound(snd('move'));
  for (const ev of res.events) {
    top = Math.max(top, ev.level);
    setTimeout(() => (theme.onMerge ? theme.onMerge(ev, fx) : fx.defaultMerge(ev)), 100);
  }
  haptic('impact', top >= 7 ? 'medium' : 'light');
  if (top >= 8) fx.bump();
  if (res.gained) showGain(res.gained);
  updateUI(); save();
  if (res.events.length) checkProgress(res.events);
  mascotReact(res);

  setTimeout(() => {
    busy = false;
    checkEnd();
    if (pending !== null && overlay.hidden) { const d = pending; pending = null; doMove(d); } else pending = null;
  }, 120);
}

function mascotReact(res) {
  if (!bestToldThisGame && bestAtStart > 0 && game.score > bestAtStart) { bestToldThisGame = true; return mascot.emit('newBest', { score:game.score }); }
  if (res.events.length >= 3) return mascot.emit('combo');
  const top = res.events.reduce((a, e) => (e.level > a.level ? e : a), { level:0 });
  if (top.level >= 7) return mascot.emit('bigMerge', { name:nameOf(top.k) });
  let empty = 0; game.each((r, c, x) => { if (!x) empty++; });
  if (empty <= 2 && game.canMove()) mascot.emit('danger');
}

function checkEnd() {
  if (!game.won && game.hasWin()) {
    game.won = true; save();
    haptic('notify', 'success');
    if (theme.onWin) theme.onWin(fx); else celebrate();
    fx.sound(snd('win'));
    mascot.emit('win');
    setTimeout(() => showOverlay('win'), 350);
  } else if (!game.canMove()) {
    game.over = true; save();
    haptic('notify', 'error');
    fx.sound(snd('over'));
    mascot.emit('over', { score:game.score });
    setTimeout(() => showOverlay('over'), 300);
  }
}

function undo() {
  if (!game || busy || !game.undo()) return;
  hideOverlay(); renderAll('fade'); updateUI(); save();
  haptic('select');
  mascot.emit('undo');
}

/* ====== 成就 & 图鉴 ====== */
function checkProgress(events) {
  let dirty = false;
  if (theme.discover && theme.info) {
    const list = seen[theme.id] || (seen[theme.id] = []);
    for (const ev of events) {
      if (list.includes(ev.k)) continue;
      list.push(ev.k); dirty = true;
      const info = theme.info(ev.k);
      if (info) { toast('🆕 ' + L(info.name), L(info.desc)); mascot.emit('discover', { name:L(info.name) }); }
    }
    if (dirty) saveJSON(KEY_SEEN, seen);
  }
  let got = false;
  for (const a of theme.achievements || []) {
    if (ach.has(a.id)) continue;
    const ok = a.on === 'merge' ? events.length > 0 : a.on && a.on.make != null && events.some(e => e.k === a.on.make);
    if (!ok) continue;
    ach.add(a.id); got = true;
    toast('🏆 ' + L(a.name), L(a.desc));
    mascot.emit('achievement', { name:L(a.name) });
  }
  if (got) { saveJSON(KEY_ACH, [...ach]); Sound.play('ach'); haptic('notify', 'success'); }
}

/* ====== 界面 ====== */
function updateUI() {
  scoreEl.textContent = game.score;
  bestEl.textContent = game.best;
  undoLeft.textContent = game.undos;
  btnUndo.disabled = !game.prev || game.undos <= 0;
}
let ovActions = {};
function showOverlay(mode) {
  const TT = theme.texts || {}, sec = $('ovSecondary');
  if (mode === 'win') {
    $('ovTitle').textContent = L(TT.winTitle) || t('winTitle');
    $('ovText').textContent = L(TT.winText) || t('winText');
    $('ovPrimary').textContent = L(TT.keepGoing) || t('keepGoing');
    sec.textContent = t('newGame'); sec.hidden = false;
    ovActions = { p: () => { game.keep = true; hideOverlay(); save(); }, s: () => startNew(true) };
  } else {
    $('ovTitle').textContent = L(TT.overTitle) || t('overTitle');
    $('ovText').textContent = (L(TT.overText) || t('overText')).replace('{score}', game.score);
    $('ovPrimary').textContent = L(TT.tryAgain) || t('tryAgain');
    sec.textContent = t('undo') + ' (' + game.undos + ')';
    sec.hidden = !(game.prev && game.undos > 0);
    ovActions = { p: () => startNew(true), s: undo };
  }
  overlay.hidden = false;
}
function hideOverlay() { overlay.hidden = true; }

function renderWorlds() {
  const box = $('worlds');
  box.innerHTML = '';
  for (const w of WORLDS) {
    const el = document.createElement('button');
    el.className = 'world' + (w.id === world.id ? ' active' : '') + (w.soon ? ' soon' : '');
    const i = document.createElement('span'), txt = document.createElement('span'), b = document.createElement('b'), s = document.createElement('small');
    i.className = 'wi'; i.textContent = w.icon; b.textContent = L(w.name); s.textContent = w.soon ? t('soon') : L(w.tag);
    txt.append(b, s); el.append(i, txt);
    if (!w.soon) el.onclick = () => { closeSheets(); haptic('select'); if (w.id !== world.id) activateWorld(w.id); };
    box.appendChild(el);
  }
}
function renderSkins() {
  const box = $('skins');
  box.innerHTML = '';
  for (const key in SKINS) {
    const sk = SKINS[key], card = document.createElement('button'), sw = document.createElement('div');
    card.className = 'skin-card' + (key === settings.skin ? ' active' : '');
    sw.className = 'swatch';
    sw.style.background = typeof sk.preview === 'string' ? sk.preview : sk.preview[scheme()];
    [[2, 1], [8, 3], [128, 7]].forEach(([v, lv]) => {
      const s = tileStyle(key, lv), b = document.createElement('b');
      b.textContent = v; b.style.background = s.bg; b.style.color = s.fg;
      if (key === 'neon') { b.style.border = '1.5px solid ' + s.glow; b.style.boxShadow = '0 0 6px ' + s.glow; }
      if (key === 'glass') { b.style.borderRadius = '8px'; b.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,.6)'; }
      sw.appendChild(b);
    });
    const label = document.createElement('span');
    label.textContent = L(sk.name);
    card.append(sw, label);
    card.onclick = () => { settings.skin = key; applySkin(); renderSkins(); saveSettings(); haptic('select'); };
    box.appendChild(card);
  }
}
function renderAchs() {
  const box = $('achs'), list = (theme && theme.achievements) || [];
  box.innerHTML = '';
  if (!list.length) { const p = document.createElement('small'); p.style.opacity = .6; p.textContent = t('noAch'); box.appendChild(p); return; }
  for (const a of list) {
    const el = document.createElement('div'), i = document.createElement('span'), txt = document.createElement('div'), b = document.createElement('b'), s = document.createElement('small');
    el.className = 'ach' + (ach.has(a.id) ? '' : ' locked');
    i.className = 'ai'; i.textContent = a.icon || '🏆'; b.textContent = L(a.name); s.textContent = L(a.desc);
    txt.append(b, s); el.append(i, txt); box.appendChild(el);
  }
}
/* ====== 看板娘 ====== */
const mascot = S.createMascot($('dock'), { lang:() => LANG, onTap:() => haptic('impact', 'light') });
const characters = {};
let mascotIds = [];
const owned = new Set(loadJSON('so2048_owned') || []);   // 商店预留：已购买的商品 ID
function isUnlocked(ch) {
  const u = ch && ch.unlock;
  if (CONFIG.SHOP_TEST_MODE || !u || u.type === 'free' || owned.has('mascot:' + ch.id)) return true;
  return u.type === 'achievement' && ach.has(u.id);
}
async function loadCharacters() {
  try { mascotIds = await S.Assets.json('assets/mascots/index.json'); } catch (e) { mascotIds = ['nono']; }
  await Promise.all(mascotIds.map(async id => {
    try { characters[id] = await S.Assets.json('assets/mascots/' + id + '/character.json'); } catch (e) { characters[id] = { id, name:id }; }
  }));
}
async function useMascot(id) {
  if (!characters[id] || !isUnlocked(characters[id])) id = mascotIds.find(x => characters[x] && isUnlocked(characters[x])) || 'nono';
  settings.mascot = id;
  await mascot.load(id);
}
function renderMascots() {
  const box = $('mascots');
  box.innerHTML = '';
  for (const id of mascotIds) {
    const ch = characters[id] || { id }, open = isUnlocked(ch), u = ch.unlock || {};
    const card = document.createElement('button'), mp = document.createElement('div'), b = document.createElement('b'), s = document.createElement('small');
    card.className = 'mcard' + (id === settings.mascot ? ' active' : '') + (open ? '' : ' locked');
    mp.className = 'mp';
    const pv = S.Assets.url('assets/mascots/' + id + '/preview') || S.Assets.url('assets/mascots/' + id + '/normal');
    if (pv) { const im = new Image(); im.src = pv; im.alt = ''; mp.appendChild(im); } else mp.innerHTML = S.jellySVG(ch, 'normal');
    b.textContent = L(ch.name); s.textContent = L(ch.type);
    card.append(mp, b, s);
    if (u.type === 'stars' || u.type === 'achievement') {
      const tag = document.createElement('span');
      tag.className = 'lock';
      tag.textContent = u.type === 'stars' ? '⭐' + u.price : '🏆';
      tag.title = u.type === 'stars' ? (CONFIG.SHOP_TEST_MODE ? t('testFree') : '') : t('lockAch');
      card.appendChild(tag);
    }
    card.onclick = async () => {
      if (!open) { haptic('notify', 'warning'); return; }
      haptic('select');
      await useMascot(id); saveSettings(); renderMascots();
      mascot.emit('enter');
    };
    box.appendChild(card);
  }
}
function renderMotion() {
  const box = $('optMotion');
  box.innerHTML = '';
  [[0, 'motionOff'], [.5, 'motionLow'], [1, 'motionFull']].forEach(([v, k]) => {
    const b = document.createElement('button');
    b.textContent = t(k); b.className = settings.motion === v ? 'on' : '';
    b.onclick = () => { settings.motion = v; mascot.setMotion(v); saveSettings(); renderMotion(); mascot.kick(.3, 200); };
    box.appendChild(b);
  });
}

const sheetOpen = () => sheets.some(s => s.classList.contains('open'));
function openSheet(el) {
  if (el.id === 'sheetWorlds') renderWorlds();
  else {
    renderSkins(); renderAchs(); renderMascots(); renderMotion();
    $('optHaptics').checked = settings.haptics; $('optSound').checked = settings.sound;
    $('optMascot').checked = settings.mascotOn; $('optMascotText').checked = settings.mascotText;
  }
  sheets.forEach(s => s.classList.toggle('open', s === el));
  backdrop.hidden = false;
  if (ver('6.1')) tg.BackButton.show();
}
function closeSheets() {
  sheets.forEach(s => s.classList.remove('open'));
  backdrop.hidden = true;
  if (ver('6.1')) tg.BackButton.hide();
}

/* ====== 存档（按世界隔离 + 云同步 + 兼容第一版） ====== */
const KEY_SAVE = id => 'so2048_save_' + id, KEY_SET = 'so2048_settings', KEY_ACH = 'so2048_ach', KEY_SEEN = 'so2048_seen';
const LEGACY_SAVE = 'g2048_classic_v1', LEGACY_SET = 'g2048_settings';
const timers = {};
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function cloudSet(k, v) {
  if (!cloudOK()) return;
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => { try { tg.CloudStorage.setItem(k, v, () => {}); } catch (e) {} }, 800);
}
function saveJSON(k, obj) {
  const s = JSON.stringify(obj);
  try { localStorage.setItem(k, s); } catch (e) {}
  cloudSet(k, s);
}
const save = () => game && saveJSON(KEY_SAVE(theme.id), game.serialize());
const saveSettings = () => saveJSON(KEY_SET, settings);
function localSave(id) {
  let s = null;
  try { s = localStorage.getItem(KEY_SAVE(id)) || (id === 'classic' ? localStorage.getItem(LEGACY_SAVE) : null); } catch (e) {}
  return s;
}
function afterRestore() {
  renderAll('fade'); updateUI(); hideOverlay();
  if (game.over) showOverlay('over');
}
function cloudSyncWorld(id, localAt) {
  if (!cloudOK()) return;
  const keys = [KEY_SAVE(id)];
  if (id === 'classic') keys.push(LEGACY_SAVE);
  try {
    tg.CloudStorage.getItems(keys, (err, vals) => {
      if (err || !vals || !theme || theme.id !== id) return;
      const str = vals[keys[0]] || vals[keys[1]];
      if (!str) return;
      try {
        const d = JSON.parse(str);
        if ((d.at || 0) > localAt) { if (game.restore(d)) afterRestore(); }
        else if ((d.best | 0) > game.best) { game.best = d.best | 0; updateUI(); }
      } catch (e) {}
    });
  } catch (e) {}
}
function cloudSyncGlobal(hadLocalSettings) {
  if (!cloudOK()) return;
  try {
    tg.CloudStorage.getItems([KEY_SET, KEY_ACH, KEY_SEEN], (err, vals) => {
      if (err || !vals) return;
      try {
        if (vals[KEY_SET] && !hadLocalSettings) {
          const s = JSON.parse(vals[KEY_SET]);
          Object.assign(settings, s, { world:settings.world });
          Sound.on = settings.sound; applySkin();
        }
        if (vals[KEY_ACH]) { JSON.parse(vals[KEY_ACH]).forEach(id => ach.add(id)); saveJSON(KEY_ACH, [...ach]); }
        if (vals[KEY_SEEN]) {
          const cs = JSON.parse(vals[KEY_SEEN]);
          for (const id in cs) seen[id] = [...new Set([...(seen[id] || []), ...cs[id]])];
          saveJSON(KEY_SEEN, seen);
        }
      } catch (e) {}
    });
  } catch (e) {}
}

/* ====== 世界（主题）按需加载 ====== */
function loadWorld(w) {
  if (S.themes[w.id]) return Promise.resolve(S.themes[w.id]);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = w.src + '?v=' + VERSION;
    s.onload = () => (S.themes[w.id] ? res(S.themes[w.id]) : rej(new Error('theme not registered')));
    s.onerror = () => { s.remove(); rej(new Error('load failed')); };
    document.head.appendChild(s);
  });
}
async function activateWorld(id, initial) {
  const w = WORLDS.find(x => x.id === id && !x.soon) || WORLDS[0];
  if (game && !initial) save();
  $('worldLabel').textContent = t('loading');
  let th;
  try { th = await loadWorld(w); }
  catch (e) {
    toast('⚠️ ' + t('loadFail'));
    if (!game && w.id !== 'classic') return activateWorld('classic', true);
    $('worldLabel').textContent = L(world.name);
    return;
  }
  theme = th; world = w; game = new S.Game(th, CONFIG.FREE_UNDOS);
  settings.world = w.id; saveSettings();
  $('worldLabel').textContent = L(w.name);
  $('hint').textContent = L(th.hint) || t('hint');
  decor.className = 'decor';
  decor.innerHTML = th.decor || '';
  busy = false; pending = null; hideOverlay();
  const at = game.restore(localSave(w.id));
  if (at) afterRestore(); else startNew(false);
  if (th.onEnter) th.onEnter(fx);
  bestAtStart = game.best; bestToldThisGame = false;
  mascot.setWorld(w.id);
  if (!initial) setTimeout(() => mascot.emit('enter'), 300);
  cloudSyncWorld(w.id, at);
}

/* ====== 输入 ====== */
const KEYS = { ArrowUp:0, w:0, W:0, ArrowRight:1, d:1, D:1, ArrowDown:2, s:2, S:2, ArrowLeft:3, a:3, A:3 };
addEventListener('keydown', e => {
  if (e.key === 'Escape') return closeSheets();
  if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); return undo(); }
  if (e.key in KEYS && !e.ctrlKey && !e.metaKey) { e.preventDefault(); doMove(KEYS[e.key]); }
});
let sx = 0, sy = 0, tracking = false;
stage.addEventListener('pointerdown', e => { tracking = true; sx = e.clientX; sy = e.clientY; });
stage.addEventListener('pointerup', e => {
  if (!tracking) return;
  tracking = false;
  const dx = e.clientX - sx, dy = e.clientY - sy;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
});
stage.addEventListener('pointercancel', () => { tracking = false; });
board.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointerdown', () => Sound.unlock(), { once:true });
addEventListener('keydown', () => Sound.unlock(), { once:true });

$('btnNew').onclick = () => game && startNew(true);
btnUndo.onclick = undo;
$('btnSettings').onclick = () => openSheet($('sheetSettings'));
$('btnWorld').onclick = () => openSheet($('sheetWorlds'));
backdrop.onclick = closeSheets;
$('ovPrimary').onclick = () => ovActions.p && ovActions.p();
$('ovSecondary').onclick = () => ovActions.s && ovActions.s();
$('optHaptics').onchange = e => { settings.haptics = e.target.checked; saveSettings(); haptic('select'); };
$('optMascot').onchange = e => { settings.mascotOn = e.target.checked; mascot.setEnabled(settings.mascotOn); saveSettings(); requestAnimationFrame(fit); };
$('optMascotText').onchange = e => { settings.mascotText = e.target.checked; mascot.setText(settings.mascotText); saveSettings(); };
$('optSound').onchange = e => { settings.sound = e.target.checked; Sound.on = settings.sound; saveSettings(); Sound.unlock(); Sound.play('pop'); };

const donate = $('btnDonate');
if (CONFIG.DONATE_URL && !isIOS) {
  donate.hidden = false;
  donate.onclick = () => {
    try { if (tg && tg.openLink) return tg.openLink(CONFIG.DONATE_URL); } catch (e) {}
    window.open(CONFIG.DONATE_URL, '_blank', 'noopener');
  };
}

/* ====== 启动 ====== */
document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
root.lang = LANG === 'zh' ? 'zh-CN' : 'en';
$('cells').innerHTML = '<i></i>'.repeat(16);
$('ver').textContent = 'So 2048! v' + VERSION;

const localSet = loadJSON(KEY_SET) || loadJSON(LEGACY_SET);
if (localSet) Object.assign(settings, localSet);
ach = new Set(loadJSON(KEY_ACH) || []);
seen = loadJSON(KEY_SEEN) || {};
Sound.on = settings.sound;
fit();
applySkin();
new ResizeObserver(fit).observe(stage);

if (tg) {
  try {
    tg.ready(); tg.expand();
    if (ver('7.7')) tg.disableVerticalSwipes();
    tg.onEvent('themeChanged', applySkin);
    tg.onEvent('viewportChanged', fit);
    if (ver('6.1')) tg.BackButton.onClick(closeSheets);
  } catch (e) {}
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!tg || !tg.colorScheme) applySkin(); });

mascot.setMotion(settings.motion);
mascot.setText(settings.mascotText);
mascot.setEnabled(settings.mascotOn);
activateWorld(settings.world || 'classic', true).then(async () => {
  await loadCharacters();
  await useMascot(settings.mascot);
  setTimeout(() => mascot.emit('enter'), 400);
});
cloudSyncGlobal(!!localSet);
})();
