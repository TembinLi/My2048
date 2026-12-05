# 排行榜“演示数据”截图：在本地测试服务器上造一批演示成绩，截图后在角上打上「演示数据 · Demo data」标记。
# 这些成绩不是真实玩家数据，只能作为界面示意使用（宣传时必须保留标记或注明“示意”）。
# 需要：python3 -m http.server 8765（仓库根目录）、server/test 下的 tg_mock.py + wrangler dev（8787）
# 用法：python3 tools/promo_lb_demo.py <输出文件夹> [en zh-CN]
import asyncio, json, hmac, hashlib, time, urllib.parse, urllib.request, sys, os, base64, subprocess
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1] if len(sys.argv) > 1 else 'promo'; LANGS = sys.argv[2:] or ['en', 'zh-CN']
TOKEN = '123456:TEST_TOKEN_abcdef'; PROD = 'https://so2048-api.tembinli888.workers.dev'; LOCAL = 'http://127.0.0.1:8787'
def init_data(user):
    p = {'auth_date': str(int(time.time())), 'query_id': 'AAH', 'user': json.dumps(user, separators=(',', ':'), ensure_ascii=False)}
    dcs = '\n'.join(f'{k}={p[k]}' for k in sorted(p))
    p['hash'] = hmac.new(hmac.new(b'WebAppData', TOKEN.encode(), hashlib.sha256).digest(), dcs.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(p)
def api(user, path, body):
    req = urllib.request.Request(LOCAL + path, data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'X-Init-Data': init_data(user)}, method='POST')
    with urllib.request.urlopen(req) as r: return json.loads(r.read())
# 用游戏引擎（node）生成真实可验证的对局日志
GEN = r"""
const fs=require('fs'),vm=require('vm');const ctx={window:{},crypto:globalThis.crypto};vm.createContext(ctx);
vm.runInContext(fs.readFileSync('core/engine.js','utf8'),ctx);const E=ctx.window.So2048;E.registerTheme({id:'classic'});const TH=E.themes.classic;
function heur(k){let e=0,m=0;for(let r=0;r<4;r++)for(let c=0;c<4;c++){const v=k[r][c]?Math.log2(k[r][c]):0;if(!v)e++;if(c<3){const w=k[r][c+1]?Math.log2(k[r][c+1]):0;m-=Math.max(0,w-v);}if(r<3){const w=k[r+1][c]?Math.log2(k[r+1][c]):0;m-=Math.max(0,v-w);}}return e*270+m*47+(k[3][0]?Math.log2(k[3][0])*30:0);}
function best(g){let bd=-1,bv=-1e18;for(const d of [0,1,2,3]){const m=new E.Game(TH,{});m.restore(g.serialize());m.spawn=()=>null;if(!m.move(d))continue;const k=m.keys();let s=0,n=0;
for(let r=0;r<4;r++)for(let c=0;c<4;c++)if(!k[r][c]){k[r][c]=2;let i=-1e9;for(const d2 of [0,1,2,3]){const q=new E.Game(TH,{});q.load(k);q.spawn=()=>null;if(q.move(d2))i=Math.max(i,heur(q.keys()));}s+=i;n++;k[r][c]=null;}
const v=n?s/n:heur(k);if(v>bv){bv=v;bd=d;}}return bd;}
const [seed,max]=process.argv.slice(1).map(Number);const g=new E.Game(TH,{});g.start(seed);for(let i=0;i<max;i++){const d=best(g);if(d<0||!g.move(d))break;}
process.stdout.write(g.log);
"""
def gen_log(seed, max_moves):
    return subprocess.run(['node', '-e', GEN, str(seed), str(max_moves)], capture_output=True, text=True, cwd='.').stdout
def b64u(b): return base64.urlsafe_b64encode(b).decode().rstrip('=')
def daily_seed(day): return int.from_bytes(hmac.new(('run:' + TOKEN).encode(), ('daily:' + day).encode(), hashlib.sha256).digest()[:4], 'big')
LOOKS = ['koyuki/default', 'akina/default', 'kurosawa/heisei', 'leon/default', 'nono/default', 'momo/default', 'rin/default', 'pepper/default']
def seed_demo():
    base = 990000000 + int(time.time()) % 100000 * 10
    for i, (n, look) in enumerate(zip([900, 780, 660, 560, 470, 380, 290, 200], LOOKS)):
        u = {'id': base + i, 'first_name': 'Demo'}
        api(u, '/api/me', {})
        st = api(u, '/api/run/start', {'mode': 'daily'})
        log = gen_log(st['seed'], n)
        for k in range(0, len(log), 1500):
            r = api(u, '/api/run/sync', {'token': st['token'], 'from': k, 'moves': log[k:k + 1500], 'device': 'demo', 'look': look, 'end': k + 1500 >= len(log)})
        print('demo player', i + 1, r.get('score'))
    return base
def tg_script(user):
    return ("window.Telegram={WebApp:{initData:%s,initDataUnsafe:{user:%s},platform:'ios',colorScheme:'light',version:'7.10',isVersionAtLeast:v=>parseFloat(v)<=7.10,"
            "ready(){},expand(){},onEvent(){},disableVerticalSwipes(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},BackButton:{show(){},hide(){},onClick(){}},"
            "HapticFeedback:{impactOccurred(){},notificationOccurred(){},selectionChanged(){}},openLink(){},openTelegramLink(){},openInvoice(){}}};") % (json.dumps(init_data(user)), json.dumps(user))
async def proxy(route):
    req = route.request; url = req.url.replace(PROD, LOCAL)
    h = {k: v for k, v in req.headers.items() if k.lower() in ('content-type', 'x-init-data')}
    def go():
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=req.post_data.encode() if req.post_data else None, headers=h, method=req.method)) as r: return r.status, r.read()
        except urllib.error.HTTPError as e: return e.code, e.read()
    st, body = await asyncio.to_thread(go)
    await route.fulfill(status=st, headers={'content-type': 'application/json', 'access-control-allow-origin': '*'}, body=body)
def stamp(path):
    im = Image.open(path).convert('RGB'); d = ImageDraw.Draw(im)
    try: f = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 36)
    except Exception: f = ImageFont.load_default()
    txt = '演示数据 · Demo data'; w = d.textlength(txt, font=f)
    d.rounded_rectangle([im.width - w - 70, 40, im.width - 24, 116], radius=22, fill=(220, 60, 60))
    d.text((im.width - w - 47, 52), txt, fill='white', font=f)
    im.save(path)
async def main():
    seed_demo()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in LANGS:
            d = os.path.join(OUT, 'demo_data', lang); os.makedirs(d, exist_ok=True)
            me = {'id': 991000000 + int(time.time()) % 1000, 'first_name': 'Me'}
            ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3)
            s = tg_script(me)
            async def tgjs(route, _req=None, s=s): await route.fulfill(status=200, content_type='text/javascript', body=s)
            await ctx.route('**/telegram-web-app.js', tgjs)
            await ctx.route(PROD + '/**', proxy)
            await ctx.add_init_script("if(!sessionStorage.p){sessionStorage.p=1;localStorage.clear();localStorage.setItem('so2048_settings',JSON.stringify({lang:%s,skin:'classic',mascotSide:'f',mascotF:'koyuki/default',eaClosed:true,sound:false}));localStorage.setItem('so2048_inv','{\"undo\":3}')}" % json.dumps(lang))
            pg = await ctx.new_page(); await pg.goto('http://localhost:8765/'); await pg.wait_for_timeout(2500)
            await pg.click('#btnLb'); await pg.wait_for_timeout(2500)
            await pg.evaluate("document.querySelectorAll('.toast').forEach(t => t.remove())")
            path = f'{d}/13_leaderboard_DEMO.png'; await pg.screenshot(path=path); stamp(path)
            print(lang, 'leaderboard demo'); await ctx.close()
        await b.close()
asyncio.run(main())
