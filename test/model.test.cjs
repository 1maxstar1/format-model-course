/*
 * The format model's code, on invented sheets and a hand-made model.
 *
 *   node test/model.test.cjs
 *
 * Held here: every column gets the same 60 features; the label of a sheet is one role per column; each role goes to at
 * most one column; the factors of a × b = c are told apart by their numbers, in either order; a model made for other
 * features is refused; the forward pass is the one worked by hand; the sample coding and the a × b = c trace are right.
 */
'use strict';
const S = require('../lib/load.cjs')();
const sample = require('../lib/sample.cjs');
const C = S.ml.columns, M = S.ml.layoutModel, R = C.ROLES;

let fail = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail++; };
const ix = (n) => C.NAMES.indexOf(n);

/* ---------------- the sample coding */
check(sample.code(7) === '0' && sample.code(42) === '1' && sample.code(12.5) === 'b' && sample.code(1062500) === '6', 'numbers by their digits');
check(sample.code('м3', 'unit') === 'u' && sample.code('ПЕСОК') === 'x' && sample.code('ПЕСОК ДЛЯ ДОРОЖНЫХ РАБОТ ВЫСШЕГО СОРТА') === 'y', 'units, short and long text');
check(sample.code('Наименование', 'head') === '@' && sample.code('Кол-во', 'head') === '*' && sample.code('Всего', 'head') === '+' &&
  sample.code('Работы и затраты', 'head') === 'x' && sample.code('ИТОГО') === '=', 'header words, and an unknown one is plain text');
const rows = [[{ v: '№', kind: 'head' }, { v: 'Наименование', kind: 'head' }, { v: 'Ед. изм.', kind: 'head' }, { v: 'Кол-во', kind: 'head' }, { v: 'Цена', kind: 'head' }, { v: 'Сумма', kind: 'head' }]];
[[2, 85000], [3.5, 120000], [10, 4500], [1.25, 9800000]].forEach((q, i) => rows.push([{ v: i + 1 }, { v: 'РЕСУРС ' + i }, { v: 'т', kind: 'unit' }, { v: q[0] }, { v: q[1] }, { v: q[0] * q[1] }]));
const sh = sample.sheet(rows, { L: { no: 1, name: 2, unit: 3, qty: 4, price: 5, sum: 6, headerRow: 1 }, from: 2, to: 5 });
check(sh.g[0] === '#@%*$+' && sh.cols === 6, 'a sheet: one string per row');
check(sh.rel.length && sh.rel[0][0] === 4 && sh.rel[0][1] === 5 && sh.rel[0][2] === 6 && sh.rel[0][3] === 4, 'the a × b = c trace: 4 × 5 = 6 on 4 rows');

/* ---------------- features and labels */
const d = C.columns(sh);
check(d.X.length === 6 && d.X.every((x) => x.length === C.NAMES.length && x.every(Number.isFinite)), `6 columns × ${C.NAMES.length} finite features`);
check(new Set(C.NAMES).size === C.NAMES.length, 'no feature name twice');
check(d.header === 0, 'the header found by its words');
const lab = C.labels(sh);
check(lab.join() === 'no,name,unit,qty,price,sum', 'the label: one role per column');

/* ---------------- the factors, whatever their order */
const fx = (g, rel) => C.columns({ cols: 3, g, rel }).X;
const qf = fx(['*$+', '15a', '16b', '25c'], [[1, 2, 3, 3]]), pf = fx(['$*+', '51a', '61b', '52c'], [[1, 2, 3, 3]]);
check(qf[0][ix('f_small')] === 1 && qf[1][ix('f_large')] === 1 && pf[1][ix('f_small')] === 1 && pf[0][ix('f_large')] === 1,
  'the quantity is the smaller-numbered factor, the price the larger, in either order');

/* ---------------- one role per column */
const P = (o) => R.map((r) => o[r] || 0.01);
const A = C.assign([P({ name: 0.9, other: 0.1 }), P({ name: 0.8, other: 0.1 }), P({ qty: 0.6, other: 0.3 }), P({ price: 0.2, other: 0.7 })]);
check(A.name === 1 && A.qty === 3 && A.price === undefined, 'a role to the likelier column only, and never where «other» is likelier');

/* ---------------- the model */
check(M.set({ v: 1, roles: R, features: C.NAMES.slice(1), mu: [], sd: [], model: { kind: 'softmax', W: [], b: [] } }) === false, 'a model for other features is refused');
const W1 = C.NAMES.map(() => [0, 0]), W2 = [R.map(() => 0), R.map(() => 0)];
W1[ix('pos')] = [1, -1]; W1[ix('first')] = [0.5, 1]; W2[0][R.indexOf('name')] = 1; W2[1][R.indexOf('sum')] = 2;
check(M.set({ v: 1, roles: R, features: C.NAMES, mu: C.NAMES.map(() => 0), sd: C.NAMES.map(() => 1), model: { kind: 'mlp', W1, b1: [0, 0], W2, b2: R.map(() => 0) } }), 'a two-layer network is taken');
const g2 = { cols: 2, g: ['@*', 'y0', 'y1'], rel: [] }, X2 = C.columns(g2).X;
const byHand = X2.map((x) => {
  const h = [Math.max(0, x[ix('pos')] + 0.5 * x[ix('first')]), Math.max(0, -x[ix('pos')] + x[ix('first')])];
  const lg = R.map((_, k) => h[0] * W2[0][k] + h[1] * W2[1][k]), m = Math.max(...lg), e = lg.map((v) => Math.exp(v - m)), s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
});
const got = M.probs(g2);
check(got.every((p, c) => p.every((v, k) => Math.abs(v - byHand[c][k]) < 1e-12)), 'the forward pass is the one worked by hand (ReLU, then softmax)');

console.log(fail ? `\n${fail} FAILED` : '\nmodel.test: all ok');
process.exit(fail ? 1 : 0);
