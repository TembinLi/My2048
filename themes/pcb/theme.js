/* PCB 世界：从一颗电阻到完整计算机
 * 美术素材：放进 assets/pcb/，命名为 2.png（或 .webp）、4.png … 32768.png，上传即生效。
 * 缺少的图片会自动用下面的 SVG 占位图代替，不需要改代码。 */
(function () {
  const img = k => `assets/pcb/${k}`;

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

  /* ---------- 图鉴（多语言） ---------- */
  const INFO = {
    2: { name: {"en": "Resistor", "zh-CN": "电阻", "zh-TW": "電阻", "ja": "抵抗器", "es": "Resistencia", "ru": "Резистор"},
      desc: {"en": "The basics: limits current", "zh-CN": "电子电路的基础，限制电流", "zh-TW": "電子電路的基礎，限制電流", "ja": "電子回路の基本。電流を制限する", "es": "Lo básico: limita la corriente", "ru": "Основа схем: ограничивает ток"} },
    4: { name: {"en": "Capacitor", "zh-CN": "电容", "zh-TW": "電容", "ja": "コンデンサ", "es": "Condensador", "ru": "Конденсатор"},
      desc: {"en": "Stores charge, filters noise", "zh-CN": "储存电荷，滤波与去耦", "zh-TW": "儲存電荷，濾波與去耦", "ja": "電荷を蓄え、ノイズを除去する", "es": "Almacena carga y filtra ruido", "ru": "Накапливает заряд, фильтрует помехи"} },
    8: { name: {"en": "Inductor", "zh-CN": "电感", "zh-TW": "電感", "ja": "インダクタ", "es": "Inductor", "ru": "Катушка индуктивности"},
      desc: {"en": "Stores magnetic energy · RLC complete", "zh-CN": "储存磁场能量，RLC 三元件集齐", "zh-TW": "儲存磁場能量，RLC 三元件集齊", "ja": "磁気エネルギーを蓄える · RLC コンプリート", "es": "Almacena energía magnética · RLC completo", "ru": "Хранит энергию поля · RLC в сборе"} },
    16: { name: {"en": "LED", "zh-CN": "发光二极管 LED", "zh-TW": "發光二極體 LED", "ja": "発光ダイオード LED", "es": "LED", "ru": "Светодиод"},
      desc: {"en": "Enter the semiconductor age", "zh-CN": "进入半导体器件阶段", "zh-TW": "進入半導體器件階段", "ja": "半導体の時代へ", "es": "Entra en la era de los semiconductores", "ru": "Эпоха полупроводников"} },
    32: { name: {"en": "Transistor", "zh-CN": "晶体管", "zh-TW": "電晶體", "ja": "トランジスタ", "es": "Transistor", "ru": "Транзистор"},
      desc: {"en": "Amplify, switch, compute", "zh-CN": "放大、开关与数字逻辑的基础", "zh-TW": "放大、開關與數字邏輯的基礎", "ja": "増幅・スイッチ・デジタル論理の基礎", "es": "Amplifica, conmuta, calcula", "ru": "Усиливает, переключает, вычисляет"} },
    64: { name: {"en": "Integrated Circuit", "zh-CN": "集成电路 DIP", "zh-TW": "積體電路 DIP", "ja": "集積回路 DIP", "es": "Circuito integrado", "ru": "Микросхема DIP"},
      desc: {"en": "From discrete to integrated", "zh-CN": "从分立元件走向集成化", "zh-TW": "從分立元件走向整合化", "ja": "ディスクリートから集積へ", "es": "De lo discreto a lo integrado", "ru": "От дискретного к интегральному"} },
    128: { name: {"en": "Microcontroller", "zh-CN": "微控制器 MCU", "zh-TW": "微控制器 MCU", "ja": "マイコン MCU", "es": "Microcontrolador", "ru": "Микроконтроллер"},
      desc: {"en": "Welcome to embedded", "zh-CN": "嵌入式世界正式开启", "zh-TW": "嵌入式世界正式開啟", "ja": "組み込みの世界へようこそ", "es": "Bienvenido a los sistemas embebidos", "ru": "Добро пожаловать во встраиваемые системы"} },
    256: { name: {"en": "Development Board", "zh-CN": "嵌入式开发板", "zh-TW": "嵌入式開發板", "ja": "開発ボード", "es": "Placa de desarrollo", "ru": "Отладочная плата"},
      desc: {"en": "A full hardware platform", "zh-CN": "从单颗芯片走向完整硬件平台", "zh-TW": "從單顆晶片走向完整硬體平臺", "ja": "チップから完全なハードウェアへ", "es": "Una plataforma de hardware completa", "ru": "Полноценная аппаратная платформа"} },
    512: { name: {"en": "CPU", "zh-CN": "中央处理器 CPU", "zh-TW": "中央處理器 CPU", "ja": "CPU", "es": "CPU", "ru": "Процессор"},
      desc: {"en": "High-performance computing", "zh-CN": "进入高性能计算领域", "zh-TW": "進入高效能運算領域", "ja": "高性能コンピューティングへ", "es": "Computación de alto rendimiento", "ru": "Высокопроизводительные вычисления"} },
    1024: { name: {"en": "Motherboard", "zh-CN": "主板", "zh-TW": "主機板", "ja": "マザーボード", "es": "Placa base", "ru": "Материнская плата"},
      desc: {"en": "Everything comes together", "zh-CN": "多种器件构成完整系统", "zh-TW": "多種器件構成完整系統", "ja": "すべてがひとつに", "es": "Todo se une", "ru": "Всё собирается воедино"} },
    2048: { name: {"en": "Computer", "zh-CN": "计算机", "zh-TW": "電腦", "ja": "コンピューター", "es": "Computadora", "ru": "Компьютер"},
      desc: {"en": "From one resistor to a computer", "zh-CN": "从一颗电阻到完整计算机", "zh-TW": "從一顆電阻到完整電腦", "ja": "抵抗ひとつからコンピューターへ", "es": "De una resistencia a una computadora", "ru": "От резистора до компьютера"} },
    4096: { name: {"en": "GPU", "zh-CN": "图形处理器 GPU", "zh-TW": "圖形處理器 GPU", "ja": "GPU", "es": "GPU", "ru": "Видеокарта"},
      desc: {"en": "A parallel beast", "zh-CN": "并行计算的猛兽", "zh-TW": "平行計算的猛獸", "ja": "並列計算の怪物", "es": "Una bestia paralela", "ru": "Монстр параллельных вычислений"} },
    8192: { name: {"en": "Server", "zh-CN": "服务器", "zh-TW": "伺服器", "ja": "サーバー", "es": "Servidor", "ru": "Сервер"},
      desc: {"en": "Serving millions", "zh-CN": "为千万人提供服务", "zh-TW": "為千萬人提供服務", "ja": "何百万人にサービスを", "es": "Al servicio de millones", "ru": "Обслуживает миллионы"} },
    16384: { name: {"en": "Supercomputer", "zh-CN": "超级计算机", "zh-TW": "超級電腦", "ja": "スーパーコンピューター", "es": "Supercomputadora", "ru": "Суперкомпьютер"},
      desc: {"en": "Simulating the universe", "zh-CN": "模拟宇宙的算力", "zh-TW": "模擬宇宙的算力", "ja": "宇宙をシミュレートする計算力", "es": "Simulando el universo", "ru": "Моделирует вселенную"} },
    32768: { name: {"en": "Quantum Computer", "zh-CN": "量子计算机", "zh-TW": "量子電腦", "ja": "量子コンピューター", "es": "Computadora cuántica", "ru": "Квантовый компьютер"},
      desc: {"en": "The future, in superposition", "zh-CN": "叠加态中的未来", "zh-TW": "疊加態中的未來", "ja": "重ね合わせの中の未来", "es": "El futuro, en superposición", "ru": "Будущее в суперпозиции"} },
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
    hint: {"en": "Merge parts · from resistor to computer", "zh-CN": "合并元件 · 从电阻进化到计算机", "zh-TW": "合併元件 · 從電阻進化到電腦", "ja": "パーツを合体 · 抵抗からコンピューターへ", "es": "Une piezas · de resistencia a computadora", "ru": "Соединяйте детали · от резистора до компьютера"},
    tile: k => (ART[k] ? { svg: ART[k], img: img(k), badge: k } : { text: String(k) }),
    info: k => INFO[k],
    texts: {
      winTitle:  'SYSTEM ONLINE',
      winText:   {"en": "From one resistor to a computer 🖥️", "zh-CN": "从一颗电阻到完整计算机 🖥️", "zh-TW": "從一顆電阻到完整電腦 🖥️", "ja": "抵抗ひとつからコンピューターへ 🖥️", "es": "De una resistencia a una computadora 🖥️", "ru": "От резистора до компьютера 🖥️"},
      overTitle: 'SYSTEM HALTED',
      overText:  {"en": "Score {score} · system halted", "zh-CN": "得分 {score} · 系统已停机", "zh-TW": "得分 {score} · 系統已停機", "ja": "スコア {score} · システム停止", "es": "Puntos: {score} · sistema detenido", "ru": "Очки: {score} · система остановлена"},
      tryAgain:  'REBOOT',
    },
    sounds: { win: 'power', over: 'halt', newGame: 'reboot' },

    onMove(fx) { fx.traces('pulse'); fx.sound('click'); },
    onMerge(ev, fx) {
      fx.burst(ev.r, ev.c, [SPARK, SPARK, '#fff3b0', '#ffb648', CURRENT], 18 + ev.level * 3, .9 + ev.level * .03);   // 电火花（密集）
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
      { id: 'pcb_first', tier: 'bronze', icon: '⚡', name: 'Hello, Electronics!',
        desc: {"en": "Merge your first parts", "zh-CN": "第一次合并电子元件", "zh-TW": "第一次合併電子元件", "ja": "はじめてパーツを合体", "es": "Une tus primeras piezas", "ru": "Соедините первые детали"},
        on: 'merge' },
      { id: 'pcb_led', tier: 'bronze', reward: { undo: 1 }, icon: '💡', name: 'Let There Be Light',
        desc: {"en": "Make an LED", "zh-CN": "首次合成 LED", "zh-TW": "首次合成 LED", "ja": "LED を作る", "es": "Crea un LED", "ru": "Соберите светодиод"},
        on: { make: 16 } },
      { id: 'pcb_mcu', tier: 'silver', reward: { undo: 2 }, icon: '🔲', name: 'Hello, Embedded!',
        desc: {"en": "Make an MCU", "zh-CN": "首次合成 MCU", "zh-TW": "首次合成 MCU", "ja": "MCU を作る", "es": "Crea un MCU", "ru": "Соберите микроконтроллер"},
        on: { make: 128 } },
      { id: 'pcb_board', tier: 'silver', reward: { undo: 2 }, icon: '🛠️', name: 'Hardware Engineer',
        desc: {"en": "Make a dev board", "zh-CN": "首次合成开发板", "zh-TW": "首次合成開發板", "ja": "開発ボードを作る", "es": "Crea una placa de desarrollo", "ru": "Соберите отладочную плату"},
        on: { make: 256 } },
      { id: 'pcb_online', tier: 'gold', reward: { undo: 5 }, icon: '🖥️', name: 'System Online',
        desc: {"en": "Make a computer", "zh-CN": "首次合成计算机", "zh-TW": "首次合成電腦", "ja": "コンピューターを作る", "es": "Crea una computadora", "ru": "Соберите компьютер"},
        on: { make: 2048 } },
      { id: 'pcb_server', tier: 'platinum', reward: { undo: 8 }, icon: '🗄️', name: 'Computing Power',
        desc: {"en": "Make a server", "zh-CN": "首次合成服务器", "zh-TW": "首次合成伺服器", "ja": "サーバーを作る", "es": "Crea un servidor", "ru": "Соберите сервер"},
        on: { make: 8192 } },
      { id: 'pcb_qc', tier: 'platinum', reward: { undo: 10 }, icon: '⚛️', name: 'Quantum Leap',
        desc: {"en": "Make a quantum computer", "zh-CN": "首次合成量子计算机", "zh-TW": "首次合成量子電腦", "ja": "量子コンピューターを作る", "es": "Crea una computadora cuántica", "ru": "Соберите квантовый компьютер"},
        on: { make: 32768 } },
    ],
  });
})();
