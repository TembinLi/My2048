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
      ask({ title, text, note, ok, cancel, danger, link }) {
        $('.m-title').textContent = title || '';
        $('.m-text').textContent = text || '';
        $('.m-note').textContent = note || ''; $('.m-note').hidden = !note;
        const lk = $('.m-link');
        if (lk) { lk.hidden = !link; if (link) { lk.textContent = link.text; lk.onclick = e => { e.preventDefault(); link.onClick(); }; } }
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
        if (a.reward) { const rw = ctx.fmtReward ? ctx.fmtReward(a.reward) : (a.reward.undo ? ctx.t('rewardUndo', { n: a.reward.undo }) : ''); if (rw) tags.appendChild(el('span', 'chip reward', rw)); }
        txt.appendChild(tags);
        card.append(icon, txt);
        if (done && ctx.share) { const sb = el('button', 'ach-share', '📤'); sb.setAttribute('aria-label', ctx.t('share.btn')); sb.onclick = () => ctx.share(a); card.appendChild(sb); }
        grid.appendChild(card);
      }
      body.appendChild(grid);
    }
    meta.textContent = ctx.t('progress', { a: got, b: total });
  };

  /* ---------- 商店页（等级 + 系列） ---------- */
  const TABS = ['items', 'characters', 'skinsTab', 'support'];
  S.renderShopPage = function (tabsEl, body, meta, ctx, tab) {
    tab = TABS.includes(tab) ? tab : 'items';
    tabsEl.innerHTML = '';
    for (const k of TABS) {
      const b = el('button', k === tab ? 'on' : '', ctx.t(k));
      b.onclick = () => { ctx.haptic('select'); S.renderShopPage(tabsEl, body, meta, ctx, k); };
      tabsEl.appendChild(b);
    }
    meta.innerHTML = `<span class="inv-bar">${['undo','swap','smash','resonance'].map(k => `<span class="inv-it">${S.itemMiniIcon(k)}<b>${ctx.inv[k] || 0}</b></span>`).join('')}</span>`;
    body.innerHTML = '';
    if (ctx.testMode) body.appendChild(el('p', 'test-banner', '🧪 ' + ctx.t('testNote')));
    const cat = ctx.catalog || { tiers: {}, series: [], skins: [], bundles: [] };
    const rerender = () => S.renderShopPage(tabsEl, body, meta, ctx, tab);
    const priceOf = id => { const p = ctx.products.find(x => x.id === id); return p ? p.price : null; };
    let grid;
    const newGrid = () => { grid = el('div', 'shop-grid'); body.appendChild(grid); };
    // 系列标题：图标 · 名称 · 等级 · 价格 · 简介
    const header = (icon, name, tierId, priceText, desc) => {
      const h = el('div', 'series-head tier-' + (tierId || 'basic'));
      const top = el('div', 'sh-top');
      top.append(el('span', 'sh-icon', icon || '✦'), el('b', null, name));
      if (tierId) top.appendChild(el('span', 'chip tierchip', ctx.L(cat.tiers[tierId] && cat.tiers[tierId].name)));
      if (priceText) top.appendChild(el('span', 'sh-price', priceText));
      h.appendChild(top);
      if (desc) h.appendChild(el('small', null, desc));
      body.appendChild(h);
      newGrid();
    };
    const card = (iconHTML, name, sub, btnText, onClick, opts = {}) => {
      const c = el('div', 'shop-card' + (opts.cls ? ' ' + opts.cls : ''));
      const ic = el('div', 'shop-icon' + (/^<img/.test(iconHTML) ? ' art' : '')); ic.innerHTML = iconHTML;
      const b = el('button', 'btn ' + (opts.accent ? 'accent' : ''), btnText);
      if (onClick) b.onclick = onClick; else b.disabled = true;
      c.append(ic, el('b', null, name), el('small', null, sub || ''), b);
      if (opts.alt) { const a = el('button', 'btn ghost alt', opts.alt.text); a.onclick = opts.alt.onClick; c.appendChild(a); }
      if (opts.tag) c.appendChild(el('span', 'card-tag', opts.tag));
      if (opts.badges && opts.badges.length) {
        const bx = el('div', 'badges');
        for (const bd of opts.badges) bx.appendChild(el('span', 'badge-' + bd.cls, bd.text));
        c.appendChild(bx);
      }
      grid.appendChild(c);
    };
    const tierPrice = tierId => { const tr = cat.tiers[tierId]; return !tr || tr.price == null ? '' : tr.price === 0 ? ctx.t('freeTag') : ctx.t('perUnit', { price: tr.price }); };

    if (tab === 'items') {
      const ITEM_KEYS = ['undo', 'swap', 'smash', 'resonance'];
      const itemKey = p => p.item || (String(p.id || '').split('.')[1] || 'undo');
      const allItems = ctx.products.filter(p => p.type === 'item' && (p.status !== 'tester' || ctx.isTester));
      const wrap = el('div', 'item-list');
      body.appendChild(wrap);
      for (const k of ITEM_KEYS) {
        const list = allItems.filter(p => itemKey(p) === k).sort((a, b) => (a.status === 'tester' ? -1 : b.status === 'tester' ? 1 : (a.qty || 1) - (b.qty || 1)));
        if (!list.length) continue;
        // 默认选第一个非测试规格
        let sel = list.find(p => p.status !== 'tester') || list[0];
        const unit = (list.find(p => p.status !== 'tester' && p.qty === 1) || sel).price;
        const c = el('div', 'item-card');
        const head = el('div', 'ic-head');
        const icoBox = el('div', 'ic-ico');
        const info = el('div', 'ic-info');
        const titleRow = el('div', 'ic-title');
        titleRow.append(el('b', null, ctx.t('item.' + k)), el('span', 'ic-own', String(ctx.inv[k] || 0)));
        info.append(titleRow, el('small', null, ctx.t('item.' + k + '.desc')));
        head.append(icoBox, info);

        const foot = el('div', 'ic-foot');
        const pills = el('div', 'qty-pills');
        const buyBtn = el('button', 'btn accent ic-buy');
        const pillEls = [];
        const syncCard = () => {
          icoBox.innerHTML = ITEM_ICON(k, sel.qty);
          const save = sel.status !== 'tester' && sel.qty > 1 ? unit * sel.qty - sel.price : 0;
          buyBtn.textContent = '⭐ ' + sel.price + (save > 0 ? ' · ' + ctx.t('saveStars', { n: save }) : '');
          pillEls.forEach(({ p, b }) => b.classList.toggle('on', p === sel));
        };
        for (const p of list) {
          const b = el('button', 'qty-pill' + (p.status === 'tester' ? ' test' : ''), (p.status === 'tester' ? '🧪 ' : '') + '×' + p.qty);
          b.onclick = () => { sel = p; ctx.haptic('select'); syncCard(); };
          pillEls.push({ p, b });
          pills.appendChild(b);
        }
        buyBtn.onclick = async () => {
          const p = sel;
          const name = ctx.t('itemQty', { name: ctx.t('item.' + k), n: p.qty });
          if (k === 'undo' && !ctx.canBuy(p.qty)) return ctx.toast(ctx.t('limitReached'));
          if (!await ctx.confirmBuy(name, p.price)) return;
          if (await ctx.buy(p, name)) rerender();
        };
        syncCard();
        foot.append(pills, buyBtn);
        c.append(head, foot);
        wrap.appendChild(c);
      }
    } else if (tab === 'characters') {
      // 地区 → 系列（四字名 · 年代）→ 角色；即将推出的系列也放在各自地区里
      const all = ctx.mascots(), dir = cat.eraOrder === 'desc' ? -1 : 1;
      const rankOf = rg => Math.min(...cat.series.filter(se => (se.region || 'original') === rg.id).map(se => (cat.tierOrder || []).indexOf(se.tier)).filter(i => i >= 0), 99);
      const regions = (cat.regions && cat.regions.length ? cat.regions : [{ id: 'original', icon: '✨', name: '' }]).slice().sort((a, b) => rankOf(a) - rankOf(b));
      const decade = y => ctx.t('decade', { y, yy: String(y).slice(2) });
      for (const rg of regions) {
        // 先按等级（基础 → 标准 → 高级 → 典藏），同等级内按年代（eraOrder: desc = 新的在上）
        const rank = tr => { const i = (cat.tierOrder || ['basic', 'standard', 'premium', 'collector']).indexOf(tr); return i < 0 ? 99 : i; };
        const list = cat.series.filter(se => (se.region || 'original') === rg.id && all.some(m => m.series === se.id))
          .sort((a, b) => rank(a.tier) - rank(b.tier) || ((a.era || 0) - (b.era || 0)) * dir);
        if (!list.length) continue;
        const rh = el('div', 'region-head');
        rh.append(el('span', 'rh-icon', rg.icon || ''), el('b', null, ctx.L(rg.name)));
        body.appendChild(rh);
        for (const se of list) {
          const title = ctx.L(se.name) + (se.era ? ' · ' + decade(se.era) : '');
          const sub = [ctx.L(se.style), ctx.L(se.desc)].filter(Boolean).join(' · ');
          header(se.icon, title, se.tier, se.status === 'soon' ? ctx.t('soon') : tierPrice(se.tier), sub);
          if (se.status === 'soon') {
            card('<div class="teaser">' + (se.icon || '✦') + '</div>', ctx.t('comingSeries'), ctx.L(se.style) || '', tierPrice(se.tier) || ctx.t('soon'), null, { cls: 'soon' });
            continue;
          }
          for (const m of all.filter(x => x.series === se.id)) {
            const cur = m.id === ctx.currentMascot();
            if (!m.unlocked && m.price) {
              card(m.preview, ctx.L(m.name), ctx.L(m.type), '⭐ ' + m.price,
                async () => { if (await ctx.buyMascot(m.ch)) { await ctx.useMascot(m.id); rerender(); } }, { accent: true, cls: 'paid', badges: m.badges });
              continue;
            }
            const sub2 = m.price ? '✓ ' + ctx.t('owned') : ctx.L(m.type);
            card(m.preview, ctx.L(m.name), sub2, cur ? ctx.t('inUse') : m.unlocked ? ctx.t('use') : '🔒',
              cur || !m.unlocked ? null : async () => { await ctx.useMascot(m.id); rerender(); }, { cls: cur ? 'active' : '', badges: m.badges });
          }
        }
      }
      if (cat.upcoming && cat.upcoming.length) {   // 即将推出：占位大类
        const rh = el('div', 'region-head soon-head');
        rh.append(el('span', 'rh-icon', '✨'), el('b', null, ctx.t('comingSeries')));
        body.appendChild(rh);
        newGrid();
        for (const u of cat.upcoming) card('<div class="teaser">' + u.icon + '</div>', ctx.L(u.name), ctx.L(u.desc), ctx.t('soon'), null, { cls: 'soon' });
      }
    } else if (tab === 'skinsTab') {
      const skins = ctx.skins(), cur = ctx.currentSkin();
      const useBtn = s => (s.id === cur ? [ctx.t('inUse'), null] : [ctx.t('use'), () => { ctx.useSkin(s.id); rerender(); }]);
      header('🎨', ctx.L(cat.tiers.basic && cat.tiers.basic.name), 'basic', ctx.t('freeTag'), '');
      for (const s of skins.filter(x => !x.product)) {
        const [txt, fn] = useBtn(s);
        card(s.preview, s.name, ctx.t('free'), txt, fn, { cls: s.id === cur ? 'active' : '' });
      }
      // 系列皮肤：配色 + 棋盘 + 背景粒子 + 合成音，可先试穿 6 秒
      const paid = cat.skins.filter(x => x.product && x.status === 'live');
      if (paid.length) {
        header('✨', ctx.t('seriesSkins'), null, '', ctx.t('seriesSkinsDesc'));
        for (const cs of paid) {
          const s = skins.find(x => x.id === cs.id); if (!s) continue;
          const pr = priceOf(cs.product), tierTag = ctx.L(cat.tiers[cs.tier] && cat.tiers[cs.tier].name);
          if (s.owned) {
            const [txt, fn] = useBtn(s);
            card(s.preview, ctx.L(cs.name), '✓ ' + ctx.t('owned'), txt, fn, { cls: s.id === cur ? 'active' : '', tag: tierTag });
          } else {
            card(s.preview, ctx.L(cs.name), ctx.L(cs.desc), '⭐ ' + pr,
              async () => { if (await ctx.buyProduct(cs.product, ctx.L(cs.name))) { ctx.useSkin(cs.id); rerender(); } },
              { accent: true, cls: 'paid', tag: tierTag, alt: { text: '👀 ' + ctx.t('tryOn'), onClick: () => ctx.previewSkin(cs.id) } });
          }
        }
      }
      // 套装：角色 + 皮肤，比分开买便宜；已拥有其中任何一件就不再卖（避免重复花钱）
      const bundles = cat.bundles.filter(b => b.status === 'live');
      if (bundles.length) {
        header('🎁', ctx.t('bundles'), null, '', ctx.t('bundlesDesc'));
        for (const b of bundles) {
          const p = ctx.products.find(x => x.id === b.id); if (!p) continue;
          const items = p.items || [], full = items.reduce((sum, id) => sum + (priceOf(id) || 0), 0);
          const have = items.filter(id => ctx.owned(id)).length, name = ctx.L(b.name);
          const tag = full > p.price ? ctx.t('saveStars', { n: full - p.price }) : '';
          if (ctx.owned(b.id) || have === items.length) card('<div class="teaser">' + b.icon + '</div>', name, '✓ ' + ctx.t('owned'), ctx.t('owned'), null, { cls: 'active' });
          else if (have) card('<div class="teaser">' + b.icon + '</div>', name, ctx.t('bundlePartOwned'), '⭐ ' + p.price, null, { cls: 'soon' });
          else card('<div class="teaser">' + b.icon + '</div>', name, ctx.L(b.desc), '⭐ ' + p.price,
            async () => { if (await ctx.buyProduct(b.id, name)) rerender(); }, { accent: true, cls: 'paid', tag });
        }
      }
    } else {
      newGrid();
      body.appendChild(el('p', 'support-note', '💝 ' + ctx.t('supportIntro')));
      newGrid();
      for (const p of ctx.products.filter(p => p.type === 'support')) {
        const tier = p.id.split('.')[1], name = ctx.t('support.' + tier), has = ctx.owned(p.id);
        card(S.Achievements.trophySVG(tier === 'diamond' ? 'platinum' : tier, '💝'), name, has ? '✓ ' + ctx.t('owned') : ctx.t('supportDesc'),
          has ? '💖 ' + ctx.t('thanks') : '⭐ ' + p.price,
          has ? null : async () => { if (!await ctx.confirmBuy(name, p.price)) return; if (await ctx.buy(p, name)) rerender(); },
          { accent: !has, cls: has ? 'active' : '' });
      }
    }
  };

  const ITEM_SVGS = {
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3l4 4-4 4"/><path d="M20 7H7a4 4 0 0 0-4 4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h13a4 4 0 0 0 4-4"/></svg>',
    smash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4.5l5 5-2.5 2.5-5-5z"/><path d="M13 8l-8.5 8.5a1.5 1.5 0 0 0 2.1 2.1L15 10"/><path d="M4 5l2 2M9 3v2M3 10h2"/></svg>',
    resonance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="8" height="8" rx="2"/><rect x="13" y="8" width="8" height="8" rx="2"/><path d="M12 3v3M12 18v3M10 12h4"/></svg>',
    hint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.2 1 2.1h5c0-.9.3-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>',
  };
  const ITEM_ICON = (k, n) => `<div class="undo-ico ico-${k}">${ITEM_SVGS[k] || ITEM_SVGS.undo}<span>×${n}</span></div>`;
  S.itemMiniIcon = k => `<span class="mini-ico sm ico-${k}">${ITEM_SVGS[k] || ITEM_SVGS.undo}</span>`;
})(window.So2048);
