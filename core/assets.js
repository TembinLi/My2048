/* So 2048! · 资源加载
 * 图片只写“基础路径”（不带扩展名），自动依次尝试 .webp → .png。
 * 找到就用，找不到就让调用方回退到占位图。不需要改任何代码开关。 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const EXTS = ['webp', 'png'];
  const cache = new Map(); // base -> { state: 'pending'|'ok'|'fail', url, cbs }

  // 用 no-cache 向服务器确认是否有新版本（没变化只返回 304，几乎不耗流量），
  // 这样替换图片后玩家马上能看到新图，不会被旧缓存卡住
  async function probe(base, i, e) {
    if (i >= EXTS.length) { e.state = 'fail'; flush(e); return; }
    const url = base + '.' + EXTS[i];
    try {
      const r = await fetch(url, { cache: 'no-cache' });
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) throw 0;
      e.url = URL.createObjectURL(await r.blob());
      e.state = 'ok'; flush(e);
    } catch (err) { probe(base, i + 1, e); }
  }
  function flush(e) { const cbs = e.cbs; e.cbs = []; cbs.forEach(f => { try { f(e); } catch (err) {} }); }

  S.Assets = {
    // 请求一张图；加载完成（成功或失败）时回调
    want(base, cb) {
      let e = cache.get(base);
      if (!e) { e = { state: 'pending', url: null, cbs: [] }; cache.set(base, e); probe(base, 0, e); }
      if (cb) { if (e.state === 'pending') e.cbs.push(cb); }
      return e;
    },
    // 已成功加载则返回真实 URL，否则 null
    url(base) { const e = cache.get(base); return e && e.state === 'ok' ? e.url : null; },
    async json(path) {
      const r = await fetch(path, { cache: 'no-cache' });
      if (!r.ok) throw new Error(path + ' ' + r.status);
      return r.json();
    },
  };
})(window.So2048);
