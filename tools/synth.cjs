/*
 * Invented estimate layouts, as format samples (no private data).
 *
 *   [ML_KIT=<folder>] node tools/synth.cjs [--formats 120] [--files 3] [--seed 1] [--noise 0.5]
 *
 * --challenge writes a test set from a harder, different distribution instead: header words nobody's rules know,
 * mostly short names, more extra columns, the price often first, a second price pair often present (challenge.jsonl.gz,
 * seed 99 by default). Train on synthetic.jsonl.gz, test on these: the nearest stand-in for real, unseen layouts.
 *
 * --noise (0…1) makes the files as untidy as real ones: empty cells, lines whose sum is not quantity × price (real
 * estimates have some), a second, base-price pair whose arithmetic also holds, and more header
 * words nobody's rules know. At 0 every model scores almost 1.0 and comparisons say nothing.
 *
 * Each format is a layout drawn at random — which columns there are and in what order (the price sometimes before the
 * quantity), the words of the header (some a program's rules would know, many not), one or two header rows, a
 * numbering row, sections, a total, columns that are none of the seven (note, norm, weight, supplier, base price),
 * names short, long or mixed — and each file of it has invented lines. The answer (which column is which) comes from
 * the drawn layout.
 *
 * --layouts v2 (default v1) also draws, each with its own probability per layout: subtotal rows «Итого по разделу»
 * after each section, a coefficient column «Коэфф.» between price and sum (sum = quantity × price × k), a VAT pair
 * «Цена с НДС» / «Сумма с НДС» after the sum, blank separator rows, and text («по факту», «договорная») in a number
 * cell on a few lines. The new columns are labelled other. Without the flag the output is byte-for-byte as before.
 *
 * Writes data/ (or $ML_KIT)/synthetic.jsonl.gz: one JSON line per workbook, { src, hash, read, signature, sample: { sheets } }.
 * Same seed, same files. Names, numbers and prices are made up.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const sample = require('../lib/sample.cjs');

const KIT = process.env.ML_KIT || path.join(__dirname, '..', 'data');      // data/ in the repo, never committed
fs.mkdirSync(KIT, { recursive: true });
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? +process.argv[i + 1] : d; };
const CHALLENGE = process.argv.includes('--challenge');
const FORMATS = arg('formats', CHALLENGE ? 30 : 120), FILES = arg('files', 3), SEED = arg('seed', CHALLENGE ? 99 : 1), NOISE = Math.max(0, Math.min(1, arg('noise', CHALLENGE ? 0.7 : 0.5)));
// --layouts v2 adds new layout features (see the end of layoutOf). v1, the default, draws exactly what it always did:
// layoutOf returns before any v2 draw and the per-line v2 draws only run when their F.* flag is set, so without the
// flag rnd() is called the same number of times → the same bytes.
const iL = process.argv.indexOf('--layouts'), LAYOUTS = iL > 0 ? process.argv[iL + 1] : 'v1';
if (LAYOUTS !== 'v1' && LAYOUTS !== 'v2') { console.error('--layouts must be v1 or v2'); process.exit(1); }
const V2 = LAYOUTS === 'v2';

let st = SEED >>> 0;                                  // mulberry32: the same seed gives the same formats
const rnd = () => { st = (st + 0x6D2B79F5) >>> 0; let t = st; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const chance = (p) => rnd() < p;

// the first three words of each list are ones a program's rules know; the rest are what other programs print
const WORDS = {
  no: ['№', '№ п/п', 'N п/п', '№№', 'Поз.', 'П/п', 'Номер'],
  code: ['Шифр', 'Шифр ресурса', 'Код ресурса', 'Обоснование', 'Код', 'Шифр и номер позиции'],
  name: ['Наименование', 'Наименование ресурсов', 'Наименование работ и затрат', 'Работы и затраты', 'Ресурс',
    'Наименование материалов, машин, труда', 'Описание'],
  unit: ['Ед. изм.', 'Единица измерения', 'Ед.изм', 'Изм.', 'Ед.', 'Измеритель'],
  qty: ['Кол-во', 'Количество', 'Количество единиц', 'Объём', 'Потребность', 'Расход'],
  price: ['Цена', 'Цена за ед.', 'Стоимость единицы', 'Стоим. ед.', 'Цена ед., сум', 'Тариф'],
  sum: ['Сумма', 'Всего', 'Общая стоимость', 'Итого стоимость', 'Стоимость всего', 'Сумма, сум']
};
const EXTRA = [
  { head: 'Примечание', val: () => (chance(0.3) ? pick(['по проекту', 'уточнить', 'прайс', 'п.4.2']) : null) },
  { head: 'Норма', val: () => +(rnd() * 3).toFixed(3) },
  { head: 'Вес, т', val: () => +(rnd() * 40).toFixed(2) },
  { head: 'Поставщик', val: () => pick(['ООО «Альфа-Тест»', 'ЧП «Бета»', 'АО «Гамма»', null]) },
  { head: 'Цена базисная', val: () => Math.round(rnd() * 9000 + 100) }
];
const OTHER = ['bp', 'bs', 'k', 'pv', 'sv'];   // columns that are none of the seven roles (besides the extras x0, x1 …)
const UNITS = ['м3', 'т', 'шт', 'м2', 'м', 'кг', 'маш.-ч', 'чел.-ч', 'компл.', 'л', '100 м', '1000 шт'];
const THINGS = ['ПЕСОК', 'ЩЕБЕНЬ', 'ЦЕМЕНТ', 'АРМАТУРА', 'БИТУМ', 'КИРПИЧ', 'КАБЕЛЬ', 'ТРУБА', 'КРАСКА', 'ДОСКА',
  'ГРУНТОВКА', 'ПРОВОЛОКА', 'ПЛИТКА', 'БЕТОН', 'РАСТВОР', 'КРАН', 'ЭКСКАВАТОР', 'КАТОК', 'АВТОГРЕЙДЕР', 'РАБОЧИЙ'];
const KINDS = ['СТРОИТЕЛЬНЫЙ', 'МАРКИ М400', 'ФРАКЦИИ 20-40 ММ', 'Д12 А500С', 'НЕФТЯНОЙ ДОРОЖНЫЙ', 'ВВГ 3Х2,5', 'СТАЛЬНАЯ 57Х3,5',
  'ПФ-115', 'ОБРЕЗНАЯ 40 ММ', 'ГЛУБОКОГО ПРОНИКНОВЕНИЯ', '25 Т', '0,65 М3', 'СРЕДНИЙ РАЗРЯД 3,8', 'ТЕСТОВЫЙ'];
const TAILS = ['ДЛЯ ДОРОЖНЫХ РАБОТ', 'ПО ГОСТ 8267-93', 'С ДОСТАВКОЙ НА ОБЪЕКТ', 'ДЛЯ ОБЩЕСТРОИТЕЛЬНЫХ РАБОТ', 'ВЫСШЕГО СОРТА'];
const SECTIONS = ['ЗАТРАТЫ ТРУДА', 'МАШИНЫ И МЕХАНИЗМЫ', 'МАТЕРИАЛЫ', 'ОБОРУДОВАНИЕ'];

function layoutOf() {
  const roles = [];
  if (chance(0.85)) roles.push('no');
  if (chance(0.6)) roles.push('code');
  roles.push('name', 'unit', 'qty', 'price', 'sum');
  if (roles.includes('code') && chance(0.25)) { roles.splice(roles.indexOf('code'), 1); roles.splice(roles.indexOf('name') + 1, 0, 'code'); }
  if (chance(0.15)) { roles.splice(roles.indexOf('unit'), 1); roles.splice(roles.indexOf('qty') + 1, 0, 'unit'); }
  if (chance(CHALLENGE ? 0.5 : 0.3)) { const q = roles.indexOf('qty'), p = roles.indexOf('price'); roles[q] = 'price'; roles[p] = 'qty'; }
  // a base-price pair (quantity × base price = base sum) before the current one: true arithmetic, wrong columns
  if (chance(NOISE * 0.5)) roles.splice(Math.min(roles.indexOf('qty'), roles.indexOf('price')), 0, 'bp', 'bs');
  const extras = [], nExtra = CHALLENGE ? 2 + Math.floor(rnd() * 3) : chance(0.5) ? 0 : chance(0.6) ? 1 : 2;
  for (let i = 0; i < nExtra; i++) {
    extras.push(pick(EXTRA));
    roles.splice(chance(0.5) ? roles.indexOf('name') + 1 : roles.length, 0, 'x' + i);
  }
  const unknown = CHALLENGE ? 1 : Math.min(1, pick([0, 0.2, 0.5, 0.9]) + NOISE * 0.4), words = {};
  Object.keys(WORDS).forEach((k) => {
    const w = WORDS[k];
    words[k] = chance(unknown) ? w[3 + Math.floor(rnd() * (w.length - 3))] : w[Math.floor(rnd() * 3)];
  });
  const F = { roles, extras, words, twoStorey: chance(0.3), numbering: chance(0.5), sections: chance(0.5), total: chance(0.8),
    title: Math.floor(rnd() * 5), leftPad: chance(0.15) ? 1 : 0, fracPrice: chance(0.3), upper: chance(0.5),
    names: CHALLENGE ? pick(['short', 'short', 'mixed']) : pick(['short', 'long', 'mixed']) };
  if (!V2) return F;              // v1 stops here: not one more rnd() call
  // v2: new layout features, each drawn with its own probability, after all v1 draws
  F.subtotals = F.sections && chance(0.6);                  // «Итого по разделу» after each section
  if (chance(0.3)) {                                        // a coefficient k just before the sum: sum = qty × price × k
    F.k = pick([0.95, 1.08, 1.15, 1.2, 1.25]);
    roles.splice(roles.indexOf('sum'), 0, 'k');
  }
  if (chance(0.3)) roles.splice(roles.indexOf('sum') + 1, 0, 'pv', 'sv');   // price and sum with VAT (12 %) after the sum
  F.blanks = chance(0.3);                                   // blank separator rows between some lines
  F.textNums = chance(0.3);                                 // «по факту» / «договорная» in a number cell on a few lines
  return F;
}

function lineOf(F, n) {
  const qty = +(rnd() * pick([5, 50, 500, 5000])).toFixed(pick([0, 1, 2, 3])) || 1;
  const price = F.fracPrice ? +(rnd() * 900000 + 100).toFixed(2) : Math.round(rnd() * pick([9000, 900000, 9000000]) + 100);
  // the estimate's own rounding or typing errors: the sum is not quantity × price on some lines
  const sum = Math.round(qty * price * (F.k || 1) * (chance(NOISE * 0.25) ? 1 + (rnd() - 0.5) * 0.1 : 1) * 100) / 100;
  const base = Math.max(1, Math.round(price / (5 + rnd() * 5)));
  const long = F.names === 'long' || (F.names === 'mixed' && chance(0.5));
  const name = pick(THINGS) + ' ' + pick(KINDS) + (long ? ' ' + pick(TAILS) : '');
  const cells = F.roles.map((r) => {
    if (r === 'no') return { v: n };
    if (r === 'code') return { v: 'С' + (100 + Math.floor(rnd() * 900)) + '-' + (1 + Math.floor(rnd() * 99)) };
    if (r === 'name') return { v: F.upper ? name : name.charAt(0) + name.slice(1).toLowerCase() };
    if (r === 'unit') return { v: pick(UNITS), kind: 'unit' };
    if (r === 'qty') return { v: qty };
    if (r === 'price') return { v: price };
    if (r === 'sum') return { v: sum };
    if (r === 'bp') return { v: base };
    if (r === 'bs') return { v: Math.round(qty * base * 100) / 100 };
    if (r === 'k') return { v: F.k };
    if (r === 'pv') return { v: Math.round(price * 1.12 * 100) / 100 };
    if (r === 'sv') return { v: Math.round(sum * 1.12 * 100) / 100 };
    return { v: F.extras[+r.slice(1)].val() };
  }).map((c, i) => (F.roles[i] !== 'name' && chance(NOISE * 0.12) ? { v: null } : c));   // cells left empty
  if (F.textNums && chance(0.08)) {                         // v2: words where a number should be
    if (chance(0.5)) cells[F.roles.indexOf('qty')] = { v: 'по факту' };
    else cells[F.roles.indexOf('price')] = { v: 'договорная' };
  }
  return cells;
}

function sheetOf(F) {
  const rows = [], pad = (cells) => (F.leftPad ? [null].concat(cells) : cells);
  for (let i = 0; i < F.title; i++) rows.push([{ v: pick(['ЛОКАЛЬНАЯ РЕСУРСНАЯ ВЕДОМОСТЬ', 'Объект: ТЕСТОВЫЙ', 'Расчёт потребности', 'Стройка: ДЕМО', null]) }]);
  if (F.title) rows.push([]);
  const headOf = (r) => (r === 'bp' ? 'Цена баз.' : r === 'bs' ? 'Сумма баз.' : r === 'k' ? 'Коэфф.' : r === 'pv' ? 'Цена с НДС' : r === 'sv' ? 'Сумма с НДС' : r[0] === 'x' ? F.extras[+r.slice(1)].head : F.words[r]);
  const head = F.roles.map((r) => ({ v: headOf(r), kind: 'head' }));
  let headerRow;
  if (F.twoStorey) {
    rows.push(pad(head.map((h, i) => (F.roles[i] === 'price' ? { v: 'Сметная стоимость', kind: 'head' } : F.roles[i] === 'sum' ? null : h))));
    headerRow = rows.length;
    rows.push(pad(F.roles.map((r) => (r === 'price' ? { v: 'на единицу', kind: 'head' } : r === 'sum' ? { v: 'общая', kind: 'head' } : null))));
  } else { rows.push(pad(head)); headerRow = rows.length; }
  if (F.numbering) rows.push(pad(F.roles.map((_, i) => ({ v: i + 1 }))));
  const n = 8 + Math.floor(rnd() * 50), parts = F.sections ? SECTIONS.slice(0, 1 + Math.floor(rnd() * 4)) : [null];
  const per = Math.max(2, Math.ceil(n / parts.length)), first = rows.length + 1;
  let k = 1, total = 0;
  parts.forEach((sec) => {
    if (sec) rows.push(pad(F.roles.map((r) => (r === 'name' ? { v: sec, kind: 'section' } : null))));
    let part = 0;
    for (let i = 0; i < per; i++) {
      if (F.blanks && i > 0 && chance(0.12)) rows.push(pad([]));
      const l = lineOf(F, k++), v = l[F.roles.indexOf('sum')].v;
      total += v; part += v; rows.push(pad(l));
    }
    if (F.subtotals) rows.push(pad(F.roles.map((r) => (r === 'name' ? { v: 'Итого по разделу' } : r === 'sum' ? { v: Math.round(part * 100) / 100 } : null))));
  });
  const last = rows.length;
  if (F.total) rows.push(pad(F.roles.map((r) => (r === 'name' ? { v: 'ИТОГО' } : r === 'sum' ? { v: Math.round(total * 100) / 100 } : null))));
  const L = { headerRow };
  F.roles.forEach((r, i) => { if (!OTHER.includes(r) && r[0] !== 'x') L[r] = i + 1 + F.leftPad; });   // the rest is «other»
  return sample.sheet(rows, { L, from: first, to: last });
}

const out = [];
for (let f = 0; f < FORMATS; f++) {
  const F = layoutOf();
  for (let j = 0; j < FILES; j++) {
    const tag = CHALLENGE ? 'ch' : 'syn';
    out.push(JSON.stringify({ src: CHALLENGE ? 'challenge' : 'synthetic', hash: (tag + f + '-' + j).padEnd(16, '0'), read: true, signature: tag + '-' + f,
      sample: { sheets: [Object.assign({ i: 0 }, sheetOf(F))] } }));
  }
}
fs.mkdirSync(KIT, { recursive: true });
const OUT = path.join(KIT, CHALLENGE ? 'challenge.jsonl.gz' : 'synthetic.jsonl.gz');
fs.writeFileSync(OUT, zlib.gzipSync(out.join('\n') + '\n'));
console.log(`${CHALLENGE ? 'challenge' : 'synthetic'}: ${FORMATS} formats × ${FILES} files = ${out.length} workbooks (seed ${SEED}, noise ${NOISE}${V2 ? ', layouts v2' : ''}) → ${OUT}`);
