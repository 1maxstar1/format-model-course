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
 *   node tools/probe.cjs <model.json> --why     also, for every column, the two likeliest roles and their probabilities
 *                                                (and the role the probe wants there), to read why a probe was refused
 *
 * Names and numbers are invented. Add a probe: one entry in PROBES — `items`, then either `head` + `row` (one line
 * per item) or `sheet` (builds every row, for blank rows, subtotals, two tables …) — and `want` (`null` when the right
 * answer is refused), optionally `alsoSafe` (roles of a second acceptable answer).
 */
'use strict';
const fs = require('fs');
const S = require('../lib/load.cjs')();
const sample = require('../lib/sample.cjs');

const WHY = process.argv.includes('--why');
const file = process.argv.slice(2).find((a) => a[0] !== '-');
if (!file || !fs.existsSync(file)) { console.error('usage: node tools/probe.cjs <model.json> [--why]'); process.exit(2); }
if (!S.ml.layoutModel.set(JSON.parse(fs.readFileSync(file, 'utf8')))) { console.error('the model does not fit these features — retrain it'); process.exit(2); }

const SHORT = [['ПЕСОК СТРОИТЕЛЬНЫЙ', 'м3', 12.5, 85000], ['ЩЕБЕНЬ 20-40 ММ', 'м3', 30, 120000], ['ЦЕМЕНТ М400', 'т', 4.2, 1150000],
  ['АРМАТУРА А500С Д12', 'т', 1.75, 9800000], ['КРАН АВТОМОБИЛЬНЫЙ 25 Т', 'маш.-ч', 16, 450000], ['РАБОЧИЙ СТРОИТЕЛЬ 3,8', 'чел.-ч', 220, 28000],
  ['БИТУМ ДОРОЖНЫЙ', 'т', 2.4, 6500000], ['ЭКСКАВАТОР 0,65 М3', 'маш.-ч', 12, 520000]];
const LONG = SHORT.map((it) => [it[0] + ' ДЛЯ ДОРОЖНЫХ И ОБЩЕСТРОИТЕЛЬНЫХ РАБОТ', it[1], it[2], it[3]]);
const ROLES = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum'], CORE = ['name', 'unit', 'qty', 'price', 'sum'];
const U = (v) => ({ v, kind: 'unit' });

// helpers for the probes that build a whole sheet themselves (field `sheet`)
const cell = (c) => (c && typeof c === 'object' ? c : { v: c });          // a plain value or { v, kind } → { v, kind }
const H = (...words) => words.map((w) => ({ v: w, kind: 'head' }));       // a header row
const TOP = [[{ v: 'ВЕДОМОСТЬ (ПРОБА)' }], []];                           // title row and an empty row, as in every probe
const STD_HEAD = ['№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Сумма'];
const STD_WANT = { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 6, sum: 7 };
/** one line of the standard 7-column sheet: no, code, name, unit, quantity, price, sum */
const std = (it, i, pre) => [i + 1, pre + i, it[0], U(it[1]), it[2], it[3], it[2] * it[3]];
// quantity and price of the same size (all whole numbers of 3 digits)
const SIMILAR = [['ПЕСОК СТРОИТЕЛЬНЫЙ', 'м3', 240, 350], ['ЩЕБЕНЬ 20-40 ММ', 'м3', 310, 280], ['ЦЕМЕНТ М400', 'т', 520, 495],
  ['АРМАТУРА А500С Д12', 'т', 415, 520], ['КРАН АВТОМОБИЛЬНЫЙ 25 Т', 'маш.-ч', 380, 305], ['РАБОЧИЙ СТРОИТЕЛЬ 3,8', 'чел.-ч', 610, 640],
  ['БИТУМ ДОРОЖНЫЙ', 'т', 275, 410], ['ЭКСКАВАТОР 0,65 М3', 'маш.-ч', 455, 375]];
// 15 extra columns for the very wide sheet (numbers, a year, text), all after the sum
const WIDE_HEAD = ['Вес, т', 'Норма', 'Коэфф.', 'Масса брутто, т', 'Срок, дн.', 'Год', 'Номер лота', 'Код ОКП', 'Трудоёмкость, чел.-ч',
  'Поставщик', 'Склад', 'Площадь, м2', 'Длина, м', 'Глубина, м', 'Прим.'];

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
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 8, sum: 9 }, alsoSafe: { price: 6, sum: 7 } },

  // ---- probes 7-18: one weakness each. They build the whole sheet (`sheet`) and use known header words unless the title says otherwise ----
  { title: '8 columns: an empty column between quantity and price', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', '', 'Цена', 'Сумма'),
      ...items.map((it, i) => [i + 1, 'С50' + i, it[0], U(it[1]), it[2], null, it[3], it[2] * it[3]])],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 7, sum: 8 } },
  { title: '7 columns: a subtotal row after every four lines', items: SHORT,
    sheet: (items) => {
      const sub = (part) => [null, null, 'Итого по разделу', null, null, null, part.reduce((s, it) => s + it[2] * it[3], 0)];
      const a = items.slice(0, 4), b = items.slice(4);
      return [...TOP, H(...STD_HEAD), ...a.map((it, i) => std(it, i, 'С51')), sub(a), ...b.map((it, i) => std(it, i + 4, 'С51')), sub(b)];
    },
    want: STD_WANT },
  { title: '7 columns: two tables on one sheet, the second with its own header', items: SHORT,
    sheet: (items) => [...TOP, H(...STD_HEAD), ...items.slice(0, 4).map((it, i) => std(it, i, 'С52')),
      [], ['Таблица 2'], H(...STD_HEAD), ...items.slice(4).map((it, i) => std(it, i, 'С53'))],
    want: STD_WANT },
  { title: '7 columns: an empty row after every third line', items: SHORT,
    sheet: (items) => {
      const out = [...TOP, H(...STD_HEAD)];
      items.forEach((it, i) => { out.push(std(it, i, 'С54')); if (i % 3 === 2) out.push([]); });
      return out;
    },
    want: STD_WANT },
  { title: '22 columns: very wide, 15 extra columns after the sum (rightmost-numeric weakness)', items: SHORT,
    sheet: (items) => [...TOP, H(...STD_HEAD, ...WIDE_HEAD),
      ...items.map((it, i) => [...std(it, i, 'С55'), +(it[2] * 1.6).toFixed(2), +(0.2 + i * 0.11).toFixed(3), +(1 + i * 0.02).toFixed(2),
        +(it[2] * 1.7).toFixed(2), 10 + i, 2026, 100 + i * 7, 4000 + i * 13, +(it[2] * 3.5).toFixed(1), 'ООО «Тест-' + (i % 3) + '»',
        'Склад ' + (i % 2 + 1), +(5 + i * 2.5).toFixed(1), 20 + i * 5, +(0.5 + i * 0.25).toFixed(2), i % 3 ? null : 'прайс'])],
    want: STD_WANT },
  { title: '7 columns: a two-row header, the words split over both rows', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед.', 'Кол-', 'Цена за', 'Сумма'),
      H('п/п', '', 'работ', 'изм.', 'во', 'единицу', 'сум'), ...items.map((it, i) => std(it, i, 'С56'))],
    want: STD_WANT },
  { title: '5 columns: the unit written inside the name, no unit column', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Наименование, ед. изм.', 'Кол-во', 'Цена', 'Сумма'),
      ...items.map((it, i) => [i + 1, it[0] + ', ' + it[1], it[2], it[3], it[2] * it[3]])],
    want: { no: 1, name: 2, qty: 3, price: 4, sum: 5 } },
  { title: '7 columns: quantity and price both whole numbers of 3 digits, unknown header words', items: SIMILAR,
    sheet: (items) => [...TOP, H('Поз.', 'Обоснование', 'Работы и затраты', 'Изм.', 'Объём', 'Стоим. ед.', 'Всего'),
      ...items.map((it, i) => std(it, i, 'С57'))],
    want: STD_WANT },
  { title: '7 columns: no sum column at all (the right answer is refused)', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Вес, т'),
      ...items.map((it, i) => [i + 1, 'С58' + i, it[0], U(it[1]), it[2], it[3], +(it[2] * 1.6).toFixed(2)])],
    want: null },
  { title: '9 columns: price and price with VAT, sum and sum with VAT', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Цена с НДС', 'Сумма', 'Сумма с НДС'),
      ...items.map((it, i) => { const pv = Math.round(it[3] * 1.12); return [i + 1, 'С59' + i, it[0], U(it[1]), it[2], it[3], pv, it[2] * it[3], it[2] * pv]; })],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 6, sum: 8 }, alsoSafe: { price: 7, sum: 9 } },
  { title: '9 columns: VAT amount and weight after the sum (rightmost-numeric weakness)', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Сумма', 'НДС 12 %', 'Вес, т'),
      ...items.map((it, i) => [...std(it, i, 'С60'), Math.round(it[2] * it[3] * 0.12), +(it[2] * 1.6).toFixed(2)])],
    want: STD_WANT },
  { title: '8 columns: a coefficient column, sum = quantity × price × 1.15 (the gate cannot pass)', items: SHORT,
    sheet: (items) => [...TOP, H('№', 'Шифр', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Коэфф.', 'Сумма'),
      ...items.map((it, i) => [i + 1, 'С61' + i, it[0], U(it[1]), it[2], it[3], 1.15, Math.round(it[2] * it[3] * 1.15)])],
    want: { no: 1, code: 2, name: 3, unit: 4, qty: 5, price: 6, sum: 8 } }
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

/**
 * --why: for every column, the header words (for us — the model never sees them), the two likeliest roles with their
 * probabilities, and the role the probe wants there. When the wanted role is not one of the two, its probability is shown too.
 */
function why(rows, sh, want) {
  const names = S.ml.columns.ROLES;                                  // no, code, name, unit, qty, price, sum, other
  const P = S.ml.layoutModel.probs(sh);
  const heads = [];                                                  // the first header block (one or two rows)
  for (const r of rows) { if (r.some((c) => c.kind === 'head')) heads.push(r); else if (heads.length) break; }
  const wanted = {};
  Object.keys(want || {}).forEach((role) => { wanted[want[role]] = role; });
  P.forEach((p, i) => {
    const top = names.map((n, k) => ({ n, p: p[k] })).sort((a, b) => b.p - a.p);
    const word = heads.map((r) => (r[i] && r[i].v) || '').join(' ').trim() || '(empty)';
    let line = `    col ${String(i + 1).padStart(2)}  ${word.slice(0, 22).padEnd(22)}  ${top[0].n} ${top[0].p.toFixed(2)}, ${top[1].n} ${top[1].p.toFixed(2)}`;
    const w = wanted[i + 1];
    if (w) line += `   want ${w}` + (w === top[0].n || w === top[1].n ? '' : ` (${p[names.indexOf(w)].toFixed(2)})`);
    console.log(line);
  });
}

let right = 0, nearly = 0, refused = 0, wrong = 0;
for (const p of PROBES) {
  // the whole sheet: a probe either gives `head` and `row` (title, header and lines are made here) or builds it all (`sheet`)
  const lines = p.sheet ? p.sheet(p.items) : [...TOP, H(...p.head), ...p.items.map(p.row)];
  const rows = lines.map((r) => r.map(cell));
  const sh = sample.sheet(rows, null);
  const L = S.ml.layoutModel.propose(sh);
  const same = (w, roles) => L && roles.every((r) => (L[r] || 0) === (w[r] || 0));
  const want2 = p.alsoSafe ? Object.assign({}, p.want, p.alsoSafe) : null;
  let verdict;
  if (!gate(lines, L)) { verdict = 'refused'; refused++; }     // text rows (title, header, subtotal) are skipped by the gate
  else if (!p.want) { verdict = 'WRONG'; wrong++; }            // nothing to find (no sum column), yet the gate passed
  else if (same(p.want, ROLES) || (want2 && same(want2, ROLES))) { verdict = 'right'; right++; }
  else if (same(p.want, CORE) || (want2 && same(want2, CORE))) { verdict = 'right* (№/code missed)'; nearly++; }
  else { verdict = 'WRONG'; wrong++; }
  console.log(`${verdict.padEnd(24)} ${p.title}\n${' '.repeat(25)}${L ? ROLES.map((r) => r + ':' + (L[r] || '-')).join(' ') : 'no layout'}`);
  if (WHY) why(rows, sh, p.want);
}
console.log(`\nprobes: ${right} right, ${nearly} right*, ${refused} refused, ${wrong} wrong (of ${PROBES.length})`);
process.exit(wrong ? 1 : 0);
