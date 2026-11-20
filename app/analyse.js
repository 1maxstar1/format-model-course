/*
 * The demo's reading of one Excel sheet, from cells to a verdict. Used by the page (app.js) and by test/app.test.cjs.
 *
 *   Analyse.rows(aoa)                 → rows of { v, kind } for lib/sample.cjs: numbers (also "1 234,5" typed as
 *                                       text), units, header cells above the first lines, section bands
 *   Analyse.sheet(aoa, S, sample)     → { usable, sample, probs, layout, gate, items, total, reason }
 *
 * aoa is the sheet as rows of plain values, row 1 and column A first (XLSX.utils.sheet_to_json with header: 1).
 * S is the global the model modules hang off (S.ml.columns, S.ml.layoutModel); sample is lib/sample.cjs.
 *
 * The model only says where the columns are. A layout is accepted only when quantity × price = sum holds on at least
 * 95 % of at least 3 lines (the same gate the full program and tools/probe.cjs use); otherwise nothing is shown.
 */
(function (root) {
  'use strict';
  var MAX_ROWS = 600, MAX_COLS = 30, MIN_SCORE = 0.95, MIN_ROWS = 3;

  // units of measure seen in estimates, compared without spaces and dots, lower case
  var UNITS = ('м м2 м3 м² м³ мм см км т тн кг г л шт штук компл комплект кт к-т га пм погм мп кв.м квм куб.м кубм ' +
    'маш-ч машч маш-час машчас чел-ч челч чел-час челчас ч час смена см сут мес рейс ткм квт квтч ед услед ' +
    'упак рулон лист пара набор точка узел место объект тыс.шт тысшт 100м 100м2 100м3 1000м3 10м 1000шт').split(' ')
    .map(function (u) { return norm(u); });
  function norm(t) { return String(t).toLowerCase().replace(/ё/g, 'е').replace(/[\s.]/g, ''); }
  function isUnit(t) {
    var u = norm(t);
    return u.length > 0 && u.length <= 9 && (UNITS.indexOf(u) >= 0 || /^\d{1,4}(м|м2|м3|т|шт|км|кг)$/.test(u));
  }
  /** "1 234,50" → 1234.5; anything that is not a plain number → null */
  function asNumber(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    var t = v.replace(/[\s ]/g, '');
    if (!/^-?\d+([.,]\d+)?$/.test(t)) return null;
    return parseFloat(t.replace(',', '.'));
  }
  function filled(v) { return v != null && String(v).trim() !== ''; }

  function rows(aoa) {
    var R = (aoa || []).slice(0, MAX_ROWS).map(function (r) { return (r || []).slice(0, MAX_COLS); });
    var isBody = R.map(function (r) {
      var f = 0, n = 0;
      r.forEach(function (v) { if (filled(v)) f++; if (asNumber(v) !== null) n++; });
      return f >= 3 && n >= 2;
    });
    var first = isBody.indexOf(true);
    if (first < 0) first = R.length;
    return R.map(function (r, i) {
      var nonEmpty = r.filter(filled);
      var band = i > first && nonEmpty.length === 1 && asNumber(nonEmpty[0]) === null && String(nonEmpty[0]).trim().length > 3;
      return r.map(function (v) {
        if (!filled(v)) return null;
        var n = asNumber(v);
        if (n !== null) return { v: n };
        var t = String(v).trim();
        if (i < first) return { v: t, kind: 'head' };          // above the first lines: the header and the title
        if (band) return { v: t, kind: 'section' };
        if (isUnit(t)) return { v: t, kind: 'unit' };
        return { v: t };
      });
    });
  }

  /** the row of column numbers under a header (1, 2, 3 … left to right) is not an estimate line */
  function numbering(r) {
    var nums = r.filter(function (c) { return c && typeof c.v === 'number'; }).map(function (c) { return c.v; });
    return nums.length >= 3 && nums.every(function (v, i) { return i === 0 ? v === Math.round(v) : v === nums[i - 1] + 1; });
  }

  function gate(R, L, sample) {
    var n = 0, ok = 0, lines = [];
    if (!L || !L.qty || !L.price || !L.sum) return { n: 0, ok: 0, score: null, pass: false, lines: lines };
    R.forEach(function (r, i) {
      var q = r[L.qty - 1], p = r[L.price - 1], s = r[L.sum - 1];
      if (numbering(r)) return;
      if (!q || !p || !s || typeof q.v !== 'number' || typeof p.v !== 'number' || typeof s.v !== 'number') return;
      var good = sample.agree(q.v * p.v, s.v);
      n++; if (good) ok++;
      lines.push({ row: i + 1, good: good });
    });
    var score = n ? ok / n : null;
    return { n: n, ok: ok, score: score, pass: n >= MIN_ROWS && score >= MIN_SCORE, lines: lines };
  }

  function sheet(aoa, S, sample) {
    var R = rows(aoa);
    var out = { usable: false, rows: R, sample: null, probs: null, layout: null, gate: null, items: [], total: 0, reason: '' };
    var lines = R.filter(function (r) { return r.filter(function (c) { return c && typeof c.v === 'number'; }).length >= 2; }).length;
    if (lines < MIN_ROWS) { out.reason = 'no estimate lines on this sheet (fewer than ' + MIN_ROWS + ' rows with numbers)'; return out; }
    out.usable = true;
    out.sample = sample.sheet(R, null);
    out.probs = S.ml.layoutModel.probs(out.sample);
    out.layout = S.ml.layoutModel.propose(out.sample);
    out.gate = gate(R, out.layout, sample);
    if (!out.layout) { out.reason = 'the model found no name, quantity, price and sum columns'; return out; }
    if (!out.gate.pass) {
      out.reason = out.gate.n < MIN_ROWS
        ? 'fewer than ' + MIN_ROWS + ' lines have numbers in the proposed quantity, price and sum columns'
        : 'quantity × price = sum holds on only ' + out.gate.ok + ' of ' + out.gate.n + ' lines (' + Math.round(out.gate.score * 100) + ' %, needs 95 %)';
      return out;
    }
    var L = out.layout, cell = function (r, c) { return c && r[c - 1] ? r[c - 1].v : ''; };
    out.gate.lines.forEach(function (ln) {
      var r = R[ln.row - 1];
      out.items.push({ row: ln.row, no: cell(r, L.no), code: cell(r, L.code), name: cell(r, L.name), unit: cell(r, L.unit),
        qty: cell(r, L.qty), price: cell(r, L.price), sum: cell(r, L.sum), good: ln.good });
      out.total += cell(r, L.sum);
    });
    return out;
  }

  var api = { rows: rows, sheet: sheet, gate: gate, isUnit: isUnit, asNumber: asNumber, MIN_SCORE: MIN_SCORE, MIN_ROWS: MIN_ROWS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Analyse = api;
})(typeof window !== 'undefined' ? window : this);
