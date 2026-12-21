// Run: npm test   (uses the in-memory mock; never the real Blob store)
const test = require('node:test');
const assert = require('node:assert');

process.env.ADMIN_KEY = 'test-admin-key-1234567890';
process.env.EVENT = 'test-event';
delete process.env.LIVE_NAMES;
const { handler, blob } = require('./load-api')();

function call(method, body, query) {
  return new Promise((resolve, reject) => {
    const headers = {};
    const res = {
      statusCode: 200,
      setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
      end: (s) => resolve({ status: res.statusCode, headers, body: JSON.parse(s) }),
    };
    handler({ method, body: body || {}, query: query || {} }, res).catch(reject);
  });
}
const post = (body) => call('POST', body);
const stats = () => call('GET', null, { action: 'stats' });
const admin = (action, extra) => post(Object.assign({ action, adminKey: process.env.ADMIN_KEY }, extra));
const profile = (name) => ({ name, links: { email: name.toLowerCase().replace(/\s/g, '') + '@example.com' } });
async function claim(code, name) {
  const r = await post({ action: 'claim', code, consent: true, profile: profile(name) });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  return { me: r.body.me, key: r.body.key };
}
const connect = (who, code) => post({ action: 'connect', me: who.me, key: who.key, code });
const fresh = async () => { blob.__reset(); await new Promise((r) => setTimeout(r, 5100)); }; // let the stats cache expire

test('stats start at zero and are cacheable on the CDN', async () => {
  blob.__reset();
  const r = await stats();
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.connections, 0);
  assert.strictEqual(r.body.claimed, 0);
  assert.match(r.headers['cache-control'], /s-maxage=5/);
  assert.strictEqual(r.body.recent, undefined, 'no names unless LIVE_NAMES is on');
});

test('claims and connections are counted once per pair, both directions', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada Lovelace');
  const b = await claim('C2ZHGK', 'Grace Hopper');
  const c = await claim('F9W2W8', 'Alan Turing');
  assert.strictEqual((await connect(a, 'C2ZHGK')).body.isNew, true);
  await connect(b, 'BSSENV');          // the other way round: same pair
  await connect(a, 'C2ZHGK');          // repeat tap
  await connect(c, 'BSSENV');
  await connect(a, '56Z3CY');          // sample: not counted
  await connect(a, 'BSSENV');          // self: not counted
  await new Promise((r) => setTimeout(r, 5100));
  const s = (await stats()).body;
  assert.strictEqual(s.claimed, 3);
  assert.strictEqual(s.connections, 2);
  assert.strictEqual(s.perQuarterHour.length, 1);
  assert.strictEqual(s.perQuarterHour[0].n, 2);
  const text = JSON.stringify(s);
  assert.ok(!/Ada|Grace|example\.com|BSSENV/.test(text), 'stats leak nothing personal: ' + text);
});

test('simultaneous taps from many phones are all counted (no lost updates)', async () => {
  await fresh();
  blob.__setDelay(15);
  const codes = ['H28TEJ', 'JQAZP5', 'K48C84', 'M3ATU8', 'Q55CX8', 'R5FSB9', 'SR7XGC', 'V6M3UV'];
  const people = [];
  for (let i = 0; i < codes.length; i++) people.push(await claim(codes[i], 'Person ' + i));
  const jobs = [];
  for (let i = 0; i < codes.length; i++) for (let j = 0; j < codes.length; j++) if (i !== j) jobs.push(connect(people[i], codes[j]));
  await Promise.all(jobs);
  blob.__setDelay(0);
  const r = await admin('admin-report');
  assert.strictEqual(r.body.connections, 28); // 8 people, every pair once
  assert.strictEqual(r.body.claimed, 8);
  assert.strictEqual(r.body.perActive, 7);
  assert.strictEqual(r.body.pctAtLeast3, 100);
});

test('admin actions need the right key', async () => {
  assert.strictEqual((await post({ action: 'admin-report', adminKey: 'wrong' })).status, 401);
  assert.strictEqual((await post({ action: 'admin-report' })).status, 401);
  assert.strictEqual((await admin('admin-check')).body.event, 'test-event');
  assert.strictEqual((await admin('admin-reset')).status, 400, 'reset needs confirm');
});

test('reset one badge removes it, its connections and its counts', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada');
  const b = await claim('C2ZHGK', 'Grace');
  const c = await claim('F9W2W8', 'Alan');
  await connect(a, 'C2ZHGK'); await connect(a, 'F9W2W8'); await connect(b, 'F9W2W8');
  assert.strictEqual((await admin('admin-reset-badge', { code: 'BSSENV' })).body.ok, true);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: 'BSSENV' })).body.status, 'unclaimed');
  assert.strictEqual((await post({ action: 'me', me: a.me, key: a.key })).status, 401, 'old phone is unpaired');
  const listB = (await post({ action: 'list', me: b.me, key: b.key })).body.contacts.map((x) => x.code);
  assert.deepStrictEqual(listB, ['F9W2W8']);
  const r = (await admin('admin-report')).body;
  assert.strictEqual(r.claimed, 2);
  assert.strictEqual(r.connections, 1);
  assert.strictEqual((await admin('admin-reset-badge', { code: '56Z3CY' })).status, 400, 'samples cannot be reset');
  void c;
});

test('reset event wipes profiles and connections, keeps samples, zeroes totals', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada');
  await claim('C2ZHGK', 'Grace');
  await connect(a, 'C2ZHGK');
  const r = await admin('admin-reset', { confirm: 'RESET' });
  assert.strictEqual(r.body.ok, true);
  assert.ok(r.body.deleted >= 4);
  assert.deepStrictEqual([...blob.__store.keys()], ['s/test-event.json']);
  const rep = (await admin('admin-report')).body;
  assert.strictEqual(rep.connections, 0);
  assert.strictEqual(rep.claimed, 0);
  assert.strictEqual((await call('GET', null, { action: 'badge', code: '56Z3CY' })).body.status, 'claimed');
  // works again from a clean state
  const a2 = await claim('BSSENV', 'Ada again');
  await claim('C2ZHGK', 'Grace again');
  await connect(a2, 'C2ZHGK');
  assert.strictEqual((await admin('admin-report')).body.connections, 1);
});

test('badge views are counted by type and ride along with the next write', async () => {
  await fresh();
  await call('GET', null, { action: 'badge', code: '56Z3CY', viewer: 'public' });
  await call('GET', null, { action: 'badge', code: '56Z3CY', viewer: 'paired' });
  await call('GET', null, { action: 'badge', code: '56Z3CY', viewer: 'none' });
  await call('GET', null, { action: 'badge', code: '56Z3CY', viewer: 'evil<script>' });
  await claim('BSSENV', 'Ada'); // any write flushes pending views
  const v = (await admin('admin-report')).body.views;
  assert.deepStrictEqual(v, { owner: 0, paired: 1, public: 2 });
});

test('first names appear only when LIVE_NAMES is on', async () => {
  process.env.LIVE_NAMES = 'on';
  const { handler: h2, blob: b2 } = require('./load-api')();
  b2.__reset();
  const call2 = (method, body, query) => new Promise((resolve) => {
    const res = { statusCode: 200, setHeader() {}, end: (s) => resolve(JSON.parse(s)) };
    h2({ method, body: body || {}, query: query || {} }, res);
  });
  const a = await call2('POST', { action: 'claim', code: 'BSSENV', consent: true, profile: profile('Ada Lovelace') });
  await call2('POST', { action: 'claim', code: 'C2ZHGK', consent: true, profile: profile('Grace Hopper') });
  await call2('POST', { action: 'connect', me: a.me, key: a.key, code: 'C2ZHGK' });
  const s = await call2('GET', null, { action: 'stats' });
  assert.deepStrictEqual(s.recent.map((r) => [r.a, r.b]), [['Ada', 'Grace']]);
  assert.ok(!/Lovelace|example\.com|BSSENV/.test(JSON.stringify(s)));
  const u = await call2('GET', null, { action: 'badge', code: 'F9W2W8' });
  assert.strictEqual(u.liveNames, true, 'setup form is told to add the consent line');
  delete process.env.LIVE_NAMES;
});

test('Blob operations per connection stay low', async () => {
  blob.__reset();
  const { handler: h3, blob: b3 } = require('./load-api')();
  b3.__reset();
  const c3 = (body, q) => new Promise((resolve) => { const res = { statusCode: 200, setHeader() {}, end: (s) => resolve(JSON.parse(s)) }; h3({ method: body ? 'POST' : 'GET', body: body || {}, query: q || {} }, res); });
  const codes = require('../codes.json').codes.filter((c) => !require('../codes.json').samples[c]);
  const ppl = [];
  for (const code of codes) { await c3(null, { action: 'badge', code, viewer: 'public' }); ppl.push(await c3({ action: 'claim', code, consent: true, profile: profile('P ' + code) })); }
  let pairs = 0;
  for (let i = 0; i < ppl.length && pairs < 120; i++) for (let j = i + 1; j < ppl.length && pairs < 120; j++) {
    await c3(null, { action: 'badge', code: codes[j], viewer: 'paired' });
    await c3({ action: 'connect', me: ppl[i].me, key: ppl[i].key, code: codes[j] }); pairs++;
  }
  const per = { simple: b3.__ops.simple / pairs, advanced: b3.__ops.advanced / pairs };
  console.log('# Blob ops per connection: simple %s, advanced %s', per.simple.toFixed(2), per.advanced.toFixed(2));
  assert.ok(per.advanced <= 4, 'advanced ops per connection: ' + per.advanced);
});

test('profile photo is kept only from LinkedIn\'s image server', async () => {
  blob.__reset();
  const good = await post({ action: 'claim', code: 'BSSENV', consent: true, profile: Object.assign(profile('Ada Lovelace'), { photo: 'https://media.licdn.com/dms/image/a.jpg' }) });
  assert.strictEqual(good.body.profile.photo, 'https://media.licdn.com/dms/image/a.jpg');
  const bad = await post({ action: 'claim', code: 'C2ZHGK', consent: true, profile: Object.assign(profile('Grace Hopper'), { photo: 'https://evil.example/a.jpg' }) });
  assert.strictEqual(bad.body.profile.photo, '');
  const view = await call('GET', null, { action: 'badge', code: 'BSSENV', viewer: 'none' });
  assert.strictEqual(view.body.profile.photo, 'https://media.licdn.com/dms/image/a.jpg');
  const fresh = await call('GET', null, { action: 'badge', code: 'F9W2W8', viewer: 'none' });
  assert.strictEqual(fresh.body.linkedin, false, 'LinkedIn button off without keys');
});

test('End event freezes totals, keeps badges working, and can be reopened', async () => {
  await fresh();
  const a = await claim('BSSENV', 'Ada Lovelace');
  await claim('C2ZHGK', 'Grace Hopper');
  await connect(a, 'C2ZHGK');
  assert.strictEqual((await post({ action: 'admin-end', adminKey: 'wrong-key-123456' })).status, 401);
  const end = await admin('admin-end');
  assert.strictEqual(end.status, 200); assert.ok(end.body.endedAt);
  assert.ok((await admin('admin-check')).body.endedAt);
  const c = await claim('F9W2W8', 'Alan Turing');
  const tap = await connect(c, 'BSSENV');
  assert.strictEqual(tap.body.status, 'connected', 'badges still connect after the end');
  await new Promise((r) => setTimeout(r, 5100));
  let s = (await stats()).body;
  assert.ok(s.endedAt);
  assert.strictEqual(s.connections, 1); assert.strictEqual(s.claimed, 2);
  assert.ok((await admin('admin-report')).body.endedAt);
  const re = await admin('admin-reopen');
  assert.strictEqual(re.body.endedAt, null);
  await new Promise((r) => setTimeout(r, 5100));
  assert.strictEqual((await stats()).body.endedAt, null);
});
