/*
 * Format samples → one row per column for the format model.
 *
 *   [ML_KIT=<folder>] node tools/make-dataset.cjs
 *
 * Folder  data/ in the repo, or $ML_KIT
 * Reads   $ML_KIT/synthetic.jsonl.gz        (tools/synth.cjs)
 *         $ML_KIT/challenge.jsonl.gz        (tools/synth.cjs --challenge: the harder test set)
 *         $ML_KIT/layout-samples.jsonl.gz   (only on the team lead's computer: real samples, private, never shared)
 * Writes  $ML_KIT/columns.csv               group, source, file, sheet, col, header, label, <60 features>
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const S = require('../lib/load.cjs')();

const F = S.ml.columns;
const KIT = process.env.ML_KIT || path.join(__dirname, '..', 'data');      // data/ in the repo, never committed
fs.mkdirSync(KIT, { recursive: true });

const lines = (file) => (fs.existsSync(file)
  ? zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const docs = [
  ...lines(path.join(KIT, 'layout-samples.jsonl.gz')).map((d) => Object.assign(d, { src: 'real' })),
  ...lines(path.join(KIT, 'synthetic.jsonl.gz')).map((d) => Object.assign(d, { src: 'synthetic' })),
  ...lines(path.join(KIT, 'challenge.jsonl.gz')).map((d) => Object.assign(d, { src: 'challenge' }))
];
if (!docs.length) { console.error('no samples — run: node tools/synth.cjs'); process.exit(1); }

const out = [['group', 'source', 'file', 'sheet', 'col', 'header', 'label'].concat(F.NAMES).join(',')];
const byLabel = {};
let sheets = 0, skipped = 0;
for (const d of docs) {
  if (!d.read) continue;
  for (const sh of (d.sample && d.sample.sheets) || []) {
    const lab = F.labels(sh);
    if (!lab) { skipped++; continue; }
    const desc = F.columns(sh);
    sheets++;
    desc.X.forEach((x, i) => {
      byLabel[lab[i]] = (byLabel[lab[i]] || 0) + 1;
      out.push([d.signature, d.src, String(d.hash).slice(0, 8), sh.i, i + 1, sh.b[0].L.headerRow || 0, lab[i]]
        .concat(x.map((v) => +v.toFixed(5))).join(','));
    });
  }
}
fs.writeFileSync(path.join(KIT, 'columns.csv'), out.join('\n') + '\n');
console.log(`workbooks ${docs.length}; labelled sheets ${sheets} (skipped ${skipped}); columns ${out.length - 1}: ` +
  Object.keys(byLabel).sort().map((k) => `${k} ${byLabel[k]}`).join(', '));
