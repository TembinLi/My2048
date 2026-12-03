/* PCB 世界：从一颗电阻到完整计算机
 * 美术素材：把图片放进 themes/pcb/img/，命名为 2.webp、4.webp … 2048.webp，
 * 然后把下面的 IMAGES_READY 改成 true。缺失的图片会自动用 SVG 占位图代替。 */
(function () {
  const IMAGES_READY = false;
  const IMG_EXT = 'webp';
  const img = k => `themes/pcb/img/${k}.${IMG_EXT}`;

  /* ---------- SVG 占位图 ---------- */
  const svg = inner => `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const lead = d => `<path d="${d}" stroke="#b8bcc4" stroke-width="3" stroke-linecap="round" fill="none"/>`;
  const shine = (x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="#fff" opacity=".18"/>`;
  const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');

  const ART = {
    2: svg(lead('M4 32h14M46 32h14') +
      '<rect x="16" y="23" width="32" height="18" rx="6" fill="#e8c99a"/>' +
      '<rect x="21" y="23" width="3.5" height="18" fill="#8b4513"/><rect x="27" y="23" width="3.5" height="18" fill="#111"/>' +
      '<rect x="33" y="23" width="3.5" height="18" fill="#e53935"/><rect x="39.5" y="23" width="2.5" height="18" fill="#d4af37"/>' +
      shine(16, 25, 32, 4, 2)),
    4: svg(lead('M27 50v10M37 50v10') +
      '<rect x="18" y="8" width="28" height="44" rx="6" fill="#2b6fd6"/><rect x="36" y="8" width="6" height="44" fill="#a9c8ff" opacity=".7"/>' +
      '<ellipse cx="32" cy="10" rx="14" ry="4" fill="#c9d3e0"/><rect x="18" y="15" width="28" height="2" fill="#1b4ea0"/>' + shine(21, 18, 4, 30, 2)),
    8: svg('<circle cx="32" cy="32" r="18.5" fill="none" stroke="#3a3a44" stroke-width="13"/>' +
      '<g stroke="#e08a3c" stroke-width="2.6" stroke-linecap="round">' +
      rep(16, i => { const a = i / 16 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        return `<line x1="${(32 + c * 12).toFixed(1)}" y1="${(32 + s * 12).toFixed(1)}" x2="${(32 + c * 25).toFixed(1)}" y2="${(32 + s * 25).toFixed(1)}"/>`; }) +
      '</g><circle cx="32" cy="32" r="25" fill="none" stroke="#fff" stroke-width="1" opacity=".15"/>'),
    16: svg(lead('M27 44v16M37 44v12') +
      '<path d="M20 44V26a12 12 0 0 1 24 0v18z" fill="#ff3b3b"/><rect x="17" y="42" width="30" height="5" rx="2" fill="#d42a2a"/>' +
      '<ellipse cx="27" cy="25" rx="3.5" ry="6" fill="#fff" opacity=".55"/>'),
    32: svg(lead('M24 44v16M32 44v16M40 44v16') +
      '<path d="M18 46V24c0-6 6-10 14-10s14 4 14 10v22z" fill="#2c2e34" stroke="#6b707a" stroke-width="1.2"/>' + shine(22, 20, 4, 22, 2)),
    64: svg('<g fill="#c9ced6">' + rep(5, i => `<rect x="11" y="${15 + i * 8}" width="8" height="3" rx="1"/><rect x="45" y="${15 + i * 8}" width="8" height="3" rx="1"/>`) + '</g>' +
      '<rect x="17" y="10" width="30" height="44" rx="2" fill="#23252b" stroke="#6b707a" stroke-width="1.2"/><circle cx="32" cy="10" r="4" fill="#16171b"/>' +
      '<circle cx="22" cy="16" r="1.6" fill="#55585f"/>' + shine(17, 10, 4, 44, 1)),
    128: svg('<g fill="#c9ced6">' + rep(6, i => { const o = 20.6 + i * 4.6;
        return `<rect x="${o - 1.2}" y="12" width="2.4" height="6"/><rect x="${o - 1.2}" y="46" width="2.4" height="6"/>` +
               `<rect x="12" y="${o - 1.2}" width="6" height="2.4"/><rect x="46" y="${o - 1.2}" width="6" height="2.4"/>`; }) + '</g>' +
      '<rect x="18" y="18" width="28" height="28" rx="2" fill="#23252b" stroke="#6b707a" stroke-width="1.2"/><circle cx="23" cy="23" r="1.8" fill="#55585f"/>' + shine(18, 18, 28, 5, 2)),
    256: svg('<rect x="5" y="14" width="54" height="36" rx="4" fill="#1f7a4d" stroke="#155c39" stroke-width="1.5"/>' +
      '<g fill="#e0b84a">' + rep(10, i => `<circle cx="${12 + i * 4.6}" cy="19" r="1.3"/><circle cx="${12 + i * 4.6}" cy="45" r="1.3"/>`) + '</g>' +
      '<rect x="25" y="25" width="14" height="14" rx="1.5" fill="#23252b"/><rect x="1" y="27" width="9" height="10" rx="1.5" fill="#c9ced6"/>' +
      '<circle cx="50" cy="29" r="1.8" fill="#3cff7a"/><circle cx="50" cy="35" r="1.8" fill="#ff5050"/>' +
      '<path d="M39 32h7M18 32h7" stroke="#e0b84a" stroke-width="1"/>'),
    512: svg('<rect x="8" y="8" width="48" height="48" rx="4" fill="#2f7d4f"/>' +
      '<g fill="#e0b84a">' + rep(8, i => { const p = 12.5 + i * 5.6;
        return `<circle cx="${p}" cy="11.5" r="1.1"/><circle cx="${p}" cy="52.5" r="1.1"/><circle cx="11.5" cy="${p}" r="1.1"/><circle cx="52.5" cy="${p}" r="1.1"/>`; }) + '</g>' +
      '<rect x="16" y="16" width="32" height="32" rx="4" fill="#c7ccd4"/><rect x="16" y="16" width="32" height="12" rx="4" fill="#fff" opacity=".35"/>' +
      '<rect x="22" y="38" width="20" height="2.5" rx="1" fill="#9aa1ab"/>'),
    1024: svg('<rect x="6" y="6" width="52" height="52" rx="3" fill="#1e5e3f"/>' +
      '<rect x="12" y="12" width="18" height="18" rx="2" fill="#c7ccd4"/><rect x="15" y="15" width="12" height="12" rx="1" fill="#8d949e"/>' +
      '<rect x="36" y="10" width="3.5" height="24" rx="1" fill="#2b2d33"/><rect x="42" y="10" width="3.5" height="24" rx="1" fill="#2b2d33"/>' +
      '<rect x="12" y="38" width="34" height="4" rx="1" fill="#2b2d33"/><rect x="12" y="46" width="26" height="4" rx="1" fill="#2b2d33"/>' +
      '<circle cx="51" cy="44" r="3" fill="#3b6fd6"/><circle cx="51" cy="51" r="3" fill="#3b6fd6"/><rect x="6" y="18" width="4" height="12" fill="#c9ced6"/>' +
      '<path d="M30 21h5M21 30v7" stroke="#e0b84a" stroke-width="1"/>'),
    2048: svg('<rect x="6" y="10" width="52" height="34" rx="4" fill="#2a2d35"/><rect x="10" y="14" width="44" height="26" rx="2" fill="#3fa9ff"/>' +
      '<path d="M10 40 30 14h12L22 40z" fill="#fff" opacity=".2"/>' +
      '<rect x="27" y="44" width="10" height="8" fill="#9aa1ab"/><rect x="18" y="52" width="28" height="4" rx="2" fill="#7c838d"/>'),
    4096: svg('<rect x="4" y="16" width="56" height="28" rx="4" fill="#2a2d35"/><rect x="4" y="16" width="56" height="3" rx="1.5" fill="#76ff3a"/>' +
      [20, 44].map(x => `<circle cx="${x}" cy="31" r="10" fill="#15171c"/><circle cx="${x}" cy="31" r="7" fill="none" stroke="#4b5059" stroke-width="2" stroke-dasharray="5 3"/><circle cx="${x}" cy="31" r="2.5" fill="#6b717b"/>`).join('') +
      '<rect x="14" y="44" width="30" height="5" fill="#e0b84a"/>'),
    8192: svg(rep(3, i => { const y = 10 + i * 15;
      return `<rect x="8" y="${y}" width="48" height="12" rx="2" fill="#2a2d35"/><rect x="12" y="${y + 4}" width="22" height="4" rx="1" fill="#15171c"/>` +
             `<circle cx="44" cy="${y + 6}" r="1.6" fill="#3cff7a"/><circle cx="50" cy="${y + 6}" r="1.6" fill="#3fa9ff"/>`; })),
    16384: svg(rep(4, i => { const x = 6 + i * 13.5;
      return `<rect x="${x}" y="8" width="11" height="48" rx="2" fill="#23262e"/><rect x="${x + 2}" y="12" width="7" height="40" rx="1" fill="#15171c"/>` +
             rep(5, j => `<rect x="${x + 3}" y="${15 + j * 8}" width="5" height="1.6" fill="#3fa9ff"/>`); })),
    32768: svg('<path d="M32 4v8M20 17v10M32 17v10M44 17v10" stroke="#d4a838" stroke-width="2"/>' +
      '<rect x="14" y="12" width="36" height="5" rx="2.5" fill="#e3b94a"/><rect x="18" y="27" width="28" height="4.5" rx="2.2" fill="#e3b94a"/>' +
      '<path d="M23 31.5v9M32 31.5v9M41 31.5v9" stroke="#d4a838" stroke-width="1.8"/><rect x="22" y="40.5" width="20" height="4" rx="2" fill="#e3b94a"/>' +
      '<path d="M28 44.5v7M36 44.5v7" stroke="#d4a838" stroke-width="1.5"/>' +
      '<circle cx="32" cy="55" r="8" fill="#9b6bff" opacity=".25"/><circle cx="32" cy="55" r="4.5" fill="#9b6bff"/>'),
  };

  /* ---------- 图鉴 ---------- */
  const INFO = {
    2:     { name: { zh: '电阻', en: 'Resistor' },              desc: { zh: '电子电路的基础，限制电流', en: 'The basics: limits current' } },
    4:     { name: { zh: '电容', en: 'Capacitor' },             desc: { zh: '储存电荷，滤波与去耦', en: 'Stores charge, filters noise' } },
    8:     { name: { zh: '电感', en: 'Inductor' },              desc: { zh: '储存磁场能量，RLC 三元件集齐', en: 'Stores magnetic energy · RLC complete' } },
    16:    { name: { zh: '发光二极管 LED', en: 'LED' },          desc: { zh: '进入半导体器件阶段', en: 'Enter the semiconductor age' } },
    32:    { name: { zh: '晶体管', en: 'Transistor' },          desc: { zh: '放大、开关与数字逻辑的基础', en: 'Amplify, switch, compute' } },
    64:    { name: { zh: '集成电路 DIP', en: 'Integrated Circuit' }, desc: { zh: '从分立元件走向集成化', en: 'From discrete to integrated' } },
    128:   { name: { zh: '微控制器 MCU', en: 'Microcontroller' },  desc: { zh: '嵌入式世界正式开启', en: 'Welcome to embedded' } },
    256:   { name: { zh: '嵌入式开发板', en: 'Development Board' }, desc: { zh: '从单颗芯片走向完整硬件平台', en: 'A full hardware platform' } },
    512:   { name: { zh: '中央处理器 CPU', en: 'CPU' },           desc: { zh: '进入高性能计算领域', en: 'High-performance computing' } },
    1024:  { name: { zh: '主板', en: 'Motherboard' },           desc: { zh: '多种器件构成完整系统', en: 'Everything comes together' } },
    2048:  { name: { zh: '计算机', en: 'Computer' },            desc: { zh: '从一颗电阻到完整计算机', en: 'From one resistor to a computer' } },
    4096:  { name: { zh: '图形处理器 GPU', en: 'GPU' },           desc: { zh: '并行计算的猛兽', en: 'A parallel beast' } },
    8192:  { name: { zh: '服务器', en: 'Server' },              desc: { zh: '为千万人提供服务', en: 'Serving millions' } },
    16384: { name: { zh: '超级计算机', en: 'Supercomputer' },    desc: { zh: '模拟宇宙的算力', en: 'Simulating the universe' } },
    32768: { name: { zh: '量子计算机', en: 'Quantum Computer' }, desc: { zh: '叠加态中的未来', en: 'The future, in superposition' } },
  };

  /* ---------- 棋盘走线（坐标 0–100，沿方块间隙走） ---------- */
  const TR = ['M1.5 10V25.75H38', 'M98.5 30V50H74.25V74.25H62', 'M25.75 98.5V74.25H12', 'M50 1.5V25.75H62',
              'M74.25 1.5V14H88', 'M38 74.25H50V88', 'M1.5 62H12V50H25.75', 'M98.5 86H86V98.5'];
  const VIAS = [[1.5,10],[38,25.75],[98.5,30],[62,74.25],[25.75,98.5],[12,74.25],[50,1.5],[62,25.75],
                [74.25,1.5],[88,14],[38,74.25],[50,88],[1.5,62],[25.75,50],[98.5,86],[86,98.5]];
  const DECOR = '<svg viewBox="0 0 100 100" preserveAspectRatio="none">' +
    TR.map(d => `<path class="tr" d="${d}"/>`).join('') +
    TR.map(d => `<path class="run" pathLength="100" d="${d}"/>`).join('') +
    VIAS.map(([x, y]) => `<circle class="via" cx="${x}" cy="${y}" r="1.2"/>`).join('') + '</svg>';

  const SPARK = '#ffd76a', CURRENT = '#7fdcff';

  So2048.registerTheme({
    id: 'pcb',
    discover: true,
    decor: DECOR,
    hint: { zh: '合并元件 · 从电阻进化到计算机', en: 'Merge parts · from resistor to computer' },
    preload: IMAGES_READY ? Object.keys(INFO).slice(0, 11).map(img) : [],
    tile: k => (ART[k] ? { svg: ART[k], img: IMAGES_READY ? img(k) : null, badge: k } : { text: String(k) }),
    info: k => INFO[k],
    texts: {
      winTitle:  'SYSTEM ONLINE',
      winText:   { zh: '从一颗电阻到完整计算机 🖥️', en: 'From one resistor to a computer 🖥️' },
      overTitle: 'SYSTEM HALTED',
      overText:  { zh: '得分 {score} · 系统已停机', en: 'Score {score} · system halted' },
      tryAgain:  'REBOOT',
    },
    sounds: { win: 'power', over: 'halt', newGame: 'reboot' },

    onMove(fx) { fx.traces('pulse'); fx.sound('click'); },
    onMerge(ev, fx) {
      fx.burst(ev.r, ev.c, SPARK, 6 + ev.level, .8);          // 电火花
      fx.ring(ev.r, ev.c, CURRENT);                            // 电流脉冲
      if (ev.k === 16)        { fx.flash(ev.r, ev.c, '#ff3b3b'); fx.sound('beep'); }               // LED 亮红灯
      else if (ev.k === 128)  { fx.flash(ev.r, ev.c, '#7fffb0'); fx.sound('boot'); }               // MCU 启动
      else if (ev.k === 512)  { fx.ring(ev.r, ev.c, CURRENT, { count: 3, step: 140, scale: 2.6 }); fx.sound('clock'); } // CPU 时钟脉冲
      else if (ev.k >= 2048)  { fx.traces('power'); fx.boardFlash(CURRENT); fx.sound('power'); }  // 整板通电
      else fx.sound('pulse');
    },
    onWin(fx) { fx.traces('power'); fx.boardFlash(CURRENT); },
    onNewGame(fx) { fx.traces('power'); fx.toast('SYSTEM REBOOT'); },

    achievements: [
      { id: 'pcb_first',  icon: '⚡', name: 'Hello, Electronics!', desc: { zh: '第一次合并电子元件', en: 'Merge your first parts' }, on: 'merge' },
      { id: 'pcb_led',    icon: '💡', name: 'Let There Be Light',  desc: { zh: '首次合成 LED', en: 'Make an LED' },            on: { make: 16 } },
      { id: 'pcb_mcu',    icon: '🔲', name: 'Hello, Embedded!',    desc: { zh: '首次合成 MCU', en: 'Make an MCU' },            on: { make: 128 } },
      { id: 'pcb_board',  icon: '🛠️', name: 'Hardware Engineer',   desc: { zh: '首次合成开发板', en: 'Make a dev board' },      on: { make: 256 } },
      { id: 'pcb_online', icon: '🖥️', name: 'System Online',       desc: { zh: '首次合成计算机', en: 'Make a computer' },       on: { make: 2048 } },
      { id: 'pcb_server', icon: '🗄️', name: 'Computing Power',     desc: { zh: '首次合成服务器', en: 'Make a server' },         on: { make: 8192 } },
      { id: 'pcb_qc',     icon: '⚛️', name: 'Quantum Leap',        desc: { zh: '首次合成量子计算机', en: 'Make a quantum computer' }, on: { make: 32768 } },
    ],
  });
})();
