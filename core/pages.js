/* So 2048! · 全屏页面：成就页、商店页，以及通用确认弹窗
 * 只负责渲染；数据和规则由 app.js 通过 ctx 提供。 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /* ---------- 确认弹窗 ---------- */
  S.createModal = function (root) {
    let resolve = null;
    const $ = s => root.querySelector(s);
    function close(v) { root.classList.remove('open'); setTimeout(() => { root.hidden = true; }, 200); if (resolve) { resolve(v); resolve = null; } }
    $('.m-ok').onclick = () => close(true);
    $('.m-cancel').onclick = () => close(false);
    root.addEventListener('click', e => { if (e.target === root) close(false); });
    return {
      ask({ title, text, note, ok, cancel, danger }) {
        $('.m-title').textContent = title || '';
        $('.m-text').textContent = text || '';
        $('.m-note').textContent = note || ''; $('.m-note').hidden = !note;
        $('.m-ok').textContent = ok; $('.m-cancel').textContent = cancel;
        $('.m-ok').classList.toggle('danger', !!danger);
        root.hidden = false; void root.offsetWidth; root.classList.add('open');
        return new Promise(r => { resolve = r; });
      },
      get open() { return !root.hidden; },
      close: () => close(false),
    };
  };

  /* ---------- 成就页 ---------- */
  S.renderAchievementsPage = function (body, meta, ctx) {
    body.innerHTML = '';
    let total = 0, got = 0;
    for (const sec of ctx.sections()) {
      body.appendChild(el('h3', 'sec-title', sec.title));
      const grid = el('div', 'ach-grid');
      for (const a of sec.list) {
        total++;
        const done = ctx.has(a.id); if (done) got++;
        const card = el('div', 'ach-card ' + (done ? 'done' : 'locked') + ' tier-' + (a.tier || 'bronze'));
        const icon = el('div', 'ach-trophy'); icon.innerHTML = S.Achievements.trophySVG(a.tier, a.icon);
        const txt = el('div', 'ach-txt');
        txt.append(el('b', null, ctx.L(a.name)), el('small', null, ctx.L(a.desc)));
        const tags = el('div', 'ach-tags');
        tags.appendChild(el('span', 'chip tier', ctx.t('tier.' + (a.tier || 'bronze'))));
        if (a.reward && a.reward.undo) tags.appendChild(el('span', 'chip reward', ctx.t('rewardUndo', { n: a.reward.undo })));
        txt.appendChild(tags);
        card.append(icon, txt);
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }
    meta.textContent = ctx.t('progress', { a: got, b: total });
  };

  /* ---------- 商店页 ---------- */
  const TABS = ['items', 'characters', 'skinsTab', 'support'];
  S.renderShopPage = function (tabsEl, body, meta, ctx, tab) {
    tab = TABS.includes(tab) ? tab : 'items';
    tabsEl.innerHTML = '';
    for (const k of TABS) {
      const b = el('button', k === tab ? 'on' : '', ctx.t(k));
      b.onclick = () => { ctx.haptic('select'); S.renderShopPage(tabsEl, body, meta, ctx, k); };
      tabsEl.appendChild(b);
    }
    meta.textContent = '🎫 ' + ctx.t('inventory', { n: ctx.inv.undo });
    body.innerHTML = '';
    if (ctx.testMode) body.appendChild(el('p', 'test-banner', '🧪 ' + ctx.t('testNote')));
    const grid = el('div', 'shop-grid');
    body.appendChild(grid);
    const card = (iconHTML, name, sub, btnText, onClick, opts = {}) => {
      const c = el('div', 'shop-card' + (opts.cls ? ' ' + opts.cls : ''));
      const ic = el('div', 'shop-icon'); ic.innerHTML = iconHTML;
      const b = el('button', 'btn ' + (opts.accent ? 'accent' : ''), btnText);
      if (onClick) b.onclick = onClick; else b.disabled = true;
      c.append(ic, el('b', null, name), el('small', null, sub || ''), b);
      grid.appendChild(c);
    };
    const rerender = () => S.renderShopPage(tabsEl, body, meta, ctx, tab);

    if (tab === 'items') {
      for (const p of ctx.products.filter(p => p.type === 'item')) {
        const name = ctx.t('undoItem', { n: p.qty });
        card(UNDO_ICON(p.qty), name, '', '⭐ ' + p.price, async () => {
          if (!ctx.canBuy(p.qty)) return ctx.toast(ctx.t('limitReached'));
          const ok = await ctx.confirm({ title: ctx.t('buyTitle', { name }), text: ctx.t('price', { price: p.price }),
            note: ctx.testMode ? ctx.t('testNote') : '', ok: ctx.t('buy'), cancel: ctx.t('cancel') });
          if (!ok) return;
          if (await ctx.buy(p)) rerender();
        }, { accent: true });
      }
    } else if (tab === 'characters') {
      for (const m of ctx.mascots()) {
        const cur = m.id === ctx.currentMascot();
        if (!m.unlocked && m.price) {
          card(m.preview, ctx.L(m.name), ctx.L(m.type), '⭐ ' + m.price,
            async () => { if (await ctx.buyMascot(m.ch)) { await ctx.useMascot(m.id); rerender(); } }, { accent: true, cls: 'locked' });
          continue;
        }
        card(m.preview, ctx.L(m.name), cur ? ctx.t('inUse') : m.unlocked ? ctx.t('free') : '🏆 ' + ctx.t('lockAch'), cur ? ctx.t('inUse') : m.unlocked ? ctx.t('use') : '🔒',
          cur || !m.unlocked ? null : async () => { await ctx.useMascot(m.id); rerender(); }, { cls: cur ? 'active' : '' });
      }
    } else if (tab === 'skinsTab') {
      for (const s of ctx.skins()) {
        const cur = s.id === ctx.currentSkin();
        card(s.preview, s.name, ctx.t('free'), cur ? ctx.t('inUse') : ctx.t('use'),
          cur ? null : () => { ctx.useSkin(s.id); rerender(); }, { cls: cur ? 'active' : '' });
      }
    } else {
      for (const p of ctx.products.filter(p => p.type === 'support')) {
        const tier = p.id.split('.')[1];
        card(S.Achievements.trophySVG(tier === 'diamond' ? 'platinum' : tier, '💝'), ctx.t('support.' + tier), ctx.t('supportDesc'),
          '⭐ ' + p.price + ' · ' + ctx.t('soon'), null, { cls: 'soon' });
      }
    }
  };

  const UNDO_ICON = n => `<div class="undo-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg><span>×${n}</span></div>`;
})(window.So2048);
