/*
 * The explanation view, on a tiny invented file and the bundled demo model.
 *
 *   node test/explain.test.cjs
 *
 * Held here: the tool writes one HTML page with one probability block (8 bars) per column of the chosen sheet, all
 * sheets of the file as JSON for the dropdown, --sheet picks the sheet, and nothing is loaded from outside the file.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const sample = require('../lib/sample.cjs');

let fail = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail++; };
const count = (text, re) => (text.match(re) || []).length;

/* ---------------- a tiny file: two invented sheets, 6 and 7 columns */
const head = (words) => words.map((v) => ({ v, kind: 'head' }));
const ITEMS = [[2, 85000], [3.5, 120000], [10, 4500], [1.25, 9800000], [4, 30000]];
const six = [head(['№', 'Наименование', 'Ед. изм.', 'Кол-во', 'Цена', 'Сумма'])]
  .concat(ITEMS.map((q, i) => [{ v: i + 1 }, { v: 'РЕСУРС ' + i }, { v: 'т', kind: 'unit' }, { v: q[0] }, { v: q[1] }, { v: q[0] * q[1] }]));
const seven = [head(['№', 'Шифр', 'Наименование', 'Ед. изм.', 'Цена', 'Кол-во', 'Сумма'])]
  .concat(ITEMS.map((q, i) => [{ v: i + 1 }, { v: 'C-' + i }, { v: 'МАТЕРИАЛ ' + i }, { v: 'м3', kind: 'unit' }, { v: q[1] }, { v: q[0] }, { v: q[0] * q[1] }]));
const sheets = [
  sample.sheet(six, { L: { no: 1, name: 2, unit: 3, qty: 4, price: 5, sum: 6, headerRow: 1 }, from: 2, to: 6 }),
  sample.sheet(seven, { L: { no: 1, code: 2, name: 3, unit: 4, price: 5, qty: 6, sum: 7, headerRow: 1 }, from: 2, to: 6 })
];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'explain-'));
const file = path.join(dir, 'tiny.jsonl.gz');
fs.writeFileSync(file, zlib.gzipSync(JSON.stringify({ hash: 'tiny', read: true, sample: { sheets } }) + '\n'));

const tool = path.join(__dirname, '..', 'tools', 'explain.cjs');
const model = path.join(__dirname, '..', 'app', 'demo-model.json');
const run = (more) => {
  const out = path.join(dir, 'out.html');
  const said = execFileSync(process.execPath, [tool, model, file, '--out', out].concat(more), { encoding: 'utf8' });
  const html = fs.readFileSync(out, 'utf8');
  // the drawn sheet only: the page's script holds the same render code, so its words would be counted twice
  return { said, html, view: html.slice(html.indexOf('<div id="view">'), html.indexOf('<script>')) };
};

/* ---------------- the first sheet (the default) */
const a = run([]);
check(a.html.startsWith('<!doctype html>'), 'one HTML page is written');
check(count(a.view, /class="probs"/g) === 6, 'sheet 0: one probability block per column (6)');
check(count(a.view, /<i class="r-/g) === 6 * 8, 'sheet 0: 8 bars in each block');
check(count(a.view, /class="col ok"/g) === 6, 'sheet 0: the demo model gets all 6 columns right (green)');
check(/const SHEETS = \[/.test(a.html) && count(a.html, /<option /g) === 2, 'both sheets are in the page, with a dropdown');

/* ---------------- another sheet */
const b = run(['--sheet', '1']);
check(count(b.view, /class="probs"/g) === 7 && /1: tiny · sheet 1/.test(b.html), '--sheet 1: 7 probability blocks');

/* ---------------- nothing from outside */
const outside = [a.html, b.html].some((h) => /https?:\/\/|\bsrc=|<link\b|@import/i.test(h));
check(!outside, 'no external URLs, scripts, stylesheets or imports');

fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? `\nexplain.test: ${fail} failed` : '\nexplain.test: all ok');
process.exit(fail ? 1 : 0);
