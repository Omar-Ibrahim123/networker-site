// Run: npm test
// Starts the real Worker locally (wrangler dev, with a throwaway local D1 database) and talks to it over HTTP.
// Never touches the Cloudflare account or the live database.
import test, { before, after } from 'node:test';
import assert from 'node:assert';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_KEY = 'test-admin-key-1234567890';
const PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = 'http://127.0.0.1:' + PORT;
const ENV = Object.assign({}, process.env, { WRANGLER_SEND_METRICS: 'false', CI: '1' });
let dir, dev;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nw-d1-'));
  execFileSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'networker', '--local', '--persist-to', dir], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  dev = spawn('npx', ['wrangler', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(PORT), '--persist-to', dir,
    '--var', 'ADMIN_KEY:' + ADMIN_KEY, '--var', 'STATS_CACHE_MS:0', '--var', 'NEW_CONN_MAX:7', '--var', 'CANONICAL_ORIGIN:' + BASE, '--show-interactive-dev-session=false'], { cwd: ROOT, env: ENV, stdio: 'ignore', detached: true });
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(BASE + '/api/nw?action=stats&event=demo'); if (r.status === 200) return; } catch (e) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('wrangler dev did not start');
});
after(() => { try { process.kill(-dev.pid); } catch (e) {} rmSync(dir, { recursive: true, force: true }); });

async function call(method, body, query) {
  const u = new URL(BASE + '/api/nw');
  Object.entries(query || {}).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, method === 'POST' ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) } : {});
  return { status: r.status, headers: Object.fromEntries(r.headers), body: await r.json() };
}
const post = (body) => call('POST', body);
const stats = (event) => call('GET', null, { action: 'stats', event: event || 'demo' });
const admin = (action, extra) => post(Object.assign({ action, adminKey: ADMIN_KEY, event: 'demo' }, extra));
const profile = (name) => ({ name, links: { email: name.toLowerCase().replace(/\s/g, '') + '@example.com' } });
async function claim(code, name) {
  const r = await post({ action: 'claim', code, consent: true, profile: profile(name) });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return { me: r.body.me, key: r.body.key };
}
const connect = (who, code) => post({ action: 'connect', me: who.me, key: who.key, code });
const fresh = async () => assert.strictEqual((await admin('admin-reset', { confirm: 'RESET' })).body.ok, true);

test('stats start at zero, are cacheable, unknown events are 404', async () => {
  const r = await stats();
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.connections, 0);
  assert.strictEqual(r.body.claimed, 0);
  assert.strictEqual(r.body.eventName, 'NetWorker prototype');
  assert.match(r.headers['cache-control'], /s-maxage=5/);
  assert.strictEqual(r.body.recent, undefined, 'no names unless the event has them on');
  assert.strictEqual((await stats('nope')).status, 404);
});

test('claims and connections are counted once per pair, both directions', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada Lovelace');
  const b = await claim('C2ZHGK', 'Grace Hopper');
  const c = await claim('F9W2W8', 'Alan Turing');
  assert.strictEqual((await connect(a, 'C2ZHGK')).body.isNew, true);
  const back = await connect(b, 'BSSENV');      // the other way round: same pair
  assert.strictEqual(back.body.isNew, false);
  assert.strictEqual(back.body.how, 'them');
  await connect(a, 'C2ZHGK');                   // repeat tap
  await connect(c, 'BSSENV');
  await connect(a, '56Z3CY');                   // sample: not counted
  assert.strictEqual((await connect(a, 'BSSENV')).body.status, 'self');
  const s = (await stats()).body;
  assert.strictEqual(s.claimed, 3);
  assert.strictEqual(s.connections, 2);
  assert.strictEqual(s.perQuarterHour.length, 1);
  assert.strictEqual(s.perQuarterHour[0].n, 2);
  const text = JSON.stringify(s);
  assert.ok(!/Ada|Grace|example\.com|BSSENV/.test(text), 'stats leak nothing personal: ' + text);
  assert.strictEqual((await post({ action: 'claim', code: 'BSSENV', consent: true, profile: profile('X') })).status, 409);
});

test('badge pages, notes, contacts and profile edits', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada Lovelace');
  await claim('C2ZHGK', 'Grace Hopper');
  const g = (await call('GET', null, { action: 'badge', code: 'C2ZHGK' })).body;
  assert.strictEqual(g.status, 'claimed');
  assert.strictEqual(g.profile.links.email, undefined, 'email hidden from strangers');
  assert.strictEqual((await call('GET', null, { action: 'badge', code: 'H28TEJ' })).body.status, 'unclaimed');
  assert.strictEqual((await call('GET', null, { action: 'badge', code: 'ZZZZZZ' })).status, 404);
  assert.strictEqual((await post({ action: 'note', me: a.me, key: a.key, code: 'C2ZHGK', note: 'hi' })).status, 404);
  const con = await connect(a, 'C2ZHGK');
  assert.strictEqual(con.body.profile.links.email, 'gracehopper@example.com');
  assert.strictEqual((await post({ action: 'note', me: a.me, key: a.key, code: 'C2ZHGK', note: 'Talk about COBOL' })).body.ok, true);
  await connect(a, '56Z3CY');
  const list = (await post({ action: 'list', me: a.me, key: a.key })).body.contacts;
  assert.deepStrictEqual(list.map((x) => x.code).sort(), ['56Z3CY', 'C2ZHGK']);
  assert.strictEqual(list.find((x) => x.code === 'C2ZHGK').note, 'Talk about COBOL');
  const up = await post({ action: 'update', me: a.me, key: a.key, profile: { name: 'Ada L.', headline: 'Maths', links: { email: 'ada@example.com', linkedin: 'adal' } } });
  assert.strictEqual(up.body.profile.links.linkedin, 'https://www.linkedin.com/in/adal');
  const me = (await post({ action: 'me', me: a.me, key: a.key })).body;
  assert.strictEqual(me.profile.name, 'Ada L.');
  assert.strictEqual(me.linkedin, false);
  assert.strictEqual((await post({ action: 'me', me: a.me, key: 'x'.repeat(32) })).status, 401);
  // The badge's view counts land in the event (async, so give it a moment).
  await new Promise((r) => setTimeout(r, 300));
  assert.ok((await admin('admin-report')).body.views.public >= 2);
});

test('simultaneous taps from many phones are all counted (no lost updates)', async () => {
  await fresh();
  const codes = ['H28TEJ', 'JQAZP5', 'K48C84', 'M3ATU8', 'Q55CX8', 'R5FSB9', 'SR7XGC', 'V6M3UV'];
  const people = [];
  for (let i = 0; i < codes.length; i++) people.push(await claim(codes[i], 'Person ' + i));
  const jobs = [];
  for (let i = 0; i < codes.length; i++) for (let j = 0; j < codes.length; j++) if (i !== j) jobs.push(connect(people[i], codes[j]));
  await Promise.all(jobs);
  const r = await admin('admin-report');
  assert.strictEqual(r.body.connections, 28); // 8 people, every pair once
  assert.strictEqual(r.body.claimed, 8);
  assert.strictEqual(r.body.perActive, 7);
  assert.strictEqual(r.body.pctAtLeast3, 100);
  assert.strictEqual((await stats()).body.connections, 28);
});

test('admin actions need the right key and a real event', async () => {
  assert.strictEqual((await post({ action: 'admin-report', adminKey: 'wrong', event: 'demo' })).status, 401);
  assert.strictEqual((await post({ action: 'admin-report', event: 'demo' })).status, 401);
  assert.strictEqual((await admin('admin-check')).body.event, 'demo');
  assert.strictEqual((await admin('admin-check', { event: 'nope' })).status, 404);
  assert.strictEqual((await admin('admin-reset')).status, 400, 'reset needs confirm');
});

test('reset one badge removes it, its connections and its counts', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada');
  const b = await claim('C2ZHGK', 'Grace');
  await claim('F9W2W8', 'Alan');
  await connect(a, 'C2ZHGK'); await connect(a, 'F9W2W8'); await connect(b, 'F9W2W8');
  assert.strictEqual((await admin('admin-reset-badge', { code: 'BSSENV' })).body.ok, true);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: 'BSSENV' })).body.status, 'unclaimed');
  assert.strictEqual((await post({ action: 'me', me: a.me, key: a.key })).status, 401, 'old phone is unpaired');
  const listB = (await post({ action: 'list', me: b.me, key: b.key })).body.contacts.map((x) => x.code);
  assert.deepStrictEqual(listB, ['F9W2W8']);
  const r = (await admin('admin-report')).body;
  assert.strictEqual(r.claimed, 2);
  assert.strictEqual(r.connections, 1);
  assert.strictEqual((await stats()).body.connections, 1);
  assert.strictEqual((await stats()).body.perQuarterHour[0].n, 1);
  assert.strictEqual((await admin('admin-reset-badge', { code: '56Z3CY' })).status, 400, 'samples cannot be reset');
});

test('report: totals by company, sponsors and joined spellings are saved, nothing personal', async () => {
  await fresh();
  const at = async (code, name, org) => {
    const r = await post({ action: 'claim', code, consent: true, profile: Object.assign(profile(name), { org }) });
    return { me: r.body.me, key: r.body.key };
  };
  const a = await at('BSSENV', 'Ada', 'Acme Inc.');
  const b = await at('C2ZHGK', 'Grace', 'ACME');
  await at('F9W2W8', 'Alan', 'acme');
  await at('H28TEJ', 'Edsger', 'UWaterloo');
  await at('JQAZP5', 'Barbara', '');
  await connect(a, 'C2ZHGK'); await connect(a, 'H28TEJ'); await connect(b, 'H28TEJ'); await connect(b, 'JQAZP5');
  let r = (await admin('admin-report')).body;
  assert.deepStrictEqual(r.companies.rows.map((x) => [x.people, x.connections, x.sponsor]), [[3, 4, false]]);
  assert.deepStrictEqual([r.companies.small, r.companies.smallPeople, r.companies.noCompany], [['UWaterloo'], 1, 1]);
  assert.ok(!/Ada|Grace|Edsger|example\.com|BSSENV/.test(JSON.stringify(r)), 'no names, emails or badge codes');
  assert.strictEqual((await post({ action: 'admin-companies', event: 'demo', sponsors: 'x' })).status, 401);
  r = (await admin('admin-companies', { sponsors: 'Acme\nUniversity of Waterloo\nNobody Ltd', companyNames: 'University of Waterloo = UWaterloo, UW' })).body;
  assert.deepStrictEqual(r.companies.rows, [
    { name: 'Acme', people: 3, connections: 4, sponsor: true },
    { name: 'University of Waterloo', people: 1, connections: null, sponsor: true },
  ]);
  assert.deepStrictEqual(r.companies.sponsorsNotFound, ['Nobody Ltd']);
  assert.strictEqual((await admin('admin-report')).body.sponsors, 'Acme\nUniversity of Waterloo\nNobody Ltd');
  assert.strictEqual((await stats()).body.sponsors, undefined, 'not on the public numbers');
  await admin('admin-companies', {});
  assert.strictEqual((await admin('admin-report')).body.sponsors, '');
});

test('end event freezes totals; contacts still save; reopen resumes', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada');
  await claim('C2ZHGK', 'Grace');
  await claim('F9W2W8', 'Alan');
  await connect(a, 'C2ZHGK');
  const end = await admin('admin-end');
  assert.ok(end.body.endedAt);
  assert.ok((await stats()).body.endedAt);
  const late = await connect(a, 'F9W2W8');
  assert.strictEqual(late.body.isNew, true, 'contact still saved');
  await claim('H28TEJ', 'Late Larry');
  let s = (await stats()).body;
  assert.strictEqual(s.connections, 1);
  assert.strictEqual(s.claimed, 3);
  assert.strictEqual((await admin('admin-reopen')).body.endedAt, null);
  assert.strictEqual((await stats()).body.endedAt, null);
});

test('reset event wipes this event only, keeps samples, zeroes totals', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada');
  await claim('C2ZHGK', 'Grace');
  await connect(a, 'C2ZHGK');
  const r = await admin('admin-reset', { confirm: 'RESET' });
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.deleted, 4); // 2 profiles + 2 connection sides
  const rep = (await admin('admin-report')).body;
  assert.strictEqual(rep.connections, 0);
  assert.strictEqual(rep.claimed, 0);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: '56Z3CY' })).body.status, 'claimed');
  await claim('BSSENV', 'Ada again');
});

test('events: create, move badges, make badges, separate totals, live names', async () => {
  await fresh();
  assert.strictEqual((await admin('admin-create-event', { id: 'live', name: 'X' })).status, 400, 'reserved address');
  assert.strictEqual((await admin('admin-create-event', { id: 'communitech', name: 'Communitech Mixer' })).body.ok, true);
  assert.strictEqual((await admin('admin-create-event', { id: 'communitech', name: 'Again' })).status, 409);
  const ct = (extra) => post(Object.assign({ adminKey: ADMIN_KEY, event: 'communitech' }, extra));
  assert.strictEqual((await ct({ action: 'admin-move-codes', codes: 'BSSENV, C2ZHGK zzz' })).body.moved, 2);
  const made = (await ct({ action: 'admin-add-codes', count: 3 })).body.codes;
  assert.strictEqual(made.length, 3);
  const codes = (await ct({ action: 'admin-codes' })).body.codes;
  assert.strictEqual(codes.length, 5);
  // The badge list is host only: without the key nobody can list codes to grab blank badges or collect emails.
  assert.strictEqual((await call('GET', null, { action: 'codes', event: 'communitech' })).status, 405);
  assert.strictEqual((await post({ action: 'admin-codes', event: 'communitech', adminKey: 'wrong-key-123456' })).status, 401);
  assert.strictEqual((await ct({ action: 'admin-live-names', on: true })).body.liveNames, true);

  const a = await claim('BSSENV', 'Ada Lovelace');
  await claim(made[0], 'Grace Hopper');
  await connect(a, made[0]);
  const s = (await stats('communitech')).body;
  assert.strictEqual(s.claimed, 2);
  assert.strictEqual(s.connections, 1);
  assert.deepStrictEqual(s.recent.map((r) => [r.a, r.b]), [['Ada', 'Grace']]);
  const d = (await stats('demo')).body;
  assert.strictEqual(d.claimed, 0, 'demo totals untouched');
  const list = (await admin('admin-events')).body.events;
  assert.ok(list.find((e) => e.id === 'communitech' && e.badges === 5 && e.connections === 1));
});

test('copy from the old site: profiles, contacts, totals; old phones stay paired', async () => {
  await fresh();
  const crypto = await import('node:crypto');
  const key = 'k'.repeat(32), hash = crypto.createHash('sha256').update(key).digest('hex');
  const t = new Date().toISOString();
  const data = {
    profiles: { BSSENV: { name: 'Omar', links: { email: 'o@example.com' }, ownerHash: hash, claimedAt: t, consentAt: t }, C2ZHGK: { name: 'Grace', links: { email: 'g@example.com' }, ownerHash: hash, claimedAt: t } },
    connections: [{ owner: 'BSSENV', other: 'C2ZHGK', how: 'you', savedAt: t, note: 'hi' }, { owner: 'C2ZHGK', other: 'BSSENV', how: 'them', savedAt: t, note: '' }],
    stats: { claimed: { BSSENV: t, C2ZHGK: t }, pairs: { 'BSSENV-C2ZHGK': t }, views: { owner: 3, paired: 1, public: 5 } },
  };
  const r = (await admin('admin-import', { data })).body;
  assert.deepStrictEqual([r.profiles, r.connections, r.claimed, r.pairs], [2, 2, 2, 1]);
  const list = (await post({ action: 'list', me: 'BSSENV', key })).body.contacts;
  assert.strictEqual(list[0].note, 'hi');
  const s = (await stats()).body;
  assert.strictEqual(s.connections, 1);
  assert.strictEqual(s.claimed, 2);
  assert.strictEqual((await admin('admin-report')).body.views.public, 5);
  assert.strictEqual((await admin('admin-import', { from: 'https://evil.example' })).status, 400);
});

test('one phone can only start so many new connections in a few minutes', async () => {
  await fresh();
  const a = await claim('K48C84', 'Ada Lovelace');
  const claimed = ['M3ATU8', 'Q55CX8', 'R5FSB9', 'SR7XGC'];
  for (const c of claimed) await claim(c, 'Person ' + c);
  const others = ['56Z3CY', '83E7R7', '8FT5ED', '93RGHE'].concat(claimed);  // 4 samples + 4 people
  for (const c of others.slice(0, 7)) assert.strictEqual((await connect(a, c)).body.status, 'connected');
  const r = await connect(a, others[7]);
  assert.strictEqual(r.status, 429, 'the 8th new one in the window is refused (limit is 7 in tests)');
  assert.strictEqual((await connect(a, others[0])).body.status, 'connected', 'someone already met still opens');
});

test('pages and addresses', async () => {
  const get = (p) => fetch(BASE + p, { redirect: 'manual' });
  const home = await get('/');
  assert.strictEqual(home.status, 200);
  assert.match(await home.text(), /NetWorker/);
  assert.match(await (await get('/s/BSSENV')).text(), /\/s\\\/\(\[A-Za-z0-9\]\+\)/, 'badge page');
  assert.match(await (await get('/app')).text(), /Tap a badge/);
  assert.match(await (await get('/demo')).text(), /How it works/);
  assert.match(await (await get('/demo/live')).text(), /action=stats&event=/);
  assert.match(await (await get('/demo/admin')).text(), /Enter the admin key/);
  assert.match(await (await get('/demo/report')).text(), /admin-report/);
  assert.match(await (await get('/demo/print')).text(), /admin-codes/);
  assert.strictEqual((await get('/vendor/qrcode.js')).status, 200, 'QR library is served by us, not a CDN');
  const old = await get('/live?goal=50');
  assert.strictEqual(old.status, 302);
  assert.strictEqual(new URL(old.headers.get('location')).pathname + new URL(old.headers.get('location')).search, '/demo/live?goal=50');
  assert.strictEqual((await get('/style.css')).status, 200);
  const li = await get('/api/li?badge=BSSENV');
  assert.strictEqual(li.status, 302);
  assert.strictEqual(li.headers.get('location'), '/s/BSSENV#li_error=off');
  // Any other address (workers.dev, www) moves pages to the real one, carrying the pairing; the API still answers.
  const other = BASE.replace('127.0.0.1', 'localhost');
  const moved = await (await fetch(other + '/s/BSSENV?x=1')).text();
  assert.match(moved, /has moved/);
  assert.ok(moved.includes(JSON.stringify(BASE + '/s/BSSENV?x=1')), 'target');
  assert.match(moved, /nwpair/);
  assert.match(moved, /if\(\/\^#nwpair=\/\.test\(h\)\)h=''/, 'a pairing in the incoming link is dropped');
  // Browser protections on pages and the API.
  const h = home.headers;
  assert.match(h.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.strictEqual(h.get('x-frame-options'), 'DENY');
  assert.strictEqual(h.get('x-content-type-options'), 'nosniff');
  assert.strictEqual(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.strictEqual((await fetch(BASE + '/api/nw?action=stats&event=demo')).headers.get('x-content-type-options'), 'nosniff');
  assert.strictEqual((await fetch(other + '/api/nw?action=stats&event=demo')).status, 200);
});

test('a badge opened from a link asks first; a tap connects', async () => {
  await fresh();
  const a = await claim('H28TEJ', 'Ada Lovelace');
  const g = await claim('F9W2W8', 'Grace Hopper');
  const open = (p, site) => fetch(BASE + p, { redirect: 'manual', headers: site ? { 'Sec-Fetch-Site': site } : {} });
  assert.strictEqual((await open('/s/F9W2W8', 'none')).status, 200, 'tap or scan');
  assert.strictEqual((await open('/s/F9W2W8')).status, 200, 'old browsers without the header');
  for (const site of ['cross-site', 'same-site', 'same-origin']) {
    const r = await open('/s/F9W2W8?x=1', site);
    assert.strictEqual(r.status, 302, site);
    assert.strictEqual(r.headers.get('location'), '/s/F9W2W8?x=1&ask=1');
  }
  assert.strictEqual((await open('/s?c=F9W2W8', 'cross-site')).headers.get('location'), '/s?c=F9W2W8&ask=1');
  assert.strictEqual((await open('/s/F9W2W8?ask=1', 'cross-site')).status, 200, 'no redirect loop');
  // Asking saves nothing and gives no email.
  const ask = (await post({ action: 'connect', me: a.me, key: a.key, code: 'F9W2W8', ask: true })).body;
  assert.strictEqual(ask.status, 'ask');
  assert.strictEqual(ask.profile.links.email, undefined);
  assert.strictEqual((await post({ action: 'list', me: g.me, key: g.key })).body.contacts.length, 0);
  assert.strictEqual((await connect(a, 'F9W2W8')).body.status, 'connected');
  assert.strictEqual((await post({ action: 'connect', me: a.me, key: a.key, code: 'F9W2W8', ask: true })).body.status, 'connected', 'people already met open directly');
});

test('connections sent all at once still stop at the limit', async () => {
  await fresh();
  const codes = ['K48C84', 'M3ATU8', 'Q55CX8', 'R5FSB9', 'SR7XGC', 'V6M3UV', 'WXK22J', 'ZE4N38', '3U2ZKE', 'F9W2W8', 'FVBX3D', 'H28TEJ'];
  const a = await claim('JQAZP5', 'Ada Lovelace');
  for (const c of codes) await claim(c, 'Person ' + c);
  const res = await Promise.all(codes.map((c) => connect(a, c)));
  assert.strictEqual(res.filter((r) => r.status === 200).length, 7);
  assert.strictEqual(res.filter((r) => r.status === 429).length, 5);
});

test('unpair turns the key off everywhere', async () => {
  await fresh();
  const a = await claim('H28TEJ', 'Ada Lovelace');
  assert.strictEqual((await post({ action: 'unpair', me: a.me, key: 'x'.repeat(32) })).status, 401);
  assert.strictEqual((await post({ action: 'unpair', me: a.me, key: a.key })).body.ok, true);
  assert.strictEqual((await post({ action: 'list', me: a.me, key: a.key })).status, 401);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: 'H28TEJ' })).body.status, 'claimed', 'profile stays');
});

test('LinkedIn, X and GitHub buttons only open those sites', async () => {
  await fresh();
  const a = await claim('H28TEJ', 'Ada Lovelace');
  const save = async (links) => (await post({ action: 'update', me: a.me, key: a.key, profile: { name: 'Ada', links: Object.assign({ email: 'a@example.com' }, links) } })).body.profile.links;
  const bad = await save({ linkedin: 'www.linkedin-login.example/in/ada', x: 'https://evilx.com/ada', github: 'https://github.com.evil.example/ada', website: 'ada.example' });
  assert.deepStrictEqual(Object.keys(bad).sort(), ['email', 'website']);
  const good = await save({ linkedin: 'https://ca.linkedin.com/in/ada', x: 'twitter.com/ada', github: '@ada' });
  assert.deepStrictEqual([good.linkedin, good.x, good.github], ['https://ca.linkedin.com/in/ada', 'https://twitter.com/ada', 'https://github.com/ada']);
});

test('names stay off the live screen unless both events show them', async () => {
  await fresh();
  await admin('admin-create-event', { id: 'names-on', name: 'Names on', liveNames: true });
  await post({ action: 'admin-move-codes', adminKey: ADMIN_KEY, event: 'names-on', codes: 'K48C84' });
  const a = await claim('K48C84', 'Ada Lovelace');
  await claim('M3ATU8', 'Grace Hopper');  // demo event: names off
  await connect(a, 'M3ATU8');
  const s = (await stats('names-on')).body;
  assert.strictEqual(s.connections, 1);
  assert.deepStrictEqual(s.recent, []);
});

test('old addresses: no pages for posted forms, pairing only goes to badge pages', async () => {
  const other = BASE.replace('127.0.0.1', 'localhost');
  assert.strictEqual((await fetch(other + '/s/BSSENV', { method: 'POST', redirect: 'manual' })).status, 405);
  assert.strictEqual((await fetch(BASE + '/s/BSSENV', { method: 'POST', redirect: 'manual' })).status, 405);
  for (const p of ['/app', '/list', '/me', '/s/BSSENV']) assert.match(await (await fetch(other + p)).text(), /localStorage/, p);
  for (const p of ['/', '/demo', '/demo/live', '/demo/admin']) assert.doesNotMatch(await (await fetch(other + p)).text(), /localStorage/, p);
});

test('contacts file: cells can\'t run as spreadsheet formulas', async () => {
  const src = await (await fetch(BASE + '/app.js')).text();
  const NW = new Function('location', 'document', 'history', 'localStorage', src + ';return NW;')({ hash: '' }, {}, {}, { getItem: () => null });
  const out = NW.csv([{ name: '=HYPERLINK("https://evil.example")', headline: '+1', org: '-x', lookingFor: '@y', note: 'fine = ok', links: {} }]);
  assert.ok(out.split('\n')[1].startsWith('"\'=HYPERLINK(""https://evil.example"")","\'+1","\'-x","\'@y"'), out);
  assert.ok(out.includes('"fine = ok"'));
});

test('taps at the same moment count once, and the badge page counts its view in the same request', async () => {
  await fresh();
  const a = await claim('JQAZP5', 'Ada Lovelace'), b = await claim('M3ATU8', 'Grace Hopper');
  const before = (await admin('admin-report')).body.views.paired;
  const tap = (who, code) => post({ action: 'connect', me: who.me, key: who.key, code, view: true });
  const r = await Promise.all([tap(a, 'M3ATU8'), tap(b, 'JQAZP5'), tap(a, 'M3ATU8'), tap(b, 'JQAZP5')]);
  r.forEach((x) => assert.strictEqual(x.body.status, 'connected', JSON.stringify(x.body)));
  assert.strictEqual(r.filter((x) => x.body.isNew).length, 1);
  const s = (await stats()).body;
  assert.strictEqual(s.connections, 1);
  assert.strictEqual(s.perQuarterHour[0].n, 1);
  for (const who of [a, b]) assert.strictEqual((await post({ action: 'list', me: who.me, key: who.key })).body.contacts.length, 1);
  await new Promise((ok) => setTimeout(ok, 300));
  assert.strictEqual((await admin('admin-report')).body.views.paired - before, 4);
  assert.strictEqual((await tap(a, 'ZZZZZZ')).status, 404);
  assert.strictEqual((await tap(a, 'Q55CX8')).body.status, 'unclaimed');
});

// Keep last: it uses up this address's lookups for the minute.
test('trying lots of badge codes gets cut off, for right and wrong codes alike', async () => {
  let blocked = false;
  for (let i = 0; i < 100 && !blocked; i++) {
    const r = await Promise.all(Array.from({ length: 50 }, () => fetch(BASE + '/api/nw?action=badge&code=ZZZZZZ&viewer=none').then((x) => x.status)));
    blocked = r.includes(429);
  }
  assert.ok(blocked);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: '56Z3CY' })).status, 429, 'a real code gets the same answer');
  assert.strictEqual((await stats()).status, 200, 'the live dashboard keeps working');
});
