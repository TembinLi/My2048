// v0.5.0 支付加固测试：对账补发、履约幂等（同一流水号只发一次）
import crypto from 'node:crypto';
import fs from 'node:fs';
const TOKEN='123456:TEST_TOKEN_abcdef', B=process.env.BASE||'http://127.0.0.1:8787', SECRET='hook_secret_123';
const sign = uid => { const p={auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid,first_name:'U'+uid})};
  const s=crypto.createHmac('sha256','WebAppData').update(TOKEN).digest(); p.hash=crypto.createHmac('sha256',s).update(Object.keys(p).sort().map(k=>`${k}=${p[k]}`).join('\n')).digest('hex'); return new URLSearchParams(p).toString(); };
const api = async (uid, path, body={}) => (await fetch(B+path,{method:'POST',headers:{'Content-Type':'application/json','X-Init-Data':sign(uid)},body:JSON.stringify(body)})).json();
const hook = async u => (await fetch(B+'/tg/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':SECRET},body:JSON.stringify(u)})).status;
const adm = async (path, body) => (await fetch(B+path,{method:'POST',headers:{'Content-Type':'application/json','X-Admin-Key':'admin-secret'},body:JSON.stringify(body||{})})).json();
let pass=0, fail=0; const ok=(n,c,x)=>{ if(c){pass++;console.log('✅',n);} else {fail++;console.log('❌',n,x!==undefined?JSON.stringify(x):'');} };
const TESTER=777001;
fs.mkdirSync('/tmp/tgmock',{recursive:true});
await api(TESTER,'/api/me');
// 1) 付款成功但推送丢失 → 对账发现 → 补发
const d = await api(TESTER,'/api/shop/buy',{productId:'mascot.momo',title:'Momo'});
ok('stars order created', d.ok && d.mode==='stars', d);
const charge='CHARGE_LOST_'+Date.now();
fs.writeFileSync('/tmp/tgmock/star_tx.json', JSON.stringify([
  { id: charge, amount: 49, date: Math.floor(Date.now()/1000), source: { type:'user', user:{id:TESTER}, invoice_payload: d.orderId } },
  { id: 'REFUND_X', amount: 10, date: 1, receiver: { type:'user' } },
]));
let r = await adm('/api/admin/reconcile', {});
ok('reconcile finds the unfulfilled payment', r.ok && r.missing.length===1 && r.missing[0].charge===charge && r.missing[0].found, r);
let me = await api(TESTER,'/api/me');
ok('not granted before fix', !me.owned.includes('mascot.momo'), me.owned);
r = await adm('/api/admin/reconcile', { fix:true });
ok('reconcile fix grants it', r.missing[0] && r.missing[0].result==='granted', r);
me = await api(TESTER,'/api/me');
ok('player now owns mascot.momo', me.owned.includes('mascot.momo'), me.owned);
r = await adm('/api/admin/reconcile', {});
ok('reconcile again → nothing missing', r.missing.length===0, r);
// 2) 迟到的 Telegram 推送（同一流水号）→ 不重复发货
const inv0 = me.inv.undo;
await hook({update_id:1, message:{message_id:1, from:{id:TESTER}, chat:{id:TESTER}, successful_payment:{currency:'XTR', total_amount:49, invoice_payload:d.orderId, telegram_payment_charge_id:charge}}});
const o = await api(TESTER,'/api/order',{orderId:d.orderId});
ok('late webhook for reconciled payment → order paid, no double grant', o.status==='paid' && o.inv.undo===inv0, o);
// 3) 道具类：同一流水号重复推送只加一次
const d2 = await api(TESTER,'/api/shop/buy',{productId:'item.undo.test',title:'Undo'});
const before = (await api(TESTER,'/api/me')).inv.undo, ch2='CHARGE_ITEM_'+Date.now();
const sp = {update_id:2, message:{message_id:2, from:{id:TESTER}, chat:{id:TESTER}, successful_payment:{currency:'XTR', total_amount:1, invoice_payload:d2.orderId, telegram_payment_charge_id:ch2}}};
const s1 = await hook(sp), s2 = await hook(sp), s3 = await hook(sp);
const after = (await api(TESTER,'/api/me')).inv.undo;
ok('item payment ×3 notifications → +1 only, all answered 200', after===before+1 && s1===200 && s2===200 && s3===200, {before, after, s1, s2, s3});
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail?1:0);
