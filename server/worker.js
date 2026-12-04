/* So 2048! · Cloudflare Worker 服务端（v0.4.13 · Telegram Stars 支付）
 *
 * 部署：Cloudflare 后台 → Workers → so2048-api → Edit code → 整份替换粘贴 → Deploy
 * 绑定与变量（Worker → Settings）：
 *   DB                D1 数据库绑定
 *   BOT_TOKEN         Secret  Bot 的密码，绝不放进 GitHub
 *   ADMIN_KEY         Secret  管理密码（只能放在请求头 X-Admin-Key 里使用）
 *   WEBHOOK_SECRET    Secret  Telegram 推送验证码（只用字母、数字、_ 和 -）
 *   ALLOWED_ORIGIN    Text    https://tembinli.github.io
 *   PRODUCTS_URL      Text    https://tembinli.github.io/My2048/config/products.json
 *   WEBAPP_URL        Text    https://tembinli.github.io/My2048/
 *   SHOP_TEST_MODE    Text    "1" = 普通玩家购买走测试模式（不扣 Stars）
 *   PAYMENTS_ENABLED  Text    "1" = 所有玩家走真实 Stars 支付（正式上线时再打开）
 *   PAY_TESTERS       Text    支付测试员的 Telegram 用户 ID，多个用逗号分隔；他们始终走真实支付
 *   SUPPORT_CONTACT   Text    支付客服联系方式，例如 @your_username
 *
 * 支付流程：
 *   游戏 → /api/shop/buy → 服务器建订单(pending) → Telegram createInvoiceLink → 游戏弹出 Stars 付款窗口
 *   Telegram → /tg/webhook pre_checkout_query → 服务器核对订单/玩家/金额 → 同意
 *   Telegram → /tg/webhook successful_payment → 服务器再次核对 → 按支付流水号只发货一次
 *
 * 数据表在第一次请求时自动创建/升级。
 */

const WELCOME_UNDOS = 3;
const FREE_UNDOS_PER_DAY = 1;
const UNDO_BUY_LIMIT_PER_DAY = 20;
const INIT_DATA_MAX_AGE = 24 * 3600;
const ORDER_TTL = 3600;   // 未支付订单 1 小时后失效

const REWARDS = {
  g_combo3: 1, g_combo4: 2, g_combo6: 3, g_speed128: 2, g_speed512: 3, g_score10k: 2, g_games10: 1, g_pure1024: 3,
  classic_128: 1, classic_512: 2, classic_2048: 5, classic_4096: 10,
  pcb_led: 1, pcb_mcu: 2, pcb_board: 2, pcb_online: 5, pcb_server: 8, pcb_qc: 10,
};

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, username TEXT, first_name TEXT, lang TEXT, created_at INTEGER, last_seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS inventory (user_id INTEGER, item TEXT, qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, item))`,
  `CREATE TABLE IF NOT EXISTS owned (user_id INTEGER, product_id TEXT, source TEXT, created_at INTEGER, PRIMARY KEY (user_id, product_id))`,
  `CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, user_id INTEGER, product_id TEXT, price INTEGER, qty INTEGER, source TEXT, status TEXT, created_at INTEGER, tg_charge_id TEXT)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_charge ON orders (tg_charge_id)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS daily (user_id INTEGER, day TEXT, free_claimed INTEGER DEFAULT 0, undo_bought INTEGER DEFAULT 0, PRIMARY KEY (user_id, day))`,
  `CREATE TABLE IF NOT EXISTS rewards (user_id INTEGER, ach_id TEXT, created_at INTEGER, PRIMARY KEY (user_id, ach_id))`,
  `CREATE TABLE IF NOT EXISTS activity (day TEXT, user_id INTEGER, games INTEGER DEFAULT 0, PRIMARY KEY (day, user_id))`,
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  schemaReady = true;
}

/* ---------- 工具 ---------- */
const today = () => new Date().toISOString().slice(0, 10);
const now = () => Math.floor(Date.now() / 1000);
const enc = new TextEncoder();
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json', ...headers } });

function cors(env, req) {
  const allowed = (env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('Origin') || '';
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Init-Data, X-Admin-Key',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function safeEqual(a, b) {
  a = String(a || ''); b = String(b || '');
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
const testers = env => (env.PAY_TESTERS || '').split(',').map(s => s.trim()).filter(Boolean);
const isTester = (env, uid) => testers(env).includes(String(uid));
// 本玩家的购买方式：stars = 真实支付；test = 测试模式；off = 不可购买
const payMode = (env, uid) => (env.PAYMENTS_ENABLED === '1' || isTester(env, uid) ? 'stars' : env.SHOP_TEST_MODE === '1' ? 'test' : 'off');

async function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + '=' + v).join('\n');
  const k1 = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', k1, enc.encode(botToken));
  const k2 = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k2, enc.encode(dataCheck));
  const hex = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
  if (!safeEqual(hex, hash)) return null;
  const authDate = Number(params.get('auth_date'));
  if (!authDate || now() - authDate > INIT_DATA_MAX_AGE) return null;
  try { const u = JSON.parse(params.get('user') || 'null'); return u && u.id ? u : null; } catch (e) { return null; }
}

// Telegram Bot API（TG_API_BASE 只用于本地测试，正式环境不用设置）
async function tgApi(env, method, payload) {
  const base = env.TG_API_BASE || 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}),
  });
  const d = await r.json().catch(() => ({ ok: false }));
  if (!d.ok) throw new Error('tg_' + method + ': ' + (d.description || r.status));
  return d.result;
}

let productCache = { at: 0, list: [] };
async function getProducts(env, fresh) {
  if (!fresh && Date.now() - productCache.at < 300000 && productCache.list.length) return productCache.list;
  const r = await fetch(env.PRODUCTS_URL, { cf: { cacheTtl: fresh ? 0 : 300 } });
  if (!r.ok) throw new Error('products unavailable');
  const data = await r.json();
  productCache = { at: Date.now(), list: data.products || [] };
  return productCache.list;
}
// 商品是否可以卖给这个玩家（服务器日期判断限定截止）
function sellable(env, uid, p) {
  if (!p) return 'not_for_sale';
  if (p.status === 'reserved') return 'not_for_sale';
  if (p.status === 'tester' && !isTester(env, uid)) return 'not_for_sale';
  if (p.until && today() > p.until) return 'expired';
  if (!['item', 'mascot', 'skin', 'bundle', 'support'].includes(p.type)) return 'not_for_sale';
  return null;
}

async function getInv(db, uid) {
  const r = await db.prepare(`SELECT item, qty FROM inventory WHERE user_id = ?`).bind(uid).all();
  const inv = { undo: 0 };
  for (const row of r.results || []) inv[row.item] = row.qty;
  return inv;
}
const addItem = (db, uid, item, n) => db.prepare(
  `INSERT INTO inventory (user_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item) DO UPDATE SET qty = MAX(0, qty + excluded.qty)`
).bind(uid, item, n);
const ownedList = async (db, uid) => ((await db.prepare(`SELECT product_id FROM owned WHERE user_id = ?`).bind(uid).all()).results || []).map(r => r.product_id);

// 发货语句（测试购买与真实支付共用）
function grantStmts(db, uid, p, qty, source) {
  if (p.type === 'item') return [
    db.prepare(`INSERT INTO daily (user_id, day, undo_bought) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET undo_bought = undo_bought + excluded.undo_bought`).bind(uid, today(), qty),
    addItem(db, uid, 'undo', qty),
  ];
  // 套装：同时获得套装 ID 及其包含的商品
  const ids = [p.id, ...(p.items || [])];
  return ids.map(id => db.prepare(`INSERT OR IGNORE INTO owned (user_id, product_id, source, created_at) VALUES (?, ?, ?, ?)`).bind(uid, id, source, now()));
}
function revokeStmts(db, uid, p, qty) {
  if (p && p.type === 'item') return [addItem(db, uid, 'undo', -qty)];
  const ids = [p ? p.id : null, ...((p && p.items) || [])].filter(Boolean);
  return ids.map(id => db.prepare(`DELETE FROM owned WHERE user_id = ? AND product_id = ?`).bind(uid, id));
}
async function preBuyCheck(db, uid, p) {
  if (p.type === 'item') {
    const d = await db.prepare(`SELECT undo_bought FROM daily WHERE user_id = ? AND day = ?`).bind(uid, today()).first();
    if ((d ? d.undo_bought : 0) + (p.qty || 1) > UNDO_BUY_LIMIT_PER_DAY) return 'limit_reached';
  } else {
    // 套装：已拥有套装本身或其中任何一件都不再卖（避免重复花钱）
    const ids = [p.id, ...(p.items || [])];
    const q = await db.prepare(`SELECT 1 FROM owned WHERE user_id = ? AND product_id IN (${ids.map(() => '?').join(',')}) LIMIT 1`).bind(uid, ...ids).first();
    if (q) return 'already_owned';
  }
  return null;
}

/* ---------- 玩家接口 ---------- */
async function apiMe(db, env, user) {
  const uid = user.id, t = now(), day = today();
  const existing = await db.prepare(`SELECT id FROM users WHERE id = ?`).bind(uid).first();
  const gifts = { welcome: 0, daily: 0 };
  const stmts = [];
  if (!existing) {
    stmts.push(db.prepare(`INSERT INTO users (id, username, first_name, lang, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(uid, user.username || null, user.first_name || null, user.language_code || null, t, t));
    stmts.push(addItem(db, uid, 'undo', WELCOME_UNDOS));
    stmts.push(db.prepare(`INSERT OR IGNORE INTO daily (user_id, day, free_claimed) VALUES (?, ?, 1)`).bind(uid, day));
    gifts.welcome = WELCOME_UNDOS;
  } else {
    stmts.push(db.prepare(`UPDATE users SET last_seen = ?, username = ?, first_name = ?, lang = ? WHERE id = ?`)
      .bind(t, user.username || null, user.first_name || null, user.language_code || null, uid));
    const d = await db.prepare(`SELECT free_claimed FROM daily WHERE user_id = ? AND day = ?`).bind(uid, day).first();
    if (!d || !d.free_claimed) {
      stmts.push(db.prepare(`INSERT INTO daily (user_id, day, free_claimed) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET free_claimed = 1`).bind(uid, day));
      stmts.push(addItem(db, uid, 'undo', FREE_UNDOS_PER_DAY));
      gifts.daily = FREE_UNDOS_PER_DAY;
    }
  }
  stmts.push(db.prepare(`INSERT OR IGNORE INTO activity (day, user_id, games) VALUES (?, ?, 0)`).bind(day, uid));
  await db.batch(stmts);
  const [inv, owned, rewarded] = await Promise.all([
    getInv(db, uid), ownedList(db, uid),
    db.prepare(`SELECT ach_id FROM rewards WHERE user_id = ?`).bind(uid).all(),
  ]);
  return {
    ok: true, user: { id: uid, first_name: user.first_name }, inv, owned, gifts, day, serverTime: Date.now(),
    rewarded: (rewarded.results || []).map(r => r.ach_id),
    payMode: payMode(env, uid), tester: isTester(env, uid),
  };
}

async function apiBuy(db, env, user, body) {
  const uid = user.id, mode = payMode(env, uid);
  if (mode === 'off') return { ok: false, error: 'payments_not_enabled' };
  const p = (await getProducts(env)).find(x => x.id === body.productId);
  const bad = sellable(env, uid, p) || await preBuyCheck(db, uid, p);
  if (bad) return { ok: false, error: bad };
  const orderId = crypto.randomUUID(), qty = p.qty || 1;

  if (mode === 'test') {
    await db.batch([
      ...grantStmts(db, uid, p, qty, 'test'),
      db.prepare(`INSERT INTO orders (id, user_id, product_id, price, qty, source, status, created_at) VALUES (?, ?, ?, ?, ?, 'test', 'paid', ?)`).bind(orderId, uid, p.id, p.price, qty, now()),
    ]);
    return { ok: true, mode: 'test', orderId, inv: await getInv(db, uid), owned: await ownedList(db, uid) };
  }

  // 真实支付：先建 pending 订单，再向 Telegram 申请发票链接（XTR = Stars，provider_token 为空）
  await db.prepare(`INSERT INTO orders (id, user_id, product_id, price, qty, source, status, created_at) VALUES (?, ?, ?, ?, ?, 'stars', 'pending', ?)`)
    .bind(orderId, uid, p.id, p.price, qty, now()).run();
  const title = String(body.title || p.id).slice(0, 32), description = String(body.description || 'So 2048!').slice(0, 255);
  try {
    const link = await tgApi(env, 'createInvoiceLink', {
      title, description, payload: orderId, provider_token: '', currency: 'XTR', prices: [{ label: title, amount: p.price }],
    });
    return { ok: true, mode: 'stars', orderId, link };
  } catch (e) {
    await db.prepare(`UPDATE orders SET status = 'failed' WHERE id = ?`).bind(orderId).run();
    return { ok: false, error: 'invoice_failed' };
  }
}

async function apiOrder(db, user, body) {
  const o = await db.prepare(`SELECT id, product_id, status FROM orders WHERE id = ? AND user_id = ?`).bind(body.orderId, user.id).first();
  if (!o) return { ok: false, error: 'not_found' };
  return { ok: true, status: o.status, inv: await getInv(db, user.id), owned: await ownedList(db, user.id) };
}

async function apiUndo(db, user) {
  const r = await db.prepare(`UPDATE inventory SET qty = qty - 1 WHERE user_id = ? AND item = 'undo' AND qty > 0`).bind(user.id).run();
  return { ok: (r.meta && r.meta.changes) > 0, inv: await getInv(db, user.id) };
}

async function apiClaim(db, user, body) {
  const n = REWARDS[body.id];
  if (!n) return { ok: false, error: 'no_reward' };
  const r = await db.prepare(`INSERT OR IGNORE INTO rewards (user_id, ach_id, created_at) VALUES (?, ?, ?)`).bind(user.id, body.id, now()).run();
  let granted = 0;
  if ((r.meta && r.meta.changes) > 0) { await addItem(db, user.id, 'undo', n).run(); granted = n; }
  return { ok: true, granted, inv: await getInv(db, user.id) };
}

async function apiGame(db, user) {
  await db.prepare(`INSERT INTO activity (day, user_id, games) VALUES (?, ?, 1) ON CONFLICT(day, user_id) DO UPDATE SET games = games + 1`).bind(today(), user.id).run();
  return { ok: true };
}

/* ---------- Telegram 推送（webhook） ---------- */
const zh = lang => /^zh/i.test(lang || '');
const BOT_TEXT = {
  start: l => zh(l) ? '欢迎来到 So 2048！🎮\n不只是数字。点下面的按钮开始游戏吧。' : 'Welcome to So 2048! 🎮\nMore than numbers. Tap below to play.',
  play: l => zh(l) ? '▶️ 开始游戏' : '▶️ Play',
  support: (l, c) => zh(l)
    ? `💬 支付客服\n购买或退款遇到问题，请联系 ${c}，并附上：购买时间、商品名称，以及 Telegram 发给你的付款凭证。我们会尽快处理。`
    : `💬 Payment support\nFor purchase or refund issues, contact ${c} with the purchase time, item name and your Telegram payment receipt. We'll get back to you as soon as possible.`,
  terms: (l, url) => zh(l)
    ? `📄 用户协议\n游戏内所有付费内容均为数字商品，使用 Telegram Stars 购买，仅用于装饰或便利，不影响纯净排行榜。\n完整条款：${url}terms.html`
    : `📄 Terms of Service\nAll paid content is digital and purchased with Telegram Stars. It is cosmetic or convenience only and never affects the ranked leaderboard.\nFull terms: ${url}terms.html`,
};

async function handleUpdate(db, env, u) {
  // 1) 付款前确认：必须在 10 秒内回复
  if (u.pre_checkout_query) {
    const q = u.pre_checkout_query;
    const o = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(q.invoice_payload).first();
    let error = null;
    if (!o || o.source !== 'stars') error = 'Order not found';
    else if (o.status !== 'pending') error = 'Order is no longer valid';
    else if (now() - o.created_at > ORDER_TTL) error = 'Order expired, please try again';
    else if (String(o.user_id) !== String(q.from.id)) error = 'Order belongs to another user';
    else if (q.currency !== 'XTR' || Number(q.total_amount) !== Number(o.price)) error = 'Amount mismatch';
    else {
      const p = (await getProducts(env)).find(x => x.id === o.product_id);
      const bad = sellable(env, o.user_id, p) || await preBuyCheck(db, o.user_id, p);
      if (bad) error = bad === 'already_owned' ? 'You already own this item' : bad === 'limit_reached' ? 'Daily purchase limit reached' : 'This item is no longer available';
    }
    await tgApi(env, 'answerPreCheckoutQuery', error ? { pre_checkout_query_id: q.id, ok: false, error_message: error } : { pre_checkout_query_id: q.id, ok: true });
    return;
  }

  const m = u.message;
  if (!m) return;

  // 2) 付款成功：核对后发货；同一笔支付（流水号）只发一次
  if (m.successful_payment) {
    const sp = m.successful_payment;
    const o = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(sp.invoice_payload).first();
    if (!o || o.source !== 'stars' || String(o.user_id) !== String(m.from.id) || sp.currency !== 'XTR' || Number(sp.total_amount) !== Number(o.price)) {
      console.log('payment_mismatch', JSON.stringify({ payload: sp.invoice_payload, from: m.from.id, amount: sp.total_amount }));
      return;
    }
    const r = await db.prepare(`UPDATE orders SET status = 'paid', tg_charge_id = ? WHERE id = ? AND status = 'pending'`)
      .bind(sp.telegram_payment_charge_id, o.id).run();
    if (!r.meta || r.meta.changes !== 1) return;   // 已处理过（重复推送）
    const p = (await getProducts(env)).find(x => x.id === o.product_id) || { id: o.product_id, type: 'item' };
    await db.batch(grantStmts(db, o.user_id, p, o.qty, 'stars'));
    return;
  }

  // 3) 退款通知
  if (m.refunded_payment) {
    const rp = m.refunded_payment;
    const o = await db.prepare(`SELECT * FROM orders WHERE tg_charge_id = ?`).bind(rp.telegram_payment_charge_id).first();
    if (o) await refundLocal(db, env, o);
    return;
  }

  // 4) 指令
  const text = (m.text || '').trim(), lang = m.from && m.from.language_code, chat = m.chat.id;
  const webapp = env.WEBAPP_URL || 'https://tembinli.github.io/My2048/';
  if (/^\/start\b/.test(text)) {
    await tgApi(env, 'sendMessage', { chat_id: chat, text: BOT_TEXT.start(lang), reply_markup: { inline_keyboard: [[{ text: BOT_TEXT.play(lang), web_app: { url: webapp } }]] } });
  } else if (/^\/paysupport\b/.test(text)) {
    await tgApi(env, 'sendMessage', { chat_id: chat, text: BOT_TEXT.support(lang, env.SUPPORT_CONTACT || '@So2048Bot') });
  } else if (/^\/terms\b/.test(text)) {
    await tgApi(env, 'sendMessage', { chat_id: chat, text: BOT_TEXT.terms(lang, webapp) });
  }
}

async function refundLocal(db, env, o) {
  const r = await db.prepare(`UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'`).bind(o.id).run();
  if (!r.meta || r.meta.changes !== 1) return false;
  const p = (await getProducts(env)).find(x => x.id === o.product_id) || { id: o.product_id, type: 'item' };
  await db.batch(revokeStmts(db, o.user_id, p, o.qty));
  return true;
}

/* ---------- 管理接口（只认请求头 X-Admin-Key） ---------- */
async function apiStats(db) {
  const day = today(), weekAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const q = (sql, ...a) => db.prepare(sql).bind(...a).first();
  const [users, newToday, dau, wau, games, orders, byProduct] = await Promise.all([
    q(`SELECT COUNT(*) n FROM users`),
    q(`SELECT COUNT(*) n FROM users WHERE created_at >= ?`, Math.floor(new Date(day).getTime() / 1000)),
    q(`SELECT COUNT(*) n FROM activity WHERE day = ?`, day),
    q(`SELECT COUNT(DISTINCT user_id) n FROM activity WHERE day >= ?`, weekAgo),
    q(`SELECT COALESCE(SUM(games), 0) n FROM activity WHERE day = ?`, day),
    db.prepare(`SELECT source, status, COUNT(*) n, COALESCE(SUM(price), 0) stars FROM orders GROUP BY source, status`).all(),
    db.prepare(`SELECT product_id, COUNT(*) n FROM orders WHERE status = 'paid' GROUP BY product_id ORDER BY n DESC LIMIT 20`).all(),
  ]);
  return { ok: true, day, users: users.n, newToday: newToday.n, dau: dau.n, wau: wau.n, gamesToday: games.n, orders: orders.results, topProducts: byProduct.results };
}

async function admin(path, db, env, req, origin) {
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  if (path === '/api/admin/stats') return apiStats(db);
  if (path === '/api/admin/orders') {
    const r = await db.prepare(`SELECT o.*, u.username, u.first_name FROM orders o LEFT JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 50`).all();
    return { ok: true, orders: r.results };
  }
  if (path === '/api/admin/webhook-info') return { ok: true, info: await tgApi(env, 'getWebhookInfo') };
  if (path === '/api/admin/set-webhook') {   // 由服务器自己设置，Bot Token 不离开 Cloudflare
    if (!env.WEBHOOK_SECRET) return { ok: false, error: 'WEBHOOK_SECRET not set' };
    await tgApi(env, 'setWebhook', { url: origin + '/tg/webhook', secret_token: env.WEBHOOK_SECRET, allowed_updates: ['message', 'pre_checkout_query'], drop_pending_updates: true });
    await tgApi(env, 'setMyCommands', { commands: [{ command: 'start', description: 'Play So 2048!' }, { command: 'paysupport', description: 'Payment support' }, { command: 'terms', description: 'Terms of Service' }] });
    await tgApi(env, 'setMyCommands', { language_code: 'zh', commands: [{ command: 'start', description: '开始游戏' }, { command: 'paysupport', description: '支付客服' }, { command: 'terms', description: '用户协议' }] });
    return { ok: true, webhook: origin + '/tg/webhook' };
  }
  if (path === '/api/admin/refund') {
    const o = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(body.orderId).first();
    if (!o) return { ok: false, error: 'order_not_found' };
    if (o.source === 'stars') {
      if (o.status !== 'paid' || !o.tg_charge_id) return { ok: false, error: 'not_refundable' };
      await tgApi(env, 'refundStarPayment', { user_id: o.user_id, telegram_payment_charge_id: o.tg_charge_id });
    }
    return { ok: await refundLocal(db, env, o) };
  }
  if (path === '/api/admin/purge-test') {   // 清理测试资产：测试所有权、测试买到的道具、测试订单；成就保留
    const items = await db.prepare(`SELECT user_id, SUM(qty) n FROM orders o WHERE source = 'test' AND status = 'paid' AND product_id LIKE 'item.%' GROUP BY user_id`).all();
    const stmts = (items.results || []).map(r => addItem(db, r.user_id, 'undo', -r.n));
    stmts.push(db.prepare(`DELETE FROM owned WHERE source = 'test'`));
    stmts.push(db.prepare(`UPDATE orders SET status = 'purged' WHERE source = 'test'`));
    await db.batch(stmts);
    return { ok: true, usersAdjusted: (items.results || []).length };
  }
  return { ok: false, error: 'not_found' };
}

/* ---------- 路由 ---------- */
export default {
  async fetch(req, env) {
    const headers = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(req.url), path = url.pathname;
    try {
      if (path === '/api/health') return json({ ok: true, db: !!env.DB, token: !!env.BOT_TOKEN, webhookSecret: !!env.WEBHOOK_SECRET,
        testMode: env.SHOP_TEST_MODE === '1', paymentsEnabled: env.PAYMENTS_ENABLED === '1', testers: testers(env).length }, 200, headers);
      if (!env.DB) return json({ ok: false, error: 'db_not_bound' }, 500, headers);
      await ensureSchema(env.DB);

      // Telegram 推送：先验证 secret_token，再处理；无论结果都回 200，避免 Telegram 反复重推
      if (path === '/tg/webhook') {
        if (!env.WEBHOOK_SECRET || !safeEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
        const update = await req.json().catch(() => null);
        if (update) { try { await handleUpdate(env.DB, env, update); } catch (e) { console.log('update_error', e.message); } }
        return new Response('ok');
      }

      if (path.startsWith('/api/admin/')) {
        if (!env.ADMIN_KEY || !safeEqual(req.headers.get('X-Admin-Key'), env.ADMIN_KEY)) return json({ ok: false, error: 'forbidden' }, 403, headers);
        return json(await admin(path, env.DB, env, req, url.origin), 200, headers);
      }

      if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, headers);
      const user = await verifyInitData(req.headers.get('X-Init-Data'), env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'unauthorized' }, 401, headers);
      const body = await req.json().catch(() => ({}));
      let out;
      if (path === '/api/me') out = await apiMe(env.DB, env, user);
      else if (path === '/api/shop/buy') out = await apiBuy(env.DB, env, user, body);
      else if (path === '/api/order') out = await apiOrder(env.DB, user, body);
      else if (path === '/api/undo/use') out = await apiUndo(env.DB, user);
      else if (path === '/api/achievements/claim') out = await apiClaim(env.DB, user, body);
      else if (path === '/api/stats/game') out = await apiGame(env.DB, user);
      else return json({ ok: false, error: 'not_found' }, 404, headers);
      return json(out, 200, headers);
    } catch (e) {
      console.log('server_error', e.message);
      return json({ ok: false, error: 'server_error' }, 500, headers);
    }
  },
};
