/* So 2048! · 游戏引擎（v0.4 确定性版本）
 * 只管规则：滑动、合并、生成、撤销、存档数据。不碰界面。
 *
 * 确定性：每局有一个随机种子 seed，所有随机（新方块位置和数值）都来自它。
 *   同一个 seed + 同一串操作 → 永远得到同一个结果，所以服务器可以重放验证。
 * 撤销：连随机数状态一起回退，不能靠“撤销-重走”刷新方块。
 * 操作日志 log：U R D L = 上右下左，Z = 撤销。以后其他道具用新字母。
 * 排行榜资格：本局用过任何辅助（撤销/道具）→ assisted = true → 只能进休闲榜。
 *
 * 主题通过 So2048.registerTheme({...}) 注册，可覆盖：
 *   spawn(game)  -> 新方块的 key（要随机请用 game.rand()，不要用 Math.random）
 *   merge(a, b)  -> null 或 { k: 新key, score: 得分, events: [...] }
 *   level(k)     -> 等级（皮肤按等级配色）
 *   tile(k)      -> 显示方式 { text } 或 { svg, img, badge }
 *   isWin(k)     -> 是否达成胜利
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const N = 4;
  const ENGINE_VERSION = 2;      // 规则一旦改变（影响重放结果）就要 +1
  const VEC = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上 右 下 左
  const DIRS = 'URDL';
  S.N = N;
  S.ENGINE_VERSION = ENGINE_VERSION;
  S.themes = S.themes || {};

  const NUMERIC = {
    spawn: g => (g.rand() < 0.9 ? 2 : 4),
    merge: (a, b) => (a === b ? { k: a * 2, score: a * 2 } : null),
    level: k => Math.log2(k),
    tile: k => ({ text: String(k) }),
    winKey: 2048,
  };

  S.registerTheme = def => {
    const th = Object.assign({}, NUMERIC, def);
    if (!th.isWin) th.isWin = k => th.level(k) >= th.level(th.winKey);
    S.themes[th.id] = th;
    return th;
  };

  const isEmpty = k => k === null || k === undefined || k === 0 || k === '';
  const newSeed = () => {
    try { return crypto.getRandomValues(new Uint32Array(1))[0]; } catch (e) { return (Math.random() * 4294967296) >>> 0; }
  };
  const newId = () => 'L' + Date.now().toString(36) + newSeed().toString(36); // 本地局 ID；正式排行榜由服务器分配

  class Game {
    constructor(theme, opts) {
      this.theme = theme;
      this.maxUndos = (opts && opts.maxUndos) != null ? opts.maxUndos : 3;
      this.maxSwaps = (opts && opts.maxSwaps) != null ? opts.maxSwaps : 2;
      this.maxSmashes = (opts && opts.maxSmashes) != null ? opts.maxSmashes : 2;
      this.maxResonances = (opts && opts.maxResonances) != null ? opts.maxResonances : 1;
      this.maxHints = (opts && opts.maxHints) != null ? opts.maxHints : 2;
      this.nextId = 1;
      this.best = 0;
      this.reset();
    }
    reset(seed) {
      this.grid = Array.from({ length: N }, () => Array(N).fill(null));
      this.score = 0;
      this.won = false;
      this.keep = false;
      this.over = false;
      this.undos = this.maxUndos;
      this.swaps = this.maxSwaps;
      this.smashes = this.maxSmashes;
      this.resonances = this.maxResonances;
      this.hints = this.maxHints;
      this.prev = null;
      this.seed = seed != null ? seed >>> 0 : newSeed();
      this.rng = this.seed;
      this.log = '';
      this.assisted = false;
      this.gameId = newId();
      this.meta = { t0: Date.now() }; // 界面层的附加数据（如开局时间），不影响重放
    }
    // 开新局：生成两个初始方块，返回它们（给界面做动画）
    start(seed) {
      this.reset(seed);
      return [this.spawn(), this.spawn()].filter(Boolean);
    }

    // mulberry32：状态只有一个 32 位整数，方便保存和回退
    rand() {
      let t = (this.rng = (this.rng + 0x6D2B79F5) >>> 0);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    each(fn) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) fn(r, c, this.grid[r][c]); }
    make(k) { return { id: this.nextId++, k }; }
    keys() { return this.grid.map(row => row.map(x => (x ? x.k : null))); }
    load(g) { this.grid = g.map(row => row.map(k => (isEmpty(k) ? null : this.make(k)))); }
    snapshot() { return { g: this.keys(), score: this.score, won: this.won, keep: this.keep, rng: this.rng }; }
    get ranked() { return !this.assisted; }

    spawn() {
      const empty = [];
      this.each((r, c, x) => { if (!x) empty.push([r, c]); });
      if (!empty.length) return null;
      const [r, c] = empty[Math.floor(this.rand() * empty.length)];
      const tile = this.make(this.theme.spawn(this));
      this.grid[r][c] = tile;
      return { tile, r, c };
    }

    tryMerge(a, b) {
      const res = this.theme.merge(a, b);
      return res && !isEmpty(res.k) ? res : null;
    }

    move(dir) {
      const [dr, dc] = VEC[dir];
      const rows = [0, 1, 2, 3], cols = [0, 1, 2, 3];
      if (dr === 1) rows.reverse();
      if (dc === 1) cols.reverse();
      const g = this.grid, before = this.snapshot(), merged = new Set();
      const ops = [], events = [];
      let gained = 0, moved = false;

      for (const r of rows) for (const c of cols) {
        const tile = g[r][c];
        if (!tile) continue;
        let nr = r, nc = c;
        for (;;) {
          const pr = nr + dr, pc = nc + dc;
          if (pr < 0 || pr >= N || pc < 0 || pc >= N || g[pr][pc]) break;
          nr = pr; nc = pc;
        }
        const tr = nr + dr, tc = nc + dc;
        const next = tr >= 0 && tr < N && tc >= 0 && tc < N ? g[tr][tc] : null;
        const res = next && !merged.has(next.id) ? this.tryMerge(tile.k, next.k) : null;
        if (res) {
          const m = this.make(res.k);
          g[tr][tc] = m; g[r][c] = null; merged.add(m.id);
          const score = res.score || 0;
          ops.push({ type: 'merge', a: tile.id, b: next.id, r: tr, c: tc, m });
          events.push({ k: res.k, level: this.theme.level(res.k), r: tr, c: tc, score, tags: res.events || [] });
          gained += score; moved = true;
        } else if (nr !== r || nc !== c) {
          g[nr][nc] = tile; g[r][c] = null;
          ops.push({ type: 'move', id: tile.id, r: nr, c: nc });
          moved = true;
        }
      }
      if (!moved) return null;
      this.prev = before;
      this.score += gained;
      if (this.score > this.best) this.best = this.score;
      this.log += DIRS[dir];
      return { ops, events, gained, spawned: this.spawn() };
    }

    canMove() {
      const g = this.grid;
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const x = g[r][c];
        if (!x) return true;
        const right = c < N - 1 && g[r][c + 1], down = r < N - 1 && g[r + 1][c];
        if (right && (this.tryMerge(x.k, right.k) || this.tryMerge(right.k, x.k))) return true;
        if (down && (this.tryMerge(x.k, down.k) || this.tryMerge(down.k, x.k))) return true;
      }
      return false;
    }

    hasWin() { return this.grid.some(row => row.some(x => x && this.theme.isWin(x.k))); }

    // 撤销：棋盘、分数、随机数状态一起回退
    undo() {
      if (!this.prev || this.undos <= 0) return false;
      const s = this.prev;
      this.load(s.g);
      this.score = s.score; this.won = s.won; this.keep = s.keep; this.over = false;
      if (s.rng != null) this.rng = s.rng;
      this.prev = null; this.undos--;
      this.assisted = true;
      this.log += 'Z';
      return true;
    }

    // 交换（Xab）：互换两个非空方块位置，不生成新方块
    swap(a, b) {
      if (this.swaps <= 0 || a === b || a < 0 || a >= N * N || b < 0 || b >= N * N) return null;
      const ar = a >> 2, ac = a & 3, br = b >> 2, bc = b & 3;
      const ta = this.grid[ar][ac], tb = this.grid[br][bc];
      if (!ta || !tb) return null;
      this.grid[ar][ac] = tb; this.grid[br][bc] = ta;
      this.prev = null; this.over = false; this.swaps--;
      this.assisted = true;
      this.log += 'X' + a.toString(16) + b.toString(16);
      return { a, b, ar, ac, br, bc };
    }

    // 粉碎（Ma）：消除指定方块，不加分、不生成新方块（场上至少保留 1 个方块）
    smash(a) {
      if (this.smashes <= 0 || a < 0 || a >= N * N) return null;
      const ar = a >> 2, ac = a & 3, ta = this.grid[ar][ac];
      if (!ta) return null;
      let cnt = 0; this.each((r, c, x) => { if (x) cnt++; });
      if (cnt < 2) return null;
      this.grid[ar][ac] = null;
      this.prev = null; this.over = false; this.smashes--;
      this.assisted = true;
      this.log += 'M' + a.toString(16);
      return { a, ar, ac, k: ta.k };
    }

    // 共鸣（Cab）：无视距离直接合成两个可合并的方块，结果落在 b 位置
    resonance(a, b) {
      if (this.resonances <= 0 || a === b || a < 0 || a >= N * N || b < 0 || b >= N * N) return null;
      const ar = a >> 2, ac = a & 3, br = b >> 2, bc = b & 3;
      const ta = this.grid[ar][ac], tb = this.grid[br][bc];
      if (!ta || !tb) return null;
      const res = this.tryMerge(ta.k, tb.k);
      if (!res) return null;
      const m = this.make(res.k);
      this.grid[br][bc] = m; this.grid[ar][ac] = null;
      const score = res.score || 0;
      this.score += score;
      if (this.score > this.best) this.best = this.score;
      this.prev = null; this.over = false; this.resonances--;
      this.assisted = true;
      this.log += 'C' + a.toString(16) + b.toString(16);
      return { a, b, ar, ac, br, bc, m, k: res.k, level: this.theme.level(res.k), score, tags: res.events || [] };
    }

    serialize() {
      return { v: 3, engine: ENGINE_VERSION, theme: this.theme.id, gameId: this.gameId, seed: this.seed, rng: this.rng,
               log: this.log, assisted: this.assisted, meta: this.meta, g: this.keys(), score: this.score, best: this.best, won: this.won,
               keep: this.keep, over: this.over, undos: this.undos, swaps: this.swaps, smashes: this.smashes, resonances: this.resonances, hints: this.hints,
               prev: this.prev, at: Date.now() };
    }

    // 读档，兼容 v1/v2 旧存档（没有种子的旧局一律视为不可上榜）
    restore(data) {
      try {
        const d = typeof data === 'string' ? JSON.parse(data) : data;
        if (!d || !Array.isArray(d.g) || d.g.length !== N) return 0;
        this.load(d.g);
        this.score = d.score | 0;
        this.best = Math.max(this.best, d.best | 0, this.score);
        this.won = !!d.won; this.keep = !!d.keep; this.over = !!d.over;
        this.undos = Number.isFinite(d.undos) ? Math.min(d.undos, this.maxUndos) : this.maxUndos;
        this.swaps = Number.isFinite(d.swaps) ? Math.min(d.swaps, this.maxSwaps) : this.maxSwaps;
        this.smashes = Number.isFinite(d.smashes) ? Math.min(d.smashes, this.maxSmashes) : this.maxSmashes;
        this.resonances = Number.isFinite(d.resonances) ? Math.min(d.resonances, this.maxResonances) : this.maxResonances;
        this.hints = Number.isFinite(d.hints) ? Math.min(d.hints, this.maxHints) : this.maxHints;
        this.prev = d.prev || null;
        if (Number.isFinite(d.seed)) {
          this.seed = d.seed >>> 0; this.rng = (d.rng != null ? d.rng : d.seed) >>> 0;
          this.log = d.log || ''; this.assisted = !!d.assisted; this.gameId = d.gameId || newId();
        } else {
          this.seed = newSeed(); this.rng = this.seed; this.log = ''; this.assisted = true; this.gameId = newId();
        }
        this.meta = d.meta || { t0: Date.now() };
        if (this.prev && this.prev.rng == null) this.prev = null; // 旧版撤销点没有随机状态，丢弃
        return d.at || 1;
      } catch (e) { return 0; }
    }
  }

  const HEX = '0123456789abcdef';
  /* 逐条执行一段操作日志：支持 U/R/D/L、Z（撤销）、Xab（交换）、Ma（粉碎）、Cab（共鸣）。
   * onItem(code) 返回 false 时终止并返回 'no_items'；非法操作返回 'bad_move'；全部成功返回 null。 */
  S.applyMoves = function (g, moves, onItem) {
    const s = moves || '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === 'Z') {
        if (onItem && !onItem('Z')) return 'no_items';
        if (!g.undo()) return 'bad_move';
      } else if (ch === 'M') {
        if (i + 1 >= s.length) return 'bad_move';
        const a = HEX.indexOf(s[++i]);
        if (a < 0) return 'bad_move';
        if (onItem && !onItem('M')) return 'no_items';
        if (!g.smash(a)) return 'bad_move';
      } else if (ch === 'X' || ch === 'C') {
        if (i + 2 >= s.length) return 'bad_move';
        const a = HEX.indexOf(s[++i]), b = HEX.indexOf(s[++i]);
        if (a < 0 || b < 0) return 'bad_move';
        if (onItem && !onItem(ch)) return 'no_items';
        if (!(ch === 'X' ? g.swap(a, b) : g.resonance(a, b))) return 'bad_move';
      } else {
        const dir = DIRS.indexOf(ch);
        if (dir < 0 || !g.move(dir)) return 'bad_move';
      }
    }
    return null;
  };

  /* 灵感提示（纯启发式，不保证最优解，不修改当前棋盘） */
  S.bestMove = function (g) {
    const W = [[16, 8, 4, 2], [1, 2, 3, 4], [0.5, 0.4, 0.3, 0.2], [0.05, 0.1, 0.15, 0.2]];
    const evalGrid = (keys, theme) => {
      let empty = 0, mono = 0, smooth = 0, maxLv = 0, maxCorner = 0;
      const lv = keys.map(row => row.map(k => (isEmpty(k) ? 0 : theme.level(k))));
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
        const v = lv[r][c];
        if (!v) { empty++; continue; }
        if (v > maxLv) maxLv = v;
        mono += v * W[r][c];
        if (c < N - 1 && lv[r][c + 1]) smooth -= Math.abs(v - lv[r][c + 1]);
        if (r < N - 1 && lv[r + 1][c]) smooth -= Math.abs(v - lv[r + 1][c]);
      }
      if (lv[0][0] === maxLv || lv[0][N - 1] === maxLv || lv[N - 1][0] === maxLv || lv[N - 1][N - 1] === maxLv) maxCorner = maxLv * 4;
      return empty * 6 + mono * 0.55 + smooth * 0.9 + maxCorner;
    };
    const cloneKeys = g.keys();
    let bestDir = -1, bestVal = -Infinity;
    for (let d = 0; d < 4; d++) {
      const sim = new Game(g.theme);
      sim.load(cloneKeys);
      const r1 = sim.move(d);
      if (!r1) continue;
      let val = evalGrid(sim.keys(), g.theme) + r1.gained * 0.08;
      // 往前多看一步，避开走完立刻死局的方向
      let nextBest = -Infinity;
      const k1 = sim.keys();
      for (let d2 = 0; d2 < 4; d2++) {
        const sim2 = new Game(g.theme);
        sim2.load(k1);
        const r2 = sim2.move(d2);
        if (r2) nextBest = Math.max(nextBest, evalGrid(sim2.keys(), g.theme) + r2.gained * 0.04);
      }
      val += nextBest === -Infinity ? -500 : nextBest * 0.45;
      if (val > bestVal) { bestVal = val; bestDir = d; }
    }
    return bestDir >= 0 ? { dir: bestDir } : null;
  };

  /* 重放：用种子 + 操作日志从头算一遍。
   * 服务器验证排行榜时调用；返回 null 表示日志不合法（比如走了一步不能动的棋）。 */
  S.replay = function (theme, rec, opts) {
    const g = new Game(theme, opts);
    g.start(rec.seed);
    if (S.applyMoves(g, rec.log || '')) return null;
    return { score: g.score, ranked: g.ranked, maxLevel: Math.max(0, ...g.keys().flat().filter(k => !isEmpty(k)).map(k => theme.level(k))), game: g };
  };

  S.Game = Game;
})(window.So2048);
