/* So 2048! · 多语言
 * 界面文字：locales/<语言>.json
 * 内容文字（主题、成就、角色台词）：写在各自的文件里，格式 { "en": "...", "zh-CN": "...", ... }
 * 语言选择顺序：玩家手动设置 → Telegram 语言 → 浏览器语言 → 英语
 * 缺少翻译时：繁中 → 简中 → 英语；其他语言 → 英语
 * 新增语言：在 LANGS 加一行，再放一个 locales/<code>.json；从右到左的语言把 rtl 设为 true
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const LANGS = [
    { code: 'en',    name: 'English' },
    { code: 'zh-CN', name: '简体中文' },
    { code: 'zh-TW', name: '繁體中文' },
    { code: 'ja',    name: '日本語' },
    { code: 'es',    name: 'Español' },
    { code: 'ru',    name: 'Русский' },
    // { code: 'ar', name: 'العربية', rtl: true },   // 预留
  ];
  const CODES = LANGS.map(l => l.code);

  function normalize(code) {
    if (!code) return null;
    const c = String(code).toLowerCase().replace('_', '-');
    if (c.startsWith('zh')) return /(tw|hk|mo|hant)/.test(c) ? 'zh-TW' : 'zh-CN';
    const exact = CODES.find(x => x.toLowerCase() === c);
    if (exact) return exact;
    const base = c.split('-')[0];
    return CODES.includes(base) ? base : null;
  }

  let lang = 'en', dict = {}, fallback = {};

  async function loadDict(code) {
    try { const r = await fetch('locales/' + code + '.json', { cache: 'no-cache' }); return r.ok ? await r.json() : {}; }
    catch (e) { return {}; }
  }

  S.I18n = {
    LANGS,
    normalize,
    get lang() { return lang; },
    get rtl() { const l = LANGS.find(x => x.code === lang); return !!(l && l.rtl); },
    detect(manual, tgCode) {
      return normalize(manual) || normalize(tgCode) || (navigator.languages || [navigator.language]).map(normalize).find(Boolean) || 'en';
    },
    async use(code) {
      lang = CODES.includes(code) ? code : 'en';
      const [d, f] = await Promise.all([loadDict(lang), lang === 'en' ? Promise.resolve(null) : loadDict('en')]);
      dict = d; fallback = f || d;
      document.documentElement.lang = lang;
      document.documentElement.dir = this.rtl ? 'rtl' : 'ltr';
      return lang;
    },
    // 界面文字：t('score')；支持 {变量}
    t(key, vars) {
      let s = dict[key] != null ? dict[key] : fallback[key] != null ? fallback[key] : key;
      if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
      return s;
    },
    // 内容文字：L({ en: 'Hi', 'zh-CN': '你好' })；兼容旧格式的 zh 键
    L(o) {
      if (o == null) return '';
      if (typeof o !== 'object' || Array.isArray(o)) return o;
      const chain = lang === 'zh-TW' ? ['zh-TW', 'zh-CN', 'zh', 'en'] : lang === 'zh-CN' ? ['zh-CN', 'zh', 'en'] : [lang, 'en'];
      for (const k of chain) if (o[k] != null) return o[k];
      const first = Object.keys(o)[0];
      return first ? o[first] : '';
    },
  };
})(window.So2048);
