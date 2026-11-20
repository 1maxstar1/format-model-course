/*
 * Targeted probes: invented sheets built to hit one possible weakness each, run through a trained model the way the
 * program uses it — propose a layout, then the arithmetic gate (quantity × price = sum on ≥ 95 % of at least 3 lines,
 * using the proposed columns). Each probe says what the right layout is; the result is
 *   right    the right layout, and the gate passes
 *   right*   the columns the document is made of (name, unit, quantity, price, sum) are right; only № or code missed
 *   refused  nothing proposed, or the gate failed — safe: nothing would be shown
 *   WRONG    the gate passed with a name, unit, quantity, price or sum column in the wrong place
 *
 *   node tools/probe.cjs <model.json>
 *
 * Names and numbers are invented. Add a probe: one entry in PROBES (head, row, want).
 */
'use strict';
const fs = require('fs');
const S = require('../lib/load.cjs')();
const sample = require('../lib/sample.cjs');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) { console.error('usage: node tools/probe.cjs <model.json>'); process.exit(2); }
if (!S.ml.layoutModel.set(JSON.parse(fs.readFileSync(file, 'utf8')))) { console.error('the model does not fit these features — retrain it'); process.exit(2); }

const SHORT = [['ПЕСОК СТРОИТЕЛЬНЫЙ', 'м3', 12.5, 85000], ['ЩЕБЕНЬ 20-40 ММ', 'м3', 30, 120000], ['ЦЕМЕНТ М400', 'т', 4.2, 1150000],
  ['АРМАТУРА А500С Д12', 'т', 1.75, 9800000], ['КРАН АВТОМОБИЛЬНЫЙ 25 Т', 'маш.-ч', 16, 450000], ['РАБОЧИЙ СТРОИТЕЛЬ 3,8', 'чел.-ч', 220, 28000],
  ['БИТУМ ДОРОЖНЫЙ', 'т', 2.4, 6500000], ['ЭКСКАВАТОР 0,65 М3', 'маш.-ч', 12, 520000]];
const LONG = SHORT.map((it) => [it[0] + ' ДЛЯ ДОРОЖНЫХ И ОБЩЕСТРОИТЕЛЬНЫХ РАБОТ', it[1], it[2], it[3]]);
const ROLES = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum'], CORE = ['name', 'unit', 'qty', 'price', 'sum'];
const U = (v) => ({ v, kind: 'unit' });

const PROBES = [
  { title: '7 columns, long names, unknown header words', items: LONG,
    head: ['Поз.', 'Обоснование', 'Работы и затраты', 'Изм.', 'Объём', 'Стоим. ед.', 'Всего'],
    row: (it, i) => [i + 1, 'С10' + i, it[0], U(it[1]), it[2], it[3], it[2] * it[3]],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 6, sum: 7 } },
  { title: '10 columns: norm, weight and note added; short names', items: SHORT,
    head: ['Поз.', 'Обоснование', 'Работы и затраты', 'Изм.', 'Норма', 'Объём', 'Стоим. ед.', 'Всего', 'Вес, т', 'Примечание'],
    row: (it, i) => [i + 1, 'С10' + i + '-1', it[0], U(it[1]), +(0.1 + i * 0.37).toFixed(3), it[2], it[3], it[2] * it[3], +(it[2] * 1.6).toFixed(2), i % 3 ? null : 'прайс'],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 6, price: 7, sum: 8 } },
  { title: '10 columns: price before quantity, supplier first; short names', items: SHORT,
    head: ['Поставщик', 'П/п', 'Ресурс', 'Шифр', 'Ед.', 'Тариф', 'Расход', 'Сумма, сум', 'Вес, т', 'Код ОКП'],
    row: (it, i) => ['ООО «Тест-' + (i % 3) + '»', i + 1, it[0], 'С20' + i, U(it[1]), it[3], it[2], it[2] * it[3], +(it[2] * 1.6).toFixed(2), 4000 + i * 13],
    want: { no: 2, code: 4, name: 3, unit: 5, qty: 7, price: 6, sum: 8 } },
  { title: '8 columns: price before quantity, long names, known header words', items: LONG,
    head: ['№', 'Шифр', 'Наименование', 'Ед. изм.', 'Цена', 'Количество', 'Сумма', 'Примечание'],
    row: (it, i) => [i + 1, 'С40' + i, it[0], U(it[1]), it[3], it[2], it[2] * it[3], null],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 6, price: 5, sum: 7 } },
  { title: '9 columns: short names, no code column, unknown header words', items: SHORT,
    head: ['Поз.', 'Работы и затраты', 'Изм.', 'Расход', 'Тариф', 'Всего', 'Вес, т', 'Норма', 'Прим.'],
    row: (it, i) => [i + 1, it[0], U(it[1]), it[2], it[3], it[2] * it[3], +(it[2] * 1.6).toFixed(2), +(0.2 + i * 0.11).toFixed(3), null],
    want: { no: 1, name: 2, unit: 3, qty: 4, price: 5, sum: 6 } },
  { title: '10 columns: a base-price pair and a current-price pair', items: SHORT,
    head: ['№', 'Шифр', 'Наименование', 'Ед.', 'Кол-во', 'Цена баз.', 'Сумма баз.', 'Цена тек.', 'Сумма тек.', 'Прим.'],
    row: (it, i) => { const base = Math.round(it[3] / 7.3); return [i + 1, 'С30' + i, it[0], U(it[1]), it[2], base, it[2] * base, it[3], it[2] * it[3], null]; },
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 8, sum: 9 }, alsoSafe: { price: 6, sum: 7 } }
];

/** quantity × price = sum on the proposed columns: the program keeps a sheet only when this holds */
function gate(rows, L) {
  if (!L || !L.qty || !L.price || !L.sum) return false;
  let n = 0, ok = 0;
  rows.forEach((r) => {
    const q = r[L.qty - 1], p = r[L.price - 1], s = r[L.sum - 1];
    const v = (c) => (c && typeof c === 'object' ? c.v : c);
    if (typeof v(q) !== 'number' || typeof v(p) !== 'number' || typeof v(s) !== 'number') return;
    n++; if (sample.agree(v(q) * v(p), v(s))) ok++;
  });
  return n >= 3 && ok / n >= 0.95;
}

let right = 0, nearly = 0, refused = 0, wrong = 0;
for (const p of PROBES) {
  const body = p.items.map(p.row);
  const rows = [[{ v: 'ВЕДОМОСТЬ (ПРОБА)' }], [], p.head.map((h) => ({ v: h, kind: 'head' })),
    ...body.map((r) => r.map((c) => (c && typeof c === 'object' ? c : { v: c })))];
  const L = S.ml.layoutModel.propose(sample.sheet(rows, null));
  const same = (w, roles) => L && roles.every((r) => (L[r] || 0) === (w[r] || 0));
  const want2 = p.alsoSafe ? Object.assign({}, p.want, p.alsoSafe) : null;
  let verdict;
  if (!gate(body, L)) { verdict = 'refused'; refused++; }
  else if (same(p.want, ROLES) || (want2 && same(want2, ROLES))) { verdict = 'right'; right++; }
  else if (same(p.want, CORE) || (want2 && same(want2, CORE))) { verdict = 'right* (№/code missed)'; nearly++; }
  else { verdict = 'WRONG'; wrong++; }
  console.log(`${verdict.padEnd(24)} ${p.title}\n${' '.repeat(25)}${L ? ROLES.map((r) => r + ':' + (L[r] || '-')).join(' ') : 'no layout'}`);
}
console.log(`\nprobes: ${right} right, ${nearly} right*, ${refused} refused, ${wrong} wrong (of ${PROBES.length})`);
process.exit(wrong ? 1 : 0);
