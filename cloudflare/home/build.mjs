// Builds the landing page: home/ (source) -> public/index.html, public/home/*.js and the root index.html copy.
//   npm run home            build
//   npm run home -- --serve build, serve on :8787, rebuild on change
//   ONLY=hero,room OUT=/some/dir node home/build.mjs   build some sections only, somewhere else (for testing)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync, watch, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), pub = join(here, '../public');
const out = process.env.OUT || pub, test = out !== pub;
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
const SECTIONS = ['hero', 'stickers', 'room', 'report', 'film', 'price', 'contact'];
const read = p => existsSync(join(here, p)) ? readFileSync(join(here, p), 'utf8') : '';

async function run() {
  if (test) { mkdirSync(out, { recursive: true }); for (const d of ['fonts', 'omar.jpg', 'film.vtt', 'film-poster.jpg', 'favicon.svg', 'people.webp']) if (existsSync(join(pub, d))) cpSync(join(pub, d), join(out, d), { recursive: true }); }
  rmSync(join(out, 'home'), { recursive: true, force: true });
  const js = await build({
    entryPoints: [join(here, 'js/main.js')], outdir: join(out, 'home'), bundle: true, format: 'esm', splitting: true,
    minify: true, target: ['es2022', 'safari16.4'], legalComments: 'linked', chunkNames: 'c/[name]-[hash]', metafile: true, logLevel: 'warning',
    plugins: only ? [{ name: 'only', setup(b) {
      b.onLoad({ filter: /home\/js\/(hero|room|report|stickers|price)\.js$/ }, a => {
        const n = a.path.match(/(\w+)\.js$/)[1];
        return only.includes(n) ? null : { contents: 'export function mount(){}' };
      });
    } }] : [],
  });
  const css = await build({ stdin: { contents: ['base', ...SECTIONS].map(n => read(`css/${n}.css`)).join('\n'), loader: 'css' }, minify: true, write: false, target: ['safari16.4', 'chrome111', 'firefox113'] });
  const shown = only ? SECTIONS.filter(s => only.includes(s)) : SECTIONS;
  // The hero's scripts, all levels deep, so the browser can fetch them together instead of one after another.
  const files = js.metafile.outputs, url = f => '/home/' + f.split('/home/').pop(), need = new Set();
  const walk = f => { if (need.has(f) || !files[f]) return; need.add(f); files[f].imports.forEach(i => walk(i.path)); };
  walk(Object.keys(files).find(f => files[f].entryPoint?.endsWith('js/hero.js')));
  const html = read('page.html')
    .replace('/*PRELOAD*/', () => JSON.stringify([...need].map(url)))
    .replace('/*CSS*/', () => css.outputFiles[0].text.trim())
    .replace('<!--SECTIONS-->', () => shown.map(s => read(`sections/${s}.html`).trimEnd()).join('\n\n'));
  writeFileSync(join(out, 'index.html'), html);
  if (!test) writeFileSync(join(here, '../../index.html'), html);
  const kb = Object.entries(js.metafile.outputs).filter(([f]) => f.endsWith('.js')).map(([f, o]) => `${f.split('/').pop()} ${(o.bytes / 1024).toFixed(1)}KB`).join(', ');
  console.log(`index.html ${(html.length / 1024).toFixed(1)}KB, ${kb}`);
}
await run();

if (process.argv.includes('--serve')) {
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.vtt': 'text/vtt', '.png': 'image/png', '.webp': 'image/webp' };
  // Same content rules as src/worker.js, so anything the live site would block breaks here too.
  const CSP = readFileSync(join(here, '../src/worker.js'), 'utf8').match(/const CSP = \[([\s\S]*?)\]/)[1].match(/"[^"]+"/g).map(s => s.slice(1, -1)).join('; ');
  const port = +(process.env.PORT || 8787);
  createServer((q, r) => {
    let p = normalize(decodeURIComponent(q.url.split('?')[0])); if (p === '/') p = '/index.html'; if (!extname(p)) p += '.html';
    const f = join(out, p); if (!existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'content-security-policy': CSP, 'cache-control': 'no-store' }); r.end(readFileSync(f));
  }).listen(port, () => console.log('http://localhost:' + port));
  let t; watch(here, { recursive: true }, () => { clearTimeout(t); t = setTimeout(() => run().catch(e => console.error(String(e))), 150); });
}
