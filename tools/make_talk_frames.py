# 生成说话口型帧：把“张嘴/闭嘴”的嘴部从另一张表情移植过来，输出 <表情>_talk.webp
# 用法（仓库根目录）：python3 tools/make_talk_frames.py
import cv2, numpy as np, json
from PIL import Image
# 角色: (嘴部框 x0,y0,x1,y1（以 normal 为准，略大于张嘴范围）, normal 说话时借谁的嘴, happy 说话时借谁的嘴)
# 第 4 项 True = 手动框（不自动检测；用于自动检测会跑偏的角色）
SPEC = {
  'nono':   ((382, 388, 446, 432), 'happy', 'normal', False),
  'momo':   ((362, 400, 462, 464), 'happy', 'normal', True),
  'koyuki': ((330, 366, 382, 404), 'happy', 'normal', False),
  'akina':  ((246, 317, 306, 360), 'happy', 'normal', True),
  'leon':   ((188, 208, 266, 244), 'surprised', 'surprised', True),
}
def load(c, e): return np.asarray(Image.open(f'assets/mascots/{c}/{e}.webp').convert('RGBA')).astype(np.float32)
def local_offset(tgt, src, box, search=10, ring=22):
    # 用嘴部外圈（下巴、脸颊、鼻子）对齐，排除嘴本身
    x0, y0, x1, y1 = box
    X0, Y0, X1, Y1 = x0 - ring, y0 - ring, x1 + ring, y1 + ring
    g = lambda a: cv2.cvtColor(a[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    T = g(tgt)[Y0:Y1, X0:X1]
    mask = np.ones_like(T, np.uint8); mask[ring:ring + (y1 - y0), ring:ring + (x1 - x0)] = 0
    S = g(src)[Y0 - search:Y1 + search, X0 - search:X1 + search]
    r = cv2.matchTemplate(S, T, cv2.TM_SQDIFF, mask=mask)
    _, _, loc, _ = cv2.minMaxLoc(r)
    return loc[0] - search, loc[1] - search
def auto_box(tgt, src, box, grow=(30, 22), pad=6):
    # 在大致嘴部附近比较两张图的差异，差异区域 = 两种嘴型合起来的范围
    x0, y0, x1, y1 = box
    X0, Y0, X1, Y1 = x0 - grow[0], y0 - 4, x1 + grow[0], y1 + grow[1]
    g = lambda a: cv2.cvtColor(a[..., :3].astype(np.uint8), cv2.COLOR_RGB2GRAY).astype(np.float32)
    d = cv2.GaussianBlur(np.abs(g(tgt)[Y0:Y1, X0:X1] - g(src)[Y0:Y1, X0:X1]), (5, 5), 0)
    m = (d > 22).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    if n <= 1: return box
    i = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
    bx, by, bw, bh = st[i, :4]
    return (X0 + bx - pad, Y0 + by - pad, X0 + bx + bw + pad, Y0 + by + bh + pad)
def transplant(tgt, src, box, manual=False):
    dx, dy = local_offset(tgt, src, box)
    sh = np.roll(np.roll(src, -dy, 0), -dx, 1)          # 先把来源图按局部偏移对齐
    if not manual: box = auto_box(tgt, sh, box)
    x0, y0, x1, y1 = box
    out = tgt.copy()
    patch = sh[y0:y1, x0:x1].copy()
    # 肤色校正：让移植块外圈的平均颜色与目标一致（两张表情的上色常有细微色差）
    r = 8
    ring_t = np.concatenate([tgt[y0 - r:y0, x0:x1].reshape(-1, 4), tgt[y1:y1 + r, x0:x1].reshape(-1, 4), tgt[y0:y1, x0 - r:x0].reshape(-1, 4), tgt[y0:y1, x1:x1 + r].reshape(-1, 4)])
    ring_s = np.concatenate([sh[y0 - r:y0, x0:x1].reshape(-1, 4), sh[y1:y1 + r, x0:x1].reshape(-1, 4), sh[y0:y1, x0 - r:x0].reshape(-1, 4), sh[y0:y1, x1:x1 + r].reshape(-1, 4)])
    patch[..., :3] += (np.median(ring_t[:, :3], 0) - np.median(ring_s[:, :3], 0))
    h, w = y1 - y0, x1 - x0
    yy, xx = np.mgrid[0:h, 0:w]
    d = ((xx - w / 2) / (w / 2)) ** 2 + ((yy - h / 2) / (h / 2)) ** 2
    m = np.clip((1.15 - d) / .45, 0, 1)[..., None]       # 椭圆羽化遮罩，边缘柔和过渡
    out[y0:y1, x0:x1] = patch * m + out[y0:y1, x0:x1] * (1 - m)
    return out, (dx, dy, box)
if __name__ == '__main__':
    for c, (box, n_src, h_src, manual) in SPEC.items():
        for expr, src in [('normal', n_src), ('happy', h_src)]:
            img, off = transplant(load(c, expr), load(c, src), box, manual)
            Image.fromarray(img.clip(0, 255).astype(np.uint8), 'RGBA').save(f'assets/mascots/{c}/{expr}_talk.webp', 'WEBP', quality=90, alpha_quality=100, method=6)
            print(c, expr, '<- mouth from', src, 'offset', off)
        p = f'assets/mascots/{c}/character.json'; ch = json.load(open(p, encoding='utf-8'))
        ch['looks'][0]['layers'] = {'talk': ['normal', 'happy']}
        json.dump(ch, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
