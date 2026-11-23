/*
 * Checks a samples file before it is shared: every cell is only a code (never a leaked name or price), and every
 * sheet has the shape the generator writes.
 *
 *   node tools/check-samples.cjs <file.jsonl.gz>
 *
 * Prints one line per problem, then a summary. Exit code 1 if there is any problem, 0 if the file is clean.
 * In Node: require('./check-samples.cjs').check(docs) → [problem text…] (used by test/check-samples.test.cjs).
 */
'use strict';
const fs = require('fs');
const zlib = require('zlib');

// The characters a row of a sample may contain: the table at the top of lib/sample.cjs (. 0-9 a-j x y z u, the header
// words #@%*$+&~:= and ^ for a section band), plus the codes kind() in lib/layout-columns.js also knows from the full
// program's samples (A-J, K-T numbers made by a formula, w text made by a formula, ! a section).
const ALLOWED = new Set('.0123456789abcdefghij' + 'ABCDEFGHIJKLMNOPQRST' + 'xyzwu' + '#@%*$+&~:=' + '^!');
const CYRILLIC = /[Ѐ-ӿ]/;

// The only keys the generator (tools/synth.cjs) writes, level by level. Anything else could carry private data.
const KEYS = {
  doc: ['src', 'hash', 'read', 'signature', 'sample'],
  sample: ['sheets'],
  sheet: ['i', 'cols', 'g', 'rel', 'b'],
  block: ['from', 'to', 'L'],
  label: ['headerRow', 'no', 'code', 'name', 'unit', 'qty', 'price', 'sum']
};

const isInt = (v) => Number.isInteger(v);

/** Keys of obj that are not in the allowed list. */
function extraKeys(obj, allowed) {
  return Object.keys(obj || {}).filter((k) => !allowed.includes(k));
}

/** What is wrong with one character of a row, or '' if it is allowed. */
function badChar(ch) {
  if (ALLOWED.has(ch)) return '';
  if (CYRILLIC.test(ch)) return 'Cyrillic letter';
  if (ch === ' ') return 'space';
  return 'character not allowed';
}

/** Problems of one sheet; where says which workbook and sheet, for the messages. */
function checkSheet(sh, where) {
  const out = [];
  const bad = (msg) => out.push(where + ': ' + msg);

  extraKeys(sh, KEYS.sheet).forEach((k) => bad(`unexpected key "${k}"`));

  if (!isInt(sh.cols) || sh.cols < 1 || sh.cols > 30) {
    bad(`cols is ${JSON.stringify(sh.cols)}, expected a whole number 1…30`);
    return out;                                  // the column checks below need a valid cols
  }

  // rows: only allowed characters, and no longer than the sheet is wide
  if (!Array.isArray(sh.g)) bad('g is not a list of rows');
  else sh.g.forEach((row, r) => {
    if (typeof row !== 'string') { bad(`row ${r + 1} is not a string`); return; }
    for (let c = 0; c < row.length; c++) {
      const why = badChar(row[c]);
      if (why) { bad(`row ${r + 1}, column ${c + 1}: ${why} ${JSON.stringify(row[c])}`); break; }   // one per row is enough
    }
    if (row.length > sh.cols) bad(`row ${r + 1} has ${row.length} cells, more than cols ${sh.cols}`);
  });

  // rel: [a, b, c, rows] — three columns inside the sheet and a count of rows
  if (!Array.isArray(sh.rel)) bad('rel is not a list');
  else sh.rel.forEach((t, i) => {
    const ok = Array.isArray(t) && t.length === 4 && t.every(isInt) &&
      t.slice(0, 3).every((c) => c >= 1 && c <= sh.cols) && t[3] >= 1;
    if (!ok) bad(`rel ${i + 1} is ${JSON.stringify(t)}, expected 4 whole numbers, the first three columns 1…${sh.cols}`);
  });

  // b: the label blocks (optional) — every labelled column must be inside the sheet
  if (sh.b !== undefined) {
    if (!Array.isArray(sh.b)) bad('b is not a list');
    else sh.b.forEach((blk, i) => {
      extraKeys(blk, KEYS.block).forEach((k) => bad(`label block ${i + 1}: unexpected key "${k}"`));
      const L = (blk && blk.L) || {};
      extraKeys(L, KEYS.label).forEach((k) => bad(`label block ${i + 1}: unexpected key "L.${k}"`));
      KEYS.label.filter((k) => k !== 'headerRow' && L[k] !== undefined).forEach((k) => {
        if (!isInt(L[k]) || L[k] < 1 || L[k] > sh.cols) bad(`label "${k}" is column ${JSON.stringify(L[k])}, outside 1…${sh.cols}`);
      });
    });
  }
  return out;
}

/** All problems in a list of workbooks (the parsed JSON lines of a samples file). */
function check(docs) {
  const out = [];
  docs.forEach((d, n) => {
    const where = `line ${n + 1} (${(d && d.signature) || 'no signature'})`;
    if (!d || typeof d !== 'object') { out.push(`${where}: not a JSON object`); return; }
    extraKeys(d, KEYS.doc).forEach((k) => out.push(`${where}: unexpected key "${k}"`));
    extraKeys(d.sample, KEYS.sample).forEach((k) => out.push(`${where}: unexpected key "sample.${k}"`));
    const sheets = (d.sample && d.sample.sheets) || [];
    if (!Array.isArray(sheets) || !sheets.length) { out.push(`${where}: no sheets`); return; }
    sheets.forEach((sh, s) => out.push(...checkSheet(sh || {}, `${where}, sheet ${s + 1}`)));
  });
  return out;
}

/** Reads a .jsonl.gz file → { docs, problems } (a line that is not JSON is a problem, not a crash). */
function read(file) {
  const docs = [], problems = [];
  zlib.gunzipSync(fs.readFileSync(file)).toString('utf8').split('\n').forEach((line, n) => {
    if (!line.trim()) return;
    try { docs.push(JSON.parse(line)); } catch (e) { problems.push(`line ${n + 1}: not valid JSON`); }
  });
  return { docs, problems };
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node tools/check-samples.cjs <file.jsonl.gz>'); process.exit(2); }
  const { docs, problems } = read(file);
  problems.push(...check(docs));
  problems.forEach((p) => console.log(p));
  const sheets = docs.reduce((s, d) => s + (((d && d.sample && d.sample.sheets) || []).length), 0);
  console.log(`${file}: ${docs.length} workbooks, ${sheets} sheets, ${problems.length} problem(s)` + (problems.length ? '' : ' — clean'));
  process.exit(problems.length ? 1 : 0);
}

module.exports = { check, checkSheet, read, ALLOWED, KEYS };
