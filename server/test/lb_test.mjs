// 排行榜测试（v0.5.0）：分段同步、幂等、断线恢复、换设备接管、并发、道具扣费、挑战禁道具、
// 每日挑战首局规则、跨日宽限期、超长对局、非法日志。全部用假数据，对本地 wrangler dev 运行。
// 用法：见 README.md（先启动 http.server 8765、tg_mock.py、wrangler dev），然后 node lb_test.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';

const TOKEN = '123456:TEST_TOKEN_abcdef', BASE = process.env.BASE || 'http://127.0.0.1:8787';
// 用与游戏完全相同的引擎生成真实对局
const ctx = { window: {}, crypto: globalThis.crypto, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../../core/engine.js', import.meta.url), 'utf8'), ctx);
const E = ctx.window.So2048; E.registerTheme({ id: 'classic' });
const TH = E.themes.classic;

function initData(user) {
  const p = { auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'AAH', user: JSON.stringify(user) };
  const dcs = Object.keys(p).sort().map(k => `${k}=${p[k]}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.hash = crypto.createHmac('sha256', secret).update(dcs).digest('hex');
  return new URLSearchParams(p).toString();
}
const call = async (path, user, body = {}) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Init-Data': initData(user), Origin: 'https://tembinli.github.io' }, body: JSON.stringify(body) });
  return r.json();
};
const adm = async (path, body) => (await fetch(BASE + path, { method: 'POST', headers: { 'X-Admin-Key': process.env.ADMIN_KEY || 'admin-secret', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })).json();
let pass = 0, fail = 0;
const check = (name, cond, extra) => { if (cond) { pass++; console.log('✅', name); } else { fail++; console.log('❌', name, extra !== undefined ? JSON.stringify(extra) : ''); } };

// 伪造局票（测试跨日用；测试环境的签名密钥由假 BOT_TOKEN 派生）
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function forge(p) { const body = b64u(JSON.stringify(p)); return 'v1.' + body + '.' + b64u(crypto.createHmac('sha256', 'run:' + TOKEN).update(body).digest()); }
const dailySeedOf = day => crypto.createHmac('sha256', 'run:' + TOKEN).update('daily:' + day).digest().readUInt32BE(0);

// 测试机器人：看一步，选“空格多 + 大数在角落”的方向，能玩到上千步（可插入撤销）
function evalMove(g, d) {
  const t = new E.Game(TH, { maxUndos: 3 }); t.restore(g.serialize());
  const r = t.move(d); if (!r) return -Infinity;
  let empty = 0, corner = 0; const k = t.keys();
  k.forEach(row => row.forEach(v => { if (!v) empty++; }));
  corner = (k[3][0] || 0) * 2 + (k[3][1] || 0);
  return empty * 1000 + r.gained + corner * 0.5 + (d === 0 ? -5000 : 0);
}
// 两层搜索（我方走 → 平均随机出块 → 我方再走），能玩到几千步，用来测超长对局
function heur(k) {
  let empty = 0, mono = 0;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const v = k[r][c] ? Math.log2(k[r][c]) : 0; if (!v) empty++;
    if (c < 3) { const w = k[r][c + 1] ? Math.log2(k[r][c + 1]) : 0; mono -= Math.max(0, w - v); }
    if (r < 3) { const w = k[r + 1][c] ? Math.log2(k[r + 1][c]) : 0; mono -= Math.max(0, v - w); }
  }
  return empty * 270 + mono * 47 + (k[3][0] ? Math.log2(k[3][0]) * 30 : 0);
}
function best2(g) {
  let bd = -1, bv = -Infinity;
  for (const d of [0, 1, 2, 3]) {
    const t = new E.Game(TH, {}); t.restore(g.serialize()); t.rng = 0;
    const s0 = t.serialize(); s0.rng = g.rng;
    const a = new E.Game(TH, {}); a.restore(Object.assign({}, g.serialize()));
    // 不出块的移动：手动滑动后评估所有空位放 2 的平均
    const m = new E.Game(TH, {}); m.restore(g.serialize());
    const before = JSON.stringify(m.keys());
    m.spawn = () => null;
    if (!m.move(d)) continue;
    const k = m.keys(); let sum = 0, n = 0;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!k[r][c]) {
      k[r][c] = 2; let inner = -Infinity;
      for (const d2 of [0, 1, 2, 3]) { const q = new E.Game(TH, {}); q.load(k); q.spawn = () => null; if (q.move(d2)) inner = Math.max(inner, heur(q.keys())); }
      sum += inner === -Infinity ? -1e6 : inner; n++; k[r][c] = null;
    }
    const v = n ? sum / n : heur(k);
    if (v > bv) { bv = v; bd = d; }
  }
  return bd;
}
function playSmart(seed, maxMoves = 1e9) {
  const g = new E.Game(TH, { maxUndos: 3 }); g.start(seed);
  for (let n = 0; n < maxMoves; n++) { const d = best2(g); if (d < 0 || !g.move(d)) break; }
  return g;
}
function play(seed, maxMoves = 1e9, undoEvery = 0) {
  const g = new E.Game(TH, { maxUndos: 3 }); g.start(seed);
  let n = 0;
  while (n < maxMoves) {
    let bestD = -1, bestV = -Infinity;
    for (const d of [2, 3, 1, 0]) { const v = evalMove(g, d); if (v > bestV) { bestV = v; bestD = d; } }
    if (bestD < 0 || !g.move(bestD)) break;
    n++;
    if (undoEvery && n % undoEvery === 0 && g.undos > 0) g.undo();
  }
  return g;
}
const sync = (user, token, from, moves, device = 'devA', extra = {}) => call('/api/run/sync', user, Object.assign({ token, from, moves, device, look: 'koyuki/default' }, extra));

// 每次运行用新的测试用户 ID，避免和上次运行的数据冲突
const BASEID = 900000 + (Date.now() % 90000) * 10;
const id = n => BASEID + n;
const U = { id: id(1), first_name: 'Alice' }, V = { id: id(2), first_name: 'Bob' }, W = { id: id(3), first_name: 'Carol' };
// 先找一个能玩很久的种子（分段测试和超长对局用）
let LONG = null;
for (let s = 1; s < 6 && !(LONG && LONG.log.length >= 2000); s++) { const t = playSmart(s); if (!LONG || t.log.length > LONG.log.length) LONG = { s, log: t.log, score: t.score, max: Math.max(...t.keys().flat().filter(Boolean)) }; }
console.log('long seed', LONG.s, 'moves', LONG.log.length, 'max tile', LONG.max);
for (const u of [U, V, W]) await call('/api/me', u);

// 1) 休闲局：分段、幂等、重叠、缺口
{
  const st0 = await call('/api/run/start', U, { mode: 'casual' });
  check('casual start returns token & seed', st0.ok && st0.token && Number.isFinite(st0.seed), st0);
  const st = { token: forge({ u: U.id, m: 'casual', s: LONG.s, r: 'Cseg' + BASEID, w: 'classic', i: Math.floor(Date.now() / 1000) }) };
  const g = new E.Game(TH, {}); g.start(LONG.s); for (const c of LONG.log.slice(0, 900)) g.move('URDL'.indexOf(c)); const log = g.log;
  let r = await sync(U, st.token, 0, log.slice(0, 500));
  check('segment 1 accepted', r.ok && r.seq === 500, r);
  r = await sync(U, st.token, 0, log.slice(0, 500));
  check('duplicate segment is idempotent', r.ok && r.seq === 500, r);
  r = await sync(U, st.token, 450, log.slice(450, 700));
  check('overlapping segment accepted (skips overlap)', r.ok && r.seq === 700, r);
  r = await sync(U, st.token, 800, log.slice(800));
  check('gap rejected with server seq', !r.ok && r.error === 'gap' && r.seq === 700, r);
  r = await sync(U, st.token, 650, 'U'.repeat(60));
  check('conflicting overlap rejected', !r.ok && r.error === 'conflict', r);
  r = await sync(U, st.token, 700, log.slice(700), 'devA', { end: true });
  check('final segment → done, server score = engine score', r.ok && r.status === 'done' && r.score === g.score, { r, engine: g.score });
  check('rank returned on finish', r.rank && r.rank.rank === 1, r.rank);
  const b = await call('/api/lb/board', U, { board: 'casual', period: 'daily' });
  const mine = b.top.find(x => x.me);
  check('casual daily board lists player (anonymous by default)', b.ok && mine && mine.score === g.score && mine.name.startsWith('Player #'), mine);
  check('board shows character look', mine && mine.look === 'koyuki/default', mine);
  const c = await call('/api/lb/board', U, { board: 'challenge', period: 'daily' });
  check('casual run not on challenge board', c.ok && !c.top.some(x => x.me) && !c.me, c.me);
}

// 2) 撤销：按库存扣费，重复同步不重复扣，挑战局禁止
{
  await call('/api/shop/buy', V, { productId: 'item.undo.5' });
  await call('/api/shop/buy', W, { productId: 'item.undo.5' });
  const me = await call('/api/me', V), inv0 = me.inv.undo;
  const st = await call('/api/run/start', V, { mode: 'casual' });
  const g = play(st.seed, 40, 15);                    // 第 15、30 步各撤销一次
  const zs = [...g.log].filter(c => c === 'Z').length;
  let r = await sync(V, st.token, 0, g.log, 'devV');
  check('casual undo accepted', r.ok, r);
  check('inventory charged exactly per undo', r.inv && r.inv.undo === inv0 - zs, { inv0, zs, inv: r.inv });
  r = await sync(V, st.token, 0, g.log, 'devV');
  const me2 = await call('/api/me', V);
  check('retry does not double-charge', me2.inv.undo === inv0 - zs, me2.inv);
  const ch = await call('/api/run/start', V, { mode: 'ranked' });
  const g2 = play(ch.seed, 20, 10);
  r = await sync(V, ch.token, 0, g2.log, 'devV');
  check('challenge run with undo rejected & voided', !r.ok && r.error === 'no_items' && r.void, r);
  // 库存不足
  const poor = { id: id(99), first_name: 'Poor' }; await call('/api/me', poor);
  const p0 = (await call('/api/me', poor)).inv.undo;
  for (let i = 0; i < p0; i++) await call('/api/undo/use', poor);
  const st3 = await call('/api/run/start', poor, { mode: 'casual' });
  const g3 = play(st3.seed, 20, 10);
  r = await sync(poor, st3.token, 0, g3.log, 'devP');
  check('undo without inventory → rejected', !r.ok && r.error === 'no_undo', r);
}

// 3) 每日挑战：没走棋不消耗资格；断线恢复；结束后只能练习
{
  let st = await call('/api/run/start', W, { mode: 'daily' });
  check('daily start', st.ok && st.token && !st.practice && !st.resume, st);
  let r = await sync(W, st.token, 0, '', 'devW');
  check('no move → attempt not consumed', r.ok && r.seq === 0, r);
  st = await call('/api/run/start', W, { mode: 'daily' });
  check('can still start fresh daily', st.ok && !st.resume && !st.practice, st);
  const g = play(st.seed, 300);
  r = await sync(W, st.token, 0, g.log.slice(0, 120), 'devW');
  check('daily first moves synced', r.ok && r.seq === 120, r);
  st = await call('/api/run/start', W, { mode: 'daily' });
  check('reopen → resume same run with log', st.resume && st.seq === 120 && st.log === g.log.slice(0, 120), { resume: st.resume, seq: st.seq });
  // 换设备接管
  r = await sync(W, st.token, 120, g.log.slice(120, 150), 'devW2');
  check('other device without takeover → taken_over', !r.ok && r.error === 'taken_over', r);
  r = await sync(W, st.token, 120, g.log.slice(120, 150), 'devW2', { takeover: true });
  check('takeover accepted', r.ok && r.seq === 150, r);
  r = await sync(W, st.token, 150, g.log.slice(150, 160), 'devW');
  check('old device now rejected', !r.ok && r.error === 'taken_over', r);
  r = await sync(W, st.token, 150, g.log.slice(150, 200), 'devW2', { end: true });
  check('player ends challenge → done', r.ok && r.status === 'done', r);
  st = await call('/api/run/start', W, { mode: 'daily' });
  check('after finishing → practice only (same seed)', st.ok && st.practice && st.seed === dailySeedOf(st.day), st);
  const b = await call('/api/lb/board', W, { board: 'challenge', period: 'daily' });
  check('daily board shows score', b.top.some(x => x.me && x.score > 0), b.top);
  const wk = await call('/api/lb/board', W, { board: 'challenge', period: 'weekly' });
  check('daily run also counts for challenge weekly', wk.top.some(x => x.me), wk.top);
}

// 4) 并发：同一段同时提交两次，只算一次
{
  const P = { id: id(10), first_name: 'Par' }; await call('/api/me', P); await call('/api/shop/buy', P, { productId: 'item.undo.5' });
  const inv0 = (await call('/api/me', P)).inv.undo;
  const st = await call('/api/run/start', P, { mode: 'casual' });
  const g = play(st.seed, 30, 20);
  const [a, b] = await Promise.all([sync(P, st.token, 0, g.log, 'dp'), sync(P, st.token, 0, g.log, 'dp')]);
  const inv1 = (await call('/api/me', P)).inv.undo;
  check('concurrent duplicate: at least one ok, no corruption', a.ok || b.ok, [a, b]);
  check('concurrent duplicate: undo charged once', inv1 === inv0 - 1, { inv0, inv1 });
}

// 5) 非法日志、超长对局
{
  const X = { id: id(20), first_name: 'X' }; await call('/api/me', X);
  const st = await call('/api/run/start', X, { mode: 'ranked' });
  const g = play(st.seed, 50);
  // 找一步不能走的棋
  const h = new E.Game(TH, {}); h.start(st.seed); for (const c of g.log) h.move('URDL'.indexOf(c));
  let badDir = null; for (const c of 'URDL') { const t = new E.Game(TH, {}); t.restore(h.serialize()); if (!t.move('URDL'.indexOf(c))) { badDir = c; break; } }
  let r = await sync(X, st.token, 0, g.log + (badDir || 'Q'), 'dx');
  check('invalid move/char rejected', !r.ok && (r.error === 'bad_move' || r.error === 'bad_moves'), r);
  r = await sync(X, st.token, 0, 'X'.repeat(10), 'dx');
  check('garbage moves rejected', !r.ok && r.error === 'bad_moves', r);
  r = await sync(X, 'v1.abc.def', 0, 'U', 'dx');
  check('forged token rejected', !r.ok && r.error === 'bad_token', r);
  const other = await call('/api/run/start', U, { mode: 'casual' });
  r = await sync(X, other.token, 0, 'U', 'dx');
  check("someone else's token rejected", !r.ok && r.error === 'bad_token', r);

  // 超长对局：找一个很长的种子，分段同步并计时
  const best = LONG;
  const longTok = forge({ u: X.id, m: 'ranked', s: best.s, r: 'Rlongtest' + Date.now(), w: 'classic', i: Math.floor(Date.now() / 1000) });
  const t0 = Date.now(); let seq = 0, okAll = true;
  for (let i = 0; i < best.log.length; i += 500) { r = await sync(X, longTok, i, best.log.slice(i, i + 500), 'dx', { end: i + 500 >= best.log.length }); okAll = okAll && r.ok; seq = r.seq; }
  check(`long game ${best.log.length} moves synced in ${Math.ceil(best.log.length / 500)} segments (${Date.now() - t0} ms total)`, okAll && seq === best.log.length && r.score === best.score, r);
}

// 6) 跨日：宽限期 / 过期
{
  const Y = { id: id(30), first_name: 'Y' }; await call('/api/me', Y);
  const d = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const graceLeft = Date.parse(d(0) + 'T02:00:00Z') - Date.now();   // >0 表示现在处于昨天的宽限期内
  const tokY1 = forge({ u: Y.id, m: 'daily', s: dailySeedOf(d(1)), d: d(1), r: 'D' + d(1) + ':' + Y.id, w: 'classic', i: Math.floor(Date.now() / 1000) - 86400 });
  const g1 = play(dailySeedOf(d(1)), 30);
  let r = await sync(Y, tokY1, 0, g1.log, 'dy');
  if (graceLeft > 0) check("yesterday's daily within 2h grace → accepted", r.ok, r);
  else check("yesterday's daily after grace → expired", !r.ok && r.error === 'expired', r);
  const tokY2 = forge({ u: Y.id, m: 'daily', s: dailySeedOf(d(2)), d: d(2), r: 'D' + d(2) + ':' + Y.id, w: 'classic', i: Math.floor(Date.now() / 1000) - 2 * 86400 });
  r = await sync(Y, tokY2, 0, play(dailySeedOf(d(2)), 10).log, 'dy');
  check('daily from 2 days ago → expired', !r.ok && r.error === 'expired', r);
  const old = forge({ u: Y.id, m: 'casual', s: 42, r: 'Cold' + Date.now(), w: 'classic', i: Math.floor(Date.now() / 1000) - 7 * 3600 });
  r = await sync(Y, old, 0, play(42, 10).log, 'dy');
  check('casual token older than 6h at first sync → expired', !r.ok && r.error === 'expired', r);
}

// 7) 个人资料：公开昵称、国旗
{
  let r = await call('/api/lb/profile', U, { public: true, flag: 'jp' });
  check('profile saved', r.ok, r);
  r = await call('/api/lb/profile', U, { public: true, flag: 'JPN' });
  check('bad flag rejected', !r.ok, r);
  const b = await call('/api/lb/board', U, { board: 'casual', period: 'all' });
  const mine = b.top.find(x => x.me);
  check('public name + flag shown', mine && mine.name === 'Alice' && mine.flag === 'JP', mine);
  const me = await call('/api/lb/me', U);
  check('lb/me returns profile', me.ok && me.profile.public && me.profile.anon.startsWith('Player #'), me);
}

// 8) 额度计量在工作
{
  const h = await (await fetch(BASE + '/api/health')).json();
  check('quota counter records writes', h.quota.writes > 0, h.quota);
  const q = await adm('/api/admin/quota');
  check('admin quota endpoint', q.ok && q.days.length >= 1, q);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
