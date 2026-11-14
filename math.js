/* Equation maker for Math Sprint.
   A board is 16 equations whose answers are exactly 1, 2, 3 ... 16, one card each.
   Every step of every equation is a whole number greater than zero. */
(function () {
  'use strict';

  const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const coin = () => Math.random() < 0.5;
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };
  const PREC = { '+': 1, '−': 1, '×': 2, '÷': 2 };

  /* Work backwards from the answer: split `v` with one operation, then keep splitting
     the two parts until `ops` operations have been used. Returns a tree, or null. */
  function build(v, ops, cfg) {
    if (ops === 0) return v <= cfg.maxLeaf ? { v } : null;
    for (const op of shuffle(cfg.ops.slice())) {
      let a, b;
      if (op === '+') {
        if (v < 2) continue;
        const lo = v >= 4 ? 2 : 1;
        a = rand(lo, v - lo); b = v - a;
      } else if (op === '−') {
        const [lo, hi] = cfg.sub(v);
        if (hi < lo) continue;
        b = rand(lo, hi); a = v + b;
      } else if (op === '×') {
        const f = [];
        for (let x = 2; x <= 12; x++) if (v % x === 0 && v / x >= 2 && v / x <= 12) f.push(x);
        if (!f.length) continue;
        a = pick(f); b = v / a;
      } else {
        b = rand(2, cfg.divMax); a = v * b;
        if (a > cfg.maxDividend) continue;
      }
      const lops = rand(0, ops - 1);
      const l = build(a, lops, cfg);
      if (!l) continue;
      const r = build(b, ops - 1 - lops, cfg);
      if (!r) continue;
      return { v, op, l, r };
    }
    return null;
  }

  /* Write a tree out, adding brackets only where the order of operations needs them. */
  function write(n) {
    if (!n.op) return { s: String(n.v), depth: 0, groups: 0 };
    const p = PREC[n.op];
    const L = write(n.l), R = write(n.r);
    let ls = L.s, rs = R.s, ld = L.depth, rd = R.depth, groups = L.groups + R.groups;
    if (n.l.op && PREC[n.l.op] < p) { ls = '(' + ls + ')'; ld++; groups++; }
    if (n.r.op && (PREC[n.r.op] < p || (PREC[n.r.op] === p && (n.op === '−' || n.op === '÷')))) { rs = '(' + rs + ')'; rd++; groups++; }
    return { s: ls + ' ' + n.op + ' ' + rs, depth: Math.max(ld, rd), groups };
  }

  function count(n, c) {
    c = c || { '+': 0, '−': 0, '×': 0, '÷': 0, unit: 0 };
    if (!n.op) return c;
    c[n.op]++;
    if (n.op === '÷' && n.l.v === n.r.v) c.unit++;   // e.g. 6 ÷ 6
    count(n.l, c); count(n.r, c);
    return c;
  }

  function make(v, cfg) {
    for (let tries = 0; tries < 600; tries++) {
      const tree = build(v, pick(cfg.n), cfg);
      if (!tree) continue;
      const w = write(tree);
      const c = count(tree);
      if (w.s.length > (cfg.maxLen || 99)) continue;
      if (Math.max(...splitLines(w.s, cfg.split).map((line) => line.length)) > cfg.maxLine) continue;   // must fit the level's font size
      if (w.depth > (cfg.maxDepth === undefined ? 1 : cfg.maxDepth)) continue;
      if (w.groups > 2) continue;
      if (c.unit && !cfg.allowUnit) continue;
      if (cfg.ok && !cfg.ok(c)) continue;
      return w.s;
    }
    return (v + 7) + ' − 7';   // never reached in practice
  }

  const all = ['+', '−', '×', '÷'];
  const LEVELS = [
    {
      id: 'l1', name: 'Level 1', label: 'Add & subtract', symbol: '+ −', example: '9 + 4   or   15 − 7',
      split: 99, maxLine: 7,
      make(v) { return make(v, { n: [1], ops: ['+', '−'], sub: (x) => [1, 20 - x], maxLeaf: 20, split: this.split, maxLine: this.maxLine }); }
    },
    {
      id: 'l2', name: 'Level 2', label: 'Bigger numbers', symbol: '+ −', example: '63 − 48   or   72 − 56',
      split: 99, maxLine: 7,
      make(v) {
        // About a third of the cards add. An answer of 16 or less can't come from big numbers when adding,
        // so the adding cards use small numbers and the subtracting cards use the bigger ones.
        // 1 can't be made by adding two positive numbers, so the answer 1 always uses subtraction.
        return v >= 2 && Math.random() < 1 / 3
          ? make(v, { n: [1], ops: ['+'], maxLeaf: 16, split: this.split, maxLine: this.maxLine })
          : make(v, { n: [1], ops: ['−'], sub: (x) => [10, 99 - x], maxLeaf: 99, split: this.split, maxLine: this.maxLine });
      }
    },
    {
      id: 'l3', name: 'Level 3', label: 'Multiply & divide', symbol: '× ÷', example: '3 × 4   or   56 ÷ 8',
      split: 99, maxLine: 8,
      make(v) { return make(v, { n: [1], ops: ['×', '÷'], divMax: 12, maxDividend: 144, maxLeaf: 144, allowUnit: true, split: this.split, maxLine: this.maxLine }); }
    },
    {
      id: 'l4', name: 'Level 4', label: 'Two steps', symbol: '( )', example: '2 × 5 + 4   or   (9 + 6) ÷ 3',
      split: 7, maxLine: 9,
      make(v) {
        return make(v, {
          n: [2], ops: all, sub: () => [2, 15], divMax: 9, maxDividend: 99, maxLeaf: 99, split: this.split, maxLine: this.maxLine,
          ok: (c) => c['×'] + c['÷'] >= 1
        });
      }
    },
    {
      id: 'l5', name: 'Level 5', label: 'Many steps', symbol: '÷ ( )', example: '(36 ÷ 4 + 5) × 2 − 12',
      split: 7, maxLine: 12,
      make(v) {
        return make(v, {
          n: [3, 4], ops: all, sub: () => [2, 15], divMax: 9, maxDividend: 144, maxLeaf: 99, maxLen: 22, split: this.split, maxLine: this.maxLine,
          ok: (c) => c['÷'] >= 1 && c['×'] + c['÷'] >= 2 && c['+'] + c['−'] >= 1
        });
      }
    }
  ];

  /* Every card on a level uses the same text size: the largest that fits the level's longest
     allowed line (`maxLine`). The size is a fraction of the card's width. Levels that put long
     equations on two lines are capped so both lines fit the card's height. */
  // A character is about half as wide as the text is tall; short lines are mostly digits, which are wider.
  LEVELS.forEach((l) => { l.size = Math.min(l.split < 99 ? 0.2 : 0.3, 0.95 / (l.maxLine * (l.maxLine <= 8 ? 0.55 : 0.5))); });

  /* Equations longer than the level's `split` length are shown on two lines. The break goes before a + or − that is outside any
     brackets, so the two lines never suggest the wrong order of operations; only an equation
     with no such + or − is broken before a × or ÷. */
  function splitLines(s, split) {
    if (s.length <= split) return [s];
    const tokens = s.split(' ');
    let depth = 0, best = null;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (PREC[t] && depth === 0) {
        const left = tokens.slice(0, i).join(' '), right = tokens.slice(i).join(' ');
        const diff = Math.abs(left.length - right.length);
        if (!best || PREC[t] < best.prec || (PREC[t] === best.prec && diff < best.diff)) best = { prec: PREC[t], diff, lines: [left, right] };
      }
      for (const ch of t) { if (ch === '(') depth++; else if (ch === ')') depth--; }
    }
    return best ? best.lines : [s];
  }

  /* Returns 16 cards in random order: [{ value, text, lines }, ...]. */
  function generate(levelId, cards) {
    const level = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
    const out = [];
    for (let v = 1; v <= cards; v++) {
      const text = level.make(v);
      out.push({ value: v, text, lines: splitLines(text, level.split) });
    }
    return shuffle(out);
  }

  /* Works an equation out from its text. Used only to double-check the generator. */
  function solve(text) {
    const t = text.split(' ').join('').match(/\d+|[()+−×÷]/g);
    let i = 0;
    const atom = () => { if (t[i] === '(') { i++; const v = sum(); i++; return v; } return Number(t[i++]); };
    const term = () => { let v = atom(); while (t[i] === '×' || t[i] === '÷') { const o = t[i++], r = atom(); v = o === '×' ? v * r : v / r; } return v; };
    const sum = () => { let v = term(); while (t[i] === '+' || t[i] === '−') { const o = t[i++], r = term(); v = o === '+' ? v + r : v - r; } return v; };
    return sum();
  }

  window.MS_MATH = { LEVELS, generate, solve };
})();
