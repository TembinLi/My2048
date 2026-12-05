/* So 2048! · Cloudflare Worker 服务端（v0.5.3 · Telegram Stars 支付 + 全球排行榜 + 社区增长统计 + 多道具）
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
 *   RUN_SECRET        Secret  （可选）排行榜局票签名密钥；不设置时由 BOT_TOKEN 派生
 *   D1_WRITE_LIMIT    Text    （可选）每日 D1 写入额度，默认 100000（免费版）；升级付费版后可调高
 *   D1_READ_LIMIT     Text    （可选）每日 D1 读取额度，默认 5000000
 *   LB_CONFIG_URL     Text    （可选）排行榜配置，默认与 PRODUCTS_URL 同目录的 leaderboard.json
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

const ITEM_KEYS = ['undo', 'swap', 'smash', 'resonance'];
const ITEM_CODE = { Z: 'undo', X: 'swap', M: 'smash', C: 'resonance' };
const itemKeyOf = p => {
  if (p && p.item && ITEM_KEYS.includes(p.item)) return p.item;
  const k = String((p && p.id) || '').split('.')[1];
  return ITEM_KEYS.includes(k) ? k : 'undo';
};

const REWARDS = {
  g_combo3: 1, g_combo4: 2, g_combo6: 3, g_speed128: 2, g_speed512: 3, g_score10k: 2, g_games10: 1, g_pure1024: 3,
  g_tile256: { swap: 1 }, g_score5k: { smash: 1 }, g_games5: { swap: 1, smash: 1 }, g_pure512: { resonance: 1 },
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
  // v0.5.0 支付履约幂等（同一笔 Telegram 支付只发一次货；与发货在同一个事务里）
  `CREATE TABLE IF NOT EXISTS fulfill (charge_id TEXT PRIMARY KEY, order_id TEXT, created_at INTEGER)`,
  // v0.5.0 排行榜
  `CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, user_id INTEGER, mode TEXT, world TEXT, ruleset INTEGER, day TEXT, seed INTEGER, state TEXT, log TEXT, seq INTEGER,
     items TEXT, device TEXT, status TEXT, score INTEGER, max_tile INTEGER, moves INTEGER, flags INTEGER DEFAULT 0, look TEXT, created_at INTEGER, updated_at INTEGER, t_last INTEGER, nonce TEXT)`,
  `CREATE INDEX IF NOT EXISTS idx_runs_user ON runs (user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS scores (board TEXT, period TEXT, user_id INTEGER, score INTEGER, max_tile INTEGER, moves INTEGER, at INTEGER, run_id TEXT, look TEXT, items TEXT,
     flags INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, PRIMARY KEY (board, period, user_id))`,
  `CREATE INDEX IF NOT EXISTS idx_scores_rank ON scores (board, period, score DESC, max_tile DESC, moves ASC, at ASC)`,
  `CREATE TABLE IF NOT EXISTS honors (user_id INTEGER, board TEXT, period TEXT, tier TEXT, rank INTEGER, players INTEGER, created_at INTEGER, PRIMARY KEY (user_id, board, period))`,
  `CREATE TABLE IF NOT EXISTS settled (board TEXT, period TEXT, players INTEGER, created_at INTEGER, PRIMARY KEY (board, period))`,
  `CREATE TABLE IF NOT EXISTS quota (day TEXT PRIMARY KEY, r INTEGER DEFAULT 0, w INTEGER DEFAULT 0)`,
];
// 给旧表加列（已存在会报错，逐条忽略）
const MIGRATIONS = [
  `ALTER TABLE users ADD COLUMN lb_public INTEGER DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN lb_flag TEXT`,
  `ALTER TABLE users ADD COLUMN src TEXT`,                   // v0.5.1 首次获客来源（只在注册时记录，之后不覆盖）
  `ALTER TABLE quota ADD COLUMN stats_off INTEGER DEFAULT 0`, // v0.5.1 当天因额度保护停过活跃统计 → 留存数据不完整
];
let schemaReady = false;
async function ensureSchema(db) {
  if (schemaReady) return;
  await db.batch(SCHEMA.map(s => db.prepare(s)));
  for (const m of MIGRATIONS) { try { await db.prepare(m).run(); } catch (e) {} }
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
  try {
    const u = JSON.parse(params.get('user') || 'null');
    if (!u || !u.id) return null;
    // 推广来源：t.me/So2048Bot/play?startapp=xxx。在签名范围内，玩家无法篡改，但任何人都能自己构造这种链接 → 只用于营销归因，不作为奖励凭证
    const sp = params.get('start_param');
    u._start = sp && /^[A-Za-z0-9_-]{1,64}$/.test(sp) ? sp : null;
    return u;
  } catch (e) { return null; }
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
  const inv = { undo: 0, swap: 0, smash: 0, resonance: 0 };
  for (const row of r.results || []) inv[row.item] = row.qty;
  return inv;
}
const addItem = (db, uid, item, n) => db.prepare(
  `INSERT INTO inventory (user_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item) DO UPDATE SET qty = MAX(0, qty + excluded.qty)`
).bind(uid, item, n);
const ownedList = async (db, uid) => ((await db.prepare(`SELECT product_id FROM owned WHERE user_id = ?`).bind(uid).all()).results || []).map(r => r.product_id);

// 发货语句（测试购买与真实支付共用）
function grantStmts(db, uid, p, qty, source) {
  if (p.type === 'item') {
    const ik = itemKeyOf(p);
    const out = [addItem(db, uid, ik, qty)];
    if (ik === 'undo') out.unshift(db.prepare(`INSERT INTO daily (user_id, day, undo_bought) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET undo_bought = undo_bought + excluded.undo_bought`).bind(uid, today(), qty));
    return out;
  }
  // 套装：同时获得套装 ID 及其包含的商品
  const ids = [p.id, ...(p.items || [])];
  return ids.map(id => db.prepare(`INSERT OR IGNORE INTO owned (user_id, product_id, source, created_at) VALUES (?, ?, ?, ?)`).bind(uid, id, source, now()));
}
function revokeStmts(db, uid, p, qty) {
  if (p && p.type === 'item') return [addItem(db, uid, itemKeyOf(p), -qty)];
  const ids = [p ? p.id : null, ...((p && p.items) || [])].filter(Boolean);
  return ids.map(id => db.prepare(`DELETE FROM owned WHERE user_id = ? AND product_id = ?`).bind(uid, id));
}
async function preBuyCheck(db, uid, p) {
  if (p.type === 'item') {
    if (itemKeyOf(p) === 'undo') {
      const d = await db.prepare(`SELECT undo_bought FROM daily WHERE user_id = ? AND day = ?`).bind(uid, today()).first();
      if ((d ? d.undo_bought : 0) + (p.qty || 1) > UNDO_BUY_LIMIT_PER_DAY) return 'limit_reached';
    }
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
    stmts.push(db.prepare(`INSERT INTO users (id, username, first_name, lang, created_at, last_seen, src) VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .bind(uid, user.username || null, user.first_name || null, user.language_code || null, t, t, user._start || 'direct'));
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
  if (await quotaOK(env, 'stats')) stmts.push(db.prepare(`INSERT OR IGNORE INTO activity (day, user_id, games) VALUES (?, ?, 0)`).bind(day, uid));   // 非必要统计：额度紧张时最先停
  else await markStatsOff(db);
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

// 额度保护停掉活跃统计时，在 quota 表里记一笔（每个节点每天只记一次），后台据此标注“数据不完整”
let statsOffDay = '';
async function markStatsOff(db) {
  const day = today();
  if (statsOffDay === day) return;
  statsOffDay = day;
  await db.prepare(`INSERT INTO quota (day, r, w, stats_off) VALUES (?, 0, 0, 1) ON CONFLICT(day) DO UPDATE SET stats_off = 1`).bind(day).run().catch(() => {});
}

// 玩家在 Telegram 付款窗口点了取消：只把“仍在等待付款”的订单标记为 cancelled。
// 不影响履约：若付款其实已经成功（通知延迟 / 取消与付款同时发生），successful_payment 到达时 fulfill() 不看状态，照样发货并改为 paid。
async function apiOrderCancel(db, user, body) {
  await db.prepare(`UPDATE orders SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'pending' AND source = 'stars'`).bind(body.orderId, user.id).run();
  return { ok: true };
}
// 超过 1 小时仍未付款的订单 → expired（付款前确认本来就会拒绝它们；这里只是让后台显示清楚）
const expireOrders = db => db.prepare(`UPDATE orders SET status = 'expired' WHERE status = 'pending' AND source = 'stars' AND created_at < ?`).bind(now() - ORDER_TTL).run();

async function apiOrder(db, user, body) {
  const o = await db.prepare(`SELECT id, product_id, status FROM orders WHERE id = ? AND user_id = ?`).bind(body.orderId, user.id).first();
  if (!o) return { ok: false, error: 'not_found' };
  return { ok: true, status: o.status, inv: await getInv(db, user.id), owned: await ownedList(db, user.id) };
}

async function apiItemUse(db, env, user, item) {
  if (!ITEM_KEYS.includes(item)) return { ok: false, error: 'bad_item' };
  if (!await quotaOK(env, 'assets')) return { ok: false, error: 'busy' };
  const r = await db.prepare(`UPDATE inventory SET qty = qty - 1 WHERE user_id = ? AND item = ? AND qty > 0`).bind(user.id, item).run();
  return { ok: (r.meta && r.meta.changes) > 0, inv: await getInv(db, user.id) };
}

async function apiClaim(db, env, user, body) {
  if (!await quotaOK(env, 'assets')) return { ok: false, error: 'busy' };
  const raw = REWARDS[body.id];
  if (!raw) return { ok: false, error: 'no_reward' };
  const reward = typeof raw === 'number' ? { undo: raw } : raw;
  const r = await db.prepare(`INSERT OR IGNORE INTO rewards (user_id, ach_id, created_at) VALUES (?, ?, ?)`).bind(user.id, body.id, now()).run();
  let granted = typeof raw === 'number' ? 0 : null;
  if ((r.meta && r.meta.changes) > 0) {
    const stmts = Object.entries(reward).filter(([k, v]) => ITEM_KEYS.includes(k) && v > 0).map(([k, v]) => addItem(db, user.id, k, v));
    if (stmts.length) await db.batch(stmts);
    granted = raw;
  }
  return { ok: true, granted, inv: await getInv(db, user.id) };
}

async function apiGame(db, env, user) {
  if (!await quotaOK(env, 'stats')) { await markStatsOff(db); return { ok: true, skipped: true }; }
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
    try { await preCheckout(db, env, q); }
    catch (e) {   // 数据库不可用等任何异常：拒绝本次付款（不扣钱），而不是让 Telegram 超时
      console.log('pre_checkout_error', e.message);
      await tgApi(env, 'answerPreCheckoutQuery', { pre_checkout_query_id: q.id, ok: false, error_message: 'Temporarily unavailable, please try again later' });
    }
    return;
  }
  return handleMessage(db, env, u);
}
async function preCheckout(db, env, q) {
  {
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
  }
}

async function handleMessage(db, env, u) {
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
    try { await fulfill(db, env, o, sp.telegram_payment_charge_id); }
    catch (e) { e.retry = true; throw e; }   // 发货失败：让 Telegram 稍后重推（幂等，不会重复发货）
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

// 履约：标记已付 + 记录流水号 + 发货，在同一个事务里完成；同一流水号第二次会因主键冲突整体回滚 → 不会重复发货
async function fulfill(db, env, o, chargeId) {
  const p = (await getProducts(env, true).catch(() => getProducts(env))).find(x => x.id === o.product_id) || { id: o.product_id, type: 'item' };
  try {
    await db.batch([
      db.prepare(`INSERT INTO fulfill (charge_id, order_id, created_at) VALUES (?, ?, ?)`).bind(chargeId, o.id, now()),
      db.prepare(`UPDATE orders SET status = 'paid', tg_charge_id = ? WHERE id = ?`).bind(chargeId, o.id),
      ...grantStmts(db, o.user_id, p, o.qty, 'stars'),
    ]);
    return 'granted';
  } catch (e) {
    if (/UNIQUE|constraint/i.test(e.message)) return 'already';
    throw e;
  }
}

async function refundLocal(db, env, o) {
  const r = await db.prepare(`UPDATE orders SET status = 'refunded' WHERE id = ? AND status = 'paid'`).bind(o.id).run();
  if (!r.meta || r.meta.changes !== 1) return false;
  const p = (await getProducts(env)).find(x => x.id === o.product_id) || { id: o.product_id, type: 'item' };
  await db.batch(revokeStmts(db, o.user_id, p, o.qty));
  return true;
}

/* =====================================================================
 * 排行榜（v0.5.0）
 *   开局：/api/run/start 发一张“签名局票”（种子、模式、局 ID）。此时不写数据库，省额度。
 *   对局：/api/run/sync 分段上传操作（每 500 步 / 60 秒有新操作 / 用道具 / 切后台 / 结束）。
 *         服务器从上一个检查点接着重放，分数由服务器自己算；同一段重复发送不会重复计算。
 *   成绩：检查点超过本人在该周期的最好成绩时才写榜（不超过就不写，省额度）。
 *   模式：daily  每日挑战（全球同种子，每人每天只有第一局计分，之后是练习）
 *         ranked 挑战局（独立种子，禁止道具）→ 挑战榜 周/历史
 *         casual 休闲局（独立种子，可用撤销）→ 休闲榜 日/周/历史
 *   周期按服务器记录的开局日期（UTC）归属；每日/每周截止后有 2 小时宽限期。
 * ===================================================================== */
const ENGINE = (() => {
  const window = {};
/* @engine-begin（由 tools/sync_engine.py 从 core/engine.js 复制，请勿手改） */
/* So 2048! · 游戏引擎（v0.4 确定性版本）
 * 只管规则：滑动、合并、生成、撤销、存档数据。不碰界面。
 *
 * 确定性：每局有一个随机种子 seed，所有随机（新方块位置和数值）都来自它。
 *   同一个 seed + 同一串操作 → 永远得到同一个结果，所以服务器可以重放验证。
 * 撤销：连随机数状态一起回退，不能靠“撤销-重走”刷新方块。
 * 操作日志 log：U R D L = 上右下左，Z = 撤销。以后其他道具用新字母。
 * 排行榜资格：本局用过任何辅助（撤销/道具）→ assisted = true → 只能进休闲榜。
 *
 * 主题通过 So2048.registerTheme({...}) 注册，可覆盖：
 *   spawn(game)  -> 新方块的 key（要随机请用 game.rand()，不要用 Math.random）
 *   merge(a, b)  -> null 或 { k: 新key, score: 得分, events: [...] }
 *   level(k)     -> 等级（皮肤按等级配色）
 *   tile(k)      -> 显示方式 { text } 或 { svg, img, badge }
 *   isWin(k)     -> 是否达成胜利
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const N = 4;
  const ENGINE_VERSION = 2;      // 规则一旦改变（影响重放结果）就要 +1
  const VEC = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上 右 下 左
  const DIRS = 'URDL';
  S.N = N;
  S.ENGINE_VERSION = ENGINE_VERSION;
  S.themes = S.themes || {};

  const NUMERIC = {
    spawn: g => (g.rand() < 0.9 ? 2 : 4),
    merge: (a, b) => (a === b ? { k: a * 2, score: a * 2 } : null),
    level: k => Math.log2(k),
    tile: k => ({ text: String(k) }),
    winKey: 2048,
  };

  S.registerTheme = def => {
    const th = Object.assign({}, NUMERIC, def);
    if (!th.isWin) th.isWin = k => th.level(k) >= th.level(th.winKey);
    S.themes[th.id] = th;
    return th;
  };

  const isEmpty = k => k === null || k === undefined || k === 0 || k === '';
  const newSeed = () => {
    try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { return (Math.random() * 4294967296) >>> 0; }
  };
  const newId = () => 'L' + Date.now().toString(36) + newSeed().toString(36); // 本地局 ID；正式排行榜由服务器分配

  class Game {
    constructor(theme, opts) {
      this.theme = theme;
      this.maxUndos = (opts && opts.maxUndos) != null ? opts.maxUndos : 3;
      this.maxSwaps = (opts && opts.maxSwaps) != null ? opts.maxSwaps : 2;
      this.maxSmashes = (opts && opts.maxSmashes) != null ? opts.maxSmashes : 2;
      this.maxResonances = (opts && opts.maxResonances) != null ? opts.maxResonances : 1;
      this.maxHints = (opts && opts.maxHints) != null ? opts.maxHints : 2;
      this.nextId = 1;
      this.best = 0;
      this.reset();
    }
    reset(seed) {
      this.grid = Array.from({ length: N }, () => Array(N).fill(null));
      this.score = 0;
      this.won = false;
      this.keep = false;
      this.over = false;
      this.undos = this.maxUndos;
      this.swaps = this.maxSwaps;
      this.smashes = this.maxSmashes;
      this.resonances = this.maxResonances;
      this.hints = this.maxHints;
      this.prev = null;
      this.seed = seed != null ? seed >>> 0 : newSeed();
      this.rng = this.seed;
      this.log = '';
      this.assisted = false;
      this.gameId = newId();
      this.meta = { t0: Date.now() }; // 界面层的附加数据（如开局时间），不影响重放
    }
    // 开新局：生成两个初始方块，返回它们（给界面做动画）
    start(seed) {
      this.reset(seed);
      return [this.spawn(), this.spawn()].filter(Boolean);
    }

    // mulberry32：状态只有一个 32 位整数，方便保存和回退
    rand() {
      let t = (this.rng = (this.rng + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    each(fn) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) fn(r, c, this.grid[r][c]); }
    make(k) { return { id: this.nextId++, k }; }
    keys() { return this.grid.map(row => row.map(x => (x ? x.k : null))); }
    load(g) { this.grid = g.map(row => row.map(k => (isEmpty(k) ? null : this.make(k)))); }
    snapshot() { return { g: this.keys(), score: this.score, won: this.won, keep: this.keep, rng: this.rng }; }
    get ranked() { return !this.assisted; }

    spawn() {
      const empty = [];
      this.each((r, c, x) => { if (!x) empty.push([r, c]); });
      if (!empty.length) return null;
      const [r, c] = empty[Math.floor(this.rand() * empty.length)];
      const tile = this.make(this.theme.spawn(this));
      this.grid[r][c] = tile;
      return { tile, r, c };
    }

    tryMerge(a, b) {
      const res = this.theme.merge(a, b);
      return res && !isEmpty(res.k) ? res : null;
    }

    move(dir) {
      const [dr, dc] = VEC[dir];
      const rows = [0, 1, 2, 3], cols = [0, 1, 2, 3];
      if (dr === 1) rows.reverse();
      if (dc === 1) cols.reverse();
      const g = this.grid, before = this.snapshot(), merged = new Set();
      const ops = [], events = [];
      let gained = 0, moved = false;

      for (const r of rows) for (const c of cols) {
        const tile = g[r][c];
        if (!tile) continue;
        let nr = r, nc = c;
        for (;;) {
          const pr = nr + dr, pc = nc + dc;
          if (pr < 0 || pr >= N || pc < 0 || pc >= N || g[pr][pc]) break;
          nr = pr; nc = pc;
        }
        const tr = nr + dr, tc = nc + dc;
        const next = tr >= 0 && tr < N && tc >= 0 && tc < N ? g[tr][tc] : null;
        const res = next && !merged.has(next.id) ? this.tryMerge(tile.k, next.k) : null;
        if (res) {
          const m = this.make(res.k);
          g[tr][tc] = m; g[r][c] = null; merged.add(m.id);
          const score = res.score || 0;
          ops.push({ type: 'merge', a: tile.id, b: next.id, r: tr, c: tc, m });
          events.push({ k: res.k, level: this.theme.level(res.k), r: tr, c: tc, score, tags: res.events || [] });
          gained += score; moved = true;
        } else if (nr !== r || nc !== c) {
          g[nr][nc] = tile; g[r][c] = null;
          ops.push({ type: 'move', id: tile.id, r: nr, c: nc });
          moved = true;
        }
      }
      if (!moved) return null;
      this.prev = before;
      this.score += gained;
      if (this.score > this.best) this.best = this.score;
      this.log += DIRS[dir];
      return { ops, events, gained, spawned: this.spawn() };
    }

    canMove() {
      const g = this.grid;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const x = g[r][c];
        if (!x) return true;
        const right = c < N - 1 && g[r][c + 1], down = r < N - 1 && g[r + 1][c];
        if (right && (this.tryMerge(x.k, right.k) || this.tryMerge(right.k, x.k))) return true;
        if (down && (this.tryMerge(x.k, down.k) || this.tryMerge(down.k, x.k))) return true;
      }
      return false;
    }

    hasWin() { return this.grid.some(row => row.some(x => x && this.theme.isWin(x.k))); }

    // 撤销：棋盘、分数、随机数状态一起回退
    undo() {
      if (!this.prev || this.undos <= 0) return false;
      const s = this.prev;
      this.load(s.g);
      this.score = s.score; this.won = s.won; this.keep = s.keep; this.over = false;
      if (s.rng != null) this.rng = s.rng;
      this.prev = null; this.undos--;
      this.assisted = true;
      this.log += 'Z';
      return true;
    }

    // 交换（Xab）：互换两个非空方块位置，不生成新方块
    swap(a, b) {
      if (this.swaps <= 0 || a === b || a < 0 || a >= N * N || b < 0 || b >= N * N) return null;
      const ar = a >> 2, ac = a & 3, br = b >> 2, bc = b & 3;
      const ta = this.grid[ar][ac], tb = this.grid[br][bc];
      if (!ta || !tb) return null;
      this.grid[ar][ac] = tb; this.grid[br][bc] = ta;
      this.prev = null; this.over = false; this.swaps--;
      this.assisted = true;
      this.log += 'X' + a.toString(16) + b.toString(16);
      return { a, b, ar, ac, br, bc };
    }

    // 粉碎（Ma）：消除指定方块，不加分、不生成新方块（场上至少保留 1 个方块）
    smash(a) {
      if (this.smashes <= 0 || a < 0 || a >= N * N) return null;
      const ar = a >> 2, ac = a & 3, ta = this.grid[ar][ac];
      if (!ta) return null;
      let cnt = 0; this.each((r, c, x) => { if (x) cnt++; });
      if (cnt < 2) return null;
      this.grid[ar][ac] = null;
      this.prev = null; this.over = false; this.smashes--;
      this.assisted = true;
      this.log += 'M' + a.toString(16);
      return { a, ar, ac, k: ta.k };
    }

    // 共鸣（Cab）：无视距离直接合成两个可合并的方块，结果落在 b 位置
    resonance(a, b) {
      if (this.resonances <= 0 || a === b || a < 0 || a >= N * N || b < 0 || b >= N * N) return null;
      const ar = a >> 2, ac = a & 3, br = b >> 2, bc = b & 3;
      const ta = this.grid[ar][ac], tb = this.grid[br][bc];
      if (!ta || !tb) return null;
      const res = this.tryMerge(ta.k, tb.k);
      if (!res) return null;
      const m = this.make(res.k);
      this.grid[br][bc] = m; this.grid[ar][ac] = null;
      const score = res.score || 0;
      this.score += score;
      if (this.score > this.best) this.best = this.score;
      this.prev = null; this.over = false; this.resonances--;
      this.assisted = true;
      this.log += 'C' + a.toString(16) + b.toString(16);
      return { a, b, ar, ac, br, bc, m, k: res.k, level: this.theme.level(res.k), score, tags: res.events || [] };
    }

    serialize() {
      return { v: 3, engine: ENGINE_VERSION, theme: this.theme.id, gameId: this.gameId, seed: this.seed, rng: this.rng,
               log: this.log, assisted: this.assisted, meta: this.meta, g: this.keys(), score: this.score, best: this.best, won: this.won,
               keep: this.keep, over: this.over, undos: this.undos, swaps: this.swaps, smashes: this.smashes, resonances: this.resonances, hints: this.hints,
               prev: this.prev, at: Date.now() };
    }

    // 读档，兼容 v1/v2 旧存档（没有种子的旧局一律视为不可上榜）
    restore(data) {
      try {
        const d = typeof data === 'string' ? JSON.parse(data) : data;
        if (!d || !Array.isArray(d.g) || d.g.length !== N) return 0;
        this.load(d.g);
        this.score = d.score | 0;
        this.best = Math.max(this.best, d.best | 0, this.score);
        this.won = !!d.won; this.keep = !!d.keep; this.over = !!d.over;
        this.undos = Number.isFinite(d.undos) ? Math.min(d.undos, this.maxUndos) : this.maxUndos;
        this.swaps = Number.isFinite(d.swaps) ? Math.min(d.swaps, this.maxSwaps) : this.maxSwaps;
        this.smashes = Number.isFinite(d.smashes) ? Math.min(d.smashes, this.maxSmashes) : this.maxSmashes;
        this.resonances = Number.isFinite(d.resonances) ? Math.min(d.resonances, this.maxResonances) : this.maxResonances;
        this.hints = Number.isFinite(d.hints) ? Math.min(d.hints, this.maxHints) : this.maxHints;
        this.prev = d.prev || null;
        if (Number.isFinite(d.seed)) {
          this.seed = d.seed >>> 0; this.rng = (d.rng != null ? d.rng : d.seed) >>> 0;
          this.log = d.log || ''; this.assisted = !!d.assisted; this.gameId = d.gameId || newId();
        } else {
          this.seed = newSeed(); this.rng = this.seed; this.log = ''; this.assisted = true; this.gameId = newId();
        }
        this.meta = d.meta || { t0: Date.now() };
        if (this.prev && this.prev.rng == null) this.prev = null; // 旧版撤销点没有随机状态，丢弃
        return d.at || 1;
      } catch (e) { return 0; }
    }
  }

  const HEX = '0123456789abcdef';
  /* 逐条执行一段操作日志：支持 U/R/D/L、Z（撤销）、Xab（交换）、Ma（粉碎）、Cab（共鸣）。
   * onItem(code) 返回 false 时终止并返回 'no_items'；非法操作返回 'bad_move'；全部成功返回 null。 */
  S.applyMoves = function (g, moves, onItem) {
    const s = moves || '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === 'Z') {
        if (onItem && !onItem('Z')) return 'no_items';
        if (!g.undo()) return 'bad_move';
      } else if (ch === 'M') {
        if (i + 1 >= s.length) return 'bad_move';
        const a = HEX.indexOf(s[++i]);
        if (a < 0) return 'bad_move';
        if (onItem && !onItem('M')) return 'no_items';
        if (!g.smash(a)) return 'bad_move';
      } else if (ch === 'X' || ch === 'C') {
        if (i + 2 >= s.length) return 'bad_move';
        const a = HEX.indexOf(s[++i]), b = HEX.indexOf(s[++i]);
        if (a < 0 || b < 0) return 'bad_move';
        if (onItem && !onItem(ch)) return 'no_items';
        if (!(ch === 'X' ? g.swap(a, b) : g.resonance(a, b))) return 'bad_move';
      } else {
        const dir = DIRS.indexOf(ch);
        if (dir < 0 || !g.move(dir)) return 'bad_move';
      }
    }
    return null;
  };

  /* 灵感提示（纯启发式，不保证最优解，不修改当前棋盘） */
  S.bestMove = function (g) {
    const W = [[16, 8, 4, 2], [1, 2, 3, 4], [0.5, 0.4, 0.3, 0.2], [0.05, 0.1, 0.15, 0.2]];
    const evalGrid = (keys, theme) => {
      let empty = 0, mono = 0, smooth = 0, maxLv = 0, maxCorner = 0;
      const lv = keys.map(row => row.map(k => (isEmpty(k) ? 0 : theme.level(k))));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const v = lv[r][c];
        if (!v) { empty++; continue; }
        if (v > maxLv) maxLv = v;
        mono += v * W[r][c];
        if (c < N - 1 && lv[r][c + 1]) smooth -= Math.abs(v - lv[r][c + 1]);
        if (r < N - 1 && lv[r + 1][c]) smooth -= Math.abs(v - lv[r + 1][c]);
      }
      if (lv[0][0] === maxLv || lv[0][N - 1] === maxLv || lv[N - 1][0] === maxLv || lv[N - 1][N - 1] === maxLv) maxCorner = maxLv * 4;
      return empty * 6 + mono * 0.55 + smooth * 0.9 + maxCorner;
    };
    const cloneKeys = g.keys();
    let bestDir = -1, bestVal = -Infinity;
    for (let d = 0; d < 4; d++) {
      const sim = new Game(g.theme);
      sim.load(cloneKeys);
      const r1 = sim.move(d);
      if (!r1) continue;
      let val = evalGrid(sim.keys(), g.theme) + r1.gained * 0.08;
      // 往前多看一步，避开走完立刻死局的方向
      let nextBest = -Infinity;
      const k1 = sim.keys();
      for (let d2 = 0; d2 < 4; d2++) {
        const sim2 = new Game(g.theme);
        sim2.load(k1);
        const r2 = sim2.move(d2);
        if (r2) nextBest = Math.max(nextBest, evalGrid(sim2.keys(), g.theme) + r2.gained * 0.04);
      }
      val += nextBest === -Infinity ? -500 : nextBest * 0.45;
      if (val > bestVal) { bestVal = val; bestDir = d; }
    }
    return bestDir >= 0 ? { dir: bestDir } : null;
  };

  /* 重放：用种子 + 操作日志从头算一遍。
   * 服务器验证排行榜时调用；返回 null 表示日志不合法（比如走了一步不能动的棋）。 */
  S.replay = function (theme, rec, opts) {
    const g = new Game(theme, opts);
    g.start(rec.seed);
    if (S.applyMoves(g, rec.log || '')) return null;
    return { score: g.score, ranked: g.ranked, maxLevel: Math.max(0, ...g.keys().flat().filter(k => !isEmpty(k)).map(k => theme.level(k))), game: g };
  };

  S.Game = Game;
})(window.So2048);
/* @engine-end */
  window.So2048.registerTheme({ id: 'classic' });   // 经典世界：引擎默认数字规则（与 themes/classic.js 一致）
  return window.So2048;
})();

const LB_DEFAULT = {
  world: 'classic', segmentMoves: 500, idleSyncSec: 60, maxUndosPerGame: 3, graceHours: 2,
  maxMovesPerSync: 3000, maxRunMoves: 300000, firstSyncHours: 6, maxRate: 10, rateMinMoves: 100,
  boardSize: 100, cacheSec: 30,
  honors: { top1: { rank: 1, minPlayers: 20 }, top10: { rank: 10, minPlayers: 100 }, top100: { rank: 100, minPlayers: 1000 } },
  quota: { writeLimit: 100000, readLimit: 5000000, stats: 0.5, newRuns: 0.7, runs: 0.85, assets: 0.95 },
};
let lbCfg = null, lbCfgAt = 0;
async function getLbCfg(env) {
  if (lbCfg && Date.now() - lbCfgAt < 300000) return lbCfg;
  const url = env.LB_CONFIG_URL || (env.PRODUCTS_URL || '').replace(/products\.json$/, 'leaderboard.json');
  let c = {};
  try { if (url) { const r = await fetch(url, { cf: { cacheTtl: 300 } }); if (r.ok) c = await r.json(); } } catch (e) {}
  lbCfg = Object.assign({}, LB_DEFAULT, c, { honors: Object.assign({}, LB_DEFAULT.honors, c.honors), quota: Object.assign({}, LB_DEFAULT.quota, c.quota) });
  // 付费版可在 Worker 变量里调高额度
  if (env.D1_WRITE_LIMIT) lbCfg.quota.writeLimit = Number(env.D1_WRITE_LIMIT);
  if (env.D1_READ_LIMIT) lbCfg.quota.readLimit = Number(env.D1_READ_LIMIT);
  lbCfgAt = Date.now();
  return lbCfg;
}

/* ---------- D1 额度计量与分级保护 ----------
 * 每个请求把 D1 返回的 rows_read / rows_written 累加起来，结束时记到 quota 表（按 UTC 日）。
 * 优先级：支付/退款/履约（永不拦截）> 玩家资产 > 进行中的排名局 > 新排名局 > 非必要统计 */
function metered(db, acc) {
  const add = m => { if (m) { acc.r += m.rows_read || 0; acc.w += m.rows_written || 0; } };
  const wrap = st => ({
    _raw: st,
    bind: (...a) => wrap(st.bind(...a)),
    async run() { const r = await st.run(); add(r.meta); return r; },
    async all() { const r = await st.all(); add(r.meta); return r; },
    async first(col) { const r = await st.all(); add(r.meta); const row = (r.results || [])[0]; return row == null ? null : col ? row[col] : row; },
  });
  return {
    prepare: sql => wrap(db.prepare(sql)),
    async batch(list) { const rs = await db.batch(list.map(s => s._raw || s)); rs.forEach(r => add(r && r.meta)); return rs; },
  };
}
let usage = { day: '', r: 0, w: 0, at: 0 };
async function getUsage(rawDb) {
  const day = today();
  if (usage.day === day && Date.now() - usage.at < 15000) return usage;
  const row = await rawDb.prepare(`SELECT r, w FROM quota WHERE day = ?`).bind(day).first().catch(() => null);
  usage = { day, r: row ? row.r : 0, w: row ? row.w : 0, at: Date.now() };
  return usage;
}
async function flushUsage(rawDb, acc) {
  if (!acc.w && acc.r < 100) return;
  const day = today();
  if (usage.day === day) { usage.r += acc.r; usage.w += acc.w + 1; }
  await rawDb.prepare(`INSERT INTO quota (day, r, w) VALUES (?, ?, ?) ON CONFLICT(day) DO UPDATE SET r = r + excluded.r, w = w + excluded.w`)
    .bind(day, acc.r, acc.w + 1).run().catch(() => {});
}
// level: 'stats' | 'newRuns' | 'runs' | 'assets'；返回 true = 额度允许
async function quotaOK(env, level) {
  const q = (await getLbCfg(env)).quota, u = await getUsage(env.DB);
  return u.w / q.writeLimit < q[level] && u.r / q.readLimit < q[level];
}

/* ---------- 签名局票 ---------- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uText = s => b64u(enc.encode(s));
const unb64u = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
async function hmacRaw(env, msg) {
  const secret = env.RUN_SECRET || ('run:' + (env.BOT_TOKEN || ''));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', key, enc.encode(msg));
}
async function signRun(env, p) { const body = b64uText(JSON.stringify(p)); return 'v1.' + body + '.' + b64u(await hmacRaw(env, body)); }
async function readRun(env, token) {
  const m = /^v1\.([\w-]+)\.([\w-]+)$/.exec(token || '');
  if (!m || !safeEqual(m[2], b64u(await hmacRaw(env, m[1])))) return null;
  try { return JSON.parse(unb64u(m[1])); } catch (e) { return null; }
}
async function dailySeed(env, day) { return new DataView(await hmacRaw(env, 'daily:' + day)).getUint32(0); }
async function anonName(env, uid) { return 'Player #' + String(new DataView(await hmacRaw(env, 'anon:' + uid)).getUint32(0) % 10000).padStart(4, '0'); }

/* ---------- 周期 ---------- */
const DAY = 864e5;
const dayMs = d => Date.parse(d + 'T00:00:00Z');
const mondayOf = d => { const t = dayMs(d), wd = (new Date(t).getUTCDay() + 6) % 7; return new Date(t - wd * DAY).toISOString().slice(0, 10); };
const periodKey = (kind, d) => kind === 'daily' ? 'd:' + d : kind === 'weekly' ? 'w:' + mondayOf(d) : 'all';
function deadline(key, cfg) {   // 毫秒；历史榜没有截止
  const g = cfg.graceHours * 36e5;
  if (key.startsWith('d:')) return dayMs(key.slice(2)) + DAY + g;
  if (key.startsWith('w:')) return dayMs(key.slice(2)) + 7 * DAY + g;
  return Infinity;
}
const BOARD = (world, type) => world + ':' + type;
function boardsFor(run, cfg) {   // 这一局能进哪些榜
  const d = run.day, list = [];
  if (run.mode === 'daily') list.push([BOARD(run.world, 'challenge'), 'daily'], [BOARD(run.world, 'challenge'), 'weekly'], [BOARD(run.world, 'challenge'), 'all']);
  else if (run.mode === 'ranked') list.push([BOARD(run.world, 'challenge'), 'weekly'], [BOARD(run.world, 'challenge'), 'all']);
  else list.push([BOARD(run.world, 'casual'), 'daily'], [BOARD(run.world, 'casual'), 'weekly'], [BOARD(run.world, 'casual'), 'all']);
  return list.map(([b, k]) => [b, periodKey(k, d)]).filter(([, key]) => Date.now() <= deadline(key, cfg));
}
const better = (a, b) => !b || a.score > b.score || (a.score === b.score && (a.max_tile > b.max_tile || (a.max_tile === b.max_tile && a.moves < b.moves)));
const ORDER = `score DESC, max_tile DESC, moves ASC, at ASC`;

/* ---------- 对局状态 ---------- */
function gameFrom(run, cfg) {
  const g = new ENGINE.Game(ENGINE.themes.classic, {
    maxUndos: cfg.maxUndosPerGame,
    maxSwaps: cfg.maxSwapsPerGame != null ? cfg.maxSwapsPerGame : 2,
    maxSmashes: cfg.maxSmashesPerGame != null ? cfg.maxSmashesPerGame : 2,
    maxResonances: cfg.maxResonancesPerGame != null ? cfg.maxResonancesPerGame : 1,
  });
  if (!run.state) { g.start(run.seed); return g; }
  g.restore(JSON.parse(run.state));
  return g;
}
const stateOf = g => { const s = g.serialize(); delete s.log; delete s.meta; delete s.best; delete s.at; return JSON.stringify(s); };
const maxTileOf = g => Math.max(0, ...g.keys().flat().filter(Boolean));
const effMoves = log => {
  let n = 0;
  for (let i = 0; i < log.length; i++) {
    const c = log[i];
    if (c === 'Z') n--;
    else if (c === 'M') i += 1;
    else if (c === 'X' || c === 'C') i += 2;
    else if ('URDL'.includes(c)) n++;
  }
  return Math.max(0, n);
};

async function apiRunStart(db, env, user, body) {
  const cfg = await getLbCfg(env), uid = user.id, mode = body.mode;
  if (!['daily', 'ranked', 'casual'].includes(mode)) return { ok: false, error: 'bad_mode' };
  const world = cfg.world, day = today(), out = { ok: true, mode, world, cfg: {
    segmentMoves: cfg.segmentMoves, idleSyncSec: cfg.idleSyncSec, maxUndos: cfg.maxUndosPerGame,
    maxSwaps: cfg.maxSwapsPerGame != null ? cfg.maxSwapsPerGame : 2,
    maxSmashes: cfg.maxSmashesPerGame != null ? cfg.maxSmashesPerGame : 2,
    maxResonances: cfg.maxResonancesPerGame != null ? cfg.maxResonancesPerGame : 1,
  } };
  if (mode === 'daily') {
    const id = 'D' + day + ':' + uid;
    const row = await db.prepare(`SELECT * FROM runs WHERE id = ?`).bind(id).first();
    const seed = await dailySeed(env, day);
    out.day = day; out.closesAt = deadline('d:' + day, cfg);
    if (row && row.status === 'active') {   // 断线 / 换设备：回到原来那一局
      const g = gameFrom(row, cfg);
      return Object.assign(out, { resume: true, runId: id, token: await signRun(env, { u: uid, m: mode, s: seed, d: day, r: id, w: world, i: now() }),
        seq: row.seq, log: row.log, state: Object.assign(JSON.parse(row.state), { seed: row.seed }), score: g.score, device: row.device });
    }
    if (row) return Object.assign(out, { practice: true, seed, best: { score: row.score, max: row.max_tile } });   // 今天已经挑战过：练习模式，不计分
    if (!await quotaOK(env, 'newRuns')) return { ok: false, error: 'lb_paused' };
    return Object.assign(out, { runId: id, seed, token: await signRun(env, { u: uid, m: mode, s: seed, d: day, r: id, w: world, i: now() }) });
  }
  if (!await quotaOK(env, 'newRuns')) return { ok: false, error: 'lb_paused' };
  const seed = crypto.getRandomValues(new Uint32Array(1))[0], id = (mode === 'ranked' ? 'R' : 'C') + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  return Object.assign(out, { runId: id, seed, token: await signRun(env, { u: uid, m: mode, s: seed, r: id, w: world, i: now() }) });
}

async function apiRunSync(db, env, user, body) {
  const cfg = await getLbCfg(env), uid = user.id;
  const tk = await readRun(env, body.token);
  if (!tk || tk.u !== uid) return { ok: false, error: 'bad_token' };
  let moves = String(body.moves || ''), from = body.from | 0;
  const device = String(body.device || '').slice(0, 40), look = body.look ? String(body.look).slice(0, 40) : null;
  if (!/^[URDLZXMC0-9a-f]*$/.test(moves) || moves.length > cfg.maxMovesPerSync || from < 0) return { ok: false, error: 'bad_moves' };

  let run = await db.prepare(`SELECT * FROM runs WHERE id = ?`).bind(tk.r).first();
  const nowMs = Date.now();
  if (!run) {
    if (from !== 0) return { ok: false, error: 'gap', seq: 0 };
    if (tk.m === 'daily' ? nowMs > deadline('d:' + tk.d, cfg) : now() - tk.i > cfg.firstSyncHours * 3600) return { ok: false, error: 'expired' };
    if (!moves.length && !body.end) return { ok: true, seq: 0, status: 'active' };   // 还没走第一步：不消耗每日挑战资格
    if (!await quotaOK(env, 'runs')) return { ok: false, error: 'lb_paused' };
    run = { id: tk.r, user_id: uid, mode: tk.m, world: tk.w, ruleset: ENGINE.ENGINE_VERSION, day: tk.m === 'daily' ? tk.d : today(), seed: tk.s,
            state: null, log: '', seq: 0, items: '{}', device, status: 'active', flags: 0, created_at: now(), t_last: tk.i * 1000, isNew: true };
  } else {
    if (run.user_id !== uid) return { ok: false, error: 'forbidden' };
    if (run.status === 'void') return { ok: false, error: 'void' };
    if (run.device !== device) {
      if (!body.takeover) return { ok: false, error: 'taken_over', seq: run.seq };
      run.device = device;   // 换设备接管：旧设备之后的提交会被拒绝
    }
    // 重复/重叠的段：与已保存的日志核对后跳过重叠部分（幂等）
    if (from < run.seq) {
      const k = Math.min(run.seq - from, moves.length);
      if (run.log.substr(from, k) !== moves.slice(0, k)) return { ok: false, error: 'conflict', seq: run.seq };
      moves = moves.slice(k); from += k;
    }
    if (from > run.seq) return { ok: false, error: 'gap', seq: run.seq };
    if (run.status === 'done') return moves.length ? { ok: false, error: 'finished', seq: run.seq } : { ok: true, seq: run.seq, status: 'done', score: run.score };
    if (!await quotaOK(env, 'runs')) return { ok: false, error: 'lb_paused' };
  }
  if (run.seq + moves.length > cfg.maxRunMoves) return { ok: false, error: 'too_long' };

  // 从检查点接着重放
  const g = gameFrom(run, cfg), items = JSON.parse(run.items || '{}');
  const used = {};
  const bad = ENGINE.applyMoves(g, moves, code => {
    if (run.mode !== 'casual') return false;   // 挑战局禁止任何道具
    used[code] = (used[code] || 0) + 1;
    return true;
  });
  if (bad) {   // 日志不合法：作废这一局（客户端改为本地局继续玩）
    if (!run.isNew) await db.prepare(`UPDATE runs SET status = 'void', updated_at = ? WHERE id = ?`).bind(now(), run.id).run();
    return { ok: false, error: bad, void: true };
  }
  // 道具必须用库存支付：先查够不够
  const usedEntries = Object.entries(used);
  if (usedEntries.length) {
    const curInv = await getInv(db, uid);
    for (const [code, cnt] of usedEntries) {
      const ik = ITEM_CODE[code];
      if (!ik || (curInv[ik] || 0) < cnt) {
        if (!run.isNew) await db.prepare(`UPDATE runs SET status = 'void', updated_at = ? WHERE id = ?`).bind(now(), run.id).run();
        return { ok: false, error: code === 'Z' ? 'no_undo' : 'no_items', void: true };
      }
      items[code] = (items[code] || 0) + cnt;
    }
  }
  // 风控：持续过快的操作只做标记，不直接判作弊
  const secs = Math.max(1, (nowMs - (run.t_last || nowMs)) / 1000);
  let flags = run.flags | 0;
  if (moves.length >= cfg.rateMinMoves && moves.length / secs > cfg.maxRate) flags++;

  const log = run.log + moves, seq = from + moves.length;
  const over = !g.canMove(), status = over || body.end ? 'done' : 'active';
  const score = g.score, maxTile = maxTileOf(g), eff = effMoves(log), nonce = crypto.randomUUID();
  const stmts = [];
  if (run.isNew) {
    stmts.push(db.prepare(`INSERT INTO runs (id, user_id, mode, world, ruleset, day, seed, state, log, seq, items, device, status, score, max_tile, moves, flags, look, created_at, updated_at, t_last, nonce)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(run.id, uid, run.mode, run.world, run.ruleset, run.day, run.seed, stateOf(g), log, seq, JSON.stringify(items), device, status, score, maxTile, eff, flags, look, run.created_at, now(), nowMs, nonce));
  } else {
    stmts.push(db.prepare(`UPDATE runs SET state = ?, log = ?, seq = ?, items = ?, device = ?, status = ?, score = ?, max_tile = ?, moves = ?, flags = ?, look = COALESCE(?, look), updated_at = ?, t_last = ?, nonce = ?
      WHERE id = ? AND seq = ? AND status = 'active'`)
      .bind(stateOf(g), log, seq, JSON.stringify(items), run.device, status, score, maxTile, eff, flags, look, now(), nowMs, nonce, run.id, run.seq));
  }
  // 扣道具：只有本次检查点真的写入成功（nonce 对得上）才扣，避免并发重试重复扣
  for (const [code, cnt] of usedEntries) {
    stmts.push(db.prepare(`UPDATE inventory SET qty = qty - ? WHERE user_id = ? AND item = ? AND qty >= ? AND EXISTS (SELECT 1 FROM runs WHERE id = ? AND nonce = ?)`)
      .bind(cnt, uid, ITEM_CODE[code], cnt, run.id, nonce));
  }
  // 写榜：只写比本人现有成绩更好的周期
  const cand = { score, max_tile: maxTile, moves: eff };
  const targets = boardsFor(run, cfg);
  if (targets.length && score > 0) {
    const ph = targets.map(() => '(?, ?)').join(',');
    const ex = await db.prepare(`SELECT board, period, score, max_tile, moves FROM scores WHERE user_id = ? AND (board, period) IN (VALUES ${ph})`)
      .bind(uid, ...targets.flat()).all();
    const have = {}; for (const r of ex.results || []) have[r.board + '|' + r.period] = r;
    for (const [b, p] of targets) {
      if (!better(cand, have[b + '|' + p])) continue;
      // 只有本次检查点写入成功（nonce 对得上）才写榜；冲突时只在“更好”时覆盖（并发安全）
      stmts.push(db.prepare(`INSERT INTO scores (board, period, user_id, score, max_tile, moves, at, run_id, look, items, flags)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM runs WHERE id = ? AND nonce = ?)
        ON CONFLICT(board, period, user_id) DO UPDATE SET score = excluded.score, max_tile = excluded.max_tile, moves = excluded.moves, at = excluded.at,
          run_id = excluded.run_id, look = excluded.look, items = excluded.items, flags = excluded.flags
        WHERE excluded.score > scores.score OR (excluded.score = scores.score AND (excluded.max_tile > scores.max_tile OR (excluded.max_tile = scores.max_tile AND excluded.moves < scores.moves)))`)
        .bind(b, p, uid, score, maxTile, eff, nowMs, run.id, look, JSON.stringify(items), flags, run.id, nonce));
    }
  }
  let rs;
  try { rs = await db.batch(stmts); }
  catch (e) { if (run.isNew && /UNIQUE|constraint/i.test(e.message)) return { ok: false, error: 'conflict', seq: 0 }; throw e; }
  if (!rs[0].meta || rs[0].meta.changes !== 1) return { ok: false, error: 'conflict', seq: run.seq };   // 并发：另一个请求先写了
  for (let i = 0; i < usedEntries.length; i++) {
    if (!rs[1 + i].meta || rs[1 + i].meta.changes !== 1) {   // 极少见：同一时间库存被别处用掉
      await db.prepare(`UPDATE runs SET status = 'void' WHERE id = ?`).bind(run.id).run();
      return { ok: false, error: usedEntries[i][0] === 'Z' ? 'no_undo' : 'no_items', void: true };
    }
  }
  for (const [b, p] of targets) boardCache.delete(b + '|' + p);   // 成绩变了：本机缓存的榜单立即失效（其他节点最多 30 秒后刷新）
  const res = { ok: true, seq, status, score, maxTile, flagged: flags > 0, inv: usedEntries.length ? await getInv(db, uid) : undefined };
  if (status === 'done' && targets.length) res.rank = await myRank(db, targets[0][0], targets[0][1], uid);
  return res;
}

async function myRank(db, board, period, uid) {
  const me = await db.prepare(`SELECT score, max_tile, moves, at FROM scores WHERE board = ? AND period = ? AND user_id = ?`).bind(board, period, uid).first();
  if (!me) return null;
  const r = await db.prepare(`SELECT COUNT(*) n FROM scores WHERE board = ? AND period = ? AND hidden = 0 AND (score > ? OR (score = ? AND (max_tile > ? OR (max_tile = ? AND (moves < ? OR (moves = ? AND at < ?))))))`)
    .bind(board, period, me.score, me.score, me.max_tile, me.max_tile, me.moves, me.moves, me.at).first();
  return { rank: r.n + 1, board, period, score: me.score, max: me.max_tile, moves: me.moves };
}

/* ---------- 榜单 ---------- */
const boardCache = new Map();
async function apiBoard(db, env, user, body) {
  const cfg = await getLbCfg(env);
  const type = body.board === 'casual' ? 'casual' : 'challenge', kind = ['daily', 'weekly', 'all'].includes(body.period) ? body.period : 'daily';
  const board = BOARD(cfg.world, type);
  const ref = body.prev ? new Date(Date.now() - (kind === 'weekly' ? 7 : 1) * DAY).toISOString().slice(0, 10) : today();
  const period = periodKey(kind, ref);
  if (kind === 'weekly') await settleIfDue(db, env, cfg);
  const ck = board + '|' + period;
  let top = boardCache.get(ck);
  if (!top || Date.now() - top.at > cfg.cacheSec * 1000) {
    const [rows, cnt] = await Promise.all([
      db.prepare(`SELECT s.user_id, s.score, s.max_tile, s.moves, s.look, s.items, s.flags, u.first_name, u.lb_public, u.lb_flag
        FROM scores s LEFT JOIN users u ON u.id = s.user_id WHERE s.board = ? AND s.period = ? AND s.hidden = 0 ORDER BY ${ORDER} LIMIT ?`).bind(board, period, cfg.boardSize).all(),
      db.prepare(`SELECT COUNT(*) n FROM scores WHERE board = ? AND period = ? AND hidden = 0`).bind(board, period).first(),
    ]);
    const list = [];
    for (const [i, r] of (rows.results || []).entries()) {
      list.push({ rank: i + 1, uid: r.user_id, name: r.lb_public && r.first_name ? String(r.first_name).slice(0, 24) : await anonName(env, r.user_id),
        flag: r.lb_flag || null, look: r.look, score: r.score, max: r.max_tile, moves: r.moves, items: JSON.parse(r.items || '{}') });
    }
    top = { at: Date.now(), list, players: cnt ? cnt.n : 0 };
    boardCache.set(ck, top);
    if (boardCache.size > 50) boardCache.delete(boardCache.keys().next().value);
  }
  return { ok: true, board: type, period: kind, key: period, closesAt: deadline(period, cfg) === Infinity ? null : deadline(period, cfg),
    players: top.players, top: top.list.map(x => Object.assign({}, x, { me: x.uid === user.id, uid: undefined })), me: await myRank(db, board, period, user.id),
    cachedAt: top.at, honors: cfg.honors };
}

async function apiLbMe(db, env, user) {
  const cfg = await getLbCfg(env), day = today();
  const [u, hon, d] = await Promise.all([
    db.prepare(`SELECT first_name, lb_public, lb_flag FROM users WHERE id = ?`).bind(user.id).first(),
    db.prepare(`SELECT board, period, tier, rank, players FROM honors WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`).bind(user.id).all(),
    db.prepare(`SELECT status, score, max_tile FROM runs WHERE id = ?`).bind('D' + day + ':' + user.id).first(),
  ]);
  return { ok: true, profile: { public: !!(u && u.lb_public), flag: (u && u.lb_flag) || null, firstName: user.first_name || null, anon: await anonName(env, user.id) },
    honors: hon.results || [], daily: { day, status: d ? d.status : 'none', score: d ? d.score : 0, closesAt: deadline('d:' + day, cfg) },
    paused: !await quotaOK(env, 'newRuns') };
}

async function apiLbProfile(db, user, body) {
  const flag = body.flag == null || body.flag === '' ? null : String(body.flag).toUpperCase();
  if (flag && !/^[A-Z]{2}$/.test(flag)) return { ok: false, error: 'bad_flag' };
  await db.prepare(`UPDATE users SET lb_public = ?, lb_flag = ? WHERE id = ?`).bind(body.public ? 1 : 0, flag, user.id).run();
  boardCache.clear();
  return { ok: true };
}

/* ---------- 周榜荣誉：上周截止（含宽限期）后，第一个查看周榜的请求顺手结算（幂等） ---------- */
let settledKey = '';
async function settleIfDue(db, env, cfg) {
  const lastMon = mondayOf(new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10)), period = 'w:' + lastMon;
  if (settledKey === period || Date.now() < deadline(period, cfg)) return;
  for (const type of ['challenge', 'casual']) await settleBoard(db, cfg, BOARD(cfg.world, type), period);
  settledKey = period;
}
async function settleBoard(db, cfg, board, period) {
  const done = await db.prepare(`SELECT 1 FROM settled WHERE board = ? AND period = ?`).bind(board, period).first();
  if (done) return { already: true };
  const cnt = await db.prepare(`SELECT COUNT(*) n FROM scores WHERE board = ? AND period = ? AND hidden = 0 AND flags = 0`).bind(board, period).first();
  const players = cnt ? cnt.n : 0, tiers = Object.entries(cfg.honors).filter(([, h]) => players >= h.minPlayers).sort((a, b) => a[1].rank - b[1].rank);
  const stmts = [db.prepare(`INSERT OR IGNORE INTO settled (board, period, players, created_at) VALUES (?, ?, ?, ?)`).bind(board, period, players, now())];
  if (tiers.length) {
    const maxRank = Math.max(...tiers.map(([, h]) => h.rank));
    const rows = await db.prepare(`SELECT user_id FROM scores WHERE board = ? AND period = ? AND hidden = 0 AND flags = 0 ORDER BY ${ORDER} LIMIT ?`).bind(board, period, maxRank).all();
    (rows.results || []).forEach((r, i) => {
      const t = tiers.find(([, h]) => i + 1 <= h.rank);   // 取最高的那一档
      if (t) stmts.push(db.prepare(`INSERT OR IGNORE INTO honors (user_id, board, period, tier, rank, players, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(r.user_id, board, period, t[0], i + 1, players, now()));
    });
  }
  await db.batch(stmts);
  return { players, awarded: stmts.length - 1 };
}

/* ---------- 管理接口（只认请求头 X-Admin-Key） ---------- */
async function apiStats(db) {
  await expireOrders(db).catch(() => {});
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

/* 增长统计：获客来源 + 次日/7 日留存（按注册日分组，最近 30 天）
 * 留存 = 注册当天之后第 N 天有活跃记录的比例；活跃记录来自 /api/me。
 * 若涉及的某天因额度保护停过统计（quota.stats_off），标记 incomplete，避免误判流失。 */
async function apiGrowth(db) {
  const since = Math.floor(Date.now() / 1000) - 30 * 86400;
  const D = `date(u.created_at, 'unixepoch')`;
  const [src, src30, cohorts, d1, d7, off] = await Promise.all([
    db.prepare(`SELECT COALESCE(src, 'unknown') src, COUNT(*) n FROM users GROUP BY src ORDER BY n DESC LIMIT 50`).all(),
    db.prepare(`SELECT COALESCE(src, 'unknown') src, COUNT(*) n FROM users WHERE created_at >= ? GROUP BY src ORDER BY n DESC LIMIT 50`).bind(since).all(),
    db.prepare(`SELECT ${D} d, COUNT(*) n FROM users u WHERE u.created_at >= ? GROUP BY d ORDER BY d DESC`).bind(since).all(),
    db.prepare(`SELECT ${D} d, COUNT(*) n FROM users u JOIN activity a ON a.user_id = u.id AND a.day = date(u.created_at, 'unixepoch', '+1 day') WHERE u.created_at >= ? GROUP BY d`).bind(since).all(),
    db.prepare(`SELECT ${D} d, COUNT(*) n FROM users u JOIN activity a ON a.user_id = u.id AND a.day = date(u.created_at, 'unixepoch', '+7 day') WHERE u.created_at >= ? GROUP BY d`).bind(since).all(),
    db.prepare(`SELECT day FROM quota WHERE stats_off = 1 AND day >= date(?, 'unixepoch')`).bind(since).all(),
  ]);
  const m1 = {}, m7 = {}, offDays = new Set((off.results || []).map(r => r.day)), t = today();
  for (const r of d1.results || []) m1[r.d] = r.n;
  for (const r of d7.results || []) m7[r.d] = r.n;
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const rows = (cohorts.results || []).map(c => {
    const a1 = plus(c.d, 1), a7 = plus(c.d, 7);
    return {
      day: c.d, newUsers: c.n,
      d1: a1 < t ? m1[c.d] || 0 : null, d1Rate: a1 < t ? Math.round(1000 * (m1[c.d] || 0) / c.n) / 10 : null,   // 第二天还没过完 → null
      d7: a7 < t ? m7[c.d] || 0 : null, d7Rate: a7 < t ? Math.round(1000 * (m7[c.d] || 0) / c.n) / 10 : null,
      incomplete: [c.d, a1, a7].some(x => offDays.has(x)),
    };
  });
  return { ok: true, sources: src.results, sources30d: src30.results, retention: rows, statsOffDays: [...offDays] };
}

async function admin(path, db, env, req, origin) {
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  if (path === '/api/admin/stats') return apiStats(db);
  if (path === '/api/admin/orders') {
    await expireOrders(db).catch(() => {});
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
  if (path === '/api/admin/growth') return apiGrowth(db);
  if (path === '/api/admin/star-balance') {   // Bot 真实 Stars 余额（Telegram 官方接口）
    const b = await tgApi(env, 'getMyStarBalance', {});
    return { ok: true, balance: b };
  }
  if (path === '/api/admin/quota') {
    const cfg = await getLbCfg(env), rows = await db.prepare(`SELECT * FROM quota ORDER BY day DESC LIMIT 14`).all();
    return { ok: true, limits: cfg.quota, days: rows.results };
  }
  // 对账：用 Telegram 的 Stars 流水核对是否每笔付款都已发货；body.fix = true 时补发
  if (path === '/api/admin/reconcile') {
    const tx = await tgApi(env, 'getStarTransactions', { offset: body.offset | 0, limit: Math.min(100, body.limit || 100) });
    const out = [];
    for (const t of (tx && tx.transactions) || []) {
      const src = t.source || {};
      if (src.type !== 'user' || !src.invoice_payload) continue;   // 只看玩家付款（退款等其他流水跳过）
      const done = await db.prepare(`SELECT 1 FROM fulfill WHERE charge_id = ?`).bind(t.id).first();
      const legacy = done ? null : await db.prepare(`SELECT 1 FROM orders WHERE tg_charge_id = ? AND status IN ('paid', 'refunded')`).bind(t.id).first();
      if (done || legacy) continue;
      const o = await db.prepare(`SELECT * FROM orders WHERE id = ?`).bind(src.invoice_payload).first();
      const item = { charge: t.id, order: src.invoice_payload, amount: t.amount, user: src.user && src.user.id, date: t.date, found: !!o };
      if (body.fix && o && o.status !== 'refunded') item.result = await fulfill(db, env, o, t.id);
      out.push(item);
    }
    return { ok: true, missing: out, checked: ((tx && tx.transactions) || []).length };
  }
  if (path === '/api/admin/lb-flagged') {
    const r = await db.prepare(`SELECT id, user_id, mode, day, score, max_tile, moves, flags, status, updated_at FROM runs WHERE flags > 0 ORDER BY updated_at DESC LIMIT 50`).all();
    return { ok: true, runs: r.results };
  }
  if (path === '/api/admin/lb-hide') {   // 隐藏/恢复某人在某榜某周期的成绩
    await db.prepare(`UPDATE scores SET hidden = ? WHERE board = ? AND period = ? AND user_id = ?`).bind(body.hidden === false ? 0 : 1, body.board, body.period, body.userId).run();
    boardCache.clear();
    return { ok: true };
  }
  if (path === '/api/admin/settle') {   // 手动结算某周荣誉（一般不需要，查看周榜时会自动结算）
    const cfg = await getLbCfg(env);
    return { ok: true, result: await settleBoard(db, cfg, body.board, body.period) };
  }
  return { ok: false, error: 'not_found' };
}

/* ---------- 路由 ---------- */
export default {
  async fetch(req, env, ctx) {
    const headers = cors(env, req);
    const acc = { r: 0, w: 0 };
    try { return await route(req, env, headers, acc); }
    finally { if (env.DB) { const p = flushUsage(env.DB, acc); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; } }
  },
};

async function route(req, env, headers, acc) {
  {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(req.url), path = url.pathname;
    try {
      if (!env.DB) return json({ ok: false, error: 'db_not_bound' }, 500, headers);
      await ensureSchema(env.DB);
      const db = metered(env.DB, acc);
      if (path === '/api/health') {
        const u = await getUsage(env.DB), q = (await getLbCfg(env)).quota;
        return json({ ok: true, version: '0.5.3', db: true, token: !!env.BOT_TOKEN, webhookSecret: !!env.WEBHOOK_SECRET,
          testMode: env.SHOP_TEST_MODE === '1', paymentsEnabled: env.PAYMENTS_ENABLED === '1', testers: testers(env).length,
          engine: ENGINE.ENGINE_VERSION, quota: { day: u.day, writes: u.w, reads: u.r, writeLimit: q.writeLimit, readLimit: q.readLimit } }, 200, headers);
      }

      // Telegram 推送：先验证 secret_token，再处理；无论结果都回 200，避免 Telegram 反复重推
      if (path === '/tg/webhook') {
        if (!env.WEBHOOK_SECRET || !safeEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
        const update = await req.json().catch(() => null);
        if (update) {
          try { await handleUpdate(db, env, update); }
          catch (e) {
            console.log('update_error', e.message);
            if (e.retry) return new Response('retry', { status: 500 });   // 付款已成功但发货失败：返回 500 让 Telegram 重推
          }
        }
        return new Response('ok');
      }

      if (path.startsWith('/api/admin/')) {
        if (!env.ADMIN_KEY || !safeEqual(req.headers.get('X-Admin-Key'), env.ADMIN_KEY)) return json({ ok: false, error: 'forbidden' }, 403, headers);
        return json(await admin(path, db, env, req, url.origin), 200, headers);
      }

      if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, headers);
      const user = await verifyInitData(req.headers.get('X-Init-Data'), env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'unauthorized' }, 401, headers);
      const body = await req.json().catch(() => ({}));
      let out;
      if (path === '/api/me') out = await apiMe(db, env, user);
      else if (path === '/api/shop/buy') out = await apiBuy(db, env, user, body);
      else if (path === '/api/order') out = await apiOrder(db, user, body);
      else if (path === '/api/order/cancel') out = await apiOrderCancel(db, user, body);
      else if (path === '/api/undo/use') out = await apiItemUse(db, env, user, 'undo');
      else if (path === '/api/item/use') out = await apiItemUse(db, env, user, body.item);
      else if (path === '/api/achievements/claim') out = await apiClaim(db, env, user, body);
      else if (path === '/api/stats/game') out = await apiGame(db, env, user);
      else if (path === '/api/run/start') out = await apiRunStart(db, env, user, body);
      else if (path === '/api/run/sync') out = await apiRunSync(db, env, user, body);
      else if (path === '/api/lb/board') out = await apiBoard(db, env, user, body);
      else if (path === '/api/lb/me') out = await apiLbMe(db, env, user);
      else if (path === '/api/lb/profile') out = await apiLbProfile(db, user, body);
      else return json({ ok: false, error: 'not_found' }, 404, headers);
      return json(out, 200, headers);
    } catch (e) {
      console.log('server_error', e.message);
      return json({ ok: false, error: 'server_error' }, 500, headers);
    }
  }
}
