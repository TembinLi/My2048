/* So 2048! · 排行榜（v0.5.0）
 * 两部分：
 *   S.createRuns(deps)        对局上报：领局票、分段同步、断线重传、换设备接管
 *   S.renderLeaderboard(...)  排行榜页面：挑战榜 / 休闲榜 × 每日 / 每周 / 历史，领奖台 + 前 100 + 我的排名
 *
 * 局信息存在 game.meta.run（随存档保存）：{ token, id, mode, synced, status, dead, needTakeover }
 *   synced = 服务器已确认的操作数；game.log.slice(synced) = 还没确认的操作（断网时保留，恢复后重传）
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';

  S.createRuns = function (o) {
    // o: { server, look(), save(), onInv(inv), onLost(reason), onPaused() }
    const DEV_KEY = 'so2048_device';
    let device = null;
    try { device = localStorage.getItem(DEV_KEY); } catch (e) {}
    if (!device) {
      device = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      try { localStorage.setItem(DEV_KEY, device); } catch (e) {}
    }
    let cfg = { segmentMoves: 500, idleSyncSec: 60 };
    let game = null, chain = Promise.resolve(), lastSync = 0, nextCasual = null, fetchingNext = null;
    const LOST = ['void', 'bad_move', 'no_items', 'no_undo', 'taken_over', 'conflict', 'expired', 'bad_token', 'forbidden', 'finished', 'too_long', 'bad_moves'];

    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    async function begin(mode, ms) {
      if (!o.server.on) return null;
      try {
        const r = await withTimeout(o.server.call('/api/run/start', { mode }), ms || 8000);
        if (r && r.cfg) Object.assign(cfg, r.cfg);
        return r;
      } catch (e) { return null; }
    }
    // 休闲局：提前领好下一局的局票，开新局时不用等网络
    function prefetch() {
      if (!o.server.on || fetchingNext || (nextCasual && Date.now() - nextCasual.at < 4 * 3600e3)) return;
      fetchingNext = begin('casual', 10000).then(r => { if (r && r.ok && r.token) nextCasual = Object.assign(r, { at: Date.now() }); }).finally(() => { fetchingNext = null; });
    }
    async function takeCasual(ms) {
      if (!o.server.on) return null;
      if (!nextCasual && fetchingNext) { try { await withTimeout(fetchingNext, ms); } catch (e) {} }
      if (!nextCasual) { const r = await begin('casual', ms); if (r && r.ok && r.token) nextCasual = Object.assign(r, { at: Date.now() }); else if (r && r.error === 'lb_paused') o.onPaused && o.onPaused(); }
      const r = nextCasual; nextCasual = null;
      setTimeout(prefetch, 3000);
      return r && Date.now() - r.at < 5 * 3600e3 ? r : null;
    }

    const run = () => game && game.meta && game.meta.run;
    const alive = () => { const r = run(); return !!(r && !r.dead && r.status !== 'done'); };
    const pending = () => { const r = run(); return r && !r.dead ? game.log.length - r.synced : 0; };
    function attach(g) { game = g; lastSync = Date.now(); const r = run(); if (r && (r.needTakeover || pending() > 0)) sync('attach'); }
    function track() { if (alive() && pending() >= cfg.segmentMoves) sync('segment'); }
    setInterval(() => { if (alive() && pending() > 0 && Date.now() - lastSync > cfg.idleSyncSec * 1000) sync('idle'); }, 5000);
    document.addEventListener('visibilitychange', () => { if (document.hidden && alive() && pending() > 0) sync('background', { keepalive: true }); });
    addEventListener('online', () => { if (alive() && pending() > 0) sync('online'); });

    // 所有同步排队执行，同一时间只有一个请求在路上（避免自己和自己并发）
    function sync(reason, opt) { const p = chain.then(() => doSync(reason, opt || {})); chain = p.catch(() => {}); return p; }
    async function doSync(reason, opt) {
      const r = run(); if (!r || r.dead) return null;
      const g = game, from = r.synced, moves = g.log.slice(from);
      if (!moves.length && !opt.end && !r.needTakeover) return { ok: true, seq: from, status: r.status };
      let res = null;
      try {
        res = await o.server.call('/api/run/sync', { token: r.token, from, moves, device, look: o.look(), end: !!opt.end, takeover: !!r.needTakeover }, opt.keepalive);
      } catch (e) { res = null; }
      lastSync = Date.now();
      if (!res || g !== game || g.meta.run !== r) return res;   // 网络失败：保留未确认操作，稍后重传
      if (res.ok) {
        r.synced = Math.max(r.synced, res.seq); r.needTakeover = false; r.status = res.status; r.paused = false;
        if (res.inv && o.onInv) o.onInv(res.inv);
        o.save(); return res;
      }
      if (res.error === 'gap' && !opt.retried && res.seq <= g.log.length) { r.synced = res.seq; o.save(); return doSync(reason, Object.assign({}, opt, { retried: true })); }
      if (res.error === 'lb_paused') { r.paused = true; o.onPaused && o.onPaused(); return res; }   // 额度紧张：稍后再试，不作废
      if (LOST.includes(res.error)) { r.dead = res.error; o.save(); o.onLost && o.onLost(res.error); }
      return res;
    }
    return { begin, takeCasual, prefetch, attach, track, sync, pending, alive, run, device: () => device, cfg: () => cfg };
  };

  /* ---------- 排行榜页面 ---------- */
  const FLAGS = ['CN', 'TW', 'HK', 'MO', 'JP', 'KR', 'SG', 'MY', 'TH', 'VN', 'ID', 'PH', 'IN', 'US', 'CA', 'MX', 'BR', 'AR', 'GB', 'IE', 'FR', 'DE', 'ES', 'PT', 'IT', 'NL', 'BE', 'CH', 'AT', 'SE', 'NO', 'FI', 'DK', 'PL', 'CZ', 'UA', 'RU', 'BY', 'KZ', 'UZ', 'TR', 'IL', 'AE', 'SA', 'IR', 'EG', 'NG', 'ZA', 'AU', 'NZ'];
  const flagEmoji = c => c && /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map(ch => 127397 + ch.charCodeAt(0))) : '';
  S.flagEmoji = flagEmoji;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = n => Number(n || 0).toLocaleString();
  const ITEM_KEY = { Z: 'undo', X: 'swap', M: 'smash', C: 'resonance' };

  // ctx: { t, haptic, toast, call(path, body), avatar(look) → html, state: { board, period }, onStart(mode), daily(), online }
  S.renderLeaderboard = async function (body, meta, ctx) {
    const st = ctx.state, t = ctx.t;
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    body.innerHTML = '';
    // 榜单切换
    const tabs = el('div', 'lb-tabs');
    [['challenge', '🏆 ' + t('lb.challenge')], ['casual', '☕ ' + t('lb.casual')]].forEach(([k, label]) => {
      const b = el('button', 'lb-tab' + (st.board === k ? ' active' : ''), esc(label));
      b.onclick = () => { st.board = k; ctx.haptic('select'); S.renderLeaderboard(body, meta, ctx); };
      tabs.appendChild(b);
    });
    const per = el('div', 'lb-periods');
    [['daily', t('lb.daily')], ['weekly', t('lb.weekly')], ['all', t('lb.all')]].forEach(([k, label]) => {
      const b = el('button', 'lb-chip' + (st.period === k ? ' active' : ''), esc(label));
      b.onclick = () => { st.period = k; ctx.haptic('select'); S.renderLeaderboard(body, meta, ctx); };
      per.appendChild(b);
    });
    body.append(tabs, per, el('p', 'lb-rule', esc(st.board === 'challenge' ? t('lb.ruleChallenge') : t('lb.ruleCasual'))));

    if (!ctx.online) { body.appendChild(el('div', 'lb-empty', esc(t('lb.needTelegram')))); meta.textContent = ''; return; }

    // 开始挑战 / 今日状态
    const act = el('div', 'lb-action');
    body.appendChild(act);
    const list = el('div', 'lb-list', '<div class="lb-loading">' + esc(t('loading')) + '</div>');
    body.appendChild(list);

    let me = null, data = null;
    try {
      [data, me] = await Promise.all([ctx.call('/api/lb/board', { board: st.board, period: st.period }), ctx.lbMe()]);
    } catch (e) {}
    if (!data || !data.ok) { list.innerHTML = '<div class="lb-empty">' + esc(t('lb.netError')) + '</div>'; return; }

    // 行动卡片
    if (st.board === 'challenge') {
      // 倒计时：到下一次每日刷新（UTC 0 点）。旧挑战另有 2 小时宽限期可以提交，但新挑战 0 点就开放
      const d = me && me.daily, nextReset = (Math.floor(Date.now() / 864e5) + 1) * 864e5, closes = nextReset - Date.now();
      const left = t('lb.closesIn', { h: Math.floor(closes / 36e5), m: Math.floor(closes / 6e4) % 60 });
      const daily = el('button', 'btn accent lb-go');
      daily.textContent = !d || d.status === 'none' ? '🏆 ' + t('lb.startDaily') : d.status === 'active' ? '▶️ ' + t('lb.resumeDaily') : '🎯 ' + t('lb.practiceDaily');
      daily.onclick = () => ctx.onStart('daily');
      const ranked = el('button', 'btn lb-go2', '⚔️ ' + esc(t('lb.startRanked')));
      ranked.onclick = () => ctx.onStart('ranked');
      const info = el('small', 'lb-info', esc(d && d.status === 'done' ? t('lb.dailyDoneShort', { score: fmt(d.score) }) + ' · ' + left : t('lb.dailyOnce') + (left ? ' · ' + left : '')));
      act.append(daily, ranked, info);
    } else {
      act.append(el('small', 'lb-info', esc(t('lb.casualHow'))));
    }
    if (me && me.paused) act.appendChild(el('small', 'lb-warn', esc(t('lb.paused'))));

    meta.textContent = t('lb.players', { n: fmt(data.players) });
    list.innerHTML = '';
    if (!data.top.length) { list.appendChild(el('div', 'lb-empty', esc(t('lb.empty')))); }

    const row = (x, cls) => {
      const r = el('div', 'lb-row' + (x.me ? ' me' : '') + (cls ? ' ' + cls : ''));
      const items = Object.entries(x.items || {}).filter(([, n]) => n > 0).map(([k, n]) => {
        const ik = ITEM_KEY[k];
        const ic = ik && S.itemMiniIcon ? S.itemMiniIcon(ik) : esc(k);
        return `<span class="lb-it">${ic}×${n}</span>`;
      }).join(' ');
      r.innerHTML = `<span class="lb-rank">${x.rank}</span><span class="lb-ava">${ctx.avatar(x.look)}</span>
        <span class="lb-name"><b>${flagEmoji(x.flag)} ${esc(x.name)}</b><small>${esc(t('lb.maxTile'))} ${fmt(x.max)}${items ? ' · ' + items : ''}</small></span>
        <span class="lb-score">${fmt(x.score)}</span>`;
      return r;
    };
    // 领奖台：第二名 · 第一名 · 第三名
    const top3 = data.top.slice(0, 3);
    if (top3.length) {
      const pod = el('div', 'lb-podium');
      [1, 0, 2].forEach(i => {
        const x = top3[i]; if (!x) { pod.appendChild(el('div', 'lb-pod empty')); return; }
        const p = el('div', 'lb-pod p' + (i + 1) + (x.me ? ' me' : ''));
        p.innerHTML = `<span class="lb-medal">${['👑', '🥈', '🥉'][i]}</span><span class="lb-ava big">${ctx.avatar(x.look)}</span>
          <b>${flagEmoji(x.flag)} ${esc(x.name)}</b><span class="lb-pscore">${fmt(x.score)}</span><span class="lb-step">${i + 1}</span>`;
        pod.appendChild(p);
      });
      list.appendChild(pod);
    }
    data.top.slice(3).forEach(x => list.appendChild(row(x)));
    // 我的排名：固定在底部
    if (data.me) {
      const mine = data.top.find(x => x.me) || { rank: data.me.rank, name: me ? (me.profile.public && me.profile.firstName ? me.profile.firstName : me.profile.anon) : '—', flag: me && me.profile.flag, look: ctx.myLook(), score: data.me.score, max: data.me.max, me: true };
      const bar = row(mine, 'sticky'); bar.querySelector('.lb-rank').textContent = '#' + data.me.rank;
      if (ctx.shareRank) {   // 分享我的名次（服务器数据，注明是分享时的名次）
        const sb = el('button', 'lb-share', '📤'); sb.setAttribute('aria-label', t('share.btn'));
        const snap = Object.assign({}, data.me), b = st.board, p = st.period;
        sb.onclick = () => ctx.shareRank(snap, b, p);
        bar.appendChild(sb);
      }
      body.appendChild(bar);
    } else {
      body.appendChild(el('div', 'lb-row sticky none', `<span class="lb-name"><small>${esc(t('lb.noScore'))}</small></span>`));
    }

    // 个人资料：是否公开昵称、国旗（玩家自选，不按 IP 判断）
    if (me && me.profile) {
      const pf = el('div', 'lb-profile');
      const nm = me.profile.public && me.profile.firstName ? me.profile.firstName : me.profile.anon;
      pf.innerHTML = `<div class="lb-pf-line"><span>${esc(t('lb.myName'))}</span><b>${flagEmoji(me.profile.flag)} ${esc(nm)}</b></div>
        <label class="lb-pf-line"><span>${esc(t('lb.showName'))}</span><input type="checkbox" class="switch" ${me.profile.public ? 'checked' : ''}></label>
        <label class="lb-pf-line"><span>${esc(t('lb.flag'))}</span><select><option value="">${esc(t('lb.noFlag'))}</option>${FLAGS.map(c => `<option value="${c}" ${me.profile.flag === c ? 'selected' : ''}>${flagEmoji(c)} ${c}</option>`).join('')}</select></label>
        <small class="lb-note">${esc(t('lb.privacy'))}</small>`;
      const cb = pf.querySelector('input'), sel = pf.querySelector('select');
      const savePf = async () => {
        const r = await ctx.call('/api/lb/profile', { public: cb.checked, flag: sel.value || null }).catch(() => null);
        if (r && r.ok) { await ctx.lbMe(true); ctx.toast('✓ ' + t('lb.saved')); S.renderLeaderboard(body, meta, ctx); }   // 先取最新资料再重绘，避免旧缓存把开关改回去 else ctx.toast('⚠️ ' + t('lb.netError'));
      };
      cb.onchange = savePf; sel.onchange = savePf;
      // 荣誉
      if (me.honors && me.honors.length) {
        const hn = el('div', 'lb-honors');
        me.honors.forEach(h => hn.appendChild(el('span', 'lb-honor ' + h.tier, esc(t('lb.honor.' + h.tier)) + ` <small>${esc(h.period.slice(2))} · ${esc(t(h.board.endsWith('casual') ? 'lb.casual' : 'lb.challenge'))} #${h.rank}</small>`)));
        pf.prepend(hn);
      }
      body.appendChild(pf);
    }
  };
})(window.So2048);
