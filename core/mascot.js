/* So 2048! · 看板娘系统
 * - 弹簧物理：挤压/拉伸/跳跃，换表情时 Q 弹衔接
 * - 漫画气泡：逐字打出，说话时嘴巴动，思考用云朵泡泡
 * - 事件优先级 + 冷却 + 打断，避免频繁合并时刷屏
 * - 素材：assets/mascots/<id>/normal.png 等；缺图自动用果冻占位角色
 * - 分层接口（预留）：character.json 里 "layers": { "blink": true, "talk": true }
 *   则会额外加载 <表情>_blink / <表情>_talk 图，用于眨眼和说话口型
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const EXPRS = ['normal', 'happy', 'thinking', 'surprised', 'sad', 'smug'];

  // 事件优先级：数字越大越重要，可打断低优先级
  const PRI = { win: 100, over: 90, achievement: 80, newBest: 60, combo: 50, bigMerge: 45, danger: 40,
                undo: 35, discover: 30, newGame: 25, enter: 20, tap: 15, idle: 5 };
  // 事件 → 默认表情（角色可在 character.json 的 "expressions" 里覆盖）
  const EXPR = { win: 'happy', over: 'sad', achievement: 'happy', newBest: 'happy', combo: 'surprised', bigMerge: 'happy',
                 danger: 'surprised', undo: 'smug', discover: 'thinking', newGame: 'normal', enter: 'happy', tap: 'surprised', idle: 'thinking' };
  // 事件 → 动作（squash 挤压量, jump 跳跃速度）
  const MOVE = { win: [.35, 320], achievement: [.3, 260], newBest: [.3, 240], combo: [.3, 200], bigMerge: [.25, 160],
                 over: [-.2, 0], danger: [-.25, 60], tap: [.35, 260], enter: [.3, 220] };
  const THINK = { idle: 1, discover: 1 };
  const GLOBAL_CD = 4500;  // 低优先级台词的全局冷却
  const EVENT_CD = 9000;   // 同一事件的冷却
  const CHANCE = { bigMerge: .55, combo: .7, danger: .6, discover: .8 };

  /* ---------- 果冻占位角色 ---------- */
  const INK = '#2b2b35', MOUTH = '#7a2f3f';
  const eye = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="5" ry="7" fill="${INK}"/><circle cx="${x + 1.8}" cy="${y - 2.5}" r="1.8" fill="#fff"/>`;
  const EYES = {
    normal: eye(44, 98) + eye(76, 98),
    happy: [44, 76].map(x => `<path d="M${x - 6} 100 Q${x} 91 ${x + 6} 100" stroke="${INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>`).join(''),
    thinking: eye(46, 95) + eye(78, 95) + `<path d="M36 85 L50 83 M70 83 L84 86" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`,
    surprised: [44, 76].map(x => `<circle cx="${x}" cy="98" r="7.5" fill="${INK}"/><circle cx="${x + 2.5}" cy="95" r="2.4" fill="#fff"/>`).join(''),
    sad: eye(44, 100) + eye(76, 100) + `<path d="M36 88 L50 92 M84 88 L70 92" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/><path d="M38 108 q-3 6 0 8 q3 -2 0 -8z" fill="#7fc8ff"/>`,
    smug: [44, 76].map(x => `<path d="M${x - 7} 96 H${x + 7}" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><path d="M${x - 6} 97 Q${x} 105 ${x + 6} 97Z" fill="${INK}"/>`).join(''),
  };
  const MOUTHS = {
    normal: `<path d="M54 114 Q60 120 66 114" stroke="${MOUTH}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    happy: `<path d="M51 111 Q60 127 69 111Z" fill="${MOUTH}"/><path d="M55 119 Q60 123 65 119" fill="#ff8fa3"/>`,
    thinking: `<path d="M55 117 H66" stroke="${MOUTH}" stroke-width="3" stroke-linecap="round"/>`,
    surprised: `<ellipse cx="60" cy="118" rx="5" ry="6.5" fill="${MOUTH}"/>`,
    sad: `<path d="M53 120 Q60 112 67 120" stroke="${MOUTH}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    smug: `<path d="M53 116 Q62 121 69 111" stroke="${MOUTH}" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  };
  const ACC = {
    bow: '<path d="M82 46 L66 36 L69 54Z M82 46 L98 36 L95 54Z" fill="#ff5c8a"/><circle cx="82" cy="46" r="4.5" fill="#ff86a8"/>',
    ice: '<path d="M60 14 L69 30 L60 44 L51 30Z" fill="#e6f8ff" stroke="#8fd3ff" stroke-width="2"/><path d="M60 20 V38" stroke="#bfe9ff" stroke-width="1.5"/>',
    horns: '<path d="M38 52 Q28 34 40 24 Q41 40 49 47Z M82 52 Q92 34 80 24 Q79 40 71 47Z" fill="#8a1f2f"/>',
    helmet: '<path d="M22 62 Q60 12 98 62Z" fill="#ffc233"/><path d="M60 26 V60" stroke="#f0a500" stroke-width="4"/><rect x="16" y="57" width="88" height="8" rx="4" fill="#f0a500"/>',
  };
  const BLOB = 'M60 40 C96 40 108 80 108 110 C108 140 88 150 60 150 C32 150 12 140 12 110 C12 80 24 40 60 40Z';
  function jellySVG(ch, expr) {
    const c = (ch && ch.color) || '#9be3c4', a = (ch && ch.accent) || '#4fbf8f', e = EYES[expr] ? expr : 'normal';
    return `<svg viewBox="0 0 120 160" xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="60" cy="153" rx="38" ry="5" fill="#000" opacity=".12"/>
      <path d="${BLOB}" fill="${c}"/><path d="${BLOB}" fill="none" stroke="${a}" stroke-width="3" opacity=".55"/>
      <ellipse cx="38" cy="66" rx="11" ry="6" fill="#fff" opacity=".5" transform="rotate(-28 38 66)"/>
      <ellipse cx="33" cy="113" rx="8" ry="5" fill="${a}" opacity=".45"/><ellipse cx="87" cy="113" rx="8" ry="5" fill="${a}" opacity=".45"/>
      <g class="eyes">${EYES[e]}</g><g class="mouth">${MOUTHS[e]}</g>${ACC[ch && ch.accessory] || ''}</svg>`;
  }
  S.jellySVG = jellySVG;

  /* ---------- 看板娘实例 ---------- */
  S.createMascot = function (dock, opts) {
    const bodyEl = dock.querySelector('.m-body'), spring = dock.querySelector('.m-spring'), holder = dock.querySelector('.m-holder');
    const bubble = dock.querySelector('.m-bubble'), shown = dock.querySelector('.m-shown'), rest = dock.querySelector('.m-rest');
    const L = opts.L;

    let ch = null, dlg = {}, dir = '', world = 'classic', expr = 'normal';
    let enabled = true, textOn = true, motion = 1;
    let current = { pri: -1, until: 0 }, lastLine = 0, lastBy = {}, lastText = '';
    let typeT = 0, hideT = 0, backT = 0, idleT = 0, blinkT = 0, talkT = 0;

    /* 弹簧物理 */
    const sp = { y: 0, vy: 0, s: 0, vs: 0 };
    let raf = 0, lastTs = 0;
    function step(ts) {
      const dt = Math.min((ts - lastTs) / 1000 || 0.016, 1 / 30); lastTs = ts;
      sp.vs += (-190 * sp.s - 11 * sp.vs) * dt; sp.s += sp.vs * dt;
      sp.vy += (-120 * sp.y - 9 * sp.vy) * dt; sp.y += sp.vy * dt;
      if (sp.y > 0 && sp.vy > 0) { sp.y = 0; sp.vy = 0; sp.vs += 2.2; } // 落地时压扁一下
      spring.style.transform = `translateY(${sp.y.toFixed(2)}px) scale(${(1 + sp.s * .55).toFixed(4)},${(1 - sp.s).toFixed(4)})`;
      if (Math.abs(sp.s) + Math.abs(sp.vs) * .05 + Math.abs(sp.y) * .05 + Math.abs(sp.vy) * .01 > .002) raf = requestAnimationFrame(step);
      else { raf = 0; spring.style.transform = ''; }
    }
    const isCalm = () => !!(ch && ch.motion && ch.motion.style === 'calm');
    function kick(squash, jump) {
      if (!enabled || motion <= 0) return;
      let m = motion * ((ch && ch.motion && ch.motion.bounce) || 1);
      if (isCalm()) { squash *= .12; jump *= .15; }   // 成年/半身角色：只做轻微的动作
      sp.vs += squash * 9 * m;
      sp.vy -= jump * m;
      if (!raf) { lastTs = performance.now(); raf = requestAnimationFrame(step); }
    }

    /* 渲染 */
    const imgBase = e => dir + e;
    function render() {
      // 缺少某个表情图时，用 normal 图代替，避免和果冻占位图混用
      const url = S.Assets.url(imgBase(expr)) || S.Assets.url(imgBase('normal'));
      if (url) {
        const all = holder.querySelectorAll('img');
        all.forEach((x, i) => { if (i < all.length - 1) x.remove(); });
        let im = holder.querySelector('img');
        if (!im) { holder.innerHTML = ''; im = new Image(); im.className = 'm-img'; im.alt = ''; im.draggable = false; holder.appendChild(im); }
        im.src = url;
        holder.classList.remove('jelly');
      } else {
        holder.innerHTML = jellySVG(ch, expr);
        holder.classList.add('jelly');
      }
    }
    // 交叉淡化：新图叠在旧图上淡入，没有“变暗”的过程
    // 时长由 character.json 的 motion.fade 控制（毫秒），0 = 直接切换
    function crossfade() {
      const url = S.Assets.url(imgBase(expr)) || S.Assets.url(imgBase('normal'));
      const imgs = holder.querySelectorAll('img'), old = imgs[imgs.length - 1];
      const ms = ch && ch.motion && ch.motion.fade != null ? ch.motion.fade : 110;
      if (!url || !old || ms <= 0 || motion <= 0) return render();
      if (old.src === url) return;
      imgs.forEach(x => { if (x !== old) x.remove(); });
      const im = new Image();
      im.className = 'm-img m-fadein'; im.alt = ''; im.draggable = false;
      im.style.opacity = '0'; im.style.transition = 'opacity ' + ms + 'ms linear';
      im.src = url;
      holder.appendChild(im);
      const go = () => requestAnimationFrame(() => {
        im.style.opacity = '1';
        setTimeout(() => { if (old.parentNode) old.remove(); im.classList.remove('m-fadein'); im.style.transition = ''; }, ms + 40);
      });
      if (im.complete) go(); else { im.onload = go; im.onerror = go; }
    }
    function setExpr(e) {
      if (!EXPRS.includes(e)) e = 'normal';
      if (e === expr) return;
      if (isCalm()) { expr = e; crossfade(); kick(.5, 90); return; }   // 半身角色：换图 + 统一的轻微落定（进入、返回都一样）
      kick(.18, 0);
      setTimeout(() => { expr = e; render(); }, 60); // 在压扁的瞬间换图，视觉上无缝
    }
    // 分层：眨眼
    function blinkLoop() {
      clearTimeout(blinkT);
      blinkT = setTimeout(() => {
        if (enabled) {
          if (holder.classList.contains('jelly')) {
            const svg = holder.firstElementChild;
            if (svg) { svg.classList.add('blink'); setTimeout(() => svg.classList.remove('blink'), 130); }
          } else if (!talking && blinkList().includes(expr)) {
            // 闭眼 ~120ms 再睁开；偶尔连眨两下更自然。说话时不眨（嘴型帧在换图）
            const u = S.Assets.url(imgBase(expr + '_blink')), im = holder.querySelector('img:last-of-type');
            const once = (then) => { const back = im.src; im.src = u; setTimeout(() => { if (im.src === u) im.src = back; then && then(); }, 110 + Math.random() * 40); };
            if (u && im) once(Math.random() < .2 ? () => setTimeout(() => im.isConnected && !talking && once(), 140) : null);
          }
        }
        blinkLoop();
      }, 2500 + Math.random() * 3500);
    }
    // 哪些表情有说话口型帧：layers.talk 可以是 true（全部）或表情数组，如 ["normal","happy"]
    const talkList = () => { const t = ch && ch.layers && ch.layers.talk; return t === true ? EXPRS : Array.isArray(t) ? t : []; };
    // 眨眼帧同理：layers.blink = true 或表情数组；文件 <表情>_blink.webp
    const blinkList = () => { const t = ch && ch.layers && ch.layers.blink; return t === true ? EXPRS : Array.isArray(t) ? t : []; };
    let talking = false;
    // 分层：说话口型
    function talk(on) {
      clearInterval(talkT); talking = on;
      if (holder.classList.contains('jelly')) { const svg = holder.firstElementChild; if (svg) svg.classList.toggle('talk', on); return; }
      if (!on) { render(); return; }
      if (!talkList().length) return;
      let open = false;
      talkT = setInterval(() => {   // 每次张合都按“当前表情”取图，换表情途中也不会错乱
        const im = holder.querySelector('img:last-of-type');
        if (!im || !talkList().includes(expr)) return;
        const a = S.Assets.url(imgBase(expr)) || S.Assets.url(imgBase('normal')), b = S.Assets.url(imgBase(expr + '_talk'));
        if (!a || !b) return;
        open = !open; im.src = open ? b : a;
      }, 120 + Math.random() * 40);
    }

    /* 气泡 */
    function say(text, think) {
      clearInterval(typeT); clearTimeout(hideT);
      bubble.classList.toggle('think', !!think);
      bubble.classList.remove('show'); void bubble.offsetWidth; bubble.classList.add('show');
      const chars = [...text];
      let i = 0;
      shown.textContent = ''; rest.textContent = text;
      if (!think) talk(true);
      typeT = setInterval(() => {
        i++;
        shown.textContent = chars.slice(0, i).join(''); rest.textContent = chars.slice(i).join('');
        if (i >= chars.length) { clearInterval(typeT); talk(false); }
      }, motion > 0 ? 38 : 0);
      const dur = Math.max(2400, chars.length * 120 + 1200);
      hideT = setTimeout(() => bubble.classList.remove('show'), dur);
      return dur;
    }

    function pickLine(ev) {
      const src = (dlg[world] && dlg[world][ev]) || (dlg.default && dlg.default[ev]);
      if (!src) return '';
      const arr = L(src) || [];
      if (!arr.length) return '';
      let line = arr[Math.random() * arr.length | 0];
      if (arr.length > 1 && line === lastText) line = arr[(arr.indexOf(line) + 1) % arr.length];
      return line;
    }

    function emit(ev, vars) {
      if (!enabled || !ch) return;
      const now = Date.now(), pri = PRI[ev] != null ? PRI[ev] : 10;
      if (now < current.until && pri <= current.pri) return;                 // 不打断更重要的
      if (pri < 60) {
        if (now - lastLine < GLOBAL_CD && now < current.until + 800) return; // 全局冷却
        if (now - (lastBy[ev] || 0) < EVENT_CD) return;                      // 同事件冷却
        if (CHANCE[ev] && Math.random() > CHANCE[ev]) return;
      }
      lastBy[ev] = now;
      let line = pickLine(ev);
      if (vars) for (const k in vars) line = line.split('{' + k + '}').join(vars[k]);
      const ex = (ch.expressions && ch.expressions[ev]) || EXPR[ev] || 'normal';
      setExpr(ex);
      const mv = MOVE[ev]; if (mv && (!isCalm() || ev === 'tap')) setTimeout(() => kick(mv[0], mv[1]), 70);   // 半身角色只保留“被戳”的延迟反应
      let dur = 2200;
      if (textOn && line) { lastText = line; lastLine = now; dur = say(line, THINK[ev]); }
      current = { pri, until: now + dur };
      clearTimeout(backT);
      backT = setTimeout(() => { setExpr('normal'); current = { pri: -1, until: 0 }; }, dur);
    }

    function poke() {
      clearTimeout(idleT);
      if (enabled) idleT = setTimeout(() => { emit('idle'); poke(); }, 25000);
    }

    bodyEl.addEventListener('click', () => { kick(.35, 260); emit('tap'); if (opts.onTap) opts.onTap(); });

    async function load(id) {
      // id 形如 角色/外观：台词等来自角色本体，图片、画风、动画来自外观
      const [charId, lookId] = id.split('/');
      const base = 'assets/mascots/' + charId + '/';
      let person;
      try { person = await S.Assets.json(base + 'character.json'); } catch (e) { person = { id: charId, name: charId }; }
      const looks = person.looks && person.looks.length ? person.looks : [{ id: 'default', dir: '' }];
      const look = looks.find(l => l.id === lookId) || looks[0];
      ch = Object.assign({}, person, look, { name: person.name });
      dir = base + (look.dir ? look.dir + '/' : '');
      dock.dataset.frame = ch.frame === 'bust' ? 'bust' : 'full';   // bust = 腰部以上半身像
      try { dlg = await S.Assets.json(base + 'dialogue.json'); } catch (e) { dlg = {}; }
      if (look.dialogue) {   // 外观专属台词：覆盖到角色台词之上
        try {
          const extra = await S.Assets.json(dir + look.dialogue);
          for (const w in extra) dlg[w] = Object.assign({}, dlg[w] || {}, extra[w]);
        } catch (e) {}
      }
      const myDir = dir;
      expr = 'normal'; render();
      if (ch.style !== 'jelly') EXPRS.forEach(e => {
        S.Assets.want(myDir + e, () => { if (dir === myDir && (e === expr || e === 'normal')) render(); });
        if (blinkList().includes(e)) S.Assets.want(myDir + e + '_blink');
        if (talkList().includes(e)) S.Assets.want(myDir + e + '_talk');
      });
      current = { pri: -1, until: 0 }; lastBy = {}; lastLine = 0;   // 换角色：清空冷却
      clearInterval(typeT); clearTimeout(hideT); bubble.classList.remove('show');
      kick(.3, 200);
      return ch;
    }

    blinkLoop();
    function speak(text, expr) {
      if (!enabled || !ch || !text) return false;
      const now = Date.now();
      setExpr(expr || 'thinking');
      kick(.22, 160);
      const dur = textOn ? say(text, false) : 2200;
      current = { pri: 90, until: now + dur };
      clearTimeout(backT);
      backT = setTimeout(() => { setExpr('normal'); current = { pri: -1, until: 0 }; }, dur);
      return !!textOn;
    }
    return {
      load, emit, poke, kick, speak,
      setWorld(w) { world = w; },
      setEnabled(on) { enabled = on; dock.hidden = !on; if (!on) { bubble.classList.remove('show'); clearTimeout(idleT); } else poke(); },
      setText(on) { textOn = on; if (!on) bubble.classList.remove('show'); },
      setMotion(m) { motion = m; dock.dataset.motion = m >= 1 ? 'full' : m > 0 ? 'soft' : 'off'; },
      get character() { return ch; },
    };
  };
})(window.So2048);
