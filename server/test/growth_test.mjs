// v0.5.1 测试：推广来源（只记首次）、取消订单、取消与付款同时发生仍正常发货、增长统计、Stars 余额
import crypto from 'node:crypto';
const TOKEN='123456:TEST_TOKEN_abcdef', B=process.env.BASE||'http://127.0.0.1:8787', SECRET='hook_secret_123';
const sign = (uid, start) => { const p={auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid,first_name:'G'+uid})}; if (start) p.start_param=start;
  const s=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest(); p.hash=crypto.createHmac('sha256',s).update(Object.keys(p).sort().map(k=>`${k}=${p[k]}`).join('\n')).digest('hex'); return new URLSearchParams(p).toString(); };
const api = async (uid, path, body={}, start) => (await fetch(B+path,{method:'POST',headers:{'Content-Type':'application/json','X-Init-Data':sign(uid,start)},body:JSON.stringify(body)})).json();
const hook = async u => (await fetch(B+'/tg/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':SECRET},body:JSON.stringify(u)})).status;
const adm = async (path, body) => (await fetch(B+path,{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Key':'admin-secret'},body:JSON.stringify(body||{})})).json();
let pass=0, fail=0; const ok=(n,c,x)=>{ if(c){pass++;console.log('✅',n);} else {fail++;console.log('❌',n,x!==undefined?JSON.stringify(x):'');} };
const base = 970000 + (Date.now()%20000)*3, TESTER = 777001;
// 1) 来源
await api(base+1, '/api/me', {}, 'reddit');
await api(base+1, '/api/me', {}, 'x_post2');             // 老玩家换链接进来：不覆盖首次来源
await api(base+2, '/api/me', {}, 'sh_daily');
await api(base+3, '/api/me');                             // 无参数 = direct
await api(base+4, '/api/me', {}, 'bad param!');           // 非法参数 = direct
let g = await adm('/api/admin/growth');
const cnt = k => ((g.sources || []).find(s => s.src === k) || {}).n || 0;
ok('first source recorded (reddit), not overwritten by later link', cnt('reddit') >= 1 && cnt('x_post2') === 0, g.sources);
ok('share source recorded', cnt('sh_daily') >= 1, g.sources);
ok('no/invalid param → direct', cnt('direct') >= 2, g.sources);
ok('retention rows include today cohort (d1 pending = null)', g.retention.length >= 1 && g.retention[0].d1 === null, g.retention[0]);
// 2) 取消订单
await api(TESTER, '/api/me');
let d = await api(TESTER, '/api/shop/buy', { productId: 'item.undo.test', title: 'Undo' });
await api(TESTER, '/api/order/cancel', { orderId: d.orderId });
let o = await api(TESTER, '/api/order', { orderId: d.orderId });
ok('cancelled in payment window → status cancelled', o.status === 'cancelled', o);
const other = await api(base+1, '/api/order/cancel', { orderId: d.orderId });
// 3) 取消与付款同时发生：Telegram 仍然通知付款成功 → 必须发货
const before = (await api(TESTER, '/api/me')).inv.undo;
await hook({update_id:9, message:{message_id:9, from:{id:TESTER}, chat:{id:TESTER}, successful_payment:{currency:'XTR', total_amount:1, invoice_payload:d.orderId, telegram_payment_charge_id:'CH_RACE_'+Date.now()}}});
o = await api(TESTER, '/api/order', { orderId: d.orderId });
ok('payment arriving after cancel is still fulfilled → paid', o.status === 'paid' && o.inv.undo === before + 1, { o, before });
await api(TESTER, '/api/order/cancel', { orderId: d.orderId });
o = await api(TESTER, '/api/order', { orderId: d.orderId });
ok('cancel cannot downgrade a paid order', o.status === 'paid', o);
// 4) 取消后再用同一发票付款 → 付款前确认拒绝（不扣钱）
const d2 = await api(TESTER, '/api/shop/buy', { productId: 'item.undo.test', title: 'Undo' });
await api(TESTER, '/api/order/cancel', { orderId: d2.orderId });
await hook({update_id:10, pre_checkout_query:{id:'pq_c', from:{id:TESTER}, currency:'XTR', total_amount:1, invoice_payload:d2.orderId}});
const fs = await import('node:fs');
const calls = fs.readFileSync('/tmp/tgmock/calls.jsonl','utf8').trim().split('\n').map(JSON.parse).filter(c => c.method === 'answerPreCheckoutQuery');
const last = calls.pop();
ok('paying a cancelled invoice is rejected before charge', last.body.pre_checkout_query_id === 'pq_c' && last.body.ok === false, last.body);
// 5) Stars 余额
const sb = await adm('/api/admin/star-balance');
ok('bot star balance endpoint', sb.ok && sb.balance && sb.balance.amount === 1, sb);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
