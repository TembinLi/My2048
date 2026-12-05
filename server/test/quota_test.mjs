// 额度保护测试：用很小的写入额度启动第二个 Worker（D1_WRITE_LIMIT=400），确认分级降级顺序
//   npx wrangler dev --local --port 8788 --persist-to /tmp/wq --var D1_WRITE_LIMIT:400
import crypto from 'node:crypto';
const TOKEN='123456:TEST_TOKEN_abcdef', B=process.env.BASE||'http://127.0.0.1:8788';
const sign = uid => { const p={auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid,first_name:'Q'+uid})};
  const s=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest(); p.hash=crypto.createHmac('sha256',s).update(Object.keys(p).sort().map(k=>`${k}=${p[k]}`).join('\n')).digest('hex'); return new URLSearchParams(p).toString(); };
const api = async (uid, path, body={}) => (await fetch(B+path,{method:'POST',headers:{'Content-Type':'application/json','X-Init-Data':sign(uid)},body:JSON.stringify(body)})).json();
const health = async () => (await (await fetch(B+'/api/health')).json()).quota;
let pass=0, fail=0; const ok=(n,c,x)=>{ if(c){pass++;console.log('✅',n);} else {fail++;console.log('❌',n,x!==undefined?JSON.stringify(x):'');} };
const base = 990000 + (Date.now()%9000)*10;
let i = 0, paused = null, statsSkipped = false, startedRun = null;
// 不断制造写入（新玩家 + 购买），观察各级保护
while (i < 400) {
  const uid = base + i++;
  await api(uid, '/api/me');
  const g = await api(uid, '/api/stats/game'); if (g.skipped) statsSkipped = true;
  const st = await api(uid, '/api/run/start', { mode: 'casual' });
  if (!st.ok && st.error === 'lb_paused') { paused = await health(); break; }
  if (!startedRun) startedRun = { uid, st };
  await api(uid, '/api/shop/buy', { productId: 'item.undo.5' });
}
ok('non-essential stats stopped first (before new runs)', statsSkipped);
ok('new ranked runs paused at ~70% of daily writes', paused && paused.writes / paused.writeLimit >= 0.7, paused);
const q = await health();
// 已经开始的局（拿到局票）仍可提交第一段——直到 85%
const r = await api(startedRun.uid, '/api/run/sync', { token: startedRun.st.token, from: 0, moves: 'D', device: 'd' });
ok('already-started run can still sync between 70% and 85%', q.writes / q.writeLimit < 0.85 ? r.ok || r.error === 'bad_move' : r.error === 'lb_paused', { r, q });
const buy = await api(base, '/api/shop/buy', { productId: 'item.undo.1' });
ok('purchases never blocked by quota guard', buy.ok, buy);
const me = await api(base + 999, '/api/me');
ok('player assets (/api/me, welcome gift) still work', me.ok && me.inv && me.inv.undo >= 0, me);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
