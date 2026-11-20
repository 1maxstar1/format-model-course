/*
 * The columns of a sheet, described for a model that tells which column is which (docs/method.md).
 *
 * Input is a sheet of a format sample (lib/sample.cjs): `g`, one string per row, one character per cell —
 * what kind of thing stands there, never the thing — and `rel`, the column triples with a × b = c. Nothing here
 * reads a name or a price, and nothing here needs the rules' answer: the same description is made for a file the
 * rules read (to learn from) and for one they could not (to propose a layout for).
 *
 *   S.ml.columns.NAMES                  → the feature names, in order (the Python side reads them from the CSV)
 *   S.ml.columns.ROLES                  → the classes: no, code, name, unit, qty, price, sum, other
 *   S.ml.columns.columns(sheet)         → { header, body, cols, X: [[number…] per column 1…cols] }
 *   S.ml.columns.labels(sheet)          → [role per column 1…cols] from the sheet's first labelled block, or null
 *                                          (no block, or blocks that disagree on a column)
 *   S.ml.columns.assign(P)              → { no, code, name, … : column } — P[c][k] = probability that column c+1 is
 *                                          ROLES[k]; each role is given to at most one column, the most likely first
 *
 * Pure — no page, no server, no clock.
 */
var S = (typeof S !== 'undefined' && S) || {};
(function (S) {
  'use strict';
  var ML = S.ml = S.ml || {};

  var ROLES = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum', 'other'];
  // header words (lib/sample.cjs): №, наименование, ед. изм., кол-во, цена, сумма, шифр, примечание, сум, итого
  var HEAD = '#@%*$+&~:=';
  var HEAD_NAMES = ['no', 'name', 'unit', 'qty', 'price', 'sum', 'code', 'note', 'cur', 'total'];
  var TOP_ROWS = 80;

  function kind(ch) {
    if (!ch || ch === '.') return 'empty';
    if (ch >= '0' && ch <= '9') return 'int';
    if (ch >= 'a' && ch <= 'j') return 'frac';
    if (ch >= 'A' && ch <= 'J') return 'fint';
    if (ch >= 'K' && ch <= 'T') return 'ffrac';
    if (ch === 'x' || ch === 'y' || ch === 'z' || ch === 'w' || ch === 'u') return ch;
    if (HEAD.indexOf(ch) >= 0) return 'head';
    return 'other';                                  // '!' section, '^' band
  }
  /** The digits of a number's whole part − 1 (0…9), whatever kind of number it is; −1 for anything else. */
  function level(ch) {
    if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 48;
    if (ch >= 'a' && ch <= 'j') return ch.charCodeAt(0) - 97;
    if (ch >= 'A' && ch <= 'J') return ch.charCodeAt(0) - 65;
    if (ch >= 'K' && ch <= 'T') return ch.charCodeAt(0) - 75;
    return -1;
  }
  function cell(g, r, c) { var s = g[r] || ''; return s.charAt(c - 1) || '.'; }

  var NAMES = ['pos', 'first', 'last', 'ncols'];
  var BODY = ['empty', 'int01', 'int24', 'int5p', 'frac01', 'frac24', 'frac5p', 'formula', 'text_s', 'text_l',
    'nolet', 'fmla_txt', 'unit', 'head_body', 'num', 'lvl_mean', 'lvl_sd'];
  NAMES = NAMES.concat(BODY.map(function (n) { return 'b_' + n; }));
  NAMES = NAMES.concat(HEAD_NAMES.map(function (n) { return 'h_' + n; }));
  NAMES = NAMES.concat(HEAD_NAMES.map(function (n) { return 't_' + n; }));
  // a × b = c: which factor comes first is only where it stands, so the two factors are told apart by their numbers
  // (the smaller-numbered one is usually the quantity) and never by their order (v2: price before quantity was missed)
  NAMES = NAMES.concat(['rel_f', 'rel_c', 'top_f', 'top_c', 'f_small', 'f_large']);
  NAMES = NAMES.concat(['l_num', 'l_text', 'l_unit', 'l_empty', 'r_num', 'r_text', 'r_unit', 'r_empty']);
  NAMES = NAMES.concat(['text_rank1', 'lvl_rank', 'num_first', 'num_last', 'num_index']);

  /** Rows that look like lines of an estimate: at least three cells filled, two of them numbers. */
  function bodyRows(g, cols) {
    var out = [];
    for (var r = 0; r < g.length; r++) {
      var filled = 0, nums = 0;
      for (var c = 1; c <= cols; c++) {
        var k = kind(cell(g, r, c));
        if (k !== 'empty') filled++;
        if (level(cell(g, r, c)) >= 0) nums++;
      }
      if (filled >= 3 && nums >= 2) out.push(r);
    }
    return out;
  }
  /** The header: the row above the first lines with the most header words (−1 when no row has two). */
  function headerRow(g, cols, body) {
    var stop = Math.min(body.length ? body[0] : g.length, TOP_ROWS), best = -1, most = 1;
    for (var r = 0; r < stop; r++) {
      var n = 0;
      for (var c = 1; c <= cols; c++) if ('#@%*$+&~:'.indexOf(cell(g, r, c)) >= 0) n++;
      if (n > most) { most = n; best = r; }
    }
    return best;
  }

  function columns(sheet) {
    var g = sheet.g || [], cols = Math.max(1, Math.min(sheet.cols || 0, 30));
    var body = bodyRows(g, cols);
    var rows = body.length ? body : g.map(function (_, i) { return i; });
    var hdr = headerRow(g, cols, body);
    var nb = Math.max(1, rows.length);
    var stat = [];
    for (var c = 1; c <= cols; c++) {
      var f = {}, lv = [];
      BODY.forEach(function (n) { f[n] = 0; });
      rows.forEach(function (r) {
        var ch = cell(g, r, c), k = kind(ch), l = level(ch);
        if (k === 'empty') f.empty++;
        else if (k === 'int') f[l <= 1 ? 'int01' : l <= 4 ? 'int24' : 'int5p']++;
        else if (k === 'frac') f[l <= 1 ? 'frac01' : l <= 4 ? 'frac24' : 'frac5p']++;
        else if (k === 'fint' || k === 'ffrac') f.formula++;
        else if (k === 'x') f.text_s++;
        else if (k === 'y') f.text_l++;
        else if (k === 'z') f.nolet++;
        else if (k === 'w') f.fmla_txt++;
        else if (k === 'u') f.unit++;
        else if (k === 'head') f.head_body++;
        if (l >= 0) { f.num++; lv.push(l); }
      });
      BODY.forEach(function (n) { if (n !== 'lvl_mean' && n !== 'lvl_sd') f[n] /= nb; });
      var mean = lv.length ? lv.reduce(function (a, b) { return a + b; }, 0) / lv.length : 0;
      var sd = lv.length ? Math.sqrt(lv.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / lv.length) : 0;
      f.lvl_mean = mean / 9; f.lvl_sd = sd / 9;
      // header words: in the header row and the two under it (a two-storey header), and anywhere near the top
      var h = {}, t = {};
      for (var i = 0; i < HEAD.length; i++) { h[HEAD[i]] = 0; t[HEAD[i]] = 0; }
      if (hdr >= 0) for (var r = hdr; r <= hdr + 2 && r < g.length; r++) { var ch = cell(g, r, c); if (ch in h) h[ch] = 1; }
      for (var r2 = 0; r2 < Math.min(g.length, TOP_ROWS); r2++) { var ch2 = cell(g, r2, c); if (ch2 in t) t[ch2] = 1; }
      stat.push({ f: f, h: h, t: t });
    }
    // quantity × price = sum, wherever the names of the columns are
    var rel = (sheet.rel || []).filter(function (x) { return x && x.length >= 4; });
    var relOf = function (c, ats) {
      var m = 0;
      rel.forEach(function (x) { ats.forEach(function (at) { if (x[at] === c) m = Math.max(m, x[3]); }); });
      return Math.min(1, m / nb);
    };
    var top = rel.length ? rel[0] : null;
    // of the top triple's two factors, which has the smaller numbers (then the more fractions): -1 none
    var small = -1, large = -1;
    if (top && stat[top[0] - 1] && stat[top[1] - 1]) {
      var fa = stat[top[0] - 1].f, fb = stat[top[1] - 1].f;
      var key = function (f) { return f.lvl_mean - (f.frac01 + f.frac24 + f.frac5p) * 0.01; };
      if (key(fa) <= key(fb)) { small = top[0]; large = top[1]; } else { small = top[1]; large = top[0]; }
    }
    // ranks over the columns
    var textScore = stat.map(function (s) { return s.f.text_s + s.f.text_l * 2; });
    var maxText = Math.max.apply(null, textScore);
    var numCols = [];
    stat.forEach(function (s, i) { if (s.f.num > 0.5) numCols.push(i); });
    var byLevel = numCols.slice().sort(function (a, b) { return stat[a].f.lvl_mean - stat[b].f.lvl_mean; });

    var X = stat.map(function (s, i) {
      var c = i + 1, f = s.f, L = stat[i - 1], R = stat[i + 1];
      var side = function (n) {
        if (!n) return [0, 0, 0, 1];
        return [n.f.num, n.f.text_s + n.f.text_l, n.f.unit, n.f.empty];
      };
      var row = [cols > 1 ? i / (cols - 1) : 0, c === 1 ? 1 : 0, c === cols ? 1 : 0, cols / 30];
      BODY.forEach(function (n) { row.push(f[n]); });
      for (var k = 0; k < HEAD.length; k++) row.push(s.h[HEAD[k]]);
      for (var k2 = 0; k2 < HEAD.length; k2++) row.push(s.t[HEAD[k2]]);
      row.push(relOf(c, [0, 1]), relOf(c, [2]),
        top && (top[0] === c || top[1] === c) ? 1 : 0, top && top[2] === c ? 1 : 0,
        small === c ? 1 : 0, large === c ? 1 : 0);
      row = row.concat(side(L), side(R));
      var li = byLevel.indexOf(i), ni = numCols.indexOf(i);
      row.push(maxText > 0 && textScore[i] === maxText ? 1 : 0,
        li >= 0 && byLevel.length > 1 ? li / (byLevel.length - 1) : 0,
        ni === 0 ? 1 : 0, ni >= 0 && ni === numCols.length - 1 ? 1 : 0,
        ni >= 0 && numCols.length > 1 ? ni / (numCols.length - 1) : 0);
      return row;
    });
    return { header: hdr, body: body.length, cols: cols, X: X };
  }

  function labels(sheet) {
    var b = sheet.b || [];
    if (!b.length || !b[0].L) return null;
    var cols = Math.max(1, Math.min(sheet.cols || 0, 30));
    var out = [];
    for (var c = 1; c <= cols; c++) out.push('other');
    var put = function (L) {
      var seen = {};
      ROLES.forEach(function (k) {
        if (k === 'other' || !L[k] || L[k] > cols) return;
        seen[L[k]] = k;
      });
      return seen;
    };
    var first = put(b[0].L);
    for (var i = 1; i < b.length; i++) {
      var other = put(b[i].L || {});
      if (JSON.stringify(other) !== JSON.stringify(first)) return null;
    }
    Object.keys(first).forEach(function (c) { out[c - 1] = first[c]; });
    return out;
  }

  function assign(P) {
    var pairs = [];
    P.forEach(function (p, c) {
      for (var k = 0; k < ROLES.length - 1; k++) pairs.push({ c: c + 1, k: k, p: p[k] });
    });
    pairs.sort(function (a, b) { return b.p - a.p; });
    var out = {}, used = {};
    pairs.forEach(function (x) {
      var role = ROLES[x.k];
      if (out[role] || used[x.c]) return;
      // a role goes to a column only when that role beats «other» there
      if (x.p < P[x.c - 1][ROLES.length - 1]) return;
      out[role] = x.c; used[x.c] = 1;
    });
    return out;
  }

  ML.columns = { NAMES: NAMES, ROLES: ROLES, columns: columns, labels: labels, assign: assign };
})(S);
