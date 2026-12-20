// Local preview: serves the prototype's pages and /api/nw with fake in-memory storage.
//   ADMIN_KEY=some-long-test-key node test/dev-server.js   -> http://localhost:3000
// Data disappears when you stop it. Nothing here talks to Vercel.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handler, blob } = require('./load-api')();
const liHandler = require('../api/li.js');

// --seed fills the fake store with two hours of made-up totals, to preview the dashboard and report.
if (process.argv.includes('--seed')) {
  const codes = require('../codes.json').codes.filter((c) => !require('../codes.json').samples[c]);
  const start = Date.now() - 2 * 60 * 60 * 1000;
  const claimed = {}, pairs = {};
  codes.forEach((c, i) => { claimed[c] = new Date(start + i * 60000).toISOString(); });
  let k = 0;
  for (let i = 0; i < codes.length; i++) for (let j = i + 1; j < codes.length; j++) {
    if ((i * 7 + j * 3) % 4 === 0) continue;
    const t = start + 600000 + Math.pow(Math.sin(k++ * 12.9898) * 0.5 + 0.5, 0.8) * 6600000;
    pairs[codes[i] + '-' + codes[j]] = new Date(Math.min(t, Date.now())).toISOString();
  }
  const s = { event: 'demo', startedAt: new Date(start).toISOString(), updatedAt: new Date().toISOString(), claimed, pairs, views: { owner: 20, paired: 160, public: 45 }, recent: [] };
  blob.__store.set('s/demo.json', { body: JSON.stringify(s), etag: '"seed"' });
  console.log('Seeded', Object.keys(pairs).length, 'fake connections.');
}
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/li') {
    req.query = Object.fromEntries(url.searchParams);
    return liHandler(req, res);
  }
  if (url.pathname === '/api/nw') {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    req.query = Object.fromEntries(url.searchParams);
    try { req.body = raw ? JSON.parse(raw) : {}; } catch (e) { req.body = {}; }
    return handler(req, res);
  }
  let p = url.pathname;
  if (/^\/s\/[^/]+$/.test(p)) p = '/s';
  if (p === '/') p = '/index';
  const candidates = [p, p + '.html'].map((x) => path.join(root, x));
  const file = candidates.find((f) => f.startsWith(root) && !f.includes('node_modules') && !f.includes(path.sep + 'test' + path.sep) && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
}).listen(process.env.PORT || 3000, () => console.log('NetWorker local preview on http://localhost:' + (process.env.PORT || 3000)));
