/*
 * The demo page: an Excel file in, the model's reading of each sheet out.
 * Reading and the verdict are in analyse.js; this file is only the page.
 */
(function () {
  'use strict';
  var ROLES = S.ml.columns.ROLES;                       // no, code, name, unit, qty, price, sum, other
  var LABEL = { no: '№', code: 'Code', name: 'Name', unit: 'Unit', qty: 'Quantity', price: 'Price', sum: 'Sum', other: 'Other' };
  var SHOWN = ['no', 'code', 'name', 'unit', 'qty', 'price', 'sum'];
  var MAX_BYTES = 25 * 1024 * 1024, PREVIEW_ROWS = 60;
  var $ = function (id) { return document.getElementById(id); };
  var state = { sheets: [], at: 0, view: 'cells' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function colour(role) { return 'var(--r-' + role + ')'; }
  function letter(c) { var s = ''; for (c = c - 1; c >= 0; c = Math.floor(c / 26) - 1) s = String.fromCharCode(65 + (c % 26)) + s; return s; }
  function pct(p) { return Math.round(p * 100) + ' %'; }
  function fmt(v) {
    if (typeof v !== 'number') return esc(v);
    return v.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
  }
  function fail(msg) { $('error').textContent = msg; $('error').hidden = !msg; if (msg) $('result').hidden = true; }

  /* ---------------- the model */
  fetch('/model.json').then(function (r) {
    if (!r.ok) throw new Error('no model on the server — run python3 python/train.py, then restart node app/serve.cjs');
    var file = r.headers.get('X-Model-File') || 'model';
    return r.json().then(function (m) { return { m: m, file: file }; });
  }).then(function (x) {
    if (!S.ml.layoutModel.set(x.m)) throw new Error('the model does not fit these features — retrain it with python3 python/train.py');
    var t = x.m.trained_on || {};
    $('model').innerHTML = '<b>' + esc(x.m.selected || x.m.model.kind) + '</b> · trained on ' + esc(t.sheets) + ' sheets, ' +
      esc(t.formats) + ' layouts (' + esc(t.sources || '?') + ') · <span class="muted">' + esc(x.file) + '</span>';
  }).catch(function (e) { $('model').textContent = 'no model'; fail(e.message); });

  /* ---------------- reading a file */
  function read(name, buf) {
    fail('');
    if (!S.ml.layoutModel.ready()) return fail('The model is not loaded yet.');
    if (!/\.(xlsx|xlsm|xls)$/i.test(name)) return fail('«' + name + '» is not an Excel file. Choose a .xlsx or .xls estimate.');
    if (buf.byteLength > MAX_BYTES) return fail('This file is larger than 25 MB — not an estimate this demo can read.');
    var wb;
    try { wb = XLSX.read(new Uint8Array(buf), { type: 'array' }); } catch (e) { return fail('This is not an Excel file the demo can open (' + e.message + ').'); }
    if (!wb.SheetNames.length) return fail('The workbook has no sheets.');
    state.sheets = wb.SheetNames.map(function (sn) {
      var ws = wb.Sheets[sn], aoa = [];
      if (ws && ws['!ref']) {
        var rg = XLSX.utils.decode_range(ws['!ref']); rg.s.r = 0; rg.s.c = 0;      // row 1, column A first
        aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: rg });
      }
      var out;
      try { out = Analyse.sheet(aoa, S, FormatSample); } catch (e) { out = { usable: false, reason: 'could not read this sheet: ' + e.message, rows: [] }; }
      out.name = sn; out.aoa = aoa;
      return out;
    });
    var first = state.sheets.findIndex(function (s) { return s.gate && s.gate.pass; });
    if (first < 0) first = state.sheets.findIndex(function (s) { return s.usable; });
    state.at = Math.max(0, first);
    $('fname').textContent = name;
    var acc = state.sheets.filter(function (s) { return s.gate && s.gate.pass; }).length;
    $('fsheets').textContent = state.sheets.length + ' sheet' + (state.sheets.length > 1 ? 's' : '') + ' · ' + acc + ' read';
    $('result').hidden = false;
    render();
  }

  /* ---------------- drawing one sheet */
  function render() {
    $('tabs').innerHTML = state.sheets.map(function (s, i) {
      var k = s.gate && s.gate.pass ? 'ok' : s.usable ? 'no' : '';
      return '<button class="tab' + (i === state.at ? ' on' : '') + '" role="tab" data-i="' + i + '"><span class="dot ' + k + '"></span>' + esc(s.name) + '</button>';
    }).join('');
    var s = state.sheets[state.at];
    verdict(s); layout(s); grid(s); items(s);
  }

  function verdict(s) {
    var v = $('verdict');
    if (!s.usable) {
      v.className = 'verdict skip';
      v.innerHTML = '<span class="big">–</span><div><strong>Nothing to read on this sheet</strong><p>' + esc(s.reason) + '</p></div>';
    } else if (s.gate.pass) {
      v.className = 'verdict ok';
      v.innerHTML = '<span class="big">✓</span><div><strong>Read — ' + s.items.length + ' lines, total ' + fmt(Math.round(s.total * 100) / 100) +
        '</strong><p>quantity × price = sum holds on ' + s.gate.ok + ' of ' + s.gate.n + ' lines (' + pct(s.gate.score) +
        '). The model chose the columns; the arithmetic confirmed them. Check before use.</p></div>';
    } else {
      v.className = 'verdict no';
      v.innerHTML = '<span class="big">!</span><div><strong>Refused — nothing is shown</strong><p>' + esc(s.reason) +
        '. Refusing is the safe answer: a wrong reading of prices is worse than none.</p></div>';
    }
  }

  function headerText(s, c) {
    var h = s.layout && s.layout.headerRow ? s.aoa[s.layout.headerRow - 1] : null;
    return h && h[c - 1] != null ? String(h[c - 1]).trim() : '';
  }

  function layout(s) {
    var el = $('layout');
    if (!s.usable || !s.layout) { el.innerHTML = ''; return; }
    el.innerHTML = SHOWN.filter(function (r) { return s.layout[r]; }).map(function (r) {
      var c = s.layout[r], p = s.probs[c - 1][ROLES.indexOf(r)], h = headerText(s, c);
      return '<div class="chip"><span class="sw" style="background:' + colour(r) + '"></span><b>' + LABEL[r] + '</b>' +
        '<span class="col">' + letter(c) + '</span>' + (h ? '<span class="h" title="' + esc(h) + '">«' + esc(h) + '»</span>' : '') +
        '<span class="p">' + pct(p) + '</span></div>';
    }).join('');
  }

  function grid(s) {
    var g = $('grid');
    g.className = 'grid' + (state.view === 'sample' ? ' sample' : '');
    $('viewnote').textContent = state.view === 'sample'
      ? 'This is all the model gets: one character per cell for the kind of thing standing there (0–9 a whole number by its digits, a–j a number with a fraction, x/y short/long text, u a unit, @ $ * + … header words). No names, no prices.'
      : 'Each column is coloured by the role the model gave it. The bar is how sure it is; a red edge marks a line where quantity × price ≠ sum.';
    var rows = s.rows || [], cols = Math.min(30, (s.aoa || []).reduce(function (m, r) { return Math.max(m, (r || []).length); }, 0));
    if (!cols) { g.innerHTML = '<tbody><tr><td class="muted">empty sheet</td></tr></tbody>'; return; }
    var roleOf = {};
    if (s.layout) SHOWN.forEach(function (r) { if (s.layout[r]) roleOf[s.layout[r]] = r; });
    var head = '<thead><tr><th class="rn"></th>';
    for (var c = 1; c <= cols; c++) {
      var P = s.probs && s.probs[c - 1], role = roleOf[c], best = 0;
      if (P) P.forEach(function (p, k) { if (p > P[best]) best = k; });
      var shown = role || (P ? ROLES[best] : null), p = P ? P[ROLES.indexOf(shown)] : 0;
      head += '<th style="' + (role ? 'background:color-mix(in srgb,' + colour(role) + ' 14%, var(--surface))' : '') + '"' +
        (P ? ' title="' + ROLES.map(function (r, k) { return LABEL[r] + ' ' + pct(P[k]); }).join(' · ') + '"' : '') + '>' +
        '<span class="letter">' + letter(c) + '</span>' +
        (shown ? '<span class="role' + (role ? '' : ' guess') + '" style="' + (role ? 'color:' + colour(role) : '') + '">' + LABEL[shown] + '</span>' +
          '<span class="bar"><i style="width:' + Math.round(p * 100) + '%;background:' + colour(shown) + '"></i></span>' : '') + '</th>';
    }
    head += '</tr></thead>';
    var bad = {};
    if (s.gate) s.gate.lines.forEach(function (ln) { if (!ln.good) bad[ln.row] = true; });
    var hdr = s.layout && s.layout.headerRow, body = '<tbody>';
    var n = Math.min(rows.length, PREVIEW_ROWS);
    for (var r = 0; r < n; r++) {
      body += '<tr' + (hdr === r + 1 ? ' class="hdr"' : '') + '><td class="rn">' + (r + 1) + '</td>';
      for (var c2 = 1; c2 <= cols; c2++) {
        var cell = rows[r] && rows[r][c2 - 1], role2 = roleOf[c2];
        var tint = role2 ? ' style="background:color-mix(in srgb,' + colour(role2) + ' 7%, transparent)"' : '';
        if (state.view === 'sample') {
          var ch = (s.sample && s.sample.g[r] || '').charAt(c2 - 1) || '.';
          body += '<td' + tint + '>' + esc(ch === '.' ? '' : ch) + '</td>';
        } else {
          var v = cell ? cell.v : '', num = typeof v === 'number';
          var cls = (num ? 'num' : '') + (bad[r + 1] && role2 === 'sum' ? ' bad' : '');
          body += '<td' + tint + (cls ? ' class="' + cls + '"' : '') + ' title="' + esc(v) + '">' + (num ? fmt(v) : esc(v)) + '</td>';
        }
      }
      body += '</tr>';
    }
    if (rows.length > n) body += '<tr><td class="rn">…</td><td colspan="' + cols + '" class="muted">' + (rows.length - n) + ' more rows</td></tr>';
    g.innerHTML = head + body + '</tbody>';
  }

  function items(s) {
    var show = s.usable && s.gate && s.gate.pass;
    $('itemsPanel').hidden = !show;
    if (!show) return;
    var off = s.items.filter(function (it) { return !it.good; }).length;
    $('itemsCount').textContent = s.items.length + ' lines' + (off ? ' · ' + off + ' where quantity × price ≠ sum' : '');
    var cols = SHOWN.filter(function (r) { return s.layout[r]; });
    $('items').innerHTML = '<thead><tr><th>Row</th>' + cols.map(function (r) { return '<th>' + LABEL[r] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      s.items.map(function (it) {
        return '<tr' + (it.good ? '' : ' class="off"') + '><td class="n">' + it.row + '</td>' + cols.map(function (r) {
          var v = it[r];
          return '<td class="' + (r === 'name' ? 'name' : typeof v === 'number' ? 'n' : '') + '">' + (typeof v === 'number' ? fmt(v) : esc(v)) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody><tfoot><tr><td></td>' + cols.map(function (r) {
        return '<td class="n">' + (r === 'sum' ? fmt(Math.round(s.total * 100) / 100) : r === 'name' ? 'Total' : '') + '</td>';
      }).join('') + '</tr></tfoot>';
  }

  /* ---------------- events */
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tab'); if (!b) return;
    state.at = +b.dataset.i; render();
  });
  document.querySelector('.seg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    state.view = b.dataset.view;
    document.querySelectorAll('.seg button').forEach(function (x) { x.classList.toggle('on', x === b); });
    if (state.sheets.length) grid(state.sheets[state.at]);
  });
  $('file').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    f.arrayBuffer().then(function (buf) { read(f.name, buf); });
    e.target.value = '';
  });
  document.querySelectorAll('[data-example]').forEach(function (b) {
    b.addEventListener('click', function () {
      fetch('examples/' + b.dataset.example).then(function (r) {
        if (!r.ok) throw new Error('example not found — run node app/examples/make-examples.cjs');
        return r.arrayBuffer();
      }).then(function (buf) { read(b.dataset.example, buf); }).catch(function (e) { fail(e.message); });
    });
  });
  var drop = $('drop');
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) {
    var f = e.dataTransfer.files[0]; if (!f) return;
    f.arrayBuffer().then(function (buf) { read(f.name, buf); });
  });
})();
