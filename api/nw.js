// NetWorker prototype API: pair a badge, connect two badges, keep private notes,
// plus event stats for the live dashboard, the host report and an admin reset.
// Storage: a private Vercel Blob store (BLOB_READ_WRITE_TOKEN is set by Vercel).
//   p/<CODE>.json          profile of a paired badge (includes a hash of the owner's key)
//   c/<OWNER>/<OTHER>.json one side of a connection, with the owner's private note
//   s/<EVENT>.json         running totals for the event (badges set up, pairs, views).
//                          Kept so the dashboard never has to list() the store.
// Settings (Vercel > project > Settings > Environment Variables):
//   ADMIN_KEY   long random text; unlocks /admin and /report. No key set = admin is off.
//   EVENT       short event id, e.g. "communitech-iwd-2027". Defaults to codes.json eventId.
//   EVENT_NAME  shown on the dashboard and report. Defaults to codes.json "event".
//   LIVE_NAMES  "on" shows first names of recent connections on /live. Off unless set.
const crypto = require('crypto');
const { put, get, list, del } = require('@vercel/blob');
const CODES = require('../codes.json');

const VALID = new Set(CODES.codes);
const SAMPLES = CODES.samples || {};
const LIMITS = { name: 60, headline: 80, org: 80, lookingFor: 140, note: 1000 };
const LINKS = ['linkedin', 'x', 'github', 'website', 'email'];
const on = (v) => /^(1|on|true|yes)$/i.test(String(v || ''));
const EVENT = String(process.env.EVENT || CODES.eventId || 'demo').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) || 'demo';
const EVENT_NAME = String(process.env.EVENT_NAME || CODES.event || 'NetWorker').slice(0, 80);
const LIVE_NAMES = on(process.env.LIVE_NAMES);
// "Fill in with LinkedIn" button (api/li.js) shows only when both LinkedIn keys are set.
const LINKEDIN = !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
const STATS = 's/' + EVENT + '.json';
const QUARTER = 15 * 60 * 1000;
const VIEW_FLUSH_MS = 2 * 60 * 1000;   // view counts are saved at most every 2 minutes per server
const STATS_CACHE_MS = 5000;           // the dashboard's numbers are reused for 5 seconds

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const now = () => new Date().toISOString();
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const codeOk = (c) => typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c) && VALID.has(c);

async function readJson(pathname) {
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}
async function writeJson(pathname, data, overwrite, ifMatch) {
  const opts = {
    access: 'private', addRandomSuffix: false, allowOverwrite: !!overwrite,
    contentType: 'application/json', cacheControlMaxAge: 60,
  };
  if (ifMatch) opts.ifMatch = ifMatch;
  return put(pathname, JSON.stringify(data), opts);
}

// ---- Event totals (s/<EVENT>.json) ----
// { event, startedAt, updatedAt, claimed: {CODE: time}, pairs: {"A-B": time},
//   views: {owner, paired, public}, recent: [{a, b, at}] (first names, only when LIVE_NAMES is on) }
// Pairs hold badge codes only, never names, emails or notes.
const emptyStats = () => ({ event: EVENT, startedAt: now(), updatedAt: now(), claimed: {}, pairs: {}, views: { owner: 0, paired: 0, public: 0 }, recent: [] });
let pendingViews = { owner: 0, paired: 0, public: 0 };
let lastViewFlush = Date.now();
let statsCache = null;
const hasPendingViews = () => pendingViews.owner + pendingViews.paired + pendingViews.public > 0;

async function readStats() {
  const r = await get(STATS, { access: 'private', useCache: false });
  if (!r || !r.stream) return { data: null, etag: null };
  const data = JSON.parse(await new Response(r.stream).text());
  return { data, etag: r.blob && r.blob.etag };
}

// Read, change, write back. ifMatch makes the write fail if someone else wrote in between, then we retry.
// Pending view counts ride along with any write, so they cost nothing extra.
async function updateStats(mutate, opts) {
  opts = opts || {};
  for (let attempt = 0; attempt < 8; attempt++) {
    const cur = await readStats();
    const s = cur.data || emptyStats();
    s.views = s.views || { owner: 0, paired: 0, public: 0 };
    let changed = !!mutate(s);
    const flushing = hasPendingViews() && (changed || opts.flushViews);
    if (!changed && !flushing) return s;
    const taken = pendingViews;
    if (flushing) Object.keys(taken).forEach((k) => { s.views[k] = (s.views[k] || 0) + taken[k]; });
    s.updatedAt = now();
    try {
      if (flushing) pendingViews = { owner: 0, paired: 0, public: 0 };
      await writeJson(STATS, s, !!cur.etag, cur.etag || undefined);
      if (flushing) lastViewFlush = Date.now();
      statsCache = null;
      return s;
    } catch (e) {
      if (flushing) Object.keys(taken).forEach((k) => { pendingViews[k] += taken[k]; });
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (attempt + 1)));
    }
  }
  console.error('Event totals: gave up after several busy retries.');
  return null;
}
// Totals must never break a tap, so failures are logged and swallowed.
async function safeStats(mutate, opts) { try { return await updateStats(mutate, opts); } catch (e) { console.error('Event totals:', e && e.message); return null; } }

const firstName = (n) => String(n || '').trim().split(/\s+/)[0].slice(0, 20);
const pairKey = (a, b) => [a, b].sort().join('-');

function quarters(s) {
  const counts = {};
  Object.values(s.pairs || {}).forEach((t) => {
    const q = Math.floor(Date.parse(t) / QUARTER) * QUARTER;
    if (!isNaN(q)) counts[q] = (counts[q] || 0) + 1;
  });
  const keys = Object.keys(counts).map(Number);
  if (!keys.length) return [];
  const end = Math.floor(Date.now() / QUARTER) * QUARTER;
  const out = [];
  for (let q = Math.min.apply(null, keys); q <= Math.max(end, Math.max.apply(null, keys)); q += QUARTER) {
    out.push({ at: new Date(q).toISOString(), n: counts[q] || 0 });
  }
  return out;
}
function degrees(s) {
  const d = {};
  Object.keys(s.pairs || {}).forEach((k) => { k.split('-').forEach((c) => { d[c] = (d[c] || 0) + 1; }); });
  return d;
}
function publicStats(s) {
  s = s || emptyStats();
  const q = quarters(s);
  const body = {
    event: EVENT, eventName: EVENT_NAME,
    claimed: Object.keys(s.claimed || {}).length,
    connections: Object.keys(s.pairs || {}).length,
    perQuarterHour: q.slice(-48),
    updatedAt: s.updatedAt || null,
    endedAt: s.endedAt || null,
    liveNames: LIVE_NAMES,
  };
  if (LIVE_NAMES) body.recent = (s.recent || []).slice(-6).reverse().map((r) => ({ a: r.a, b: r.b, at: r.at }));
  return body;
}
function report(s) {
  s = s || emptyStats();
  const q = quarters(s);
  const deg = degrees(s);
  const claimed = Object.keys(s.claimed || {}).length;
  const connections = Object.keys(s.pairs || {}).length;
  const active = Object.keys(deg).length;
  const atLeast3 = Object.values(deg).filter((n) => n >= 3).length;
  const busiest = q.reduce((best, x) => (x.n > (best ? best.n : 0) ? x : best), null);
  const times = Object.values(s.pairs || {}).concat(Object.values(s.claimed || {})).sort();
  return {
    event: EVENT, eventName: EVENT_NAME, startedAt: s.startedAt || null, updatedAt: s.updatedAt || null, endedAt: s.endedAt || null,
    firstActivity: times[0] || null, lastActivity: times[times.length - 1] || null,
    claimed, connections, activePeople: active,
    perActive: active ? Math.round((connections * 2 / active) * 10) / 10 : 0,
    atLeast3, pctAtLeast3: claimed ? Math.round((atLeast3 / claimed) * 100) : 0,
    busiest, perQuarterHour: q,
    views: Object.assign({ owner: 0, paired: 0, public: 0 }, s.views || {}),
  };
}

// ---- Admin ----
function adminOk(k) {
  const A = process.env.ADMIN_KEY;
  if (!A || A.length < 12 || typeof k !== 'string' || !k) return false;
  return crypto.timingSafeEqual(Buffer.from(sha(A), 'hex'), Buffer.from(sha(k), 'hex'));
}
async function listAll(prefix) {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    page.blobs.forEach((b) => out.push(b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}
async function delAll(paths) {
  for (let i = 0; i < paths.length; i += 100) { const chunk = paths.slice(i, i + 100); if (chunk.length) await del(chunk); }
}

// Turns "@handle", "handle" or a full URL into a safe https URL for each network.
function normLink(kind, raw) {
  let v = clean(raw, 200);
  if (!v) return '';
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : '';
  const bases = {
    linkedin: 'https://www.linkedin.com/in/', instagram: 'https://www.instagram.com/',
    x: 'https://x.com/', github: 'https://github.com/',
  };
  if (!/^https?:\/\//i.test(v)) {
    if (kind === 'website') v = 'https://' + v;
    else if (/^(www\.)?[a-z0-9.-]+\.[a-z]{2,}\//i.test(v)) v = 'https://' + v;
    else v = bases[kind] + v.replace(/^@/, '').replace(/^\/+/, '');
  }
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    return u.toString();
  } catch (e) { return ''; }
}

// Photos only from LinkedIn's own image server (filled by "Fill in with LinkedIn").
function photoOk(u) {
  if (typeof u !== 'string' || !u) return false;
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'media.licdn.com'; } catch (e) { return false; }
}

function cleanProfile(p) {
  p = p || {};
  const links = {};
  LINKS.forEach((k) => { const v = normLink(k, (p.links || {})[k]); if (v) links[k] = v; });
  return {
    name: clean(p.name, LIMITS.name), headline: clean(p.headline, LIMITS.headline),
    org: clean(p.org, LIMITS.org), lookingFor: clean(p.lookingFor, LIMITS.lookingFor), links,
    photo: photoOk(p.photo) ? String(p.photo).slice(0, 600) : '',
  };
}
// withEmail is true only for the owner and for people they're connected with.
const pub = (code, p, sample, withEmail) => {
  const links = Object.assign({}, p.links || {});
  if (!withEmail) delete links.email;
  return { code, name: p.name, headline: p.headline || '', org: p.org || '', lookingFor: p.lookingFor || '', photo: p.photo || '', links, sample: !!sample };
};

async function profileOf(code) {
  if (SAMPLES[code]) return { sample: true, p: SAMPLES[code] };
  const p = await readJson('p/' + code + '.json');
  return p ? { sample: false, p } : null;
}

async function auth(me, key) {
  if (!codeOk(me) || typeof key !== 'string' || key.length < 20) return null;
  const p = await readJson('p/' + me + '.json');
  if (!p || !p.ownerHash) return null;
  const a = Buffer.from(p.ownerHash, 'hex'), b = Buffer.from(sha(key), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? p : null;
}

async function ensureConn(owner, other, how) {
  const path = 'c/' + owner + '/' + other + '.json';
  const existing = await readJson(path);
  if (existing) return { conn: existing, created: false };
  const c = { other, how, savedAt: now(), note: '' };
  try { await writeJson(path, c, false); } catch (e) { const again = await readJson(path); if (again) return { conn: again, created: false }; throw e; }
  return { conn: c, created: true };
}

function send(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  try {
    const q = req.query || {};
    const b = (req.method === 'POST' && req.body && typeof req.body === 'object') ? req.body : {};
    const action = b.action || q.action;

    if (action === 'badge') {
      const code = String(q.code || b.code || '').toUpperCase();
      if (!codeOk(code)) return send(res, 404, { status: 'unknown' });
      // View log: counts only (owner / paired phone / not paired). No IPs, no device details, no codes.
      const v = q.viewer || b.viewer;
      if (v !== 'none') {
        pendingViews[['owner', 'paired', 'public'].indexOf(v) >= 0 ? v : 'public'] += 1;
        if (Date.now() - lastViewFlush > VIEW_FLUSH_MS) await safeStats(() => false, { flushViews: true });
      }
      const found = await profileOf(code);
      if (!found) return send(res, 200, { status: 'unclaimed', code, liveNames: LIVE_NAMES, linkedin: LINKEDIN });
      return send(res, 200, { status: 'claimed', profile: pub(code, found.p, found.sample, false) });
    }

    // Public totals for the live dashboard. Counts only (first names only if LIVE_NAMES is on).
    // Cached for a few seconds here and on Vercel's CDN, so many screens polling cost one read.
    if (action === 'stats') {
      if (!statsCache || Date.now() - statsCache.at > STATS_CACHE_MS) {
        const cur = await readStats();
        statsCache = { at: Date.now(), body: publicStats(cur.data) };
      }
      return send(res, 200, statsCache.body, 'public, max-age=0, s-maxage=5, stale-while-revalidate=5');
    }

    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });

    if (action === 'claim') {
      const code = String(b.code || '').toUpperCase();
      if (!codeOk(code) || SAMPLES[code]) return send(res, 400, { error: 'This badge can\u2019t be set up.' });
      if (!b.consent) return send(res, 400, { error: 'Please tick the box to agree before saving.' });
      const p = cleanProfile(b.profile);
      if (!p.name) return send(res, 400, { error: 'Add your name.' });
      if (!p.links.email) return send(res, 400, { error: 'Add your email. Use the one on your LinkedIn account.' });
      const key = crypto.randomBytes(24).toString('base64url');
      try {
        await writeJson('p/' + code + '.json', Object.assign(p, { ownerHash: sha(key), claimedAt: now(), consentAt: now() }), false);
      } catch (e) {
        return send(res, 409, { error: 'Someone already set up this badge.' });
      }
      await safeStats((s) => { if (s.endedAt || s.claimed[code]) return false; s.claimed[code] = now(); return true; });
      return send(res, 200, { ok: true, me: code, key, profile: pub(code, p, false, true) });
    }

    if (action && action.indexOf('admin-') === 0) {
      if (!process.env.ADMIN_KEY) return send(res, 503, { error: 'Admin isn\u2019t set up. Add ADMIN_KEY in Vercel, then redeploy.' });
      if (!adminOk(b.adminKey)) {
        await new Promise((r) => setTimeout(r, 400));
        return send(res, 401, { error: 'That admin key isn\u2019t right.' });
      }
      if (action === 'admin-check') {
        const cur = await readStats();
        return send(res, 200, { ok: true, event: EVENT, eventName: EVENT_NAME, liveNames: LIVE_NAMES, endedAt: (cur.data && cur.data.endedAt) || null });
      }

      // End event: live screens show final numbers and stop checking; totals stop counting.
      // Badges keep working for contacts. Reopen undoes it (screens need a reload to resume).
      if (action === 'admin-end' || action === 'admin-reopen') {
        const ending = action === 'admin-end';
        const s = await updateStats((x) => {
          if (ending) { if (x.endedAt) return false; x.endedAt = now(); return true; }
          if (!x.endedAt) return false; delete x.endedAt; return true;
        }, { flushViews: true });
        if (!s) return send(res, 503, { error: 'Busy. Try again in a moment.' });
        statsCache = null;
        return send(res, 200, { ok: true, endedAt: s.endedAt || null });
      }
      if (action === 'admin-report') return send(res, 200, report((await readStats()).data));

      // One-time copy to the Cloudflare version: every profile, connection and the event totals.
      if (action === 'admin-export') {
        const profiles = {}, connections = [];
        for (const p of await listAll('p/')) { const v = await readJson(p); if (v) profiles[p.slice(2, -5)] = v; }
        for (const p of await listAll('c/')) { const v = await readJson(p); if (v) connections.push(Object.assign({ owner: p.split('/')[1] }, v)); }
        return send(res, 200, { ok: true, event: EVENT, stats: (await readStats()).data, profiles, connections });
      }

      if (action === 'admin-reset') {
        if (b.confirm !== 'RESET') return send(res, 400, { error: 'Type RESET to confirm.' });
        const paths = (await listAll('p/')).concat(await listAll('c/'));
        await delAll(paths);
        await writeJson(STATS, emptyStats(), true);
        pendingViews = { owner: 0, paired: 0, public: 0 };
        statsCache = null;
        return send(res, 200, { ok: true, deleted: paths.length });
      }

      if (action === 'admin-reset-badge') {
        const code = String(b.code || '').toUpperCase();
        if (!codeOk(code) || SAMPLES[code]) return send(res, 400, { error: 'That isn\u2019t a badge that can be reset.' });
        const paths = ['p/' + code + '.json'].concat(await listAll('c/' + code + '/'));
        CODES.codes.forEach((x) => { if (x !== code) paths.push('c/' + x + '/' + code + '.json'); });
        await delAll(paths);
        await safeStats((s) => {
          let changed = false;
          if (s.claimed[code]) { delete s.claimed[code]; changed = true; }
          Object.keys(s.pairs).forEach((k) => { if (k.split('-').indexOf(code) >= 0) { delete s.pairs[k]; changed = true; } });
          const before = (s.recent || []).length;
          s.recent = (s.recent || []).filter((r) => r.ca !== code && r.cb !== code);
          return changed || s.recent.length !== before;
        });
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: 'Unknown action.' });
    }

    const mine = await auth(String(b.me || '').toUpperCase(), b.key);
    if (!mine) return send(res, 401, { error: 'This phone isn\u2019t paired with a badge.' });
    const me = String(b.me).toUpperCase();

    if (action === 'connect') {
      const code = String(b.code || '').toUpperCase();
      if (!codeOk(code)) return send(res, 404, { status: 'unknown' });
      if (code === me) return send(res, 200, { status: 'self', profile: pub(me, mine, false, true) });
      const found = await profileOf(code);
      if (!found) return send(res, 200, { status: 'unclaimed' });
      const r = await ensureConn(me, code, 'you');
      if (!found.sample) {
        const r2 = await ensureConn(code, me, 'them');
        // Count each real pair once (samples don't count). The pair key dedupes taps in both directions.
        if (r.created || r2.created) {
          await safeStats((s) => {
            const k = pairKey(me, code);
            if (s.endedAt || s.pairs[k]) return false;  // after "End event", taps still save contacts but totals stay final
            s.pairs[k] = now();
            if (LIVE_NAMES) {
              s.recent = (s.recent || []).concat([{ a: firstName(mine.name), b: firstName(found.p.name), ca: me, cb: code, at: s.pairs[k] }]).slice(-10);
            }
            return true;
          });
        }
      }
      return send(res, 200, { status: 'connected', isNew: r.created, how: r.conn.how, note: r.conn.note || '', profile: pub(code, found.p, found.sample, true) });
    }

    if (action === 'note') {
      const code = String(b.code || '').toUpperCase();
      const path = 'c/' + me + '/' + code + '.json';
      const conn = await readJson(path);
      if (!conn) return send(res, 404, { error: 'You\u2019re not connected with this badge yet.' });
      conn.note = clean(b.note, LIMITS.note);
      conn.noteAt = now();
      await writeJson(path, conn, true);
      return send(res, 200, { ok: true });
    }

    if (action === 'list') {
      const out = [];
      let cursor;
      do {
        const page = await list({ prefix: 'c/' + me + '/', cursor, limit: 1000 });
        cursor = page.hasMore ? page.cursor : undefined;
        for (const blob of page.blobs) {
          const conn = await readJson(blob.pathname);
          if (!conn) continue;
          const found = await profileOf(conn.other);
          if (!found) continue;
          out.push(Object.assign(pub(conn.other, found.p, found.sample, true), { how: conn.how, savedAt: conn.savedAt, note: conn.note || '' }));
        }
      } while (cursor);
      out.sort((x, y) => (x.savedAt < y.savedAt ? 1 : -1));
      return send(res, 200, { contacts: out });
    }

    if (action === 'me') return send(res, 200, { profile: pub(me, mine, false, true), linkedin: LINKEDIN });

    if (action === 'update') {
      const p = cleanProfile(b.profile);
      if (!p.name) return send(res, 400, { error: 'Add your name.' });
      if (!p.links.email) return send(res, 400, { error: 'Add your email. Use the one on your LinkedIn account.' });
      await writeJson('p/' + me + '.json', Object.assign(p, { ownerHash: mine.ownerHash, claimedAt: mine.claimedAt, consentAt: mine.consentAt, updatedAt: now() }), true);
      return send(res, 200, { ok: true, profile: pub(me, p, false, true) });
    }

    return send(res, 400, { error: 'Unknown action.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Something went wrong. Try again in a moment.' });
  }
};
