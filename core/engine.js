/* So 2048! · 游戏引擎
 * 只管规则：滑动、合并、生成、撤销、存档数据。不碰界面。
 * 每个主题通过 So2048.registerTheme({...}) 注册，可覆盖：
 *   spawn(game)  -> 新方块的 key
 *   merge(a, b)  -> null 或 { k: 新key, score: 得分, events: [...] }
 *   level(k)     -> 等级（皮肤按等级配色）
 *   tile(k)      -> 显示方式 { text } 或 { svg, img, badge }
 *   isWin(k)     -> 是否达成胜利
 * 不写的部分默认用数字规则（相同就合并、翻倍）。
 */
window.So2048 = window.So2048 || {};
(function (S) {
  'use strict';
  const N = 4;
  const VEC = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上 右 下 左
  S.N = N;
  S.themes = S.themes || {};

  const NUMERIC = {
    spawn: () => (Math.random() < 0.9 ? 2 : 4),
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

  class Game {
    constructor(theme, freeUndos) {
      this.theme = theme;
      this.freeUndos = freeUndos;
      this.nextId = 1;
      this.best = 0;
      this.reset();
    }
    reset() {
      this.grid = Array.from({ length: N }, () => Array(N).fill(null));
      this.score = 0;
      this.won = false;
      this.keep = false;
      this.over = false;
      this.undos = this.freeUndos;
      this.prev = null;
    }
    each(fn) { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) fn(r, c, this.grid[r][c]); }
    make(k) { return { id: this.nextId++, k }; }
    keys() { return this.grid.map(row => row.map(x => (x ? x.k : null))); }
    load(g) { this.grid = g.map(row => row.map(k => (isEmpty(k) ? null : this.make(k)))); }
    snapshot() { return { g: this.keys(), score: this.score, won: this.won, keep: this.keep }; }

    spawn() {
      const empty = [];
      this.each((r, c, x) => { if (!x) empty.push([r, c]); });
      if (!empty.length) return null;
      const [r, c] = empty[(Math.random() * empty.length) | 0];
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

    undo() {
      if (!this.prev || this.undos <= 0) return false;
      const s = this.prev;
      this.load(s.g);
      this.score = s.score; this.won = s.won; this.keep = s.keep; this.over = false;
      this.prev = null; this.undos--;
      return true;
    }

    serialize() {
      return { v: 2, theme: this.theme.id, g: this.keys(), score: this.score, best: this.best, won: this.won,
               keep: this.keep, over: this.over, undos: this.undos, prev: this.prev, at: Date.now() };
    }

    // 兼容第一版存档（空格为 0）
    restore(data) {
      try {
        const d = typeof data === 'string' ? JSON.parse(data) : data;
        if (!d || !Array.isArray(d.g) || d.g.length !== N) return 0;
        this.load(d.g);
        this.score = d.score | 0;
        this.best = Math.max(this.best, d.best | 0, this.score);
        this.won = !!d.won; this.keep = !!d.keep; this.over = !!d.over;
        this.undos = Number.isFinite(d.undos) ? d.undos : this.freeUndos;
        this.prev = d.prev || null;
        return d.at || 1;
      } catch (e) { return 0; }
    }
  }

  S.Game = Game;
})(window.So2048);
