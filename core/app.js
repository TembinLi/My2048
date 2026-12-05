/* So 2048! · 界面层：渲染、皮肤、音效、特效、输入、存档、Telegram */
(() => {
'use strict';
const S = window.So2048;
const VERSION = '0.5.7';

/* ====== 配置：以后主要改这里 ====== */
const CONFIG = {
  DONATE_URL: '',   // 填捐赠页网址，例如 'https://tembinli.github.io/donate/'；留空则不显示按钮
  MAX_UNDOS_PER_GAME: 3, // 每局最多撤销次数（免费与付费共用）
  MAX_SWAPS_PER_GAME: 2, // 每局最多交换次数
  MAX_SMASHES_PER_GAME: 2, // 每局最多粉碎次数
  MAX_RESONANCES_PER_GAME: 1, // 每局最多共鸣次数
  MAX_HINTS_PER_GAME: 2, // 每局免费灵感次数
  SHOP_TEST_MODE: true, // 测试模式：所有角色/商品直接可用，购买不扣真实 Stars（接入支付前保持 true）
  DEFAULT_LANG: 'en',       // 默认语言
  AUTO_DETECT_LANG: false,  // true = 按 Telegram/浏览器语言自动选择；false = 默认英语，玩家手动切换
  WELCOME_UNDOS: 3,         // 新玩家见面礼
  FREE_UNDOS_PER_DAY: 1,    // 每日免费撤销
  UNDO_BUY_LIMIT_PER_DAY: 20,
  API_BASE: 'https://so2048-api.tembinli888.workers.dev',   // 服务端地址；留空 = 纯本地模式
  TERMS_URL: 'https://tembinli.github.io/My2048/terms.html', // 用户协议页（购买前展示）
};

/* 世界列表：新增主题时在这里加一行，soon:true 表示“即将推出” */
const WORLDS = [
  { id:'classic', src:'themes/classic.js',   icon:'🔢' },
  { id:'pcb',     src:'themes/pcb/theme.js', icon:'🔌' },
  { id:'history',  soon:true, icon:'📜' },
  { id:'language', soon:true, icon:'🌍' },
  { id:'food',     soon:true, icon:'🍜' },
  { id:'animals',  soon:true, icon:'🐼' },
  { id:'art',      soon:true, icon:'🖼️' },
  { id:'anime',    soon:true, icon:'✨' },
];

/* ====== Telegram ====== */
const tg = (window.Telegram && window.Telegram.WebApp) || null;
const ver = v => { try { return !!(tg && tg.isVersionAtLeast(v)); } catch (e) { return false; } };
const isIOS = !!(tg && tg.platform === 'ios');
const cloudOK = () => ver('6.9') && !!tg.CloudStorage;

/* ====== 服务端（Cloudflare Worker） ======
 * 只有在 Telegram 内打开且填写了 API_BASE 时启用；否则全部走本地存档。
 * 服务器是背包、已购商品、成就奖励的唯一权威。 */
const Server = {
  get on() { return !!(CONFIG.API_BASE && tg && tg.initData); },
  async call(path, body, keepalive) {
    const r = await fetch(CONFIG.API_BASE.replace(/\/$/, '') + path, {
      method:'POST', headers:{ 'Content-Type':'application/json', 'X-Init-Data':tg.initData }, body:JSON.stringify(body || {}), keepalive:!!keepalive,
    });
    return r.json();
  },
};

/* ====== 多语言（见 core/i18n.js 与 locales/） ====== */
const I18N = S.I18n;
const t = (k, v) => I18N.t(k, v);
const L = o => I18N.L(o);
const worldName = w => t('world.' + w.id);

/* ====== 皮肤（按等级配色，与主题无关） ====== */
/* 皮肤登记。免费：classic/glass/neon。系列皮肤（付费）多了：
 *   product 商品 ID · pal 11 级方块配色 · dark 深色底（粒子用发光叠加）
 *   ambient 常驻背景粒子 · shapes 合成粒子形状 · sound 合成音（替换默认“啵”）
 * 样式（棋盘/方块/对话框/背景纹理）在 core/skins.css 的 body[data-skin=xxx] 里。 */
const SKINS = {
  classic: { header:{light:'#faf8ef',dark:'#16151b'}, preview:{light:'#bbada0',dark:'#2a2733'} },
  glass:   { header:'#0c1230', preview:'linear-gradient(135deg,#ff4fa3,#5a6cff 55%,#2fd3ff)', dark:true },
  neon:    { header:'#07060f', preview:'#0c0a1d', dark:true },
  littledays: { product:'skin.littledays', header:'#fff0f5', preview:'#ffd9e6', sound:'squeak', newGameSound:'new_littledays', shapes:[5, 5, 0],
    pal:['#fff6fa','#ffe3ee','#ffd0e1','#ffc2a8','#ffd59e','#fff0a0','#c8f0b8','#b5e6ff','#c9c2ff','#ffb3d1','#ff8fb8'],
    ambient:{ shape:5, colors:['#ffb3cb','#ffd0df','#ffc78e'], n:12, speed:-16, sway:14, size:13 },
    burst:{ colors:['#ff8fb8','#ffb3d1','#ffc2a8','#ffe38e','#ffffff'], shapes:[5, 5, 0], sizeK:1.35, speedK:.92, grav:420, drag:.92, life:1.05, vr:.55, starColor:'#fff0a8', waveColor:'#ff8fb8' } },
  millennium: { product:'skin.millennium', header:'#e4e3f6', preview:'linear-gradient(160deg,#f2f1fc,#c9d4f2)', sound:'chime', newGameSound:'new_millennium', shapes:[4, 4, 2, 0], gloss:true,
    pal:['#ffffff','#f1f2ff','#e2e6ff','#cfd6ff','#bcc5ff','#c3b2ff','#d2a8f4','#e5a5df','#f2a9c6','#9fb4ff','#7d8fff'],
    ambient:{ shape:4, colors:['#ffffff','#d6dcfb','#a8befa','#c9d6ff'], n:52, speed:20, sway:18, size:11 },
    burst:{ colors:['#7b96ff','#a8b8ff','#c59bff','#62c4ff','#ffffff'], shapes:[4, 4, 2, 0], sizeK:1.45, speedK:.85, grav:180, drag:.90, life:1.35, vr:.35, starColor:'#b8ccff', waveColor:'#8ca4ff' } },
  heisei: { product:'skin.heisei', header:'#1f2b33', preview:'#d8ccb4', dark:true, sound:'epiano', newGameSound:'new_heisei', shapes:[3, 3, 3, 0],
    pal:['#f2e8d0','#e8d7a9','#9cc5b8','#6fa8a0','#e0a46a','#c9714f','#b5506a','#7b4f8f','#3f6f9a','#2f4f6f','#e6c35c'],
    ambient:{ shape:7, colors:['#ffffff','#eef4f7','#d8e2e6','#f5f1e6'], n:52, speed:-9, sway:20, size:7 },
    burst:{ colors:['#f7b8cc','#ffd9e4','#e8c488','#d998b0','#f2e8d0'], shapes:[3, 3, 3, 0], sizeK:1.4, speedK:.9, grav:260, drag:.91, life:1.25, vr:.45, starColor:'#f5dfa0', waveColor:'#f7b8cc' } },
  showa: { product:'skin.showa', header:'#0d0b24', preview:'linear-gradient(180deg,#0d0b24,#47215e)', dark:true, sound:'fm', newGameSound:'new_showa', shapes:[2, 2, 6, 0], gloss:true,
    pal:['#4ff0ff','#36c9ff','#7a8cff','#b26bff','#ff5fb2','#ff7a7a','#ffb347','#ffe14d','#9dff6b','#ff3d8b','#ffffff'],
    ambient:{ shape:2, colors:['#ffffff','#4ff0ff','#ff6ec7','#ffe14d'], n:56, speed:6, sway:0, size:7, twinkle:true },
    burst:{ colors:['#4ff0ff','#ff5fb2','#ffe14d','#b26bff','#ffffff'], shapes:[2, 2, 6, 0], sizeK:1.25, speedK:1.22, grav:320, drag:.94, life:.95, vr:.8, starColor:'#4ff0ff', waveColor:'#ff5fb2' } },
  romance: { product:'skin.romance', header:'#f7efe0', preview:'#fffaf0', sound:'harp', newGameSound:'new_romance', shapes:[3, 3, 5, 2],
    pal:['#fffaf0','#fbe9e4','#f6d3d8','#efb7c3','#e295aa','#d4708a','#c45f7c','#a8476a','#c9a24a','#b38630','#7a2a3e'],
    ambient:{ shape:3, colors:['#d4708a','#e8a0b4','#c45f7c','#d8b464'], n:30, speed:24, sway:32, size:13 },
    burst:{ colors:['#d4708a','#e89bb0','#b84a68','#d4ae58','#fff5e4'], shapes:[3, 3, 5, 2], sizeK:1.4, speedK:.92, grav:240, drag:.91, life:1.3, vr:.45, starColor:'#e2bd64', waveColor:'#d4708a' } },
};
const FREE_SKINS = Object.keys(SKINS).filter(k => !SKINS[k].product);
const skinOwned = k => SKINS[k] && (!SKINS[k].product || owned.has(SKINS[k].product));
// 方块文字颜色：按底色亮度自动选深/浅
const lum = hex => { const n = parseInt(hex.slice(1), 16); return (.299 * (n >> 16) + .587 * (n >> 8 & 255) + .114 * (n & 255)) / 255; };
const CLASSIC = ['#eee4da','#ede0c8','#f2b179','#f59563','#f67c5f','#f65e3b','#edcf72','#edcc61','#edc850','#edc53f','#edc22e'];
const NEON_HUES = [190,165,135,95,55,30,0,330,300,270,240];
function tileStyle(skin, lv) {
  const i = Math.max(1, Math.round(lv)), sk = SKINS[skin];
  if (sk && sk.pal) {
    const c = sk.pal[Math.min(i, sk.pal.length) - 1], light = lum(c) > .62;
    const ink = { littledays:'#8a4f5c', millennium:'#2e3a7a', heisei:'#2a1e1a', showa:'#1a0a2e', romance:'#6b2737' }[skin];
    return { bg: sk.gloss ? `linear-gradient(170deg,#fff 0%,${c} 38%,${c} 70%,color-mix(in srgb,${c} 80%,#000))` : c,
             fg: light ? ink : '#fff', glow: i >= 7 ? c + 'aa' : 'transparent', solid: c };
  }
  if (skin === 'glass') {
    const h = (200 + (i - 1) * 32) % 360;
    return { bg:`linear-gradient(145deg,hsla(${h},95%,78%,.46),hsla(${(h+28)%360},90%,58%,.24))`, fg:'#fff',
             glow:`hsla(${h},95%,64%,.42)`, solid:`hsl(${h},95%,72%)` };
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
const btnHint = $('btnHint'), btnSwap = $('btnSwap'), btnSmash = $('btnSmash'), btnResonance = $('btnResonance');
const hintLeft = $('hintLeft'), swapLeft = $('swapLeft'), smashLeft = $('smashLeft'), resLeft = $('resLeft');
const pickBar = $('pickBar'), pickText = $('pickText'), pickCancel = $('pickCancel'), itemDock = $('itemDock'), btnItemsToggle = $('btnItemsToggle');
const sheets = [$('sheetWorlds'), $('sheetSettings')], backdrop = $('backdrop');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const particles = S.createParticles(fxLayer);
const motionK = () => (reduced ? 0 : settings.motion == null ? 1 : settings.motion);   // 动画强度：0 / 0.5 / 1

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
    src.buffer = buf; f.type = 'highpass'; f.frequency.value = o.hp || 2500;
    let node = src.connect(f);
    if (o.lp) { const f2 = a.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = o.lp; node = node.connect(f2); }
    const t0 = a.currentTime + (o.at || 0);
    if (o.attack) { g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(o.v || .05, t0 + o.attack); }
    else g.gain.value = o.v || .05;
    node.connect(g).connect(a.destination); src.start(t0);
  }
  // FM 合成（昭和电子琴 / 80 年代合成器的“DX7”音色）
  function fm(f, d, o = {}) {
    const a = ctx(); if (!a) return;
    const t0 = a.currentTime + (o.at || 0), car = a.createOscillator(), mod = a.createOscillator(), mg = a.createGain(), g = a.createGain();
    car.frequency.value = f; mod.frequency.value = f * (o.ratio || 2);
    mg.gain.setValueAtTime(f * (o.index || 3), t0); mg.gain.exponentialRampToValueAtTime(f * .05, t0 + d);
    g.gain.setValueAtTime(.0001, t0); g.gain.exponentialRampToValueAtTime(o.v || .04, t0 + .008); g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
    mod.connect(mg).connect(car.frequency); car.connect(g).connect(a.destination);
    car.start(t0); mod.start(t0); car.stop(t0 + d + .02); mod.stop(t0 + d + .02);
  }
  // 五声音阶：合成越大音越高，连续合成像在弹一段旋律
  const PENTA = [0, 2, 4, 7, 9];
  const note = (base, lv) => { const i = Math.max(0, (lv || 1) - 1); return base * Math.pow(2, (PENTA[i % 5] + 12 * Math.floor(i / 5)) / 12); };
  const P = {
    pop:    () => tone(520, .09, { to:780, v:.05 }),
    /* —— 系列皮肤的合成音 —— */
    chime:  lv => { const f = note(784, lv); tone(f, .5, { v:.035 }); tone(f * 2.76, .25, { v:.012 }); },                 // 千禧：玻璃风铃
    fm:     lv => fm(note(392, lv), .32, { ratio:1, index:2.2, v:.045 }),                                                // 昭和之夜：FM 合成器
    epiano: lv => { const f = note(330, lv); fm(f, .6, { ratio:14, index:.6, v:.03 }); tone(f, .6, { v:.03 }); },          // 平成：电钢琴
    harp:   lv => { const f = note(523, lv); [0, 1, 2].forEach(i => tone(f * [1, 1.25, 1.5][i], .55, { type:'triangle', v:.03, at:i * .045 })); }, // 浪漫：竖琴拨弦
    squeak: lv => tone(note(700, lv), .1, { to:note(700, lv) * 1.6, v:.04, type:'triangle' }),                           // 小小日常：玩具吱吱
    /* —— 角色点击音（合成，不是配音） —— */
    'tap.harp':   () => [659, 784, 988, 1319].forEach((f, i) => tone(f, .5, { type:'triangle', v:.025, at:i * .05 })),
    'tap.snap':   () => { noise(.03, { v:.08, hp:1800 }); noise(.28, { v:.025, hp:400, lp:2400, attack:.12, at:.05 }); },
    'tap.type':   () => { noise(.018, { v:.07, hp:2000, lp:7000 }); tone(1900, .04, { type:'square', v:.008, at:.012 }); },
    'tap.chime':  () => [1568, 2093, 1760].forEach((f, i) => tone(f, .7, { v:.018, at:i * .09 })),
    'tap.squeak': () => tone(900, .12, { to:1500, type:'triangle', v:.04 }),
    'tap.clink':  () => { tone(2637, .25, { v:.02 }); tone(3520, .18, { v:.012, at:.03 }); },
    'tap.boing':  () => tone(180, .28, { to:520, type:'triangle', v:.05 }),
    'tap.clank':  () => { fm(220, .2, { ratio:3.5, index:6, v:.03 }); noise(.04, { v:.03, hp:1200 }); },
    'tap.ting':   () => tone(2349, .4, { v:.022 }),
    'tap.bloop':  () => tone(320, .14, { to:160, v:.05 }),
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
    new_littledays: () => { [523, 659, 784].forEach((f, i) => tone(f, .14, { type:'triangle', v:.06, at:i * .065 })); tone(1047, .22, { type:'sine', v:.05, at:.2 }); },
    new_millennium: () => { [698, 880, 1047, 1319].forEach((f, i) => { tone(f, .32, { type:'sine', v:.045, at:i * .065 }); tone(f * 2, .18, { type:'sine', v:.015, at:i * .065 }); }); },
    new_heisei: () => { [293.7, 349.2, 440, 523.3, 659.3].forEach((f, i) => tone(f, .42, { type:'triangle', v:.035, at:i * .05 })); },
    new_showa: () => { [392, 493.9, 587.3, 740, 880].forEach((f, i) => tone(f, .16, { type:'sawtooth', v:.022, at:i * .05 })); tone(880, .35, { type:'triangle', v:.04, at:.25 }); },
    new_romance: () => { [392, 493.9, 587.3, 784, 987.8, 1174.7].forEach((f, i) => tone(f, .36, { type:'sine', v:.038, at:i * .045 })); },
    coin:   () => { tone(1319, .08, { type:'square', v:.025 }); tone(1976, .25, { type:'square', v:.025, at:.07 }); },
    cheer:  () => {   // 号角 + 人群欢呼（滤波噪声模拟）
      [523, 659, 784].forEach((f, i) => tone(f, .14, { type:'triangle', v:.06, at:i * .1 }));
      [523, 659, 784, 1047].forEach(f => tone(f, .9, { type:'triangle', v:.035, at:.32 }));
      noise(1.6, { v:.06, hp:700, lp:4200, attack:.35, at:.1 });
      [0, .12, .2, .33, .41, .55].forEach(t0 => noise(.05, { v:.05, hp:1800, lp:6000, at:.25 + t0 }));
    },
  };
  return {
    play(n, arg) {
      if (!on || !n || !P[n]) return;
      const now = performance.now();
      if (now - (last[n] || 0) < 60) return; // 同一帧多次合并只响一次
      last[n] = now;
      try { P[n](arg); } catch (e) {}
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
// 排行榜：slot = 'main' 普通局（经典世界 = 休闲榜） | 'ch' 挑战局（每日挑战 / 挑战局，单独存档）
let slot = 'main', starting = false, lastResult = null;
const LB_WORLD = 'classic';
let settings = { lang:'', skin:'classic', scheme:'auto', haptics:true, sound:true, world:'classic', mascotF:'bobo/default', mascotM:'rin/default', mascotSide:'f', mascotText:true, motion:1 };
const EMPTY_INV = { undo:0, swap:0, smash:0, resonance:0 };
const itemKeyOf = p => (p && p.item) || (String((p && p.id) || '').split('.')[1] || 'undo');
const fmtReward = rw => {
  if (!rw) return '';
  if (typeof rw === 'number') return t('rewardUndo', { n: rw });
  return Object.entries(rw).filter(([, n]) => n > 0).map(([k, n]) => t('rewardItem', { name: t('item.' + k), n })).join(' · ');
};
const gameOpts = () => ({ maxUndos:CONFIG.MAX_UNDOS_PER_GAME, maxSwaps:CONFIG.MAX_SWAPS_PER_GAME, maxSmashes:CONFIG.MAX_SMASHES_PER_GAME, maxResonances:CONFIG.MAX_RESONANCES_PER_GAME, maxHints:CONFIG.MAX_HINTS_PER_GAME });
let ach = new Set(), seen = {}, rewarded = new Set(), inv = Object.assign({}, EMPTY_INV), stats = { games:0 }, daily = {};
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
  particles.resize(b, b);
}
const center = (r, c) => [M.gap + c * (M.cell + M.gap) + M.cell / 2, M.gap + r * (M.cell + M.gap) + M.cell / 2];

/* ====== 外观 ====== */
function scheme() {
  if (settings.scheme === 'light' || settings.scheme === 'dark') return settings.scheme;   // 玩家手动指定
  if (tg && tg.colorScheme) return tg.colorScheme;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
let ambient = null, previewT = 0, previewFrom = null;
// 商店里“试穿”：临时换上 6 秒，不保存、不需要购买
function previewSkin(k) {
  if (!SKINS[k]) return;
  clearTimeout(previewT);
  closePages();
  toast('👀 ' + t('previewing', { name:t('skin.' + k) }));
  if (previewFrom == null) previewFrom = settings.skin;
  body.dataset.skin = k; particles.glow = !!SKINS[k].dark;
  ambient && ambient.set(SKINS[k].ambient || null, motionK());
  if (theme) tileEls.forEach(el => fillTile(el, el._k));
  const realSkin = settings.skin; settings.skin = k;   // 让方块配色与合成音跟着预览
  previewT = setTimeout(() => { settings.skin = realSkin; previewFrom = null; applySkin(); }, 6000);
}
function applySkin() {
  if (!SKINS[settings.skin] || !skinOwned(settings.skin)) settings.skin = 'classic';
  const sk = SKINS[settings.skin];
  body.dataset.skin = settings.skin;
  body.dataset.scheme = scheme();
  particles.glow = settings.skin === 'classic' ? scheme() === 'dark' : !!sk.dark;
  if (!ambient) ambient = S.createAmbient(body);
  ambient.set(sk.ambient || null, motionK());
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
    const k = motionK(); if (!k) return;
    const [x, y] = center(r, c);
    particles.burst(x, y, { n:Math.round(n * k), colors:color, speed:M.cell * 2.6 * spread, size:M.cell * .07 });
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
  sound: (n, arg) => Sound.play(n, arg),
  haptic,
  toast: (title, sub) => toast(title, sub),
  color: lv => tileStyle(settings.skin, lv).solid,
  defaultMerge(ev) {
    const k = motionK();
    if (k) {   // 合成越大：粒子越多、飞得越远；5 级以上加星星，7 级（128）以上加冲击波
      const [x, y] = center(ev.r, ev.c), lv = ev.level, solid = tileStyle(settings.skin, lv).solid;
      const b = (SKINS[settings.skin] && SKINS[settings.skin].burst) || null;
      const cols = b && b.colors ? [solid, ...b.colors] : [solid, solid, ...particles.RAINBOW];
      particles.burst(x, y, {
        n: Math.round(Math.min(14 + lv * 4, 70) * k),
        colors: cols,
        speed: M.cell * (2.2 + lv * .2) * (b && b.speedK || 1),
        size: M.cell * (.06 + lv * .004) * (b && b.sizeK || 1),
        grav: b && b.grav != null ? b.grav : undefined,
        drag: b && b.drag != null ? b.drag : undefined,
        life: b && b.life != null ? b.life : undefined,
        vr: b && b.vr != null ? b.vr : undefined,
        stars: lv >= 5 ? Math.round(Math.min(lv - 3, 8) * k) : 0,
        starColor: b && b.starColor || undefined,
        shapes: (b && b.shapes) || SKINS[settings.skin].shapes || [0, 1, 1],
      });
      if (lv >= 7) particles.wave(x, y, { r0:M.cell * .3, r1:M.cell * (1.1 + (lv - 7) * .18), color:(b && b.waveColor) || solid, width:M.cell * .08 });
    }
    fx.sound(snd('merge'), ev.level);
  },
};
const DEFAULT_SND = { merge:'pop', win:'win', over:'down', move:null, newGame:null };
const snd = name => {
  const v = theme && theme.sounds && name in theme.sounds ? theme.sounds[name] : DEFAULT_SND[name];
  // 系列皮肤有自己的合成音与新游戏音效：只替换默认行为，主题世界（如 PCB）的特色音效保持不变
  const sk = SKINS[settings.skin];
  if (name === 'merge' && v === 'pop' && sk && sk.sound) return sk.sound;
  if (name === 'newGame' && !v && sk && sk.newGameSound) return sk.newGameSound;
  return v;
};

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
async function startNew(manual) {
  cancelPick();
  if (slot === 'ch') return exitChallenge();   // 挑战中按“新游戏” = 结束挑战（会先确认）
  if (starting) return; starting = true;
  // 经典世界的普通局 = 休闲榜对局：用服务器发的种子（通常已提前领好，不用等）
  let ticket = null;
  try { if (world.id === LB_WORLD && Server.on) ticket = await runs.takeCasual(1500); } catch (e) {}
  starting = false;
  if (runs.alive() && game.meta.run.mode === 'casual' && game.log.length > game.meta.run.synced) runs.sync('newgame');   // 上一局剩下的操作补交
  busy = false; pending = null;
  bestAtStart = game.best; bestToldThisGame = false;
  clearTiles(); hideOverlay();
  for (const n of game.start(ticket ? ticket.seed : undefined)) createTile(n.tile, n.r, n.c, 'new');
  if (ticket) game.meta.run = { token:ticket.token, id:ticket.runId, mode:'casual', synced:0 };
  runs.attach(game); applyMode();
  stats.games = (stats.games || 0) + 1; saveJSON(KEY_STATS, stats);
  if (Server.on) Server.call('/api/stats/game').catch(() => {});
  updateUI(); save();
  checkAchievements([]);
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
  runs.track();
  if (res.events.length) checkProgress(res.events);
  checkAchievements(res.events);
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
    lastResult = null;
    const done = runs.alive() ? runs.sync('end', { end:true }).then(r => { lastResult = r; }).catch(() => {}) : Promise.resolve();
    setTimeout(() => { showOverlay('over'); done.then(() => { if (!overlay.hidden && lastResult && lastResult.rank) showOverlay('over'); }); }, 300);
  }
}

function syncInv(d) {
  if (!d) return;
  Object.assign(inv, EMPTY_INV, d);
  saveJSON(KEY_INV, inv);
  if (game) updateUI();
}
function isChallengeRun() {
  const run = runs.alive() ? game.meta.run : null;
  return !!(run && run.mode !== 'casual');
}
function deductServerItem(item) {
  const run = runs.alive() ? game.meta.run : null;
  if (run) runs.sync('item');
  else if (Server.on) Server.call('/api/item/use', { item }).then(d => { if (d && d.inv) syncInv(d.inv); }).catch(() => {});
}

function undo() {
  cancelPick();
  if (!game || busy || !game.prev) return;
  if (isChallengeRun()) return toast('🔒 ' + t('lb.noUndoChallenge'));   // 挑战局禁止任何道具
  if (game.undos <= 0) return toast(t('gameUndoCap'));
  if (inv.undo <= 0) { toast(t('noUndoLeft')); return openPage(pageShop, 'items'); }
  if (!game.undo()) return;
  inv.undo--; saveJSON(KEY_INV, inv);
  deductServerItem('undo');
  hideOverlay(); renderAll('fade'); updateUI(); save();
  haptic('select');
  mascot.emit('undo');
}

/* ====== v0.5.3 新道具：灵感 / 交换 / 粉碎 / 共鸣 ====== */
let pickMode = null;   // null | { type:'swap'|'smash'|'resonance', first:null|idx }
function refreshPickVisuals() {
  board.classList.toggle('picking', !!pickMode);
  pickBar.hidden = !pickMode;
  btnSwap.classList.toggle('on', !!(pickMode && pickMode.type === 'swap'));
  btnSmash.classList.toggle('on', !!(pickMode && pickMode.type === 'smash'));
  btnResonance.classList.toggle('on', !!(pickMode && pickMode.type === 'resonance'));
  if (!game) return;
  let firstKey = null;
  if (pickMode && pickMode.first != null) {
    const t0 = game.grid[pickMode.first >> 2][pickMode.first & 3];
    firstKey = t0 ? t0.k : null;
  }
  game.each((r, c, x) => {
    if (!x) return;
    const el = tileEls.get(x.id);
    if (!el) return;
    const idx = r * 4 + c;
    const isFirst = !!(pickMode && pickMode.first === idx);
    const isMatch = !!(pickMode && pickMode.type === 'resonance' && pickMode.first != null && !isFirst && firstKey != null && game.tryMerge(firstKey, x.k));
    const isDim = !!(pickMode && pickMode.type === 'resonance' && pickMode.first != null && !isFirst && !isMatch);
    el.classList.toggle('picked', isFirst);
    el.classList.toggle('pick-match', isMatch);
    el.classList.toggle('pick-dim', isDim);
  });
}
function cancelPick() {
  if (!pickMode) return;
  pickMode = null;
  refreshPickVisuals();
}
function tileCount() { let n = 0; game.each((r, c, x) => { if (x) n++; }); return n; }
function hasResonancePair() {
  const list = [];
  game.each((r, c, x) => { if (x) list.push(x.k); });
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (game.tryMerge(list[i], list[j])) return true;
  return false;
}
function closeItemDock() { itemDock.classList.remove('open'); btnItemsToggle.setAttribute('aria-expanded', 'false'); }
function startPick(type) {
  closeItemDock();
  if (!game || busy) return;
  if (isChallengeRun()) return toast('🔒 ' + t('lb.noUndoChallenge'));
  if (pickMode && pickMode.type === type) { cancelPick(); haptic('select'); return; }
  const left = type === 'swap' ? game.swaps : type === 'smash' ? game.smashes : game.resonances;
  const cap = type === 'swap' ? game.maxSwaps : type === 'smash' ? game.maxSmashes : game.maxResonances;
  if (left <= 0) return toast(t('itemCap', { n: cap }));
  if ((inv[type] || 0) <= 0) { toast(t('noItemLeft', { name: t('item.' + type) })); return openPage(pageShop, 'items'); }
  if (tileCount() < 2) return toast(t('pick.need2'));
  if (type === 'resonance' && !hasResonancePair()) return toast(t('pick.noPair'));
  hideOverlay();
  pickMode = { type, first: null };
  pickText.textContent = (type === 'swap' ? '🔀 ' + t('pick.swap1') : type === 'smash' ? '💥 ' + t('pick.smash') : '✨ ' + t('pick.res1'));
  refreshPickVisuals();
  haptic('select');
}
async function onPickCell(r, c) {
  if (!pickMode || !game || busy) return;
  const tile = game.grid[r][c];
  if (!tile) return;
  const idx = r * 4 + c, type = pickMode.type;
  if (type === 'smash') {
    const lv = theme.level(tile.k);
    if (lv >= 8) {
      const val = (theme.tile(tile.k) && theme.tile(tile.k).text) || String(tile.k);
      if (!await modal.ask({ title: t('smashConfirmTitle', { val }), text: t('smashConfirmText', { val }), ok: t('item.smash'), cancel: t('cancel'), danger: true })) return;
    }
    const res = game.smash(idx);
    if (!res) return;
    inv.smash--; saveJSON(KEY_INV, inv);
    deductServerItem('smash');
    fx.burst(r, c, fx.color(lv), 22, 1.1);
    Sound.play('down'); haptic('impact', 'medium');
    cancelPick(); renderAll('fade'); updateUI(); save();
    return;
  }
  if (pickMode.first == null) {
    pickMode.first = idx;
    pickText.textContent = type === 'swap' ? '🔀 ' + t('pick.swap2') : '✨ ' + t('pick.res2');
    refreshPickVisuals();
    haptic('select');
    return;
  }
  if (pickMode.first === idx) {
    pickMode.first = null;
    pickText.textContent = type === 'swap' ? '🔀 ' + t('pick.swap1') : '✨ ' + t('pick.res1');
    refreshPickVisuals();
    haptic('select');
    return;
  }
  const first = pickMode.first;
  if (type === 'swap') {
    const res = game.swap(first, idx);
    if (!res) return;
    inv.swap--; saveJSON(KEY_INV, inv);
    deductServerItem('swap');
    Sound.play('pop'); haptic('impact', 'light');
    cancelPick(); renderAll('fade'); updateUI(); save();
    return;
  }
  if (type === 'resonance') {
    const res = game.resonance(first, idx);
    if (!res) return toast(t('pick.cantMerge'));
    inv.resonance--; saveJSON(KEY_INV, inv);
    deductServerItem('resonance');
    cancelPick(); renderAll('fade'); updateUI(); save();
    const ev = { k: res.k, level: res.level, r: res.br, c: res.bc, score: res.score, tags: res.tags };
    if (theme.onMerge) theme.onMerge([ev], fx); else fx.defaultMerge(ev);
    haptic('impact', 'heavy');
    checkAchievements([ev]);
    if (!game.won && game.hasWin()) {
      game.won = true; save();
      if (theme.onWin) theme.onWin(fx);
      Sound.play('win'); haptic('notify', 'success');
      mascot.emit('win');
      setTimeout(() => showOverlay('win'), 260);
    } else if (!game.canMove()) {
      game.over = true; save();
      Sound.play('over'); haptic('notify', 'error');
      mascot.emit('over');
      setTimeout(() => showOverlay('over'), 300);
    }
  }
}
function useHint() {
  closeItemDock();
  cancelPick();
  if (!game || busy) return;
  if (isChallengeRun()) return toast('🔒 ' + t('lb.noUndoChallenge'));
  if (game.hints <= 0) return toast(t('hintCap'));
  const res = S.bestMove(game);
  if (!res) return toast(t('hintNoMove'));
  game.hints--; save(); updateUI();
  haptic('select'); Sound.play('pop');
  const msg = t('hintSay', { dir: t('dir.' + res.dir) });
  if (!mascot.speak(msg, 'thinking')) toast('💡 ' + msg);
}

/* ====== 社区：官方频道、分享、抢先体验提示（v0.5.1） ======
 * 分享链接带来源参数（startapp），服务器在新玩家注册时记录首次来源，用于营销归因（不作为奖励凭证）：
 *   sh_game 分享游戏 · sh_score 普通局成绩 · sh_daily 每日挑战 · sh_ranked 挑战局 · sh_rank 排行榜名次 · sh_ach 成就
 * 成绩类分享只用服务器验证过的数据，排名注明“分享时”。 */
const CHANNEL = 'So2048Game', PLAY_URL = 'https://t.me/So2048Bot/play';
function openTg(url) {
  try { if (tg && tg.openTelegramLink) return tg.openTelegramLink(url); } catch (e) {}
  window.open(url, '_blank');
}
function openChannel() { haptic('select'); openTg('https://t.me/' + CHANNEL); }
function share(src, text) {
  const url = PLAY_URL + '?startapp=' + src;
  haptic('select');
  if (tg && tg.openTelegramLink) return openTg('https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(text));
  if (navigator.share) return navigator.share({ text, url }).catch(() => {});
  try { navigator.clipboard.writeText(text + '\n' + url); toast('📋 ' + t('share.copied')); } catch (e) {}
}
const fmtN = n => Number(n || 0).toLocaleString();
// 根据服务器返回的结算结果生成分享文案
function shareResult(res, mode) {
  if (!res || !res.ok) return;
  const v = { score:fmtN(res.score), max:fmtN(res.maxTile), rank:res.rank ? res.rank.rank : '' };
  if (mode === 'daily') return share('sh_daily', t('share.daily', Object.assign(v, { day:(res.rank && res.rank.period || '').slice(2) })) + (v.rank ? '\n' + t('share.rankNow', v) : ''));
  if (mode === 'ranked') return share('sh_ranked', t('share.ranked', v) + (v.rank ? '\n' + t('share.rankWeek', v) : ''));
  return share('sh_score', t('share.score', v));
}
function shareAchievement(a) { share('sh_ach', t('share.ach', { name:L(a.name), desc:L(a.desc) })); }
function shareRank(d, board, period) {
  share('sh_rank', t('share.rank', { board:t(board === 'casual' ? 'lb.casual' : 'lb.challenge'), period:t('lb.' + period), rank:d.rank, score:fmtN(d.score) }));
}
// 抢先体验提示：测试模式（模拟购买）时显示，可关闭；测试员（真实扣款）不显示
function renderEarlyAccess() {
  const el = $('eaBanner');
  el.hidden = !!settings.eaClosed || payMode === 'stars';
  if (!el.hidden) $('eaText').textContent = '🧪 ' + t('ea.short');
}
// 点提示：弹出完整说明，可以直接去官方频道
async function showEarlyAccess() {
  if (await modal.ask({ title:'🧪 ' + t('ea.title'), text:t('ea.text'), ok:'📢 ' + t('channel'), cancel:t('ea.ok') })) openChannel();
}

/* ====== 排行榜：对局上报 + 挑战模式 ====== */
const runs = S.createRuns({
  server:Server,
  look:() => { try { return currentMascotId(); } catch (e) { return null; } },
  save:() => save(),
  onInv:d => syncInv(d),
  onLost:reason => {
    applyMode();
    toast(reason === 'taken_over' ? '📱 ' + t('lb.takenOver') : reason === 'expired' ? '⌛ ' + t('lb.expired') : 'ℹ️ ' + t('lb.nowLocal'), reason === 'taken_over' ? '' : t('lb.nowLocalSub'));
  },
  onPaused:() => { if (!lbPausedTold) { lbPausedTold = true; toast('🛠️ ' + t('lb.paused')); } },
});
let lbPausedTold = false;
// 顶部模式标签：普通局显示“休闲榜”，挑战中显示“每日挑战 / 挑战局 / 练习”，点一下结束挑战
function applyMode() {
  const chip = $('modeChip'), r = game && game.meta && game.meta.run;
  body.dataset.slot = slot;
  if (slot === 'ch') {
    const m = game.meta.mode;
    chip.textContent = (game.meta.practice ? '🎯 ' + t('lb.practice') : m === 'daily' ? '🏆 ' + t('lb.dailyShort') : '⚔️ ' + t('lb.rankedShort')) + (r && r.dead ? ' · ' + t('lb.local') : '') + ' · ' + t('lb.end');
    chip.hidden = false;
  } else if (world && world.id === LB_WORLD && Server.on) {
    chip.textContent = r && !r.dead ? '☕ ' + t('lb.casual') : '📴 ' + t('lb.local');
    chip.hidden = false;
  } else chip.hidden = true;
  if (game) updateUI();
}
async function enterChallenge(mode) {
  if (!Server.on) return toast(t('lb.needTelegram'));
  if (slot === 'ch') { if (!await leaveChallenge(true)) return; }
  if (world.id !== LB_WORLD) await activateWorld(LB_WORLD);
  const r = await runs.begin(mode, 8000);
  if (!r || !r.ok) return toast('⚠️ ' + (r && r.error === 'lb_paused' ? t('lb.paused') : t('lb.netError')));
  if (r.practice && !await modal.ask({ title:t('lb.dailyDone'), text:t('lb.dailyDoneText', { score:(r.best && r.best.score) || 0 }), ok:t('lb.practice'), cancel:t('cancel') })) return;
  closePages();
  save();                                    // 先保存普通局
  slot = 'ch'; settings.slot = 'ch'; saveSettings();
  game = new S.Game(theme, gameOpts());
  busy = false; pending = null; lastResult = null; clearTiles(); hideOverlay();
  if (r.resume) {   // 断线 / 关闭后回来 / 换设备：回到原来那一局
    const local = loadJSON(KEY_SAVE(theme.id + '@ch'));
    if (local && local.meta && local.meta.run && local.meta.run.id === r.runId && (local.log || '').startsWith(r.log)) {
      game.restore(local); game.meta.run.token = r.token; game.meta.run.dead = null;
    } else {
      game.restore(Object.assign({}, r.state, { log:r.log, meta:{ t0:Date.now() } }));
      game.meta.run = { token:r.token, id:r.runId, mode, synced:r.seq, needTakeover:r.device !== runs.device() };
    }
    renderAll('fade');
  } else {
    for (const n of game.start(r.seed)) createTile(n.tile, n.r, n.c, 'new');
    game.meta.run = r.practice ? null : { token:r.token, id:r.runId, mode, synced:0 };
    game.meta.practice = !!r.practice;
  }
  game.meta.mode = mode;
  bestAtStart = game.best; bestToldThisGame = false;
  runs.attach(game); applyMode(); save();
  haptic('notify', 'success'); fx.sound(snd('newGame'));
  toast(r.practice ? '🎯 ' + t('lb.practiceStart') : mode === 'daily' ? '🏆 ' + t('lb.dailyStart') : '⚔️ ' + t('lb.rankedStart'), r.practice ? t('lb.practiceSub') : t('lb.challengeSub'));
  mascot.emit('newGame');
  if (game.over) showOverlay('over');
}
// 关闭游戏后重新打开时回到挑战局（只读本地存档，下一次同步时与服务器核对）
function resumeChallengeSlot() {
  const local = loadJSON(KEY_SAVE(theme.id + '@ch'));
  if (!local) { settings.slot = 'main'; saveSettings(); return; }
  save(); slot = 'ch';
  game = new S.Game(theme, gameOpts());
  if (!game.restore(local)) { slot = 'main'; settings.slot = 'main'; saveSettings(); return activateWorld(LB_WORLD); }
  afterRestore(); runs.attach(game); applyMode();
}
// 主动结束挑战：以当前分数结算（关闭游戏、切后台、断线都不算结束）
async function exitChallenge() {
  const r = runs.alive() ? game.meta.run : null;
  if (r && !game.over) {
    if (!await modal.ask({ title:t('lb.endTitle'), text:t('lb.endText', { score:game.score }), ok:t('lb.endOk'), cancel:t('cancel') })) return;
    lastResult = await runs.sync('end', { end:true }).catch(() => null);
    if (lastResult && lastResult.ok) { haptic('notify', 'success'); showOverlay('over'); return; }   // 先显示结算（可查看排行榜 / 分享），再由按钮返回普通游戏
    if (!lastResult) toast('⚠️ ' + t('lb.endPending'));   // 没网：成绩保留在本机，恢复网络后自动提交
  }
  return leaveChallenge();
}
async function leaveChallenge(silent) {
  if (slot !== 'ch') return true;
  if (runs.alive() && runs.pending() > 0) await runs.sync('leave').catch(() => {});
  save();
  slot = 'main'; settings.slot = 'main'; saveSettings();
  game = new S.Game(theme, gameOpts());
  busy = false; pending = null; hideOverlay();
  const at = game.restore(localSave(theme.id));
  if (at) afterRestore(); else await startNew(false);
  runs.attach(game); applyMode();
  bestAtStart = game.best; bestToldThisGame = false;
  if (!silent) haptic('select');
  return true;
}
// 排行榜页面
const lbState = { board:'challenge', period:'daily' };
let lbMeCache = null;
async function lbMe(fresh) {
  if (!fresh && lbMeCache && Date.now() - lbMeCache.at < 20000) return lbMeCache.d;
  const d = await Server.call('/api/lb/me').catch(() => null);
  if (d && d.ok) lbMeCache = { at:Date.now(), d };
  return d;
}
function lookAvatar(look) {
  const ch = look && characters[look];
  if (!ch) return '<span class="ava-dot">?</span>';
  if (ch.style === 'jelly') return S.jellySVG(ch, 'happy');
  const u = S.Assets.url(ch.dir + 'normal');
  return u ? '<img src="' + u + '" alt="">' : '<span class="ava-dot">' + (ch.name || '?').slice(0, 1) + '</span>';
}
function renderLb() {
  S.renderLeaderboard($('lbBody'), $('lbMeta'), {
    t, haptic, toast, state:lbState, online:Server.on,
    call:(path, b) => Server.call(path, b), lbMe,
    avatar:lookAvatar, myLook:() => currentMascotId(),
    onStart:mode => enterChallenge(mode),
    shareRank,
  });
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
}

/* 成就：通用成就 + 当前世界成就；奖励每个成就只发一次 */
function checkAchievements(events) {
  const c = { events, score:game.score, games:stats.games || 0, assisted:game.assisted,
              elapsed:(Date.now() - ((game.meta && game.meta.t0) || Date.now())) / 1000 };
  let got = false;
  for (const a of [...S.Achievements.GLOBAL, ...(theme.achievements || [])]) {
    if (ach.has(a.id) || !S.Achievements.matches(a, c)) continue;
    ach.add(a.id); got = true;
    const rw = a.reward && Object.keys(a.reward).length ? a.reward : null;
    a._granted = null;
    if (rw && !rewarded.has(a.id)) {
      rewarded.add(a.id);
      for (const [k, v] of Object.entries(rw)) if (k in EMPTY_INV && v > 0) inv[k] = (inv[k] || 0) + v;
      a._granted = rw;   // 先乐观显示，服务器模式下再以服务器结果为准
      if (Server.on) Server.call('/api/achievements/claim', { id:a.id }).then(d => { if (d && d.inv) syncInv(d.inv); }).catch(() => {});
    }
    celebration.show(a);
    mascot.emit('achievement', { name:L(a.name) });
  }
  if (got) { saveJSON(KEY_ACH, [...ach]); saveJSON(KEY_REWARDED, [...rewarded]); saveJSON(KEY_INV, inv); updateUI(); }
}

/* ====== 界面 ====== */
function updateUI() {
  const locked = isChallengeRun();
  scoreEl.textContent = game.score;
  bestEl.textContent = game.best;
  undoLeft.textContent = inv.undo;
  btnUndo.disabled = !game.prev || game.undos <= 0;
  btnUndo.classList.toggle('locked', locked);
  hintLeft.textContent = game.hints;
  swapLeft.textContent = inv.swap || 0;
  smashLeft.textContent = inv.smash || 0;
  resLeft.textContent = inv.resonance || 0;
  btnHint.classList.toggle('locked', locked || game.hints <= 0);
  btnSwap.classList.toggle('locked', locked || game.swaps <= 0);
  btnSmash.classList.toggle('locked', locked || game.smashes <= 0);
  btnResonance.classList.toggle('locked', locked || game.resonances <= 0);
}
let ovActions = {};
function showOverlay(mode) {
  const TT = theme.texts || {}, sec = $('ovSecondary'), shb = $('ovShare');
  shb.hidden = true;
  if (mode === 'win') {
    $('ovTitle').textContent = L(TT.winTitle) || t('winTitle');
    $('ovText').textContent = L(TT.winText) || t('winText');
    $('ovPrimary').textContent = L(TT.keepGoing) || t('keepGoing');
    sec.textContent = t('newGame'); sec.hidden = false;
    ovActions = { p: () => { game.keep = true; hideOverlay(); save(); }, s: () => startNew(true) };
  } else if (slot === 'ch') {   // 挑战结束：显示排名，回到普通游戏
    $('ovTitle').textContent = game.meta.practice ? t('lb.practiceOver') : t('lb.challengeOver');
    $('ovText').textContent = t('lb.finalScore', { score:game.score }) + (lastResult && lastResult.rank ? ' · ' + t('lb.rankIs', { rank:lastResult.rank.rank }) : '');
    $('ovPrimary').textContent = '🏆 ' + t('leaderboard');
    sec.textContent = t('lb.backToNormal'); sec.hidden = false;
    ovActions = { p: () => { leaveChallenge(); openPage(pageLb); }, s: () => leaveChallenge() };
    if (lastResult && lastResult.ok && !game.meta.practice) { const m = game.meta.mode, r = lastResult; shb.hidden = false; shb.textContent = '📤 ' + t('share.btnScore'); shb.onclick = () => shareResult(r, m); }
  } else {
    $('ovTitle').textContent = L(TT.overTitle) || t('overTitle');
    $('ovText').textContent = (L(TT.overText) || t('overText')).replace('{score}', game.score) + (lastResult && lastResult.rank ? ' · ' + t('lb.casualRank', { rank:lastResult.rank.rank }) : '');
    $('ovPrimary').textContent = L(TT.tryAgain) || t('tryAgain');
    sec.textContent = t('undo') + ' (' + inv.undo + ')';
    sec.hidden = !(game.prev && game.undos > 0);
    ovActions = { p: () => startNew(true), s: undo };
    if (lastResult && lastResult.ok) { const r = lastResult; shb.hidden = false; shb.textContent = '📤 ' + t('share.btnScore'); shb.onclick = () => shareResult(r, 'casual'); }   // 只分享服务器验证过的成绩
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
    i.className = 'wi'; i.textContent = w.icon; b.textContent = worldName(w); s.textContent = w.soon ? t('soon') : t('world.' + w.id + '.tag');
    txt.append(b, s); el.append(i, txt);
    if (!w.soon) el.onclick = () => { closeSheets(); haptic('select'); if (w.id !== world.id) activateWorld(w.id); };
    box.appendChild(el);
  }
}
function skinSwatch(key) {
  const sk = SKINS[key], sw = document.createElement('div');
  sw.className = 'swatch';
  sw.style.background = typeof sk.preview === 'string' ? sk.preview : sk.preview[scheme()];
  [[2, 1], [8, 3], [128, 7]].forEach(([v, lv]) => {
    const s = tileStyle(key, lv), b = document.createElement('b');
    b.textContent = v; b.style.background = s.bg; b.style.color = s.fg;
    if (key === 'neon') { b.style.border = '1.5px solid ' + s.glow; b.style.boxShadow = '0 0 6px ' + s.glow; }
    if (key === 'glass' || key === 'millennium') { b.style.borderRadius = '8px'; b.style.boxShadow = 'inset 0 1px 0 rgba(255,255,255,.6)'; }
    if (key === 'heisei') b.style.border = '1.5px solid #2a1e1a';
    if (key === 'romance') b.style.boxShadow = '0 0 0 1px #c9a24a';
    if (key === 'littledays') b.style.borderRadius = '10px';
    if (key === 'showa') b.style.boxShadow = '0 0 6px ' + s.solid;
    sw.appendChild(b);
  });
  return sw;
}
// 设置里只显示免费 + 已购买的皮肤，最后一张卡去商店看更多
function renderSkins() {
  const box = $('skins');
  box.innerHTML = '';
  for (const key in SKINS) {
    if (!skinOwned(key)) continue;
    const card = document.createElement('button'), label = document.createElement('span');
    card.className = 'skin-card' + (key === settings.skin ? ' active' : '');
    label.textContent = t('skin.' + key);
    card.append(skinSwatch(key), label);
    card.onclick = () => { settings.skin = key; applySkin(); renderSkins(); saveSettings(); haptic('select'); };
    box.appendChild(card);
  }
  if (Object.keys(SKINS).some(k => !skinOwned(k))) {
    const card = document.createElement('button'), sw = document.createElement('div'), label = document.createElement('span');
    card.className = 'skin-card more'; sw.className = 'swatch more'; sw.textContent = '🛍️';
    label.textContent = t('moreSkins');
    card.append(sw, label);
    card.onclick = () => openPage(pageShop, 'skinsTab');
    box.appendChild(card);
  }
}
/* ====== 看板娘 ====== */
// 点角色：轻震 + 角色专属的合成音（tapSound 写在 character.json，如 "tap.harp"）
const mascot = S.createMascot($('dock'), { L, onTap:() => { haptic('impact', 'light'); const ch = characters[currentMascotId()]; if (ch && ch.tapSound) Sound.play(ch.tapSound); } });
const characters = {};
let mascotIds = [];
const KEY_OWNED = 'so2048_owned';
const owned = new Set(loadJSON(KEY_OWNED) || []);   // 已购买的商品，如 mascot:<id>
/* 角色本体（名字/性格/台词）与外观（画风/图片/价格）分离：
 * 可选择的单位是“外观”，ID 为 角色/外观，如 kurosawa/heisei；
 * characters[ID] = 角色本体 + 该外观的合并数据。 */
function isUnlocked(ch) {
  const u = ch && ch.unlock;
  if (!u || u.type === 'free' || owned.has(u.product)) return true;
  return u.type === 'achievement' && ach.has(u.id);
}
const genderOf = id => ((characters[id] && characters[id].gender) === 'm' ? 'm' : 'f');
const currentMascotId = () => (settings.mascotSide === 'm' ? settings.mascotM : settings.mascotSide === 'f' ? settings.mascotF : null);
const priceOf = ch => { const u = ch && ch.unlock; if (!u || u.type !== 'stars') return null; const pr = products.find(p => p.id === u.product); return pr ? pr.price : u.price || null; };
async function loadCharacters() {
  let charIds = [];
  try { charIds = await S.Assets.json('assets/mascots/index.json'); } catch (e) { charIds = ['bobo']; }
  const persons = await Promise.all(charIds.map(id => S.Assets.json('assets/mascots/' + id + '/character.json').catch(() => ({ id, name:id }))));
  mascotIds = [];
  persons.forEach((p, i) => {
    const charId = charIds[i], looks = p.looks && p.looks.length ? p.looks : [{ id:'default', dir:'' }];
    for (const lk of looks) {
      const key = charId + '/' + lk.id, merged = Object.assign({}, p, lk);
      merged.id = key; merged.charId = charId; merged.lookId = lk.id; merged.lookName = lk.name || null;
      merged.name = p.name; merged.dir = 'assets/mascots/' + charId + '/' + (lk.dir ? lk.dir + '/' : '');
      delete merged.looks;
      characters[key] = merged; mascotIds.push(key);
    }
  });
  for (const id of mascotIds) {
    if (characters[id].style !== 'jelly') {   // 立绘外观：预加载预览图，加载完刷新卡片
      const dir = characters[id].dir, refresh = () => { if (sheets[1].classList.contains('open')) renderMascots(); if (pageShop.classList.contains('open')) renderShop(); };
      S.Assets.want(dir + 'preview', refresh); S.Assets.want(dir + 'normal', refresh);
    }
  }
}
let loadedMascot = null;
// 显示某个角色：记到对应性别的槽位，并切换到该性别
async function useMascot(id) {
  const ok = x => characters[x] && isUnlocked(characters[x]);
  if (!ok(id)) id = mascotIds.find(x => ok(x) && genderOf(x) === genderOf(id)) || 'bobo/default';
  if (genderOf(id) === 'm') settings.mascotM = id; else settings.mascotF = id;
  settings.mascotSide = genderOf(id);
  await applyMascot();
}
// 按当前开关（看板娘 / 看板郎 / 都不显示）刷新
async function applyMascot() {
  const id = currentMascotId();
  mascot.setEnabled(!!id);
  if (id && id !== loadedMascot) { loadedMascot = id; await mascot.load(id); }
  requestAnimationFrame(fit);
}
const serverErr = d => t({ limit_reached:'limitReached', expired:'expiredMsg', already_owned:'owned', invoice_failed:'serverError' }[d && d.error] || 'serverError');
let payMode = 'test', isTester = false;   // 由服务器告知：stars = 真实支付，test = 测试模式

/* 统一购买流程（道具 / 角色外观 / 支持开发）
 * 服务器模式：服务器建订单 → 真实支付时弹出 Telegram Stars 付款窗口 → 等服务器确认到账 → 同步背包
 * 本地模式：测试发放 */
function openInvoice(link) {
  return new Promise(res => {
    try { tg.openInvoice(link, status => res(status)); } catch (e) { res('failed'); }
  });
}
async function waitOrderPaid(orderId) {   // 付款窗口关闭后，等待服务器收到 Telegram 的到账通知
  for (let i = 0; i < 20; i++) {
    const d = await Server.call('/api/order', { orderId }).catch(() => null);
    if (d && d.ok && d.status === 'paid') { applyServerState(d); return true; }
    if (d && d.ok && (d.status === 'failed' || d.status === 'refunded')) return false;
    await new Promise(r => setTimeout(r, 800));
  }
  return false;
}
async function purchase(p, name) {
  if (!p) return false;
  if (Server.on) {
    const d = await Server.call('/api/shop/buy', { productId:p.id, title:name, description:'So 2048! · ' + name }).catch(() => null);
    if (!d || !d.ok) { toast('⚠️ ' + serverErr(d)); return false; }
    if (d.mode === 'stars') {
      const status = await openInvoice(d.link);
      if (status === 'cancelled') { Server.call('/api/order/cancel', { orderId:d.orderId }).catch(() => {}); toast(t('payCancelled')); return false; }   // 只改“仍在等待付款”的订单；真付了照样发货
      if (status === 'failed') { toast('⚠️ ' + t('payFailed')); return false; }
      toast('⏳ ' + t('payProcessing'));
      if (!await waitOrderPaid(d.orderId)) { toast('⚠️ ' + t('payPending')); return false; }
    } else applyServerState(d);
  } else {
    if (!CONFIG.SHOP_TEST_MODE) return false;
    if (p.type === 'item') { const ik = itemKeyOf(p); inv[ik] = (inv[ik] || 0) + (p.qty || 1); saveJSON(KEY_INV, inv); }
    else { owned.add(p.id); (p.items || []).forEach(x => owned.add(x)); saveJSON(KEY_OWNED, [...owned]); }
  }
  if (p.type === 'item' && itemKeyOf(p) === 'undo') addBuys(p.qty || 1);
  Sound.play('coin'); haptic('notify', 'success');
  toast('✅ ' + t('bought'), p.type === 'item' ? `${t('item.' + itemKeyOf(p))}：${inv[itemKeyOf(p)] || 0}` : name);
  updateUI();
  return true;
}
// 购买确认弹窗：价格 + 用户协议（Telegram 要求购买前同意条款）
const confirmBuy = (name, price) => modal.ask({
  title:t('buyTitle', { name }), text:t('price', { price }),
  note:(payMode === 'stars' ? '' : t('testNote') + '\n') + t('termsAgree'),
  link:{ text:t('termsLink'), onClick:() => openExternal(CONFIG.TERMS_URL) },
  ok:t('buy'), cancel:t('cancel'),
});
function openExternal(url) {
  try { if (tg && tg.openLink) return tg.openLink(url); } catch (e) {}
  window.open(url, '_blank', 'noopener');
}
async function buyMascot(ch) {
  const price = priceOf(ch), name = L(ch.name) + (ch.lookName ? ' · ' + L(ch.lookName) : '');
  if (!await confirmBuy(name, price)) return false;
  return purchase(products.find(x => x.id === ch.unlock.product), name);
}
/* 卡片角标：限定（可带截止日期 until）、NEW */
const NEW_DAYS = 14;   // 上架后自动显示 NEW 的天数
function badgeList(ch) {
  const out = [];
  const prod = ch.unlock && products.find(p => p.id === ch.unlock.product);
  const until = (prod && prod.until) || ch.until;   // 截止日期以商品表为准（服务器也用它判断）
  const badges = [...(ch.badges || [])];
  if (ch.listedAt && !badges.includes('new') && (Date.now() - new Date(ch.listedAt)) / 864e5 < NEW_DAYS) badges.push('new');
  for (const b of badges) {
    if (b === 'limited' && until) {
      const days = Math.ceil((new Date(until + 'T23:59:59') - Date.now()) / 864e5);
      out.push({ cls:'limited', text:t('badge.limited') + (days >= 0 ? ' · ' + t('daysLeft', { n:days }) : '') });
    } else out.push({ cls:b, text:t('badge.' + b) });
  }
  return out;
}
function addBadges(card, ch) {
  const list = badgeList(ch);
  if (!list.length) return;
  const box = document.createElement('div'); box.className = 'badges';
  for (const b of list) { const s = document.createElement('span'); s.className = 'badge-' + b.cls; s.textContent = b.text; box.appendChild(s); }
  card.appendChild(box);
}
function renderMascots() {
  for (const g of ['f', 'm']) {
    const box = $(g === 'f' ? 'mascotsF' : 'mascotsM');
    box.innerHTML = '';
    for (const id of mascotIds.filter(x => genderOf(x) === g && isUnlocked(characters[x]))) {   // 设置里只显示已拥有的角色
      const ch = characters[id] || { id }, open = isUnlocked(ch), u = ch.unlock || {};
      const card = document.createElement('button'), mp = document.createElement('div'), b = document.createElement('b'), sm = document.createElement('small');
      const active = id === (g === 'f' ? settings.mascotF : settings.mascotM);
      card.className = 'mcard' + (active ? ' active' : '') + (active && settings.mascotSide === g ? ' on' : '') + (open ? '' : u.type === 'stars' ? ' paid' : ' locked');
      mp.className = 'mp';
      const pv = ch.style === 'jelly' ? null : S.Assets.url(ch.dir + 'preview') || S.Assets.url(ch.dir + 'normal');
      if (pv) { const im = new Image(); im.src = pv; im.alt = ''; mp.appendChild(im); } else mp.innerHTML = S.jellySVG(ch, 'normal');
      b.textContent = L(ch.name); sm.textContent = ch.lookName ? L(ch.lookName) : L(ch.type);
      card.append(mp, b, sm);
      addBadges(card, ch);
      if (!open) {
        const tag = document.createElement('span');
        tag.className = 'lock';
        tag.textContent = u.type === 'stars' ? '⭐' + (priceOf(ch) || '') : '🏆';
        card.appendChild(tag);
      }
      card.onclick = async () => {
        if (!open) {
          if (u.type === 'stars' && await buyMascot(ch)) { await useMascot(id); saveSettings(); renderMascots(); mascot.emit('enter'); }
          else if (u.type !== 'stars') { haptic('notify', 'warning'); toast('🔒 ' + t('lockAch')); }
          return;
        }
        haptic('select');
        await useMascot(id); saveSettings(); renderMascots(); renderMascotSwitches();
        mascot.emit('enter');
      };
      box.appendChild(card);
    }
    const more = document.createElement('button');   // 未拥有的角色去商店看
    more.className = 'mcard more';
    more.innerHTML = '<div class="mp more-ico">🛍️</div>';
    const mb = document.createElement('b'); mb.textContent = t('moreChars'); more.appendChild(mb);
    more.onclick = () => openPage(pageShop, 'characters');
    box.appendChild(more);
  }
  renderMascotSwitches();
}
function renderMascotSwitches() {
  $('optGirl').checked = settings.mascotSide === 'f';
  $('optBoy').checked = settings.mascotSide === 'm';
}
function renderLang() {
  const sel = $('optLang');
  sel.innerHTML = '';
  for (const l of I18N.LANGS) { const o = document.createElement('option'); o.value = l.code; o.textContent = l.name; sel.appendChild(o); }
  sel.value = I18N.lang;
}
function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  if (world) $('worldLabel').textContent = worldName(world);
  $('hint').textContent = (theme && L(theme.hint)) || t('hint');
}
function renderScheme() {
  const box = $('optScheme');
  box.innerHTML = '';
  [['auto', 'schemeAuto'], ['light', 'schemeLight'], ['dark', 'schemeDark']].forEach(([v, k]) => {
    const b = document.createElement('button');
    b.textContent = t(k); b.className = (settings.scheme || 'auto') === v ? 'on' : '';
    b.onclick = () => { settings.scheme = v; applySkin(); saveSettings(); renderScheme(); renderSkins(); haptic('select'); };
    box.appendChild(b);
  });
}
function renderMotion() {
  const box = $('optMotion');
  box.innerHTML = '';
  [[0, 'motionOff'], [.5, 'motionLow'], [1, 'motionFull']].forEach(([v, k]) => {
    const b = document.createElement('button');
    b.textContent = t(k); b.className = settings.motion === v ? 'on' : '';
    b.onclick = () => { settings.motion = v; mascot.setMotion(v); saveSettings(); renderMotion(); applySkin(); mascot.kick(.3, 200); };
    box.appendChild(b);
  });
}

const sheetOpen = () => sheets.some(s => s.classList.contains('open')) || pages.some(p => p.classList.contains('open')) || modal.open || !$('cele').hidden;
function openSheet(el) {
  if (el.id === 'sheetWorlds') renderWorlds();
  else {
    renderSkins(); renderMascots(); renderMotion(); renderScheme(); renderLang();
    $('optHaptics').checked = settings.haptics; $('optSound').checked = settings.sound;
    $('optMascotText').checked = settings.mascotText;
  }
  sheets.forEach(s => s.classList.toggle('open', s === el));
  backdrop.hidden = false;
  if (ver('6.1')) tg.BackButton.show();
}
/* ====== 全屏页面：成就 / 商店 ====== */
const pageAch = $('pageAch'), pageShop = $('pageShop'), pageLb = $('pageLb'), pages = [pageAch, pageShop, pageLb];
const modal = S.createModal($('modal'));
const celebration = S.Achievements.createCelebration($('cele'), { t, L, haptic, sound:n => Sound.play(n), reduced:() => reduced || settings.motion === 0, fmtReward });
let shopTab = 'items', products = [], catalog = null;
async function renderAchPage() {
  const sections = [{ title:t('general'), list:S.Achievements.GLOBAL }];
  for (const w of WORLDS.filter(w => !w.soon)) {
    try { const th = await loadWorld(w); if (th.achievements && th.achievements.length) sections.push({ title:worldName(w), list:th.achievements }); } catch (e) {}
  }
  S.renderAchievementsPage($('achBody'), $('achMeta'), { t, L, has:id => ach.has(id), sections:() => sections, share:shareAchievement, fmtReward });
}
function renderShop(tab) {
  if (tab) shopTab = tab;
  S.renderShopPage($('shopTabs'), $('shopBody'), $('shopMeta'), {
    t, L, haptic, toast, inv, products, catalog, testMode:payMode !== 'stars', isTester, owned:id => owned.has(id),
    confirmBuy, purchase,
    confirm:o => modal.ask(o),
    canBuy:qty => buysToday() + qty <= CONFIG.UNDO_BUY_LIMIT_PER_DAY,
    buy:async (p, name) => purchase(p, name),
    mascots:() => mascotIds.map(id => { const ch = characters[id] || { id }; return { id, name:ch.name, type:ch.lookName || ch.type, badges:badgeList(ch), series:ch.series || 'jelly', productId:ch.unlock && ch.unlock.product, unlocked:isUnlocked(ch), price:priceOf(ch), ch,
      preview:(() => { const u = ch.style === 'jelly' ? null : S.Assets.url(ch.dir + 'preview') || S.Assets.url(ch.dir + 'normal'); return u ? '<img src="' + u + '" alt="">' : S.jellySVG(ch, 'normal'); })() }; }),
    currentMascot:() => currentMascotId(),
    buyMascot:async ch => buyMascot(ch),
    useMascot:async id => { await useMascot(id); saveSettings(); haptic('select'); mascot.emit('enter'); },
    skins:() => Object.keys(SKINS).map(k => ({ id:k, name:t('skin.' + k), product:SKINS[k].product || null, owned:skinOwned(k), preview:skinSwatch(k).outerHTML })),
    previewSkin:k => previewSkin(k),
    currentSkin:() => settings.skin,
    useSkin:k => { settings.skin = k; applySkin(); saveSettings(); haptic('select'); },
    buyProduct:async (id, name) => {   // 皮肤 / 套装
      const p = products.find(x => x.id === id);
      if (!p || !await confirmBuy(name, p.price)) return false;
      const ok = await purchase(p, name);
      if (ok) { renderSkins(); renderMascots(); }
      return ok;
    },
  }, shopTab);
}
async function openPage(pg, tab) {
  closeSheets();
  if (pg === pageShop) {
    if (!products.length) { try { products = (await S.Assets.json('config/products.json')).products || []; } catch (e) { products = []; } }
    if (!catalog) { try { catalog = await S.Assets.json('config/catalog.json'); } catch (e) { catalog = null; } }
    renderShop(tab);
  } else if (pg === pageLb) renderLb();
  else renderAchPage();
  pg.classList.add('open');
  if (ver('6.1')) tg.BackButton.show();
  haptic('select');
}
function closePages() {
  pages.forEach(p => p.classList.remove('open'));
  if (ver('6.1') && !sheets.some(s => s.classList.contains('open'))) tg.BackButton.hide();
}
document.querySelectorAll('.page-close').forEach(b => { b.onclick = closePages; });

function closeSheets() {
  sheets.forEach(s => s.classList.remove('open'));
  backdrop.hidden = true;
  if (ver('6.1')) tg.BackButton.hide();
}

/* ====== 存档（按世界隔离 + 云同步 + 兼容第一版） ====== */
const KEY_SAVE = id => 'so2048_save_' + id, KEY_SET = 'so2048_settings', KEY_ACH = 'so2048_ach', KEY_SEEN = 'so2048_seen';
const KEY_INV = 'so2048_inv', KEY_DAILY = 'so2048_daily', KEY_STATS = 'so2048_stats', KEY_REWARDED = 'so2048_rewarded';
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
const save = () => game && saveJSON(KEY_SAVE(slot === 'ch' ? theme.id + '@ch' : theme.id), game.serialize());   // 挑战局单独存档，不覆盖普通局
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
  if (!cloudOK() || slot === 'ch') return;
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
    tg.CloudStorage.getItems([KEY_SET, KEY_ACH, KEY_SEEN, KEY_REWARDED, KEY_INV, KEY_STATS], (err, vals) => {
      if (err || !vals) return;
      try {
        if (vals[KEY_SET] && !hadLocalSettings) {
          const s = JSON.parse(vals[KEY_SET]);
          Object.assign(settings, s, { world:settings.world });
          Sound.on = settings.sound; applySkin();
        }
        if (vals[KEY_ACH]) { JSON.parse(vals[KEY_ACH]).forEach(id => ach.add(id)); saveJSON(KEY_ACH, [...ach]); }
        if (vals[KEY_INV] && firstVisit) { inv = Object.assign({}, EMPTY_INV, JSON.parse(vals[KEY_INV])); saveJSON(KEY_INV, inv); if (game) updateUI(); }
        if (vals[KEY_STATS]) { const cs = JSON.parse(vals[KEY_STATS]); if ((cs.games || 0) > (stats.games || 0)) { stats = cs; saveJSON(KEY_STATS, stats); } }
        if (vals[KEY_REWARDED]) { JSON.parse(vals[KEY_REWARDED]).forEach(id => rewarded.add(id)); saveJSON(KEY_REWARDED, [...rewarded]); }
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
    $('worldLabel').textContent = worldName(world);
    return;
  }
  theme = th; world = w; game = new S.Game(th, gameOpts());
  settings.world = w.id; saveSettings();
  $('worldLabel').textContent = worldName(w);
  $('hint').textContent = L(th.hint) || t('hint');
  bestAtStart = game.best;
  decor.className = 'decor';
  decor.innerHTML = th.decor || '';
  busy = false; pending = null; hideOverlay();
  slot = 'main';
  const at = game.restore(localSave(w.id));
  if (at) afterRestore(); else await startNew(false);
  runs.attach(game); applyMode();
  if (initial && settings.slot === 'ch' && w.id === LB_WORLD) resumeChallengeSlot();   // 上次关闭时在挑战中：回到挑战局
  if (th.onEnter) th.onEnter(fx);
  bestAtStart = game.best; bestToldThisGame = false;
  mascot.setWorld(w.id);
  if (!initial) setTimeout(() => mascot.emit('enter'), 300);
  cloudSyncWorld(w.id, at);
}

/* ====== 输入 ====== */
const KEYS = { ArrowUp:0, w:0, W:0, ArrowRight:1, d:1, D:1, ArrowDown:2, s:2, S:2, ArrowLeft:3, a:3, A:3 };
let bootReady = false;
addEventListener('keydown', e => {
  if (!bootReady) return;
  if (e.key === 'Escape') { if (modal.open) return modal.close(); if (pickMode) return cancelPick(); closePages(); return closeSheets(); }
  if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); return undo(); }
  if (e.key in KEYS && !e.ctrlKey && !e.metaKey) { e.preventDefault(); doMove(KEYS[e.key]); }
});
let sx = 0, sy = 0, tracking = false;
stage.addEventListener('pointerdown', e => {
  if (pickMode) {
    const rect = board.getBoundingClientRect();
    const x = e.clientX - rect.left - M.gap, y = e.clientY - rect.top - M.gap, step = M.cell + M.gap;
    const c = Math.floor(x / step), r = Math.floor(y / step);
    if (r >= 0 && r < 4 && c >= 0 && c < 4) onPickCell(r, c);
    return;
  }
  tracking = true; sx = e.clientX; sy = e.clientY;
});
// 手指滑过一定距离就立刻触发，不用等抬手（更跟手）
stage.addEventListener('pointermove', e => {
  if (!tracking || pickMode) return;
  const dx = e.clientX - sx, dy = e.clientY - sy;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
  tracking = false;
  doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
});
stage.addEventListener('pointerup', e => {
  if (!tracking || pickMode) return;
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
btnHint.onclick = useHint;
btnSwap.onclick = () => startPick('swap');
btnSmash.onclick = () => startPick('smash');
btnResonance.onclick = () => startPick('resonance');
pickCancel.onclick = () => { cancelPick(); haptic('select'); };
btnItemsToggle.onclick = e => {
  e.stopPropagation();
  const open = itemDock.classList.toggle('open');
  btnItemsToggle.setAttribute('aria-expanded', String(open));
  haptic('select');
};
document.addEventListener('pointerdown', e => { if (itemDock.classList.contains('open') && !itemDock.contains(e.target)) closeItemDock(); });
$('btnAch').onclick = () => openPage(pageAch);
$('btnLb').onclick = () => openPage(pageLb);
$('btnChannel').onclick = openChannel;
$('btnChannel2').onclick = openChannel;
$('btnShareGame').onclick = () => share('sh_game', t('share.game'));
$('eaClose').onclick = () => { settings.eaClosed = true; saveSettings(); renderEarlyAccess(); haptic('select'); };
$('eaText').onclick = showEarlyAccess;
$('modeChip').onclick = () => (slot === 'ch' ? exitChallenge() : openPage(pageLb));
$('btnShop').onclick = () => openPage(pageShop);
$('btnSettings').onclick = () => openSheet($('sheetSettings'));
$('btnWorld').onclick = () => openSheet($('sheetWorlds'));
backdrop.onclick = closeSheets;
$('ovPrimary').onclick = () => ovActions.p && ovActions.p();
$('ovSecondary').onclick = () => ovActions.s && ovActions.s();
$('optHaptics').onchange = e => { settings.haptics = e.target.checked; saveSettings(); haptic('select'); };
$('optLang').onchange = async e => {
  settings.lang = e.target.value; saveSettings();
  await I18N.use(settings.lang);
  applyStatic(); renderSkins(); renderMascots(); renderMotion(); renderScheme();
  if (pageAch.classList.contains('open')) renderAchPage();
  if (pageShop.classList.contains('open')) renderShop();
  if (!overlay.hidden) showOverlay(game.over ? 'over' : 'win');
  mascot.emit('enter');
};
// 看板娘 / 看板郎：只能开一个，开一个自动关另一个；两个都关 = 不显示
for (const [elId, g] of [['optGirl', 'f'], ['optBoy', 'm']]) {
  $(elId).onchange = async e => {
    settings.mascotSide = e.target.checked ? g : '';
    renderMascotSwitches(); renderMascots(); saveSettings(); haptic('select');
    await applyMascot();
    if (settings.mascotSide) mascot.emit('enter');
  };
}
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

/* 旧设置（v0.4.1 及以前：mascot + mascotOn）→ 新设置（看板娘/看板郎两个槽位） */
function migrateMascotSettings() {
  // 旧格式“角色 ID” → 新格式“角色/外观”
  const toKey = v => (!v || v.includes('/') ? v : mascotIds.find(k => k.startsWith(v + '/')) || v);
  // 旧购买记录 mascot:<角色> → 该角色第一套外观的商品 ID（以后新增的外观需要另外购买）
  let ownedChanged = false;
  for (const o of [...owned]) {
    if (!o.startsWith('mascot:')) continue;
    const k = toKey(o.slice(7)), ch = characters[k];
    owned.delete(o); ownedChanged = true;
    if (ch && ch.unlock && ch.unlock.product) owned.add(ch.unlock.product);
  }
  if (ownedChanged) saveJSON(KEY_OWNED, [...owned]);
  if (settings.mascot) settings.mascot = toKey(settings.mascot);
  settings.mascotF = toKey(settings.mascotF); settings.mascotM = toKey(settings.mascotM);
  if (settings.mascot) {
    const id = settings.mascot, g = genderOf(id);
    if (g === 'm') settings.mascotM = id; else settings.mascotF = id;
    settings.mascotSide = settings.mascotOn === false ? '' : g;
    delete settings.mascot; delete settings.mascotOn;
  }
  for (const [k, g] of [['mascotF', 'f'], ['mascotM', 'm']]) {
    const id = settings[k];
    if (!characters[id] || !isUnlocked(characters[id]) || genderOf(id) !== g) settings[k] = mascotIds.find(x => genderOf(x) === g && isUnlocked(characters[x])) || '';
  }
  saveSettings();
}

/* ====== 背包：每日免费、购买上限 ====== */
const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
const buysToday = () => (daily.buyDate === today() ? daily.buys || 0 : 0);
function addBuys(n) { if (daily.buyDate !== today()) { daily.buyDate = today(); daily.buys = 0; } daily.buys += n; saveJSON(KEY_DAILY, daily); }
function applyServerState(d) {
  if (!d || !d.ok) return;
  if (d.payMode) { payMode = d.payMode; isTester = !!d.tester; renderEarlyAccess(); }
  if (d.inv) { Object.assign(inv, EMPTY_INV, d.inv); saveJSON(KEY_INV, inv); }   // 原地更新，页面持有的引用不会过期
  if (d.owned) { owned.clear(); d.owned.forEach(x => owned.add(x)); saveJSON(KEY_OWNED, [...owned]); }
  if (d.rewarded) { d.rewarded.forEach(x => rewarded.add(x)); saveJSON(KEY_REWARDED, [...rewarded]); }
  if (game) updateUI();
}
async function grantGifts() {
  if (Server.on) {   // 服务器模式：礼物由服务器发放，以服务器为准
    try {
      const d = await Server.call('/api/me');
      if (d.ok) {
        applyServerState(d);
        if (d.gifts.welcome) toast(t('welcomeGift', { n:d.gifts.welcome }));
        if (d.gifts.daily) toast(t('dailyGift', { n:d.gifts.daily }));
        if (currentMascotId() && !isUnlocked(characters[currentMascotId()])) { migrateMascotSettings(); await applyMascot(); }
        return;
      }
    } catch (e) {}   // 服务器不可用：退回本地模式
  }
  if (firstVisit) { inv.undo += CONFIG.WELCOME_UNDOS; toast(t('welcomeGift', { n:CONFIG.WELCOME_UNDOS })); }
  if (daily.freeDate !== today()) {
    daily.freeDate = today(); saveJSON(KEY_DAILY, daily);
    if (!firstVisit) { inv.undo += CONFIG.FREE_UNDOS_PER_DAY; toast(t('dailyGift', { n:CONFIG.FREE_UNDOS_PER_DAY })); }
  }
  saveJSON(KEY_INV, inv);
  if (game) updateUI();
}

/* ====== 重置（成就 / 最佳分数） ====== */
$('btnResetAch').onclick = async () => {
  if (!await modal.ask({ title:t('resetAch'), text:t('resetAchQ'), ok:t('reset'), cancel:t('cancel'), danger:true })) return;
  ach.clear(); seen = {};
  saveJSON(KEY_ACH, []); saveJSON(KEY_SEEN, {});
  stats.games = 0; saveJSON(KEY_STATS, stats);
  toast('✅ ' + t('done'));
};
$('btnResetBest').onclick = async () => {
  if (!await modal.ask({ title:t('resetBest'), text:t('resetBestQ'), ok:t('reset'), cancel:t('cancel'), danger:true })) return;
  for (const w of WORLDS) {
    const raw = localSave(w.id);
    if (!raw) continue;
    try { const d = JSON.parse(raw); d.best = 0; saveJSON(KEY_SAVE(w.id), d); } catch (e) {}
  }
  game.best = game.score; bestAtStart = 0; save(); updateUI();
  toast('✅ ' + t('done'));
};

/* ====== 启动 ====== */
$('cells').innerHTML = '<i></i>'.repeat(16);
$('ver').textContent = 'So 2048! v' + VERSION;

const localSet = loadJSON(KEY_SET) || loadJSON(LEGACY_SET);
if (localSet) Object.assign(settings, localSet);
ach = new Set(loadJSON(KEY_ACH) || []);
rewarded = new Set(loadJSON(KEY_REWARDED) || []);
stats = loadJSON(KEY_STATS) || { games:0 };
daily = loadJSON(KEY_DAILY) || {};
const firstVisit = !loadJSON(KEY_INV);
inv = Object.assign({}, EMPTY_INV, loadJSON(KEY_INV) || {});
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
    if (ver('6.1')) tg.BackButton.onClick(() => { if (modal.open) modal.close(); else if (pages.some(p => p.classList.contains('open'))) closePages(); else closeSheets(); });
  } catch (e) {}
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!tg || !tg.colorScheme) applySkin(); });

mascot.setMotion(settings.motion);
mascot.setText(settings.mascotText);
const bootMask = $('bootMask'), bootBar = $('bootBar'), bootStatus = $('bootStatus'), bootVer = $('bootVer');
function setBoot(p, msg) {
  if (bootBar) bootBar.style.width = p + '%';
  if (bootStatus) bootStatus.textContent = (msg ? msg + ' ' : '') + p + '%';
}
if (bootVer) bootVer.textContent = 'v' + VERSION + (payMode !== 'stars' ? ' · Early Access' : '');
(async () => {
  try {
    setBoot(8, 'Loading…');
    const tgLang = tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.language_code;
    await I18N.use(CONFIG.AUTO_DETECT_LANG ? I18N.detect(settings.lang, tgLang) : (I18N.normalize(settings.lang) || CONFIG.DEFAULT_LANG));
    applyStatic(); renderEarlyAccess();
    setBoot(25, t('boot.world'));
    await activateWorld(settings.world || 'classic', true);
    setBoot(48, t('boot.sync'));
    await Promise.race([grantGifts(), new Promise(r => setTimeout(r, 4000))]);
    applySkin();
    if (bootVer) bootVer.textContent = 'v' + VERSION + (payMode !== 'stars' ? ' · Early Access' : '');
    setBoot(68, t('boot.chars'));
    try { products = (await S.Assets.json('config/products.json')).products || []; } catch (e) {}
    await loadCharacters();
    setBoot(86, t('boot.companion'));
    migrateMascotSettings();
    await applyMascot();
    setBoot(100, t('boot.ready'));
  } catch (e) { setBoot(100, t('boot.ready')); }
  bootReady = true;
  if (bootMask) {
    bootMask.classList.add('out');
    setTimeout(() => { bootMask.hidden = true; }, 300);
  }
  if (settings.mascotSide) setTimeout(() => mascot.emit('enter'), 350);
})();
cloudSyncGlobal(!!localSet);
})();
