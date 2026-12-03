/* So 2048! · Canvas 粒子引擎
 * 一个画布画所有粒子，比一个个网页元素轻得多（iPhone 的 Telegram 内也流畅）。
 * 只在有粒子时运行动画循环，空闲时不耗电。
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const RAINBOW = ['#ff5c8a', '#ffb648', '#ffe14d', '#62e38b', '#4fd2ff', '#7a8cff', '#c77dff'];
  const TAU = Math.PI * 2;

  S.createParticles = function (host) {
    const cv = document.createElement('canvas');
    cv.className = 'fxc';
    host.appendChild(cv);
    const g = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, raf = 0, last = 0, glow = false, pad = 0;
    const ps = [], waves = [];

    // 画布比棋盘四周各大出 pad，粒子飞出棋盘也不会被截断
    function resize(w, h) {
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      pad = Math.round(Math.min(w, h) * .35);
      W = w + pad * 2; H = h + pad * 2;
      cv.style.left = -pad + 'px'; cv.style.top = -pad + 'px';
      w = W; h = H;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px'; cv.style.height = h + 'px';
    }
    function start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }

    function star(x, y, r) {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, rr = i % 2 ? r * .38 : r;
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    }

    function tick(now) {
      const dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = glow ? 'lighter' : 'source-over';
      for (let i = waves.length - 1; i >= 0; i--) {
        const w = waves[i]; w.t += dt;
        const k = w.t / w.life;
        if (k >= 1) { waves.splice(i, 1); continue; }
        g.globalAlpha = (1 - k) * .8;
        g.strokeStyle = w.color; g.lineWidth = Math.max(1, w.width * (1 - k));
        g.beginPath(); g.arc(w.x, w.y, w.r0 + (w.r1 - w.r0) * (1 - Math.pow(1 - k, 3)), 0, TAU); g.stroke();
      }
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i]; p.t += dt;
        if (p.t >= p.life) { ps.splice(i, 1); continue; }
        p.vx *= Math.pow(p.drag, dt * 60); p.vy = p.vy * Math.pow(p.drag, dt * 60) + p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const k = p.t / p.life;
        g.globalAlpha = k < .7 ? 1 : 1 - (k - .7) / .3;
        g.fillStyle = p.color;
        const s = p.size * (p.shape === 2 ? (.6 + .4 * Math.abs(Math.sin(p.t * 14))) : 1 - k * .4);
        if (p.shape === 0) { g.beginPath(); g.arc(p.x, p.y, s * .5, 0, TAU); g.fill(); }
        else if (p.shape === 1) { g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-s * .5, -s * .3, s, s * .6); g.restore(); }
        else star(p.x, p.y, s);
      }
      g.globalAlpha = 1;
      if (ps.length || waves.length) raf = requestAnimationFrame(tick);
      else { raf = 0; g.clearRect(0, 0, W, H); }
    }

    return {
      resize,
      set glow(v) { glow = v; },
      /* 爆开一团粒子
       * o.n 数量 · o.colors 颜色数组或单色 · o.speed 初速度(像素/秒) · o.size 大小
       * o.grav 重力 · o.stars 星星数量 · o.shapes 允许的形状 [0圆,1纸片,2星] */
      burst(x, y, o = {}) {
        x += pad; y += pad;
        const n = o.n || 20, cols = Array.isArray(o.colors) ? o.colors : [o.colors || RAINBOW[0]];
        const sp = o.speed || 260, size = o.size || 6, shapes = o.shapes || [0, 1];
        for (let i = 0; i < n; i++) {
          const a = Math.random() * TAU, v = sp * (.35 + Math.random() * .85);
          ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .25, grav: o.grav != null ? o.grav : 620, drag: .93,
                    t: 0, life: .42 + Math.random() * .43, size: size * (.55 + Math.random() * .8),
                    color: cols[(Math.random() * cols.length) | 0], shape: shapes[(Math.random() * shapes.length) | 0],
                    rot: Math.random() * TAU, vr: (Math.random() - .5) * 18 });
        }
        for (let i = 0; i < (o.stars || 0); i++) {
          const a = Math.random() * TAU, v = sp * (.2 + Math.random() * .5);
          ps.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * .15, grav: 120, drag: .9, t: 0, life: .7 + Math.random() * .4,
                    size: size * (.9 + Math.random() * .7), color: '#fff8d0', shape: 2, rot: 0, vr: 0 });
        }
        start();
      },
      wave(x, y, o = {}) {
        waves.push({ x: x + pad, y: y + pad, t: 0, life: o.life || .45, r0: o.r0 || 10, r1: o.r1 || 80, width: o.width || 5, color: o.color || '#fff' });
        start();
      },
      RAINBOW,
    };
  };
})(window.So2048);
