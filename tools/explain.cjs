/*
 * Explanation view: what the model sees in one sheet, and what it says about each column.
 *
 *   node tools/explain.cjs <model.json> <samples.jsonl.gz> [--sheet k] [--out file.html]
 *
 * Reads   a saved model (python/train.py, or app/demo-model.json) and a file of format samples (tools/synth.cjs)
 * Writes  data/explain.html (or $ML_KIT/explain.html, or --out): one HTML file, no external libraries, that shows
 *         - the format sample as a grid, one coloured cell per character, with a legend
 *         - above each column, 8 bars: the model's probability for each role (S.ml.layoutModel.probs)
 *         - the proposed layout (S.ml.layoutModel.propose); if the sample has a label, each column green (right)
 *           or red (wrong)
 *         - a dropdown and arrows to move between all sheets of the file (their data is in the page as JSON)
 *
 * k counts from 0 over all sheets of the file, in file order (default 0, the first sheet).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const S = require('../lib/load.cjs')();

const C = S.ml.columns, M = S.ml.layoutModel;
const MAX_ROWS = 80;                     // rows of the grid shown; the model itself reads more

/* ---------------- the command line */
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
const sheetArg = opt('--sheet'), outArg = opt('--out');
const [modelFile, samplesFile] = args;
if (!modelFile || !samplesFile || !fs.existsSync(modelFile) || !fs.existsSync(samplesFile)) {
  console.error('usage: node tools/explain.cjs <model.json> <samples.jsonl.gz> [--sheet k] [--out file.html]');
  process.exit(2);
}
if (!M.set(JSON.parse(fs.readFileSync(modelFile, 'utf8')))) {
  console.error('the model does not fit these features — retrain it');
  process.exit(2);
}

/* ---------------- every sheet of the file → what the page needs */
const docs = zlib.gunzipSync(fs.readFileSync(samplesFile)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const sheets = [];
docs.forEach((d, f) => {
  if (!d.read || !d.sample) return;
  d.sample.sheets.forEach((sh, i) => {
    const P = M.probs(sh);                       // one row of 8 probabilities per column
    const proposed = M.propose(sh);              // { name: 2, qty: 5, … }, or null when the sheet is refused
    const A = proposed || C.assign(P);           // refused: still show the model's partial guess, to see why
    const role = P.map(() => 'other');           // the proposed role of each column
    C.ROLES.forEach((r) => { if (A[r]) role[A[r] - 1] = r; });
    const label = C.labels(sh);                  // the right role of each column, or null
    // the a × b = c trace for the proposed quantity, price and sum: on how many rows it holds
    const t = (sh.rel || []).find((x) => A.qty && A.sum && x[2] === A.sum &&
      ((x[0] === A.qty && x[1] === A.price) || (x[0] === A.price && x[1] === A.qty)));
    sheets.push({
      title: (d.signature || d.hash || 'file ' + f) + ' · sheet ' + i,
      cols: P.length, g: sh.g.slice(0, MAX_ROWS), more: Math.max(0, sh.g.length - MAX_ROWS),
      p: P.map((row) => row.map((v) => Math.round(v * 1000) / 1000)),
      role, label, layout: !!proposed, headerRow: proposed ? proposed.headerRow : 0,
      body: C.columns(sh).body, trace: t ? t[3] : 0
    });
  });
});
if (!sheets.length) { console.error('no readable sheets in ' + samplesFile); process.exit(1); }
const k = sheetArg === undefined ? 0 : Number(sheetArg);
if (!(k >= 0 && k < sheets.length && Number.isInteger(k))) {
  console.error('--sheet must be 0 … ' + (sheets.length - 1));
  process.exit(2);
}

/* ---------------- one sheet → HTML. Runs here for the first view and again in the page when the sheet changes. */
function render(s) {
  const ROLES = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum', 'other'];
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const kind = (ch) => ch === '.' ? 'e' : /[0-9]/.test(ch) ? 'n' : /[a-j]/.test(ch) ? 'f' : ch === 'x' ? 'x'
    : ch === 'y' ? 'y' : ch === 'u' ? 'u' : ch === '^' ? 's' : ch === '=' ? 't' : ch === 'z' ? 'z' : 'h';
  let right = 0;
  let h = '<table class="grid"><tr><th></th>';
  for (let c = 0; c < s.cols; c++) {                       // one probability block per column
    const ok = s.label ? s.label[c] === s.role[c] : null;
    if (ok) right++;
    h += '<th class="col ' + (ok === null ? '' : ok ? 'ok' : 'bad') + '"><div class="probs">';
    s.p[c].forEach((v, r) => {
      h += '<i class="r-' + ROLES[r] + '" style="height:' + Math.round(v * 40) + 'px" title="' + ROLES[r] + ' ' + v.toFixed(3) + '"></i>';
    });
    const sure = s.p[c][ROLES.indexOf(s.role[c])];
    h += '</div><b>' + (c + 1) + '</b><span>' + s.role[c] + '</span><small class="' + (sure < 0.6 ? 'low' : '') + '">' +
      Math.round(sure * 100) + ' %</small>' + (s.label && !(s.label[c] === s.role[c]) ? '<small>is ' + s.label[c] + '</small>' : '') + '</th>';
  }
  h += '</tr>';
  s.g.forEach((row, i) => {
    h += '<tr' + (i + 1 === s.headerRow ? ' class="hdr"' : '') + '><th>' + (i + 1) + '</th>';
    for (let c = 0; c < s.cols; c++) {
      const ch = row[c] || '.';
      h += '<td class="k-' + kind(ch) + '">' + esc(ch) + '</td>';
    }
    h += '</tr>';
  });
  h += '</table>';
  if (s.more) h += '<p class="note">… and ' + s.more + ' more rows, not shown.</p>';
  let sum = !s.layout ? 'No layout proposed: the model did not find all of name, quantity, price and sum, so the sheet is refused. ' +
      'Shown: its partial guess.'
    : 'Proposed: ' + ROLES.filter((r) => r !== 'other' && s.role.indexOf(r) >= 0).map((r) => r + ' = column ' + (s.role.indexOf(r) + 1)).join(', ') +
      '. Quantity × price = sum holds on ' + s.trace + ' of ' + s.body + ' lines.';
  if (s.label) sum += ' Label: ' + right + ' of ' + s.cols + ' columns right.';
  return '<p class="sum">' + esc(sum) + '</p>' + h;
}

/* ---------------- the page */
const ROLE_COLOURS = { no: '#8d6e63', code: '#78909c', name: '#1e88e5', unit: '#00897b', qty: '#fb8c00', price: '#8e24aa', sum: '#e53935', other: '#bdbdbd' };
const LEGEND = [['e', '.', 'empty'], ['n', '0…9', 'whole number, by digits − 1'], ['f', 'a…j', 'number with a fraction'],
  ['x', 'x', 'short text'], ['y', 'y', 'long text (over 24 characters)'], ['z', 'z', 'text without letters'], ['u', 'u', 'unit of measure'],
  ['h', '# @ % * $ + & ~ :', 'header words: №, наименование, ед. изм., кол-во, цена, сумма, шифр, примечание, сум'],
  ['t', '=', 'итого (a total)'], ['s', '^', 'section band']];
const json = JSON.stringify(sheets).replace(/</g, '\\u003c');      // safe inside <script>
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Explanation view</title>
<style>
body { font: 14px system-ui, sans-serif; margin: 16px; color: #222; background: #fff; }
nav { display: flex; gap: 8px; align-items: center; margin-bottom: 8px; flex-wrap: wrap; }
.legend span { display: inline-block; margin: 2px 10px 2px 0; }
.legend b, td { font: 12px ui-monospace, monospace; }
.legend b { display: inline-block; padding: 1px 4px; margin-right: 4px; }
.grid { border-collapse: collapse; }
.grid td { width: 22px; height: 16px; text-align: center; border: 1px solid #fff; }
.grid tr > th:first-child { font-weight: normal; color: #999; font-size: 11px; padding-right: 4px; }
.col { vertical-align: bottom; font-size: 11px; font-weight: normal; padding: 2px; border-bottom: 4px solid #ddd; }
.col.ok { border-bottom-color: #2e7d32; } .col.bad { border-bottom-color: #c62828; background: #ffebee; }
.col b, .col span, .col small { display: block; } .col .low { color: #c62828; font-weight: bold; }
.probs { display: flex; align-items: flex-end; height: 40px; gap: 1px; }
.probs i { width: 4px; min-height: 1px; }
tr.hdr td { outline: 2px solid #333; }
${Object.keys(ROLE_COLOURS).map((r) => `.r-${r} { background: ${ROLE_COLOURS[r]}; }`).join('\n')}
.k-e { background: #fafafa; color: #ccc; } .k-n { background: #fff3e0; } .k-f { background: #ffe0b2; }
.k-x { background: #e3f2fd; } .k-y { background: #bbdefb; } .k-z { background: #eeeeee; } .k-u { background: #e0f2f1; }
.k-h { background: #fff59d; font-weight: bold; } .k-t { background: #ffcdd2; } .k-s { background: #d1c4e9; }
.sum { font-weight: 600; } .note { color: #777; }
</style></head><body>
<h1>Explanation view</h1>
<p>Model: ${path.basename(modelFile)} · samples: ${path.basename(samplesFile)} · ${sheets.length} sheets.
The grid is the only thing the model sees. Above each column: its probability for each role (they add up to 1),
the role it gets in the proposed layout, and how sure the model is of that role (red when under 60 %). With a label, the column is
underlined green when it is right and red when it is wrong.</p>
<p class="legend">Roles: ${Object.keys(ROLE_COLOURS).map((r) => `<span><b class="r-${r}">&nbsp;</b>${r}</span>`).join('')}</p>
<p class="legend">Cells: ${LEGEND.map((l) => `<span><b class="k-${l[0]}">${l[1].replace(/&/g, '&amp;')}</b>${l[2]}</span>`).join('')}</p>
<nav><button id="prev">◀</button><select id="pick">${sheets.map((s, i) => `<option value="${i}"${i === k ? ' selected' : ''}>${i}: ${s.title}</option>`).join('')}</select><button id="next">▶</button></nav>
<div id="view">${render(sheets[k])}</div>
<script>
const SHEETS = ${json};
const render = ${render.toString()};
const pick = document.getElementById('pick');
const show = (i) => { pick.value = i; document.getElementById('view').innerHTML = render(SHEETS[i]); };
pick.onchange = () => show(Number(pick.value));
document.getElementById('prev').onclick = () => show((Number(pick.value) + SHEETS.length - 1) % SHEETS.length);
document.getElementById('next').onclick = () => show((Number(pick.value) + 1) % SHEETS.length);
</script>
</body></html>
`;

const out = outArg || path.join(process.env.ML_KIT || path.join(__dirname, '..', 'data'), 'explain.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
const s = sheets[k];
console.log(`sheet ${k} of ${sheets.length} (${s.title}): ${s.cols} columns, ` +
  (s.layout ? 'layout proposed' : 'no layout') + (s.label ? `, ${s.label.filter((r, c) => r === s.role[c]).length} of ${s.cols} columns right` : '') +
  ` → ${out}`);
