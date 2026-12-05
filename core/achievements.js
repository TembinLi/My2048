/* So 2048! · 成就系统
 * 成就定义格式：
 *   { id, tier: 'bronze'|'silver'|'gold'|'platinum', icon: 'emoji', reward: { undo: n },
 *     name: {多语言}, desc: {多语言}, on: 条件 }
 * 条件 on：
 *   'merge'                    第一次合并
 *   { make: k }                合成出某个方块（主题专属）
 *   { level: n }               合成到某个等级（2=1，4=2 … 128=7，1024=10，2048=11）
 *     + within: 秒            在开局后 N 秒内
 *     + pure: true            本局没有用过撤销/道具
 *   { combo: n }               一次滑动完成 n 次合并
 *   { score: n }               单局得分达到 n
 *   { games: n }               累计开始 n 局
 * 奖励只发一次：重置成就后再次达成不会重复发放。
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';

  const GLOBAL = [
    { id: 'g_combo3', tier: 'bronze', icon: '⚡', reward: { undo: 1 },
      name: {"en": "Triple Threat", "zh-CN": "三连合并", "zh-TW": "三連合並", "ja": "トリプル合体", "es": "Triple fusión", "ru": "Тройное слияние"},
      desc: {"en": "Make 3 merges in one swipe", "zh-CN": "一次滑动完成 3 次合并", "zh-TW": "一次滑動完成 3 次合併", "ja": "1回のスワイプで3回合体", "es": "Haz 3 fusiones en un solo deslizamiento", "ru": "Сделайте 3 слияния за один свайп"},
      on: { combo: 3 } },
    { id: 'g_combo4', tier: 'silver', icon: '🔗', reward: { undo: 2 },
      name: {"en": "Chain Reaction", "zh-CN": "连锁反应", "zh-TW": "連鎖反應", "ja": "連鎖反応", "es": "Reacción en cadena", "ru": "Цепная реакция"},
      desc: {"en": "Make 4 merges in one swipe", "zh-CN": "一次滑动完成 4 次合并", "zh-TW": "一次滑動完成 4 次合併", "ja": "1回のスワイプで4回合体", "es": "Haz 4 fusiones en un solo deslizamiento", "ru": "Сделайте 4 слияния за один свайп"},
      on: { combo: 4 } },
    { id: 'g_combo6', tier: 'gold', icon: '🀄', reward: { undo: 3 },
      name: {"en": "Domino Effect", "zh-CN": "多米诺效应", "zh-TW": "多米諾效應", "ja": "ドミノ効果", "es": "Efecto dominó", "ru": "Эффект домино"},
      desc: {"en": "Make 6 merges in one swipe", "zh-CN": "一次滑动完成 6 次合并", "zh-TW": "一次滑動完成 6 次合併", "ja": "1回のスワイプで6回合体", "es": "Haz 6 fusiones en un solo deslizamiento", "ru": "Сделайте 6 слияний за один свайп"},
      on: { combo: 6 } },
    { id: 'g_speed128', tier: 'silver', icon: '⏱️', reward: { undo: 2 },
      name: {"en": "Quick Hands", "zh-CN": "快手", "zh-TW": "快手", "ja": "早業", "es": "Manos rápidas", "ru": "Быстрые руки"},
      desc: {"en": "Reach 128 within 60 seconds", "zh-CN": "60 秒内合成到 128", "zh-TW": "60 秒內合成到 128", "ja": "60秒以内に128に到達", "es": "Llega a 128 en 60 segundos", "ru": "Дойдите до 128 за 60 секунд"},
      on: { level: 7, within: 60 } },
    { id: 'g_speed512', tier: 'gold', icon: '🌩️', reward: { undo: 3 },
      name: {"en": "Lightning", "zh-CN": "闪电", "zh-TW": "閃電", "ja": "電光石火", "es": "Relámpago", "ru": "Молния"},
      desc: {"en": "Reach 512 within 3 minutes", "zh-CN": "3 分钟内合成到 512", "zh-TW": "3 分鐘內合成到 512", "ja": "3分以内に512に到達", "es": "Llega a 512 en 3 minutos", "ru": "Дойдите до 512 за 3 минуты"},
      on: { level: 9, within: 180 } },
    { id: 'g_score10k', tier: 'silver', icon: '💯', reward: { undo: 2 },
      name: {"en": "Five Digits", "zh-CN": "五位数", "zh-TW": "五位數", "ja": "5桁の壁", "es": "Cinco cifras", "ru": "Пятизначный"},
      desc: {"en": "Score 10,000 in one game", "zh-CN": "单局得分达到 10000", "zh-TW": "單局得分達到 10000", "ja": "1ゲームで10,000点", "es": "Consigue 10.000 puntos en una partida", "ru": "Наберите 10 000 очков за игру"},
      on: { score: 10000 } },
    { id: 'g_games10', tier: 'bronze', icon: '🔁', reward: { undo: 1 },
      name: {"en": "Persistence", "zh-CN": "持之以恒", "zh-TW": "持之以恆", "ja": "継続は力なり", "es": "Constancia", "ru": "Упорство"},
      desc: {"en": "Start 10 games", "zh-CN": "开始 10 局游戏", "zh-TW": "開始 10 局遊戲", "ja": "10回ゲームを始める", "es": "Empieza 10 partidas", "ru": "Начните 10 игр"},
      on: { games: 10 } },
    { id: 'g_pure1024', tier: 'gold', icon: '🧠', reward: { undo: 3 },
      name: {"en": "Pure Skill", "zh-CN": "纯粹实力", "zh-TW": "純粹實力", "ja": "真の実力", "es": "Habilidad pura", "ru": "Чистое мастерство"},
      desc: {"en": "Reach 1024 without any undo", "zh-CN": "不使用撤销合成到 1024", "zh-TW": "不使用撤銷合成到 1024", "ja": "戻すを使わずに1024に到達", "es": "Llega a 1024 sin deshacer", "ru": "Дойдите до 1024 без отмен"},
      on: { level: 10, pure: true } },
    { id: 'g_tile256', tier: 'bronze', icon: '🔀', reward: { swap: 1 },
      name: {"en": "Shifting Gears", "zh-CN": "渐入佳境", "zh-TW": "漸入佳境", "ja": "ギアチェンジ", "es": "Cambio de ritmo", "ru": "Набирая ход"},
      desc: {"en": "Reach 256 in any world", "zh-CN": "在任意世界合成到 256", "zh-TW": "在任意世界合成到 256", "ja": "どの世界でも256に到達", "es": "Llega a 256 en cualquier mundo", "ru": "Дойдите до 256 в любом мире"},
      on: { level: 8 } },
    { id: 'g_score5k', tier: 'silver', icon: '💥', reward: { smash: 1 },
      name: {"en": "Breakthrough", "zh-CN": "势如破竹", "zh-TW": "勢如破竹", "ja": "突破口", "es": "Avance", "ru": "Прорыв"},
      desc: {"en": "Score 5,000 in one game", "zh-CN": "单局得分达到 5000", "zh-TW": "單局得分達到 5000", "ja": "1ゲームで5,000点", "es": "Consigue 5.000 puntos en una partida", "ru": "Наберите 5 000 очков за игру"},
      on: { score: 5000 } },
    { id: 'g_games5', tier: 'bronze', icon: '🎁', reward: { swap: 1, smash: 1 },
      name: {"en": "Warming Up", "zh-CN": "渐入状态", "zh-TW": "漸入狀態", "ja": "ウォームアップ", "es": "Calentando", "ru": "Разминка"},
      desc: {"en": "Start 5 games", "zh-CN": "开始 5 局游戏", "zh-TW": "開始 5 局遊戲", "ja": "5回ゲームを始める", "es": "Empieza 5 partidas", "ru": "Начните 5 игр"},
      on: { games: 5 } },
    { id: 'g_pure512', tier: 'gold', icon: '✨', reward: { resonance: 1 },
      name: {"en": "Clear Mind", "zh-CN": "心无旁骛", "zh-TW": "心無旁騖", "ja": "明鏡止水", "es": "Mente clara", "ru": "Ясный ум"},
      desc: {"en": "Reach 512 without undo or items", "zh-CN": "不使用撤销和道具合成到 512", "zh-TW": "不使用撤銷和道具合成到 512", "ja": "戻すやアイテムなしで512に到達", "es": "Llega a 512 sin deshacer ni objetos", "ru": "Дойдите до 512 без отмен и предметов"},
      on: { level: 9, pure: true } },
  ];

  const TIERS = {
    bronze:   ['#ffd2a6', '#d4894a', '#8a4f1d'],
    silver:   ['#ffffff', '#c9ced6', '#7c8590'],
    gold:     ['#fff3b0', '#ffc933', '#b87800'],
    platinum: ['#effcff', '#9be7ff', '#5b7dff'],
  };
  let uid = 0;
  function trophySVG(tier, icon) {
    const [hi, mid, lo] = TIERS[tier] || TIERS.bronze, id = 'tr' + (++uid);
    return `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${mid}"/><stop offset="1" stop-color="${lo}"/></linearGradient></defs>
      <path d="M18 14h-6c0 9 4 13 9 14M46 14h6c0 9-4 13-9 14" stroke="${mid}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <path d="M17 8h30v11c0 11-6.5 18-15 18S17 30 17 19z" fill="url(#${id})"/>
      <path d="M21 11h4v9c0 6 2 10 5 12-6-1-9-6-9-12z" fill="#fff" opacity=".45"/>
      <rect x="28.5" y="36" width="7" height="8" fill="${mid}"/>
      <rect x="22" y="43" width="20" height="5" rx="2" fill="url(#${id})"/>
      <rect x="18" y="48" width="28" height="8" rx="2.5" fill="#3b2f36"/>
      <rect x="25" y="50.5" width="14" height="3" rx="1.5" fill="${mid}" opacity=".8"/>
      ${tier === 'platinum' ? '<path d="M52 4l1.6 3.6L57 9l-3.4 1.4L52 14l-1.6-3.6L47 9l3.4-1.4z" fill="#fff"/><path d="M9 30l1 2.2 2.2 1-2.2 1L9 36.4l-1-2.2-2.2-1 2.2-1z" fill="#fff"/>' : ''}
      <text x="32" y="25" text-anchor="middle" dominant-baseline="middle" font-size="13">${icon || '★'}</text></svg>`;
  }

  // 判断一条成就在这次滑动中是否达成
  function matches(a, c) {
    const on = a.on;
    if (on === 'merge') return c.events.length > 0;
    if (!on || typeof on !== 'object') return false;
    if (on.make != null) return c.events.some(e => e.k === on.make);
    if (on.combo != null) return c.events.length >= on.combo;
    if (on.score != null) return c.score >= on.score;
    if (on.games != null) return c.games >= on.games;
    if (on.level != null) {
      if (!c.events.some(e => e.level >= on.level)) return false;
      if (on.within != null && c.elapsed > on.within) return false;
      if (on.pure && c.assisted) return false;
      return true;
    }
    return false;
  }

  /* 全屏庆祝：奖杯弹出 + 光芒 + 彩带 + 欢呼 */
  function createCelebration(root, ctx) {
    const q = [];
    let busy = false, timer = 0, buzz = 0;
    const COLORS = ['#ff5c8a', '#ffc933', '#5bd6ff', '#7dff9b', '#b388ff', '#ff9a4d'];
    function show(a) { q.push(a); if (!busy) next(); }
    function next() {
      const a = q.shift();
      if (!a) { busy = false; root.hidden = true; return; }
      busy = true;
      root.querySelector('.cele-trophy').innerHTML = trophySVG(a.tier, a.icon);
      root.querySelector('.cele-kicker').textContent = ctx.t('achUnlocked');
      root.querySelector('.cele-name').textContent = ctx.L(a.name);
      root.querySelector('.cele-desc').textContent = ctx.L(a.desc);
      const rw = root.querySelector('.cele-reward');
      const rwTxt = a._granted ? (ctx.fmtReward ? ctx.fmtReward(a._granted) : ctx.t('rewardUndo', { n: a._granted })) : '';
      rw.hidden = !rwTxt;
      if (rwTxt) rw.textContent = rwTxt;
      root.dataset.tier = a.tier || 'bronze';
      root.hidden = false;
      root.classList.remove('play'); void root.offsetWidth; root.classList.add('play');
      const box = root.querySelector('.cele-confetti');
      box.innerHTML = '';
      if (!ctx.reduced()) for (let i = 0; i < 46; i++) {
        const p = document.createElement('i');
        const ang = Math.random() * Math.PI * 2, sp = 80 + Math.random() * 180;
        p.style.cssText = `--dx:${Math.cos(ang) * sp}px;--dy:${-(120 + Math.random() * 160)}px;--fx:${(Math.random() - .5) * 160}px;` +
          `--rot:${(Math.random() * 900 - 450) | 0}deg;--d:${1.6 + Math.random() * 1.1}s;--delay:${Math.random() * .15}s;` +
          `background:${COLORS[i % COLORS.length]};width:${5 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;border-radius:${Math.random() < .3 ? '50%' : '2px'}`;
        box.appendChild(p);
      }
      ctx.sound('cheer');
      ctx.haptic('notify', 'success');
      // 持续震动直到奖杯消失：开头重、随后逐渐变轻，像欢呼声慢慢平息
      clearInterval(buzz);
      let beat = 0;
      buzz = setInterval(() => {
        beat++;
        ctx.haptic('impact', beat < 4 ? 'heavy' : beat < 12 ? 'medium' : beat < 20 ? 'light' : 'soft');
      }, 110);
      clearTimeout(timer);
      timer = setTimeout(dismiss, 2900);
    }
    function dismiss() {
      clearTimeout(timer); clearInterval(buzz);
      root.classList.add('out');
      setTimeout(() => { root.classList.remove('out'); next(); }, 260);
    }
    root.addEventListener('click', dismiss);
    return { show };
  }

  S.Achievements = { GLOBAL, TIERS, trophySVG, matches, createCelebration };
})(window.So2048);
