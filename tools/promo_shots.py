# 宣传截图：从真实游戏自动截图（统一 1170×2532 = iPhone 390×844 @3x，无任何文字叠加，方便 GPT 排版）
# 用法（仓库根目录先运行 python3 -m http.server 8765）：
#   python3 tools/promo_shots.py <输出文件夹> [en zh-CN ...]
# 说明：
#   * 画面全部来自真实游戏代码；棋盘是写入存档的一个中盘局面（同一局面用于各个皮肤，方便对比）。
#   * 不需要服务器：本脚本不截排行榜（排行榜的演示截图见 promo_lb_demo.py，并且必须标注“演示数据”）。
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else 'promo'
LANGS = sys.argv[2:] or ['en', 'zh-CN']
URL = 'http://localhost:8765/'
BOARD = [[2, 4, 8, 2], [16, 32, 64, 4], [512, 256, 128, 8], [1024, 2048, 16, 2]]
OWNED = ['skin.littledays', 'skin.millennium', 'skin.heisei', 'skin.showa', 'skin.romance',
         'mascot.nono', 'mascot.momo', 'mascot.kurosawa', 'mascot.akina', 'mascot.leon', 'mascot.koyuki']
# (文件名, 皮肤, 看板娘/看板郎, 外观, 深浅色)
SCENES = [
    ('01_classic_nono', 'classic', 'f', 'nono/default', 'light'),
    ('02_millennium_koyuki', 'millennium', 'f', 'koyuki/default', 'light'),
    ('03_heisei_kurosawa', 'heisei', 'f', 'kurosawa/heisei', 'light'),
    ('04_showa_akina', 'showa', 'f', 'akina/default', 'light'),
    ('05_romance_leon', 'romance', 'm', 'leon/default', 'light'),
    ('06_littledays_momo', 'littledays', 'm', 'momo/default', 'light'),
    ('07_neon_rin', 'neon', 'm', 'rin/default', 'dark'),
    ('08_glass_pepper', 'glass', 'f', 'pepper/default', 'dark'),
    ('09_classic_dark_bolt', 'classic', 'm', 'bolt/default', 'dark'),
]

def init_script(lang, skin, side, look, scheme, extra=None):
    save = {'v': 3, 'engine': 1, 'theme': 'classic', 'gameId': 'promo', 'seed': 1, 'rng': 1, 'log': '', 'assisted': True,
            'meta': {'t0': int(time.time() * 1000)}, 'g': BOARD, 'score': 26840, 'best': 31220, 'won': True, 'keep': True,
            'over': False, 'undos': 3, 'prev': None, 'at': int(time.time() * 1000)}
    st = {'lang': lang, 'skin': skin, 'scheme': scheme, 'mascotSide': side, 'eaClosed': True, 'motion': 1, 'sound': False}
    st['mascotF' if side == 'f' else 'mascotM'] = look
    st['mascotM' if side == 'f' else 'mascotF'] = 'rin/default' if side == 'f' else 'nono/default'
    data = {'so2048_settings': st, 'so2048_save_classic': save, 'so2048_owned': OWNED, 'so2048_inv': {'undo': 5},
            'so2048_ach': ['g_combo3', 'g_combo4', 'g_combo6', 'g_speed128', 'g_speed512', 'g_score10k', 'g_games10', 'g_pure1024',
                           'classic_first', 'classic_128', 'classic_512', 'classic_2048'], 'so2048_stats': {'games': 12}}
    if extra: data.update(extra)
    sets = ''.join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(json.dumps(v))});" for k, v in data.items())
    return f"if(!sessionStorage.p){{sessionStorage.p=1;localStorage.clear();{sets}}}"

async def shoot(b, path, script, after=None, wait=2600):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3)
    await ctx.route('**/telegram-web-app.js', lambda r: r.abort())
    await ctx.add_init_script(script)
    pg = await ctx.new_page()
    await pg.goto(URL); await pg.wait_for_timeout(wait)
    if after: await after(pg)
    await pg.evaluate("document.querySelectorAll('.toast').forEach(t => t.remove())")
    await pg.screenshot(path=path)
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for lang in LANGS:
            d = os.path.join(OUT, lang); os.makedirs(d, exist_ok=True)
            for name, skin, side, look, scheme in SCENES:
                await shoot(b, f'{d}/{name}.png', init_script(lang, skin, side, look, scheme))
                print(lang, name)
            # 角色商店 / 皮肤商店 / 成就页
            async def shop(tab):
                async def f(pg):
                    await pg.click('#btnShop'); await pg.wait_for_timeout(900)
                    await pg.click(f'#shopTabs button:nth-child({tab})'); await pg.wait_for_timeout(1200)
                    if tab == 2:   # 角色页：滚到原创立绘角色（跳过免费果冻角色）
                        await pg.evaluate("(() => { const h = [...document.querySelectorAll('#shopBody .region-head')][1]; if (h) h.scrollIntoView(); })()")
                        await pg.wait_for_timeout(900)
                return f
            fresh = {'so2048_owned': []}   # 商店截图用新账号：显示价格而不是“已拥有”
            await shoot(b, f'{d}/10_characters.png', init_script(lang, 'classic', 'f', 'nono/default', 'light', fresh), await shop(2))
            await shoot(b, f'{d}/11_skins.png', init_script(lang, 'classic', 'f', 'nono/default', 'light', fresh), await shop(3))
            async def achv(pg): await pg.click('#btnAch'); await pg.wait_for_timeout(1200)
            await shoot(b, f'{d}/12_achievements.png', init_script(lang, 'millennium', 'f', 'koyuki/default', 'light'), achv)
            print(lang, 'pages')
        await b.close()

asyncio.run(main())
