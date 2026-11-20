/*
 * The demo, served on this computer only.
 *
 *   node app/serve.cjs                 → http://localhost:8090
 *   MODEL=<file.json> PORT=<n> node app/serve.cjs
 *
 * Serves app/ and lib/ (nothing else) and the trained model at /model.json. The model is the first that exists of:
 * $MODEL, data/layout-model.json, data/layout-model.synthetic.json (made by python/train.py), app/demo-model.json
 * (a synthetic model kept in the repository so the demo runs without training). The model is loaded, never trained.
 * Uploaded files never leave the browser: the page reads them itself.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = +process.env.PORT || 8090;
const MODELS = [process.env.MODEL, 'data/layout-model.json', 'data/layout-model.synthetic.json', 'app/demo-model.json']
  .filter(Boolean).map((f) => path.resolve(ROOT, f.replace(/^~(?=\/)/, process.env.HOME || '~')));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };

function model() {
  const file = MODELS.find((f) => fs.existsSync(f));
  if (!file) return null;
  return { file, json: fs.readFileSync(file) };
}

const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  if (req.method !== 'GET') return send(405, 'text/plain', 'GET only');
  if (url === '/') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
  if (url === '/model.json') {
    const m = model();
    if (!m) return send(404, 'text/plain', 'no model — run python3 python/train.py');
    res.setHeader('X-Model-File', path.relative(ROOT, m.file).startsWith('..') ? path.basename(m.file) : path.relative(ROOT, m.file));
    return send(200, 'application/json', m.json);
  }
  const rel = path.normalize(url.replace(/\/$/, '/index.html')).replace(/^[/\\]+/, '');
  const file = path.join(ROOT, rel);
  const allowed = ['app', 'lib'].some((d) => file.startsWith(path.join(ROOT, d) + path.sep));
  if (!allowed || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'text/plain', 'not found');
  send(200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
});

server.listen(PORT, '127.0.0.1', () => {
  const m = model();
  console.log(`format model demo: http://localhost:${PORT}`);
  console.log(m ? `model: ${path.relative(ROOT, m.file)}` : 'no model yet — run python3 python/train.py');
});
