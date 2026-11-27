/*
 * The sample checker (tools/check-samples.cjs) on one good sample and several bad ones.
 *
 *   node test/check-samples.test.cjs
 *
 * Held here: a sample made by lib/sample.cjs passes; a leaked Cyrillic word, a space, a character outside the code
 * table, a rel column or a label column outside the sheet and an extra key such as "price" are each caught; the
 * command line prints the problems and exits with 1, and exits with 0 on a clean file.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');
const sample = require('../lib/sample.cjs');
const { check: checkDocs } = require('../tools/check-samples.cjs');

let fail = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail++; };

/* ---------------- a good sample, made the way tools/synth.cjs makes one */
const rows = [[{ v: '№', kind: 'head' }, { v: 'Наименование', kind: 'head' }, { v: 'Ед. изм.', kind: 'head' },
  { v: 'Кол-во', kind: 'head' }, { v: 'Цена', kind: 'head' }, { v: 'Сумма', kind: 'head' }]];
[[2, 85000], [3.5, 120000], [10, 4500]].forEach((q, i) =>
  rows.push([{ v: i + 1 }, { v: 'ПЕСОК ' + i }, { v: 'т', kind: 'unit' }, { v: q[0] }, { v: q[1] }, { v: q[0] * q[1] }]));
const goodSheet = sample.sheet(rows, { L: { headerRow: 1, no: 1, name: 2, unit: 3, qty: 4, price: 5, sum: 6 }, from: 2, to: 4 });
const doc = (sheet) => ({ src: 'synthetic', hash: 'test0-0000000000', read: true, signature: 'test-0',
  sample: { sheets: [Object.assign({ i: 0 }, sheet)] } });
const copy = (o) => JSON.parse(JSON.stringify(o));
const good = doc(goodSheet);

check(checkDocs([good]).length === 0, 'a sample made by lib/sample.cjs passes');

/* ---------------- bad samples: each must give at least one problem that names what is wrong */
const caught = (d, word) => { const p = checkDocs([d]); return p.length > 0 && p.some((m) => m.includes(word)); };

let d = copy(good); d.sample.sheets[0].g[1] = '0ПЕСОКu1';                   // a name leaked instead of its code
check(caught(d, 'Cyrillic letter'), 'a Cyrillic word in a row is caught');

d = copy(good); d.sample.sheets[0].g[1] = '0x u1';                          // a space
check(caught(d, 'space'), 'a space in a row is caught');

d = copy(good); d.sample.sheets[0].g[2] = '0xu?b4';                         // a character outside the table
check(caught(d, 'character not allowed'), 'a character outside the code table is caught');

d = copy(good); d.sample.sheets[0].g[2] = '0xu1b4' + '85000';               // a price leaked: the row is too long
check(caught(d, 'more than cols'), 'a row longer than the sheet is caught');

d = copy(good); d.sample.sheets[0].rel[0] = [4, 5, 9, 3];                   // column 9 in a 6-column sheet
check(caught(d, 'rel 1'), 'a rel column out of range is caught');

d = copy(good); d.sample.sheets[0].rel[0] = [4, 5, 6];                      // only 3 numbers
check(caught(d, 'rel 1'), 'a rel entry without 4 numbers is caught');

d = copy(good); d.sample.sheets[0].b[0].L.sum = 7;                         // label column outside the sheet
check(caught(d, 'label "sum"'), 'a label column out of range is caught');

d = copy(good); d.sample.sheets[0].price = [85000, 120000, 4500];           // an extra key carrying prices
check(caught(d, 'unexpected key "price"'), 'an extra key "price" on a sheet is caught');

d = copy(good); d.client = 'ООО «Альфа»';                                   // an extra key on the workbook
check(caught(d, 'unexpected key "client"'), 'an extra key on the workbook is caught');

d = copy(good); d.sample.sheets[0].b[0].L.supplier = 3;                     // an unknown role in the label
check(caught(d, 'L.supplier'), 'an unknown key in the label is caught');

/* ---------------- the command line: problems printed, exit code 1; clean file, exit code 0 */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-samples-'));
const write = (name, docs) => {
  const f = path.join(dir, name);
  fs.writeFileSync(f, zlib.gzipSync(docs.map((x) => JSON.stringify(x)).join('\n') + '\n'));
  return f;
};
const run = (f) => spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 'check-samples.cjs'), f], { encoding: 'utf8' });

let r = run(write('good.jsonl.gz', [good, good]));
check(r.status === 0 && /2 workbooks, 2 sheets, 0 problem\(s\) — clean/.test(r.stdout), 'command line: a clean file exits with 0');

const leak = copy(good); leak.sample.sheets[0].g[1] = '0ПЕu1b';               // 6 cells: only the Cyrillic is wrong
r = run(write('bad.jsonl.gz', [good, leak]));
check(r.status === 1 && /line 2 .*Cyrillic letter/.test(r.stdout) && /1 problem\(s\)/.test(r.stdout), 'command line: a bad file prints the problem and exits with 1');

fs.rmSync(dir, { recursive: true, force: true });

console.log(fail ? `\n${fail} FAILED` : '\ncheck-samples.test: all ok');
process.exit(fail ? 1 : 0);
