/*
 * The demo app's reading, without a browser: the example workbooks through app/analyse.js and the bundled model.
 *
 *   node test/app.test.cjs [model.json]        (default: app/demo-model.json)
 *
 * Held here: numbers typed as text and units are recognised; the header above the first lines is coded as header
 * words; the column-numbering row is not an estimate line; the tidy and the unusual example are read with the right
 * columns and the right total; a sheet that is not an estimate is refused; the server serves nothing outside app/ and lib/.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'app', 'vendor', 'xlsx.full.min.js'), 'utf8'));
/* global XLSX */
const S = require('../lib/load.cjs')();
const sample = require('../lib/sample.cjs');
const A = require('../app/analyse.js');

let fail = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail++; };

/* ---------------- cells */
check(A.asNumber('1 234,5') === 1234.5 && A.asNumber('12.5') === 12.5 && A.asNumber('12 м') === null && A.asNumber(7) === 7, 'numbers, also typed as text');
check(A.isUnit('м3') && A.isUnit('маш.-ч') && A.isUnit('Чел.-ч') && A.isUnit('100 м2') && !A.isUnit('Песок') && !A.isUnit('Сумма'), 'units of measure');
const R = A.rows([['СМЕТА'], ['№', 'Наименование', 'Кол-во'], [1, 'Песок', '2,5'], [null, 'Раздел 2. Работы'], [2, 'Щебень', 3]]);
check(R[1][1].kind === 'head' && R[2][2].v === 2.5 && R[3][1].kind === 'section' && !R[4][1].kind, 'header cells, numbers as text, a section band');
const L = { qty: 2, price: 3, sum: 4 };
const G = A.gate(A.rows([['№', 'Кол', 'Цена', 'Сумма'], [1, 2, 3, 4], [1, 2, 10, 20], [2, 3, 10, 30], [3, 4, 10, 40]]), L, sample);
check(G.n === 3 && G.pass, 'the column-numbering row is not an estimate line');

/* ---------------- the examples through the model */
const file = process.argv[2] || path.join(__dirname, '..', 'app', 'demo-model.json');
check(S.ml.layoutModel.set(JSON.parse(fs.readFileSync(file, 'utf8'))), 'the bundled model fits the features');
function read(name) {
  const wb = XLSX.read(fs.readFileSync(path.join(__dirname, '..', 'app', 'examples', name)));
  return wb.SheetNames.map((sn) => {
    const ws = wb.Sheets[sn], rg = XLSX.utils.decode_range(ws['!ref']); rg.s.r = 0; rg.s.c = 0;
    return A.sheet(XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: rg }), S, sample);
  });
}
const pick = (L) => L && ['no', 'name', 'unit', 'qty', 'price', 'sum'].map((r) => L[r] || '-').join(',');

const [tidy] = read('tidy.xlsx');
check(tidy.gate.pass && pick(tidy.layout) === '1,3,4,5,6,7', `tidy: read with the right columns (${pick(tidy.layout)})`);
check(tidy.items.length === 16 && Math.abs(tidy.total - 104521500) < 1, `tidy: 16 lines, total 104 521 500 (${tidy.items.length}, ${tidy.total})`);

const [unusual, summary] = read('unusual.xlsx');
check(unusual.gate.pass && pick(unusual.layout) === '1,3,4,6,5,7', `unusual: price before quantity, unknown header words, read right (${pick(unusual.layout)})`);
check(!summary.usable, 'unusual: the summary sheet has no estimate lines');

const [notEst] = read('not-an-estimate.xlsx');
check(notEst.usable && !notEst.gate.pass, `not an estimate: refused (${notEst.reason})`);

/* ---------------- the server serves only app/ and lib/ */
const src = fs.readFileSync(path.join(__dirname, '..', 'app', 'serve.cjs'), 'utf8');
check(/\['app', 'lib'\]\.some/.test(src) && /'127\.0\.0\.1'/.test(src), 'the server: only app/ and lib/, on this computer only');

console.log(fail ? `\n${fail} FAILED` : '\napp.test: all ok');
process.exit(fail ? 1 : 0);
