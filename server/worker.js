/* So 2048! · Cloudflare Worker 服务端（v0.4.9）
 *
 * 部署：Cloudflare 后台 → Workers → 新建 → 把整份代码粘贴进编辑器 → Deploy
 * 绑定（Worker → Settings）：
 *   D1 数据库        变量名 DB
 *   BOT_TOKEN        Secret（Bot 的密码，绝不放进 GitHub）
 *   ADMIN_KEY        Secret（随便一串长密码，用来看运营统计）
 *   ALLOWED_ORIGIN   Text   例：https://tembinli.github.io
 *   PRODUCTS_URL     Text   例：https://tembinli.github.io/My2048/config/products.json
 *   SHOP_TEST_MODE   Text   "1" = 测试模式（购买不扣 Stars，订单标记为 test）
 *
 * 数据表会在第一次请求时自动创建，不需要手动执行 SQL。
 * 所有玩家接口都用 Telegram initData 验证身份：只信任服务器验证过的用户 ID。
 */

const WELCOME_UNDOS = 3;
const FREE_UNDOS_PER_DAY = 1;
const UNDO_BUY_LIMIT_PER_DAY = 20;
const INIT_DATA_MAX_AGE = 24 * 3600;   // initData 有效期（秒）

// 成就奖励（与前端成就定义保持一致；每个成就每人只发一次）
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
const today = () => new Date().toISOString().slice(0, 10);   // 按 UTC 计算“每天”
const now = () => Math.floor(Date.now() / 1000);
const enc = new TextEncoder();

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
const json = (data, status, headers) => new Response(JSON.stringify(data), { status: status || 200, headers: { 'Content-Type': 'application/json', ...headers } });

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Telegram Mini App initData 验证（官方算法：HMAC-SHA256，密钥由 "WebAppData" 与 Bot Token 派生）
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

// 商品表：从前端的 products.json 读取（缓存 5 分钟），价格只有这一个来源
let productCache = { at: 0, list: [] };
async function getProducts(env) {
  if (Date.now() - productCache.at < 300000 && productCache.list.length) return productCache.list;
  const r = await fetch(env.PRODUCTS_URL, { cf: { cacheTtl: 300 } });
  if (!r.ok) throw new Error('products unavailable');
  const data = await r.json();
  productCache = { at: Date.now(), list: data.products || [] };
  return productCache.list;
}

async function getInv(db, uid) {
  const r = await db.prepare(`SELECT item, qty FROM inventory WHERE user_id = ?`).bind(uid).all();
  const inv = { undo: 0 };
  for (const row of r.results || []) inv[row.item] = row.qty;
  return inv;
}
const addItem = (db, uid, item, n) => db.prepare(
  `INSERT INTO inventory (user_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(user_id, item) DO UPDATE SET qty = qty + excluded.qty`
).bind(uid, item, n);

/* ---------- 接口 ---------- */
async function apiMe(db, user, body) {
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
    getInv(db, uid),
    db.prepare(`SELECT product_id FROM owned WHERE user_id = ?`).bind(uid).all(),
    db.prepare(`SELECT ach_id FROM rewards WHERE user_id = ?`).bind(uid).all(),
  ]);
  return {
    ok: true, user: { id: uid, first_name: user.first_name }, inv, gifts, day, serverTime: Date.now(),
    owned: (owned.results || []).map(r => r.product_id),
    rewarded: (rewarded.results || []).map(r => r.ach_id),
  };
}

async function apiBuy(db, env, user, body) {
  const uid = user.id, day = today();
  if (env.SHOP_TEST_MODE !== '1') return { ok: false, error: 'payments_not_enabled' };   // 正式支付在 v0.4.10 接入
  const products = await getProducts(env);
  const p = products.find(x => x.id === body.productId);
  if (!p || p.status === 'reserved') return { ok: false, error: 'not_for_sale' };
  if (p.until && day > p.until) return { ok: false, error: 'expired' };                     // 限定：以服务器日期为准
  const orderId = crypto.randomUUID();
  const stmts = [];
  if (p.type === 'item') {
    const qty = p.qty || 1;
    const d = await db.prepare(`SELECT undo_bought FROM daily WHERE user_id = ? AND day = ?`).bind(uid, day).first();
    if ((d ? d.undo_bought : 0) + qty > UNDO_BUY_LIMIT_PER_DAY) return { ok: false, error: 'limit_reached' };
    stmts.push(db.prepare(`INSERT INTO daily (user_id, day, undo_bought) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET undo_bought = undo_bought + excluded.undo_bought`).bind(uid, day, qty));
    stmts.push(addItem(db, uid, 'undo', qty));
  } else if (p.type === 'mascot' || p.type === 'skin' || p.type === 'bundle') {
    const has = await db.prepare(`SELECT 1 FROM owned WHERE user_id = ? AND product_id = ?`).bind(uid, p.id).first();
    if (has) return { ok: false, error: 'already_owned' };
    stmts.push(db.prepare(`INSERT INTO owned (user_id, product_id, source, created_at) VALUES (?, ?, 'test', ?)`).bind(uid, p.id, now()));
  } else return { ok: false, error: 'not_for_sale' };
  stmts.push(db.prepare(`INSERT INTO orders (id, user_id, product_id, price, qty, source, status, created_at) VALUES (?, ?, ?, ?, ?, 'test', 'paid', ?)`)
    .bind(orderId, uid, p.id, p.price, p.qty || 1, now()));
  await db.batch(stmts);
  const [inv, owned] = await Promise.all([getInv(db, uid), db.prepare(`SELECT product_id FROM owned WHERE user_id = ?`).bind(uid).all()]);
  return { ok: true, orderId, inv, owned: (owned.results || []).map(r => r.product_id) };
}

async function apiUndo(db, user) {
  const r = await db.prepare(`UPDATE inventory SET qty = qty - 1 WHERE user_id = ? AND item = 'undo' AND qty > 0`).bind(user.id).run();
  const inv = await getInv(db, user.id);
  return { ok: (r.meta && r.meta.changes) > 0, inv };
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

// 运营统计：GET /api/admin/stats，请求头 X-Admin-Key
async function apiStats(db) {
  const day = today(), weekAgo = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10);
  const q = (sql, ...a) => db.prepare(sql).bind(...a).first();
  const [users, newToday, dau, wau, games, orders, byProduct] = await Promise.all([
    q(`SELECT COUNT(*) n FROM users`),
    q(`SELECT COUNT(*) n FROM users WHERE created_at >= ?`, Math.floor(new Date(day).getTime() / 1000)),
    q(`SELECT COUNT(*) n FROM activity WHERE day = ?`, day),
    q(`SELECT COUNT(DISTINCT user_id) n FROM activity WHERE day >= ?`, weekAgo),
    q(`SELECT COALESCE(SUM(games), 0) n FROM activity WHERE day = ?`, day),
    db.prepare(`SELECT source, COUNT(*) n, COALESCE(SUM(price), 0) stars FROM orders GROUP BY source`).all(),
    db.prepare(`SELECT product_id, COUNT(*) n FROM orders GROUP BY product_id ORDER BY n DESC LIMIT 20`).all(),
  ]);
  return { ok: true, day, users: users.n, newToday: newToday.n, dau: dau.n, wau: wau.n, gamesToday: games.n,
           orders: orders.results, topProducts: byProduct.results };
}

/* ---------- 路由 ---------- */
export default {
  async fetch(req, env) {
    const headers = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(req.url), path = url.pathname;
    try {
      if (path === '/api/health') return json({ ok: true, db: !!env.DB, token: !!env.BOT_TOKEN, testMode: env.SHOP_TEST_MODE === '1' }, 200, headers);
      if (!env.DB) return json({ ok: false, error: 'db_not_bound' }, 500, headers);
      await ensureSchema(env.DB);

      if (path === '/api/admin/stats') {
        if (!env.ADMIN_KEY || !safeEqual(req.headers.get('X-Admin-Key') || url.searchParams.get('key') || '', env.ADMIN_KEY)) return json({ ok: false, error: 'forbidden' }, 403, headers);
        return json(await apiStats(env.DB), 200, headers);
      }

      if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405, headers);
      const user = await verifyInitData(req.headers.get('X-Init-Data'), env.BOT_TOKEN);
      if (!user) return json({ ok: false, error: 'unauthorized' }, 401, headers);
      const body = await req.json().catch(() => ({}));

      let out;
      if (path === '/api/me') out = await apiMe(env.DB, user, body);
      else if (path === '/api/shop/buy') out = await apiBuy(env.DB, env, user, body);
      else if (path === '/api/undo/use') out = await apiUndo(env.DB, user);
      else if (path === '/api/achievements/claim') out = await apiClaim(env.DB, user, body);
      else if (path === '/api/stats/game') out = await apiGame(env.DB, user);
      else return json({ ok: false, error: 'not_found' }, 404, headers);
      return json(out, 200, headers);
    } catch (e) {
      return json({ ok: false, error: 'server_error' }, 500, headers);
    }
  },
};
