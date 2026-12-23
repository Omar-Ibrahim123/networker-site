// Load test: many guests setting up badges and tapping each other at the same moment.
//   node test/load.mjs --base https://networker-preview.<account>.workers.dev --guests 500 --rounds 3
// Only for the test copy or a local copy (it refuses the live address). Needs the blank test badges LT0001, LT0002...
// in the event "loadtest": run the "Load test badges" workflow with "seed" first, and "clean" afterwards.
// Free plan limits are shared with the live site: count about 6 rows written per setup and 11 per connection.
import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
setGlobalDispatcher(new EnvHttpProxyAgent({ keepAliveTimeout: 60000, keepAliveMaxTimeout: 60000 })); // phones already on the Wi-Fi
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const BASE = arg('base', 'http://127.0.0.1:8787'), N = Number(arg('guests', 500)), ROUNDS = Number(arg('rounds', 3)), GAP = Number(arg('gap', 0)), FIRST = Number(arg('first-round', 1));
const KEYS = arg('keys', ''); // a file to keep the pairing keys in, so a second run can skip setup
if (!/^http:\/\/127\.0\.0\.1:|^https:\/\/networker-preview\./.test(BASE)) { console.error('Only the test copy, never the live site.'); process.exit(1); }

const code = (i) => 'LT' + String(i + 1).padStart(4, '0');
const all = {};
async function hit(step, url, init) {
  const t = performance.now(); let status = 0, body = null;
  try { const r = await fetch(BASE + url, init); status = r.status; const x = await r.text(); try { body = JSON.parse(x); } catch (e) { body = x; } } catch (e) { status = 'network: ' + ((e.cause && e.cause.code) || e.message); }
  if (body && body.detail) status += ' ' + body.detail;
  (all[step] = all[step] || []).push({ ms: performance.now() - t, status });
  return { status: parseInt(status, 10) || 0, body };
}
const post = (step, b) => hit(step, '/api/nw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
const pct = (a, p) => Math.round(a[Math.min(a.length - 1, Math.floor(a.length * p))]);
function show(title, t0) {
  console.log('\n' + title + ' (' + ((performance.now() - t0) / 1000).toFixed(1) + ' s)');
  for (const [k, v] of Object.entries(all)) {
    const ms = v.map((x) => x.ms).sort((a, b) => a - b), st = {};
    v.forEach((x) => { st[x.status] = (st[x.status] || 0) + 1; });
    console.log('  ' + k.padEnd(10), 'answers', JSON.stringify(st), ' ms: half', pct(ms, 0.5), ' 95%', pct(ms, 0.95), ' slowest', pct(ms, 1));
    delete all[k];
  }
}
const people = Array.from({ length: N }, (_, i) => ({ code: code(i) }));

// Open the page on every phone first, so the taps that follow really land in the same second.
const warm = async () => { for (let k = 0; k < 2; k++) await Promise.all(people.map(() => hit('open', '/app.js'))); delete all.open; };

let t0;
if (KEYS && existsSync(KEYS)) {
  const k = JSON.parse(readFileSync(KEYS, 'utf8')); people.forEach((p) => { p.key = k[p.code]; });
} else {
  await warm();
  t0 = performance.now();
  await Promise.all(people.map(async (p, i) => {
    await hit('badge', '/api/nw?action=badge&code=' + p.code + '&viewer=public');
    const r = await post('setup', { action: 'claim', code: p.code, consent: true, profile: { name: 'Guest ' + (i + 1), links: { email: 'guest' + (i + 1) + '@example.com' } } });
    if (r.status === 200) p.key = r.body.key;
  }));
  show(N + ' guests set up their badge at the same moment', t0);
  if (KEYS) writeFileSync(KEYS, JSON.stringify(Object.fromEntries(people.map((p) => [p.code, p.key]))));
}
const ready = people.filter((p) => p.key), M = ready.length;
console.log('  set up:', M, 'of', N);
if (M < 2) process.exit(1);

// Round 1: partners tap each other at the same instant (both directions). Later rounds: everyone taps someone new.
const want = new Set();
let made = 0;
for (let r = FIRST - 1; r < FIRST - 1 + ROUNDS; r++) {
  if (GAP) await new Promise((ok) => setTimeout(ok, GAP * 1000));
  await warm();
  t0 = performance.now();
  await Promise.all(ready.map(async (p, i) => {
    const other = ready[r === 0 ? (i ^ 1) : (i + r * 2) % M];
    if (!other || other === p) return;
    const b = await hit('badge', '/api/nw?action=badge&code=' + other.code + '&viewer=paired');
    if (b.status !== 200) return;
    const c = await post('connect', { action: 'connect', me: p.code, key: p.key, code: other.code });
    if (c.status === 200 && c.body.status === 'connected') { made++; want.add([p.code, other.code].sort().join('-')); }
  }));
  show('Round ' + (r + 1) + ': ' + M + ' guests tap at the same moment', t0);
}
await new Promise((ok) => setTimeout(ok, 11000)); // the live numbers are reused for a few seconds
const s = await hit('stats', '/api/nw?action=stats&event=loadtest&t=' + Date.now());
console.log('\nTaps that connected:', made, ' different pairs:', want.size, ' counted on the live screen:', s.body.connections, ' badges counted:', s.body.claimed);
const pick = ready.filter((_, i) => i % Math.ceil(M / 20) === 0);
let bad = 0;
for (const p of pick) {
  const l = await post('list', { action: 'list', me: p.code, key: p.key });
  const exp = [...want].filter((k) => k.split('-').includes(p.code)).length;
  if (l.status !== 200 || l.body.contacts.length < exp) { bad++; console.log('  contacts wrong for', p.code, l.status, l.body.contacts && l.body.contacts.length, 'expected', exp); }
}
console.log('Contact lists checked:', pick.length, ' wrong:', bad);
