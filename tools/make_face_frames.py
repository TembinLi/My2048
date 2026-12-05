# 眨眼帧 + 说话口型帧（v0.4.14）
# 输入：GPT 在原图上“只改眼睛/嘴”的图（闭眼、张嘴可以画在同一张里），工具把眼睛和嘴分开取：
#   眼睛部分 → <表情>_blink.webp     嘴部分 → <表情>_talk.webp
# 用法（仓库根目录）：python3 tools/make_face_frames.py <素材文件夹>
#   素材文件夹结构见下方 JOBS 的路径（与老板上传的压缩包解压后一致）
import sys, json, cv2, numpy as np
from PIL import Image
sys.path.insert(0, 'tools')
from make_talk_frames import transplant

# (角色, 表情, 素材相对路径, 取哪些部分 e=眼睛 m=嘴, 备注)
JOBS = [
  ('akina',  'normal',    'akina_eyes/normal_close_eyes.png',    'e'),
  ('akina',  'happy',     'akina_eyes/happy_close_eyes.png',     'e'),
  ('akina',  'thinking',  'akina_more/thinking_close_eyes.png',  'em'),
  ('akina',  'sad',       'akina_more/sad_close_eyes.png',       'em'),
  ('akina',  'smug',      'akina_more/smug_close_eyes.png',      'em'),
  ('akina',  'surprised', 'akina_more/surprised_close_eyes.png', 'em'),   # 原图张嘴、新图闭嘴：反过来一样能张合
  ('koyuki', 'normal',    'koyuki/normal_close_eyes.png',        'e'),
  ('koyuki', 'thinking',  'koyuki/thinking_close_eyes.png',      'em'),
  ('koyuki', 'sad',       'koyuki/sad_close_eyes.png',           'em'),
  ('koyuki', 'surprised', 'koyuki/surprised_close_eyes.png',     'e'),
  ('leon',   'normal',    'leon/normal.png',                     'em'),
  ('leon',   'thinking',  'leon/thinking.png',                   'em'),
  ('leon',   'surprised', 'leon/surprised.png',                  'em'),
  ('leon',   'sad',       'leon/sad.png',                        'm'),
  ('leon',   'smug',      'leon/smug.png',                       'em'),
  ('kurosawa', 'normal',  'kurosawa/normal_close_eyes_open_mouth.png', 'em'),
  ('kurosawa', 'happy',   'kurosawa/happy_open_eyes_open_mouth.png',   'm'),
  # 黑泽头是歪的，眼睛和嘴离得近、自动分组会混在一起 → 手动给出眼睛框/嘴框（原图坐标）
  # 素材是 1086×1448 黑底：自动缩放，并沿用原图透明度
  ('kurosawa', 'thinking',  'kurosawa2/thinking.png',  'em', {'e': (170, 155, 302, 232), 'm': (243, 238, 280, 274)}),
  ('kurosawa', 'surprised', 'kurosawa2/surprised.png', 'em', {'e': (170, 160, 300, 240), 'm': (240, 234, 276, 265)}),   # 闭眼 + 闭嘴（原图张嘴）
  ('kurosawa', 'sad',       'kurosawa2/sad.png',       'm',  {'m': (190, 275, 224, 301)}),
  ('kurosawa', 'smug',      'kurosawa2/smug.png',      'em', {'e': (175, 160, 302, 214), 'm': (231, 241, 273, 279)}),
]
# 重画（不是在原图上改）的素材：整体对齐后只移植嘴，嘴部大致位置（原图坐标）
# （v0.4.14 试过黑泽的重画版：脸型与原图不同，移植效果不好，已弃用。需要在原图上改的版本。）
REDRAW = []

def load(c, e): return np.asarray(Image.open(f'assets/mascots/{c}/{e}.webp').convert('RGBA')).astype(np.float32)
def save(a, c, name): Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA').save(f'assets/mascots/{c}/{name}.webp', 'WEBP', quality=90, alpha_quality=100, method=6)
gray = lambda a: cv2.cvtColor(a[..., :3].clip(0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)

def parts(base, src):
    """比较两张已对齐的图，把差异分成“眼睛”和“嘴”两组遮罩。嘴 = 最靠下、位于两眼之间下方的一块。"""
    d = cv2.GaussianBlur(np.abs(gray(base) - gray(src)) + np.abs(base[..., 3] - src[..., 3]), (5, 5), 0)
    d[base[..., 3] < 200] = 0                                 # 只看人物本身，背景差异（黑底/透明）不算
    m = (d > 28).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    m = cv2.dilate(m, np.ones((9, 9), np.uint8))            # 把一只眼睛的睫毛/眼线连成一块
    n, lab, st, cen = cv2.connectedComponentsWithStats(m, 8)
    comps = [i for i in range(1, n) if st[i, cv2.CC_STAT_AREA] > 60]
    if not comps: return None, None
    comps.sort(key=lambda i: cen[i][1])
    # 眼睛：最上面那一组（纵向相差不超过最大块高度的 0.8）；嘴：其余中最大的一块
    top = cen[comps[0]][1]; tol = max(st[i, cv2.CC_STAT_HEIGHT] for i in comps) * .8
    eyes = [i for i in comps if cen[i][1] - top <= tol]
    rest = [i for i in comps if i not in eyes]
    mouth = [max(rest, key=lambda i: cen[i][1])] if rest else []      # 嘴 = 最靠下的一块
    eyes += [i for i in rest if i not in mouth and cen[i][1] < cen[mouth[0]][1] - 8]   # 其余在嘴上方的（另一只眼）也算眼睛
    # 只有一组差异时：看位置——低于脸中段视为嘴（如只改了嘴的 sad）
    if not rest and len(eyes) == 1:
        ys = np.where(base[..., 3] > 128)[0]; mid = ys.min() + .45 * (ys.max() - ys.min())
        if cen[eyes[0]][1] > mid: mouth, eyes = eyes, []
    mk = lambda ids: np.isin(lab, ids).astype(np.float32) if ids else None
    return mk(eyes), mk(mouth)

def boxed(base, src, B):
    """手动框：框内的差异 = 该部分。"""
    d = cv2.GaussianBlur(np.abs(gray(base) - gray(src)), (5, 5), 0); d[base[..., 3] < 200] = 0
    m = cv2.dilate((d > 22).astype(np.uint8), np.ones((7, 7), np.uint8)).astype(np.float32)
    def cut(b):
        if not b: return None
        x0, y0, x1, y1 = b; z = np.zeros_like(m); z[y0:y1, x0:x1] = m[y0:y1, x0:x1]; return z
    return cut(B.get('e')), cut(B.get('m'))

def blend(base, src, mask):
    m = cv2.GaussianBlur(cv2.dilate(mask, np.ones((5, 5), np.uint8)), (0, 0), 3)[..., None]
    return src * m + base * (1 - m)

def main(root):
    made = {}
    for c, e, path, want, *boxes in JOBS:
        base = load(c, e)
        im = Image.open(f'{root}/{path}').convert('RGBA')
        if im.size != (base.shape[1], base.shape[0]):   # 同比例的大图（如 GPT 输出 1086×1448）→ 缩到原图尺寸
            assert abs(im.width / im.height - base.shape[1] / base.shape[0]) < .01, (c, e, im.size)
            im = im.resize((base.shape[1], base.shape[0]), Image.LANCZOS)
        src = np.asarray(im).astype(np.float32)
        if src[..., 3].min() > 250: src[..., 3] = base[..., 3]   # 没有透明背景：沿用原图的透明度（只取脸部）
        me, mm = boxed(base, src, boxes[0]) if boxes else parts(base, src)
        if 'e' in want and me is not None: save(blend(base, src, me), c, e + '_blink'); made.setdefault(c, {}).setdefault('blink', []).append(e)
        if 'm' in want and mm is not None: save(blend(base, src, mm), c, e + '_talk');  made.setdefault(c, {}).setdefault('talk', []).append(e)
        print(c, e, 'eyes' if me is not None else '-', 'mouth' if mm is not None else '-')
    # 重画素材：SIFT 整体对齐（含旋转）→ 嘴部局部对位 + 肤色校正 + 羽化
    exec(open('tools/align_portraits.py').read().split('def process(')[0], ns := {})
    for c, e, path, box in REDRAW:
        base = load(c, e).astype(np.uint8)
        src = np.asarray(Image.open(f'{root}/{path}').convert('RGBA'))
        k1, d1 = ns['sift'].detectAndCompute(ns['gray8'](base), ns['head_mask'](base, .55))
        k2, d2 = ns['sift'].detectAndCompute(ns['gray8'](src), ns['head_mask'](src, .55))
        good = [a for a, b in cv2.BFMatcher().knnMatch(d2, d1, k=2) if a.distance < .75 * b.distance]
        M, _ = cv2.estimateAffinePartial2D(np.float32([k2[g.queryIdx].pt for g in good]), np.float32([k1[g.trainIdx].pt for g in good]), method=cv2.RANSAC, ransacReprojThreshold=3)
        w = cv2.warpAffine(src, M, (base.shape[1], base.shape[0]), flags=cv2.INTER_CUBIC, borderValue=(0, 0, 0, 0))
        out, info = transplant(base.astype(np.float32), w.astype(np.float32), box, manual=False)
        save(out, c, e + '_talk'); made.setdefault(c, {}).setdefault('talk', []).append(e)
        print(c, e, 'redraw mouth', info)
    # 写回 character.json：layers.talk / layers.blink（合并已有的 normal/happy 口型）
    for c, L in made.items():
        p = f'assets/mascots/{c}/character.json'; d = json.load(open(p, encoding='utf-8'))
        lk = d['looks'][0]; ly = lk.setdefault('layers', {})
        old = ly.get('talk') if isinstance(ly.get('talk'), list) else []
        order = ['normal', 'happy', 'thinking', 'surprised', 'sad', 'smug']
        for k in ('talk', 'blink'):
            s = set(L.get(k, [])) | (set(old) if k == 'talk' else set(ly.get('blink') or []))
            if s: ly[k] = [x for x in order if x in s]
        json.dump(d, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
        print(c, ly)

if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'face_src')
