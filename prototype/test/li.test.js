// Run: npm test. LinkedIn is faked: no real network calls.
const test = require('node:test');
const assert = require('node:assert');

function call(handler, query, headers) {
  return new Promise((resolve, reject) => {
    const h = {};
    const res = { statusCode: 200, setHeader: (k, v) => { h[k.toLowerCase()] = v; }, end: (s) => resolve({ status: res.statusCode, headers: h, body: s ? JSON.parse(s) : null }) };
    handler({ method: 'GET', query: query || {}, headers: Object.assign({ host: 'networker-badges.vercel.app' }, headers || {}) }, res).catch(reject);
  });
}
const load = () => { const f = require.resolve('../api/li.js'); delete require.cache[f]; return require(f); };
const fragment = (loc) => JSON.parse(Buffer.from(loc.split('#li=')[1], 'base64url').toString());

test('button is off without both keys', async () => {
  delete process.env.LINKEDIN_CLIENT_ID; delete process.env.LINKEDIN_CLIENT_SECRET;
  const li = load();
  assert.deepStrictEqual((await call(li, { check: '1' })).body, { enabled: false });
  const r = await call(li, { badge: 'BSSENV' });
  assert.strictEqual(r.headers.location, '/s/BSSENV#li_error=off');
});

test('start sends you to LinkedIn with a state cookie, back to your own badge only', async () => {
  process.env.LINKEDIN_CLIENT_ID = 'cid'; process.env.LINKEDIN_CLIENT_SECRET = 'secret';
  const li = load();
  assert.deepStrictEqual((await call(li, { check: '1' })).body, { enabled: true });
  const r = await call(li, { badge: 'bssenv' });
  const u = new URL(r.headers.location);
  assert.strictEqual(u.origin + u.pathname, 'https://www.linkedin.com/oauth/v2/authorization');
  assert.strictEqual(u.searchParams.get('scope'), 'openid profile email');
  assert.strictEqual(u.searchParams.get('redirect_uri'), 'https://networker-badges.vercel.app/api/li');
  assert.ok(!r.headers.location.includes('secret'));
  assert.match(r.headers['set-cookie'], /HttpOnly; SameSite=Lax/);
  assert.ok(decodeURIComponent(r.headers['set-cookie']).includes(u.searchParams.get('state') + './s/BSSENV'));
  const evil = await call(li, { badge: '../../evil.com' });
  assert.ok(decodeURIComponent(evil.headers['set-cookie']).includes('./;'), 'bad badge code goes home');
});

test('callback fills name, email, photo; rejects wrong state; handles cancel', async () => {
  process.env.LINKEDIN_CLIENT_ID = 'cid'; process.env.LINKEDIN_CLIENT_SECRET = 'secret';
  const li = load();
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push(String(url));
    if (String(url).includes('accessToken')) { assert.ok(String(opts.body).includes('client_secret=secret')); return { ok: true, json: async () => ({ access_token: 'tok' }) }; }
    return { ok: true, json: async () => ({ name: 'Ada Lovelace', email: 'ada@example.com', picture: 'https://media.licdn.com/dms/image/x.jpg' }) };
  };
  const cookie = 'nw_li=' + encodeURIComponent('abc123.' + '/s/BSSENV');
  const ok = await call(li, { code: 'authcode', state: 'abc123' }, { cookie });
  assert.match(ok.headers.location, /^\/s\/BSSENV#li=/);
  assert.deepStrictEqual(fragment(ok.headers.location), { name: 'Ada Lovelace', email: 'ada@example.com', photo: 'https://media.licdn.com/dms/image/x.jpg' });
  assert.strictEqual(calls.length, 2);

  const bad = await call(li, { code: 'authcode', state: 'nope00' }, { cookie });
  assert.strictEqual(bad.headers.location, '/s/BSSENV#li_error=expired');
  assert.strictEqual(calls.length, 2, 'no LinkedIn call on a wrong state');

  const cancel = await call(li, { error: 'user_cancelled_login', state: 'abc123' }, { cookie: 'nw_li=' + encodeURIComponent('abc123./me') });
  assert.strictEqual(cancel.headers.location, '/me#li_error=cancelled');

  global.fetch = async (url) => String(url).includes('accessToken')
    ? { ok: true, json: async () => ({ access_token: 'tok' }) }
    : { ok: true, json: async () => ({ given_name: 'Grace', family_name: 'Hopper', picture: 'https://evil.example/x.jpg' }) };
  const odd = await call(li, { code: 'c', state: 'abc123' }, { cookie });
  assert.deepStrictEqual(fragment(odd.headers.location), { name: 'Grace Hopper' }, 'photo only from LinkedIn, email optional');

  global.fetch = async () => ({ ok: false, status: 400, json: async () => ({}) });
  const fail = await call(li, { code: 'c', state: 'abc123' }, { cookie });
  assert.strictEqual(fail.headers.location, '/s/BSSENV#li_error=failed');
});
