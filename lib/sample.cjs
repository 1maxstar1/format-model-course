/*
 * Format samples, made from rows whose kind of value is known (synthetic layouts, probes).
 *
 * A format sample describes a sheet without what it says: one character per cell — the kind of thing standing there,
 * never the thing — plus the column triples where a × b = c holds. The full program makes samples from real Excel
 * files; here the generator already knows what it wrote, so a cell is coded from its value and its role:
 *
 *   .        empty                             0…9  a whole number, by its number of digits − 1 (capped at 9)
 *   a…j      a number with a fraction (by the digits of its whole part)
 *   x  y     text with letters: short, long (over 24 characters)
 *   z        text without letters that is not a number
 *   u        a unit of measure
 *   header words:  #  №   @  наименование   %  ед. изм.   *  кол-во   $  цена   +  сумма / всего / стоимость
 *                  &  шифр / код / обоснование   =  итого   ~  примечание   :  сум   ^  a section band
 *
 *   sample.code(value, kind)      → that character; kind: 'unit', 'section', 'head' (a header cell) or undefined
 *   sample.sheet(rows, label)     → { cols, g, rel, b } — rows: [[{ v, kind }…]…]; label: { L, from, to } or null
 *   sample.agree(a, b)            → a is b, give or take how b was rounded
 *
 * Node: require('./sample.cjs'). Browser: <script src="lib/sample.cjs"> gives window.FormatSample.
 */
(function (root) {
'use strict';

const LETTER = /[A-Za-zЀ-ӿ]/;
const MAX_COLS = 30, MAX_ROWS = 600, MAX_NUMS = 10, TOP_REL = 6;

function key(t) {
  return String(t).toUpperCase().replace(/Ё/g, 'Е').replace(/[^A-ZА-Я0-9№]+/g, ' ').trim();
}

/** A header word → its character, or ''. The same vocabulary the program's samples use. */
function headCode(t) {
  const u = key(t);
  if (/^\s*№/.test(t) || /^N( П П)?$/.test(u) || u === 'П П') return '#';
  if (u.indexOf('НАИМЕНОВАНИЕ') === 0) return '@';
  if (/^ЕД/.test(u) && u.indexOf('ИЗМ') > 0) return '%';
  if (u.indexOf('КОЛ ВО') === 0 || u.indexOf('КОЛИЧЕСТВО') === 0) return '*';
  if (u.indexOf('ЦЕНА') === 0 || u.indexOf('НА ЕДИНИЦУ') === 0 || u.indexOf('СТОИМОСТЬ ЗА') === 0) return '$';
  if (u.indexOf('СУММА') === 0 || u === 'ВСЕГО' || u === 'ОБЩАЯ' || u.indexOf('ОБЩАЯ СТОИМОСТЬ') === 0 ||
      u.indexOf('СМЕТНАЯ СТОИМОСТЬ') === 0 || u === 'СТОИМОСТЬ') return '+';
  if (u.indexOf('ШИФР') === 0 || /^КОД( |$)/.test(u) || u.indexOf('ОБОСНОВАНИЕ') === 0) return '&';
  if (/^(ИТОГО|ВСЕГО)( |$)/.test(u)) return '=';
  if (u.indexOf('ПРИМЕЧАНИЕ') === 0) return '~';
  if (u === 'СУМ') return ':';
  return '';
}

function numCode(v) {
  const a = Math.floor(Math.abs(v));
  const b = a < 1 ? 0 : Math.min(9, Math.floor(Math.log(a) / Math.LN10 + 1e-9));
  const whole = Math.abs(v - Math.round(v)) < 1e-9;
  return String.fromCharCode((whole ? 48 : 97) + b);
}

function code(v, kind) {
  if (v == null || v === '') return '.';
  if (typeof v === 'number') return isFinite(v) ? numCode(v) : 'z';
  const t = String(v).trim();
  if (!t) return '.';
  if (kind === 'section') return '^';
  if (!LETTER.test(t)) return /^\s*№/.test(t) ? '#' : 'z';
  const h = headCode(t);
  if (h && (kind === 'head' || h === '=')) return h;
  if (kind === 'unit') return 'u';
  return t.length > 24 ? 'y' : 'x';
}

function agree(a, b) {
  const whole = Math.abs(b - Math.round(b)) < 1e-9;
  return Math.abs(a - b) <= (whole ? 0.51 : Math.max(0.005, Math.abs(b) * 0.001));
}

/** The column triples with a × b = c, the most frequent first, each with the number of rows that hold it. */
function relations(rows) {
  const count = {};
  rows.slice(0, MAX_ROWS).forEach((row) => {
    const nums = [];
    (row || []).slice(0, MAX_COLS).forEach((cell, i) => {
      if (nums.length < MAX_NUMS && cell && typeof cell.v === 'number' && cell.v !== 0) nums.push([i + 1, cell.v]);
    });
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        const p = nums[i][1] * nums[j][1];
        for (let k = 0; k < nums.length; k++) {
          if (k === i || k === j || !agree(p, nums[k][1])) continue;
          const id = nums[i][0] + ',' + nums[j][0] + ',' + nums[k][0];
          count[id] = (count[id] || 0) + 1;
        }
      }
    }
  });
  return Object.keys(count).sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1)).slice(0, TOP_REL)
    .map((id) => id.split(',').map(Number).concat(count[id]));
}

function sheet(rows, label) {
  const cols = Math.min(MAX_COLS, rows.reduce((m, r) => Math.max(m, (r || []).length), 0));
  const g = rows.slice(0, MAX_ROWS).map((r) => (r || []).slice(0, MAX_COLS).map((c) => code(c && c.v, c && c.kind)).join('').replace(/\.+$/, ''));
  while (g.length && !g[g.length - 1]) g.pop();
  const out = { cols, g, rel: relations(rows) };
  if (label) out.b = [{ from: label.from, to: label.to, L: label.L }];
  return out;
}

const api = { code, sheet, agree, relations, headCode };
if (typeof module !== 'undefined' && module.exports) module.exports = api;   // Node
else root.FormatSample = api;                                                // browser: window.FormatSample
})(typeof window !== 'undefined' ? window : this);
