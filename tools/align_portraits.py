# 半身立绘六表情对齐：清理格线碎屑 → SIFT+RANSAC 求缩放/位移（不足时用轮廓兜底）→ 裁 3:4、顶部留白、左右渐隐 → WebP
# 需要: pip install opencv-python-headless pillow numpy ；输入文件夹内为 normal/happy/thinking/surprised/sad/smug.png
import cv2, numpy as np, os, json, math
from PIL import Image
ORDER=['normal','happy','thinking','surprised','sad','smug']
def gray8(a):
    g=cv2.cvtColor(a[...,:3],cv2.COLOR_RGB2GRAY).astype(np.float32)
    bg=np.full_like(g,128.); al=a[...,3].astype(np.float32)/255.
    return (g*al+bg*(1-al)).astype(np.uint8)
def head_mask(a, frac=.5):
    H=a.shape[0]; ys,_=np.where(a[...,3]>128); m=np.zeros(a.shape[:2],np.uint8)
    m[ys.min():ys.min()+int(frac*H)]=255; m[a[...,3]<20]=0; return m
sift=cv2.SIFT_create(4000)
def clean(a):
    # 去掉裁切残留的格线和碎屑：只保留与人物主体相连的像素
    a=a.copy(); H,W=a.shape[:2]
    for y in range(int(.08*H)):                      # 顶部横贯全宽的行 = 裁切格线
        if (a[y,:,3]>8).sum()>.80*W: a[max(0,y-2):y+3,:,3]=0
    m=(a[...,3]>8).astype(np.uint8)
    n,lab,st,_=cv2.connectedComponentsWithStats(m,8)
    if n<=2: return a
    big=1+np.argmax(st[1:,cv2.CC_STAT_AREA]); keep=np.zeros(n,bool); keep[big]=True
    keep[1:]|=st[1:,cv2.CC_STAT_AREA]>st[big,cv2.CC_STAT_AREA]*.01
    # 细长的横线（高度很小、宽度很大）一律去掉
    keep[1:]&=~((st[1:,cv2.CC_STAT_HEIGHT]<=4)&(st[1:,cv2.CC_STAT_WIDTH]>40))
    a[...,3][~keep[lab]]=0
    return a
def sil_stats(a):
    H=a.shape[0]; al=a[...,3]>128; ys,_=np.where(al); y0=ys.min()
    band=al[y0+int(.12*H):y0+int(.30*H)]           # 头发/头部那一段的轮廓
    cols=np.where(band.any(axis=0))[0]
    return y0, (cols.min()+cols.max())/2, cols.max()-cols.min()
def silhouette(ref,cand):
    ry,rc,rw=sil_stats(ref); cy,cc,cw=sil_stats(cand)
    s=float(np.clip(rw/cw,.85,1.2))
    return s, rc-s*cc, ry-s*cy
def estimate(ref, cand):
    k1,d1=sift.detectAndCompute(gray8(ref),head_mask(ref)); k2,d2=sift.detectAndCompute(gray8(cand),head_mask(cand))
    m=cv2.BFMatcher().knnMatch(d2,d1,k=2); good=[a for a,b in m if a.distance<.75*b.distance]
    if len(good)<8: return None
    p2=np.float32([k2[g.queryIdx].pt for g in good]); p1=np.float32([k1[g.trainIdx].pt for g in good])
    M,inl=cv2.estimateAffinePartial2D(p2,p1,method=cv2.RANSAC,ransacReprojThreshold=4)
    if M is None: return None
    inl=inl.ravel().astype(bool); s=math.hypot(M[0,0],M[1,0]); ang=math.degrees(math.atan2(M[1,0],M[0,0]))
    t=(p1[inl]-s*p2[inl]).mean(axis=0)    # 只用缩放+平移（不旋转，保留表情的歪头）
    return s,float(t[0]),float(t[1]),int(inl.sum()),len(good),ang
def process(cid, src, out_h, top_pad=.045, fade=.06, keep_width=True):
    # keep_width=True：保留整幅宽度（头发宽的角色不会被切掉两侧），显示时会等比缩放、底部对齐
    out_dir=f'assets/mascots/{cid}'; os.makedirs(out_dir,exist_ok=True)
    imgs={k:clean(np.asarray(Image.open(f'{src}/{k}.png').convert('RGBA'))) for k in ORDER}
    ref=imgs['normal']; H,W=ref.shape[:2]; a=ref[...,3]; ys,_=np.where(a>128); ymin=ys.min()
    cx=int(np.mean(np.where(a[ymin:ymin+int(.3*H)]>128)[1]))
    rep={}; outs={}
    for k in ORDER:
        if k=='normal': s,tx,ty,ni,ng,ang=1.,0.,0.,0,0,0.
        else:
            r=estimate(ref,imgs[k]); 
            ok = r is not None and r[3] >= 25 and .85 < r[0] < 1.22 and abs(r[5]) < 10
            if ok: s,tx,ty,ni,ng,ang=r
            else:   # 兜底：用人物轮廓（头顶两侧宽度与中心）对齐
                s,tx,ty=silhouette(ref,imgs[k]); ni,ng,ang=-1,(r[3] if r else 0),0.
        sh=int(H*s); gap=H-(sh+ty)
        if gap>.03*H: ty+=gap-.03*H     # 底部空隙最多 3%（会被底部渐隐盖住）
        im=Image.fromarray(imgs[k]).resize((int(W*s),sh),Image.LANCZOS)
        big=Image.new('RGBA',(W+1000,H+1000),(0,0,0,0)); big.alpha_composite(im,(500+int(round(tx)),500+int(round(ty))))
        aligned=big.crop((500,500,500+W,500+H))
        cw=W if keep_width else int(H*.75); left=0 if keep_width else cx-cw//2; tp=int(top_pad*H)
        crop=Image.new('RGBA',(cw,H-tp),(0,0,0,0)); crop.alpha_composite(aligned.crop((max(0,left),0,min(W,left+cw),H-tp)),(max(0,-left),0))
        out=Image.new('RGBA',(cw,H),(0,0,0,0)); out.alpha_composite(crop,(0,tp))
        arr=np.asarray(out).astype(np.float32); F=int(fade*cw); ramp=np.ones(cw,np.float32); x=np.arange(F); ramp[:F]=x/F; ramp[-F:]=(x/F)[::-1]
        arr[...,3]*=ramp[None,:]
        out=Image.fromarray(arr.clip(0,255).astype(np.uint8),'RGBA'); out=out.resize((round(out_h*out.width/out.height),out_h),Image.LANCZOS)
        out.save(f'{out_dir}/{k}.webp','WEBP',quality=90,alpha_quality=100,method=6); outs[k]=out
        rep[k]=f's={s:.3f} dx={tx:+.0f} dy={ty:+.0f} inliers={ni}/{ng} rot={ang:+.1f}° {os.path.getsize(out_dir+"/"+k+".webp")//1024}KB'
    print(cid); [print('  ',k,v) for k,v in rep.items()]
    w=outs['normal'].width//2; h=outs['normal'].height//2
    sheet=Image.new('RGBA',(6*(w+4),h),(40,40,48,255))
    for i,k in enumerate(ORDER): sheet.alpha_composite(outs[k].resize((w,h)),(i*(w+4),0))
    # 叠加辅助线：normal 的眼睛高度
    sheet.convert('RGB').save(f'/tmp/aligned_{cid}.jpg'); print('preview: /tmp/aligned_%s.jpg' % cid)
if __name__ == '__main__':
    import sys
    if len(sys.argv) != 4: sys.exit('用法（在仓库根目录运行）: python3 tools/align_portraits.py <角色ID> <6张PNG所在文件夹> <输出高度，复古用480/512，2000年代用800>')
    process(sys.argv[1], sys.argv[2], int(sys.argv[3]))
