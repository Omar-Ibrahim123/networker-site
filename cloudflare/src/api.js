// NetWorker API on Cloudflare Workers + D1: pair a badge, connect two badges, keep private notes,
// plus per-event totals for the live dashboard, the host report and admin tools.
// Same actions and answers as the Vercel version (prototype/api/nw.js), with events added:
// every badge code belongs to one event (table codes), and totals are kept per event.
//
// Settings (Cloudflare > Workers > networker > Settings > Variables and secrets):
//   ADMIN_KEY       secret, long random text; unlocks /<event>/admin and /<event>/report. No key = admin off.
//   DEFAULT_EVENT   event used by the old addresses /live, /admin, /report. Set in wrangler.jsonc.
//   LINKEDIN_CLIENT_ID, LINKEDIN_CLIENT_SECRET  turn on "Fill in with LinkedIn" (see li.js).
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import CODES from './codes.json';
import { companyTotals } from './companies.js';

const SAMPLES = CODES.samples || {};
const LIMITS = { name: 60, headline: 80, org: 80, lookingFor: 140, note: 1000 };
const LINKS = ['linkedin', 'x', 'github', 'website', 'email'];
const QUARTER = 15 * 60 * 1000;
const STATS_CACHE_MS = 5000;           // the dashboard's numbers are reused for 5 seconds
export const cacheMs = (env) => (env.STATS_CACHE_MS != null && env.STATS_CACHE_MS !== '' ? Number(env.STATS_CACHE_MS) : STATS_CACHE_MS);  // tests set 0
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// Event ids become addresses, so they can't clash with the site's own pages.
export const RESERVED = new Set(['api', 's', 'app', 'me', 'list', 'print', 'live', 'admin', 'report', 'media', 'index', 'style', 'forms', 'event', 'favicon', 'robots', 'vendor', 'sample-report']);
export const eventIdOk = (id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]{1,59}$/.test(id) && !RESERVED.has(id);

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const now = () => new Date().toISOString();
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const codeShape = (c) => typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c);
const firstName = (n) => String(n || '').trim().split(/\s+/)[0].slice(0, 20);
const pairKey = (a, b) => [a, b].sort().join('-');
const linkedinOn = (env) => !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Reads ----
async function codeEvent(env, code) {
  if (!codeShape(code)) return undefined;
  const r = await env.DB.prepare('SELECT event_id FROM codes WHERE code = ?').bind(code).first();
  return r ? (r.event_id || null) : undefined;  // undefined = not a badge at all
}
const getEvent = (env, id) => (eventIdOk(id) ? env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(id).first() : Promise.resolve(null));

function rowToProfile(r) {
  let links = {};
  try { links = JSON.parse(r.links || '{}'); } catch (e) {}
  return {
    name: r.name, headline: r.headline || '', org: r.org || '', lookingFor: r.looking_for || '', links, photo: r.photo || '',
    ownerHash: r.owner_hash, claimedAt: r.claimed_at, consentAt: r.consent_at,
  };
}
async function readProfile(env, code) {
  const r = await env.DB.prepare('SELECT * FROM profiles WHERE code = ?').bind(code).first();
  return r ? rowToProfile(r) : null;
}
// ---- Totals for the live dashboard and the report ----
function fillQuarters(rows, from) {
  const counts = {};
  rows.forEach((r) => { counts[r.q] = (counts[r.q] || 0) + r.n; });
  const keys = Object.keys(counts).map(Number);
  if (!keys.length) return [];
  const end = Math.max(Math.floor(Date.now() / QUARTER) * QUARTER, Math.max.apply(null, keys));
  const out = [];
  for (let q = Math.max(Math.min.apply(null, keys), from == null ? -Infinity : from); q <= end; q += QUARTER) {
    out.push({ at: new Date(q).toISOString(), n: counts[q] || 0 });
  }
  return out;
}

async function publicStats(env, ev) {
  const end = Math.floor(Date.now() / QUARTER) * QUARTER;
  const from = end - 47 * QUARTER;
  const reads = [env.DB.prepare('SELECT q, n FROM quarters WHERE event_id = ? AND q >= ?').bind(ev.id, from)];
  if (ev.live_names) reads.push(env.DB.prepare('SELECT a_name, b_name, at FROM recent WHERE event_id = ? ORDER BY id DESC LIMIT 6').bind(ev.id));
  const res = await env.DB.batch(reads);
  const body = {
    event: ev.id, eventName: ev.name, claimed: ev.claimed, connections: ev.connections,
    perQuarterHour: fillQuarters(res[0].results, from).slice(-48),
    updatedAt: ev.updated_at || null, endedAt: ev.ended_at || null, liveNames: !!ev.live_names,
  };
  if (ev.live_names) body.recent = res[1].results.map((r) => ({ a: r.a_name, b: r.b_name, at: r.at }));
  return body;
}

async function report(env, ev) {
  const res = await env.DB.batch([
    env.DB.prepare('SELECT a, b, at, q FROM pairs WHERE event_id = ?').bind(ev.id),
    env.DB.prepare('SELECT code, at FROM claims WHERE event_id = ?').bind(ev.id),
    // Everyone who set up a badge here or connected here (a badge set up at an earlier event can be reused).
    env.DB.prepare('SELECT code, org, claimed_at FROM profiles WHERE code IN (SELECT code FROM claims WHERE event_id = ?1 UNION SELECT a FROM pairs WHERE event_id = ?1 UNION SELECT b FROM pairs WHERE event_id = ?1)').bind(ev.id),
  ]);
  const pairs = res[0].results, claims = res[1].results;
  const qc = {};
  pairs.forEach((p) => { qc[p.q] = (qc[p.q] || 0) + 1; });
  const q = fillQuarters(Object.keys(qc).map((k) => ({ q: Number(k), n: qc[k] })));
  const deg = {};
  pairs.forEach((p) => { deg[p.a] = (deg[p.a] || 0) + 1; deg[p.b] = (deg[p.b] || 0) + 1; });
  const claimed = claims.length, connections = pairs.length, active = Object.keys(deg).length;
  const atLeast3 = Object.values(deg).filter((n) => n >= 3).length;
  const busiest = q.reduce((best, x) => (x.n > (best ? best.n : 0) ? x : best), null);
  // A badge that was reset and set up again by someone else after this event doesn't bring that person's company here.
  const seen = {};
  const see = (code, at) => { if (!(seen[code] >= at)) seen[code] = at; };
  claims.forEach((c) => see(c.code, c.at));
  pairs.forEach((p) => { see(p.a, p.at); see(p.b, p.at); });
  const people = res[2].results.map((p) => ({ code: p.code, org: Date.parse(p.claimed_at) > Date.parse(seen[p.code]) + 60000 ? '' : p.org }));
  const times = pairs.map((p) => p.at).concat(claims.map((c) => c.at)).sort();
  return {
    event: ev.id, eventName: ev.name, startedAt: ev.started_at, updatedAt: ev.updated_at, endedAt: ev.ended_at || null,
    firstActivity: times[0] || null, lastActivity: times[times.length - 1] || null,
    claimed, connections, activePeople: active,
    perActive: active ? Math.round((connections * 2 / active) * 10) / 10 : 0,
    atLeast3, pctAtLeast3: claimed ? Math.round((atLeast3 / claimed) * 100) : 0,
    busiest, perQuarterHour: q,
    views: { owner: ev.v_owner, paired: ev.v_paired, public: ev.v_public },
    companies: companyTotals(people, pairs, ev.sponsors, ev.company_names),
    sponsors: ev.sponsors, companyNames: ev.company_names,
  };
}

// Background counts must never break a tap, so failures are logged and swallowed.
async function safe(fn) { try { return await fn(); } catch (e) { console.error('Event totals:', e && e.message); return null; } }

// The database does one thing at a time and turns work away ("overloaded") when a whole room taps in the same second.
// Work that was turned away waits a random moment and tries again, so the burst spreads out over a few seconds.
const BUSY = /overloaded/i;
const WAITS = [[300, 1500], [1500, 4000], [4000, 7000]];
async function patient(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (i >= WAITS.length || !BUSY.test(String(e && e.message))) throw e;
      await sleep(WAITS[i][0] + Math.random() * (WAITS[i][1] - WAITS[i][0]));
    }
  }
}
const batch = (env, statements) => patient(() => env.DB.batch(statements));

const viewCount = (env, eventId, col) => env.DB.prepare('UPDATE events SET ' + col + ' = ' + col + ' + 1 WHERE id = ?').bind(eventId);

// Statements that count one new pair, for the same batch as the connection itself: all of it is saved or none of it.
// Each step only runs if the one before it changed something (changes() > 0), so a pair counts once per event.
// After "End event", taps still save contacts but totals stay final.
function countPair(env, eventId, me, other, meName, otherName, t) {
  if (!eventId) return [];
  const q = Math.floor(Date.parse(t) / QUARTER) * QUARTER;
  return [
    env.DB.prepare('INSERT OR IGNORE INTO pairs (event_id, pair, a, b, at, q) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM events WHERE id = ?1 AND ended_at IS NULL)' +
      ' AND EXISTS (SELECT 1 FROM connections WHERE owner = ?3 AND other = ?4)').bind(eventId, pairKey(me, other), me, other, t, q),
    env.DB.prepare('UPDATE events SET connections = connections + 1, updated_at = ? WHERE id = ? AND changes() > 0').bind(t, eventId),
    env.DB.prepare('INSERT INTO quarters (event_id, q, n) SELECT ?, ?, 1 WHERE changes() > 0 ON CONFLICT (event_id, q) DO UPDATE SET n = n + 1').bind(eventId, q),
    // First names go on the live screen only if both badges belong to events that show names
    // (so both people saw that line when they set up their badge).
    env.DB.prepare('INSERT INTO recent (event_id, a_name, b_name, ca, cb, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE changes() > 0 AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND live_names = 1)' +
      ' AND EXISTS (SELECT 1 FROM codes c JOIN events e ON e.id = c.event_id WHERE c.code = ?5 AND e.live_names = 1)')
      .bind(eventId, firstName(meName), firstName(otherName), me, other, t),
  ];
}

// Recount an event's totals from its detail rows (after a badge reset).
function recount(env, eventId) {
  return [
    env.DB.prepare('DELETE FROM quarters WHERE event_id = ?').bind(eventId),
    env.DB.prepare('INSERT INTO quarters (event_id, q, n) SELECT event_id, q, COUNT(*) FROM pairs WHERE event_id = ? GROUP BY q').bind(eventId),
    env.DB.prepare('UPDATE events SET claimed = (SELECT COUNT(*) FROM claims WHERE event_id = ?1), connections = (SELECT COUNT(*) FROM pairs WHERE event_id = ?1), updated_at = ?2 WHERE id = ?1').bind(eventId, now()),
  ];
}

// ---- Profiles ----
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
    // The LinkedIn, X and GitHub buttons only ever open that network, so a look-alike site can't hide behind them.
    if (HOSTS[kind] && !onNetwork(kind, u)) return '';
    return u.toString();
  } catch (e) { return ''; }
}
const HOSTS = { linkedin: ['linkedin.com'], x: ['x.com', 'twitter.com'], github: ['github.com'] };
function onNetwork(kind, u) {
  try { const h = new URL(u).hostname; return HOSTS[kind].some((d) => h === d || h.endsWith('.' + d)); } catch (e) { return false; }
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
  Object.keys(HOSTS).forEach((k) => { if (links[k] && !onNetwork(k, links[k])) delete links[k]; });  // saved before this rule
  return { code, name: p.name, headline: p.headline || '', org: p.org || '', lookingFor: p.lookingFor || '', photo: p.photo || '', links, sample: !!sample };
};

function timingEq(hexA, hexB) {
  const a = Buffer.from(String(hexA || ''), 'hex'), b = Buffer.from(String(hexB || ''), 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}
async function auth(env, me, key) {
  if (!codeShape(me) || typeof key !== 'string' || key.length < 20) return null;
  const p = await readProfile(env, me);
  return p && timingEq(p.ownerHash, sha(key)) ? p : null;
}
function adminOk(env, k) {
  const A = env.ADMIN_KEY;
  if (!A || A.length < 12 || typeof k !== 'string' || !k) return false;
  return timingEq(sha(A), sha(k));
}

// A phone can start at most NEW_CONN_MAX new connections in NEW_CONN_WINDOW (real networking is far slower),
// so a stolen list of badge codes can't be used to collect everyone's email in one go.
// The count and the insert are one statement, so many taps sent at the same moment can't all slip under the limit.
const NEW_CONN_MAX = 30, NEW_CONN_WINDOW = 10 * 60 * 1000;
function connectLimited(env, me, other, t) {
  const since = new Date(Date.parse(t) - NEW_CONN_WINDOW).toISOString();
  const max = env.NEW_CONN_MAX != null && env.NEW_CONN_MAX !== '' ? Number(env.NEW_CONN_MAX) : NEW_CONN_MAX;  // tests lower it
  return env.DB.prepare("INSERT OR IGNORE INTO connections (owner, other, how, saved_at) SELECT ?1, ?2, 'you', ?3 WHERE (SELECT COUNT(*) FROM connections WHERE owner = ?1 AND how = 'you' AND saved_at > ?4) < ?5")
    .bind(me, other, t, since, max);
}
const connRow = (env, owner, other) => env.DB.prepare('SELECT * FROM connections WHERE owner = ? AND other = ?').bind(owner, other);

// One tap by a paired phone. One read and one write trip to the database, so a room full of taps stays light.
async function connect(env, ctx, b, me) {
  const code = String(b.code || '').toUpperCase();
  const shaped = codeShape(code);
  const key = b.key;
  if (!codeShape(me) || typeof key !== 'string' || key.length < 20) return unpaired();
  const profile = (c) => env.DB.prepare('SELECT * FROM profiles WHERE code = ?').bind(c);
  const event = (c) => env.DB.prepare('SELECT event_id FROM codes WHERE code = ?').bind(c);
  const other = shaped ? code : '';
  const [mineR, myEvR, evR, otherR, connR, backR] = (await batch(env, [profile(me), event(me), event(other), profile(other), connRow(env, me, other), connRow(env, other, me)])).map((r) => r.results[0]);
  if (!mineR || !timingEq(mineR.owner_hash, sha(key))) return unpaired();
  const mine = rowToProfile(mineR);
  if (!evR) return send(404, { status: 'unknown' });

  // The badge page counts its view here, so a tap is one request. Counts only, as in "badge".
  const views = b.view && evR.event_id ? [viewCount(env, evR.event_id, code === me ? 'v_owner' : 'v_paired')] : [];
  const seen = () => { if (views.length) ctx.waitUntil(safe(() => batch(env, views))); };

  if (code === me) { seen(); return send(200, { status: 'self', profile: pub(me, mine, false, true) }); }
  const sample = !!SAMPLES[code];
  const p = sample ? SAMPLES[code] : (otherR ? rowToProfile(otherR) : null);
  if (!p) { seen(); return send(200, { status: 'unclaimed' }); }
  // Opened from a link, not a tap: show people already met, otherwise let the visitor decide first.
  if (b.ask && !connR) { seen(); return send(200, { status: 'ask', profile: pub(code, p, sample, false) }); }

  let conn = connR, isNew = false;
  if (!connR || (!sample && !backR)) {
    const t = now();
    const ops = [connectLimited(env, me, code, t)];
    if (!sample) {
      ops.push(env.DB.prepare("INSERT OR IGNORE INTO connections (owner, other, how, saved_at) SELECT ?1, ?2, 'them', ?3 WHERE EXISTS (SELECT 1 FROM connections WHERE owner = ?2 AND other = ?1)").bind(code, me, t));
      // Count each real pair once (samples don't count), in the event of the badge that tapped.
      ops.push(...countPair(env, myEvR && myEvR.event_id, me, code, mine.name, p.name, t));
    }
    const res = await batch(env, ops.concat(views));
    if (res[0].meta.changes) { isNew = true; conn = { how: 'you', note: '' }; }
    // Not saved now and not there before: this phone's other tap got there first, or it's over the limit.
    else if (!conn) conn = await patient(() => connRow(env, me, code).first());
    if (!conn) return send(429, { error: 'You\u2019ve connected with a lot of badges in the last few minutes. Wait a little, then tap again.' });
  } else seen();
  return send(200, { status: 'connected', isNew, how: conn.how, note: conn.note || '', profile: pub(code, p, sample, true) });
}
const unpaired = () => send(401, { error: 'This phone isn\u2019t paired with a badge.' });

// Badge lookups, setups and connects are limited per internet address, checked before the answer is looked up,
// so nobody can find badges by trying codes. The limit (wrangler.jsonc) is high enough for a whole venue on one Wi-Fi.
async function tooManyLookups(env, request) {
  if (!env.LOOKUP_LIMIT) return false;
  let ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (ip.includes(':')) ip = ip.split(':').slice(0, 4).join(':');  // one IPv6 connection has many addresses
  try { return !(await env.LOOKUP_LIMIT.limit({ key: ip })).success; }
  catch (e) { console.error('Lookup limit:', e && e.message); return false; }
}

function newCode() {
  const bytes = crypto.randomBytes(6);
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_CHARS[bytes[i] % CODE_CHARS.length];
  return s;
}

const send = (status, body, cache) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache || 'no-store' },
});

let statsCache = {};  // per event, per running copy of the worker

export async function handleApi(request, env, ctx) {
  try {
    const url = new URL(request.url);
    const q = Object.fromEntries(url.searchParams);
    let b = {};
    if (request.method === 'POST') { try { const j = await request.json(); if (j && typeof j === 'object') b = j; } catch (e) {} }
    const action = b.action || q.action;

    if ((action === 'badge' || action === 'claim' || action === 'connect') && await tooManyLookups(env, request)) {
      return send(429, { error: 'Too many requests from this network. Wait a minute, then try again.' });
    }

    if (action === 'badge') {
      const code = String(q.code || b.code || '').toUpperCase();
      const r = codeShape(code) ? await patient(() => env.DB.prepare('SELECT c.event_id, e.live_names, p.* FROM codes c LEFT JOIN events e ON e.id = c.event_id LEFT JOIN profiles p ON p.code = c.code WHERE c.code = ?').bind(code).first()) : null;
      if (!r) return send(404, { status: 'unknown' });
      // View log: counts only (owner / paired phone / not paired). No IPs, no device details, no codes.
      const v = q.viewer || b.viewer;
      if (v !== 'none' && r.event_id) {
        const col = { owner: 'v_owner', paired: 'v_paired' }[v] || 'v_public';
        ctx.waitUntil(safe(() => batch(env, [viewCount(env, r.event_id, col)])));
      }
      if (SAMPLES[code]) return send(200, { status: 'claimed', profile: pub(code, SAMPLES[code], true, false) });
      if (!r.owner_hash) return send(200, { status: 'unclaimed', code, liveNames: !!r.live_names, linkedin: linkedinOn(env) });
      return send(200, { status: 'claimed', profile: pub(code, rowToProfile(r), false, false) });
    }

    // Public totals for the live dashboard. Counts only (first names only if the event has them on).
    // Cached for a few seconds here and at Cloudflare's edge, so many screens polling cost one read.
    if (action === 'stats') {
      const id = String(q.event || env.DEFAULT_EVENT || '').toLowerCase();
      const hit = statsCache[id];
      if (hit && Date.now() - hit.at < cacheMs(env)) return send(200, hit.body, 'public, max-age=0, s-maxage=5');
      const ev = await getEvent(env, id);
      if (!ev) return send(404, { error: 'No event with that name.' });
      const body = await publicStats(env, ev);
      statsCache[id] = { at: Date.now(), body };
      return send(200, body, 'public, max-age=0, s-maxage=5');
    }

    if (request.method !== 'POST') return send(405, { error: 'Use POST.' });

    if (action === 'claim') {
      const code = String(b.code || '').toUpperCase();
      const ev = await patient(() => codeEvent(env, code));
      if (ev === undefined || SAMPLES[code]) return send(400, { error: 'This badge can\u2019t be set up.' });
      if (!b.consent) return send(400, { error: 'Please tick the box to agree before saving.' });
      const p = cleanProfile(b.profile);
      if (!p.name) return send(400, { error: 'Add your name.' });
      if (!p.links.email) return send(400, { error: 'Add your email. Use the one on your LinkedIn account.' });
      const key = crypto.randomBytes(24).toString('base64url');
      const t = now();
      const ops = [env.DB.prepare('INSERT OR IGNORE INTO profiles (code, name, headline, org, looking_for, links, photo, owner_hash, claimed_at, consent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(code, p.name, p.headline, p.org, p.lookingFor, JSON.stringify(p.links), p.photo, sha(key), t, t)];
      if (ev) {  // saved and counted together
        ops.push(env.DB.prepare('INSERT OR IGNORE INTO claims (event_id, code, at) SELECT ?1, ?2, ?3 WHERE changes() > 0 AND EXISTS (SELECT 1 FROM events WHERE id = ?1 AND ended_at IS NULL)').bind(ev, code, t));
        ops.push(env.DB.prepare('UPDATE events SET claimed = claimed + 1, updated_at = ? WHERE id = ? AND changes() > 0').bind(t, ev));
      }
      const r = (await batch(env, ops))[0];
      if (!r.meta.changes) return send(409, { error: 'Someone already set up this badge.' });
      return send(200, { ok: true, me: code, key, profile: pub(code, p, false, true) });
    }

    if (action && action.indexOf('admin-') === 0) return await admin(env, action, b);

    const me = String(b.me || '').toUpperCase();
    if (action === 'connect') return await connect(env, ctx, b, me);
    const mine = await auth(env, me, b.key);
    if (!mine) return unpaired();

    if (action === 'note') {
      const code = String(b.code || '').toUpperCase();
      const r = await env.DB.prepare('UPDATE connections SET note = ?, note_at = ? WHERE owner = ? AND other = ?').bind(clean(b.note, LIMITS.note), now(), me, code).run();
      if (!r.meta.changes) return send(404, { error: 'You\u2019re not connected with this badge yet.' });
      return send(200, { ok: true });
    }

    if (action === 'list') {
      const rows = (await env.DB.prepare('SELECT c.other, c.how, c.saved_at, c.note, p.* FROM connections c LEFT JOIN profiles p ON p.code = c.other WHERE c.owner = ? ORDER BY c.saved_at DESC').bind(me).all()).results;
      const out = [];
      rows.forEach((r) => {
        const sample = !!SAMPLES[r.other];
        const p = sample ? SAMPLES[r.other] : (r.owner_hash ? rowToProfile(r) : null);
        if (!p) return;
        out.push(Object.assign(pub(r.other, p, sample, true), { how: r.how, savedAt: r.saved_at, note: r.note || '' }));
      });
      return send(200, { contacts: out });
    }

    // Unpair: the key stops working everywhere, not just on this phone. A fresh key is made and only
    // its fingerprint is kept, so no copy of the old key (old address, browser history, another phone) still works.
    if (action === 'unpair') {
      await env.DB.prepare('UPDATE profiles SET owner_hash = ?, updated_at = ? WHERE code = ?').bind(sha(crypto.randomBytes(24).toString('base64url')), now(), me).run();
      return send(200, { ok: true });
    }

    if (action === 'me') return send(200, { profile: pub(me, mine, false, true), linkedin: linkedinOn(env) });

    if (action === 'update') {
      const p = cleanProfile(b.profile);
      if (!p.name) return send(400, { error: 'Add your name.' });
      if (!p.links.email) return send(400, { error: 'Add your email. Use the one on your LinkedIn account.' });
      await env.DB.prepare('UPDATE profiles SET name = ?, headline = ?, org = ?, looking_for = ?, links = ?, photo = ?, updated_at = ? WHERE code = ?')
        .bind(p.name, p.headline, p.org, p.lookingFor, JSON.stringify(p.links), p.photo, now(), me).run();
      return send(200, { ok: true, profile: pub(me, p, false, true) });
    }

    return send(400, { error: 'Unknown action.' });
  } catch (e) {
    console.error(e && e.stack || e);
    if (BUSY.test(String(e && e.message))) return send(503, Object.assign({ error: 'Lots of people are tapping right now. Wait a few seconds, then try again.' }, env.SHOW_ERRORS ? { detail: String(e.message).slice(0, 200) } : {}));
    // The test copy says what went wrong, for load tests. The live site never does.
    return send(500, Object.assign({ error: 'Something went wrong. Try again in a moment.' }, env.SHOW_ERRORS ? { detail: String(e && e.message).slice(0, 200) } : {}));
  }
}

// ---- Admin (one ADMIN_KEY for every event) ----
async function admin(env, action, b) {
  if (!env.ADMIN_KEY) return send(503, { error: 'Admin isn\u2019t set up. Add ADMIN_KEY in Cloudflare, then try again.' });
  if (!adminOk(env, b.adminKey)) { await sleep(400); return send(401, { error: 'That admin key isn\u2019t right.' }); }

  if (action === 'admin-events') {
    const rows = (await env.DB.prepare('SELECT e.id, e.name, e.ended_at, e.claimed, e.connections, (SELECT COUNT(*) FROM codes c WHERE c.event_id = e.id) AS badges FROM events e ORDER BY e.created_at DESC').all()).results;
    return send(200, { ok: true, events: rows.map((r) => ({ id: r.id, name: r.name, endedAt: r.ended_at, claimed: r.claimed, connections: r.connections, badges: r.badges })) });
  }
  if (action === 'admin-create-event') {
    const id = String(b.id || '').trim().toLowerCase();
    const name = clean(b.name, 80);
    if (!eventIdOk(id)) return send(400, { error: 'Use 2 to 60 lowercase letters, numbers or dashes for the address, and not a word the site already uses.' });
    if (!name) return send(400, { error: 'Add the event\u2019s name.' });
    const t = now();
    const r = await env.DB.prepare('INSERT OR IGNORE INTO events (id, name, created_at, started_at, updated_at, live_names) VALUES (?, ?, ?, ?, ?, ?)').bind(id, name, t, t, t, b.liveNames ? 1 : 0).run();
    if (!r.meta.changes) return send(409, { error: 'There\u2019s already an event at that address.' });
    return send(200, { ok: true, event: id });
  }

  const ev = await getEvent(env, String(b.event || '').toLowerCase());
  if (!ev) return send(404, { error: 'No event with that name.' });
  delete statsCache[ev.id];

  // Badge codes of one event, for the sticker sheet and the admin page. Host only: anyone holding the
  // list could set up other people's blank badges first, or tap every badge to collect their emails.
  if (action === 'admin-codes') {
    const rows = (await env.DB.prepare('SELECT code FROM codes WHERE event_id = ? ORDER BY code').bind(ev.id).all()).results;
    const codes = rows.map((r) => r.code), samples = {};
    codes.forEach((c) => { if (SAMPLES[c]) samples[c] = SAMPLES[c]; });
    return send(200, { ok: true, event: ev.name, eventId: ev.id, codes, samples });
  }

  if (action === 'admin-check') return send(200, { ok: true, event: ev.id, eventName: ev.name, liveNames: !!ev.live_names, endedAt: ev.ended_at || null });

  // End event: live screens show final numbers and stop checking; totals stop counting.
  // Badges keep working for contacts. Reopen undoes it (screens need a reload to resume).
  if (action === 'admin-end' || action === 'admin-reopen') {
    const t = now();
    if (action === 'admin-end') await env.DB.prepare('UPDATE events SET ended_at = ?, updated_at = ? WHERE id = ? AND ended_at IS NULL').bind(t, t, ev.id).run();
    else await env.DB.prepare('UPDATE events SET ended_at = NULL, updated_at = ? WHERE id = ?').bind(t, ev.id).run();
    const after = await getEvent(env, ev.id);
    return send(200, { ok: true, endedAt: after.ended_at || null });
  }
  if (action === 'admin-report') return send(200, await report(env, ev));

  // Which companies are sponsors, and different spellings of the same company, for the report's company table.
  if (action === 'admin-companies') {
    const text = (s) => String(s == null ? '' : s).split(/\r?\n/).map((l) => clean(l, 400)).filter(Boolean).slice(0, 100).join('\n');
    await env.DB.prepare('UPDATE events SET sponsors = ?, company_names = ? WHERE id = ?').bind(text(b.sponsors), text(b.companyNames), ev.id).run();
    return send(200, await report(env, await getEvent(env, ev.id)));
  }

  if (action === 'admin-live-names') {
    await env.DB.prepare('UPDATE events SET live_names = ? WHERE id = ?').bind(b.on ? 1 : 0, ev.id).run();
    return send(200, { ok: true, liveNames: !!b.on });
  }

  // Deletes the profiles and contacts of this event's badges, and zeroes its totals.
  if (action === 'admin-reset') {
    if (b.confirm !== 'RESET') return send(400, { error: 'Type RESET to confirm.' });
    const t = now();
    const inEvent = 'SELECT code FROM codes WHERE event_id = ?1';
    const res = await env.DB.batch([
      env.DB.prepare('DELETE FROM profiles WHERE code IN (' + inEvent + ')').bind(ev.id),
      env.DB.prepare('DELETE FROM connections WHERE owner IN (' + inEvent + ') OR other IN (' + inEvent + ')').bind(ev.id),
      env.DB.prepare('DELETE FROM claims WHERE event_id = ?').bind(ev.id),
      env.DB.prepare('DELETE FROM pairs WHERE event_id = ?').bind(ev.id),
      env.DB.prepare('DELETE FROM quarters WHERE event_id = ?').bind(ev.id),
      env.DB.prepare('DELETE FROM recent WHERE event_id = ?').bind(ev.id),
      env.DB.prepare('UPDATE events SET claimed = 0, connections = 0, v_owner = 0, v_paired = 0, v_public = 0, ended_at = NULL, started_at = ?, updated_at = ? WHERE id = ?').bind(t, t, ev.id),
    ]);
    return send(200, { ok: true, deleted: res[0].meta.changes + res[1].meta.changes });
  }

  if (action === 'admin-reset-badge') {
    const code = String(b.code || '').toUpperCase();
    if ((await codeEvent(env, code)) !== ev.id || SAMPLES[code]) return send(400, { error: 'That isn\u2019t a badge of this event that can be reset.' });
    await env.DB.batch([
      env.DB.prepare('DELETE FROM profiles WHERE code = ?').bind(code),
      env.DB.prepare('DELETE FROM connections WHERE owner = ?1 OR other = ?1').bind(code),
      env.DB.prepare('DELETE FROM claims WHERE event_id = ? AND code = ?').bind(ev.id, code),
      env.DB.prepare('DELETE FROM pairs WHERE event_id = ?1 AND (a = ?2 OR b = ?2)').bind(ev.id, code),
      env.DB.prepare('DELETE FROM recent WHERE event_id = ?1 AND (ca = ?2 OR cb = ?2)').bind(ev.id, code),
    ].concat(recount(env, ev.id)));
    return send(200, { ok: true });
  }

  // Make new blank badges for this event (for a new batch of stickers).
  if (action === 'admin-add-codes') {
    const n = Math.max(1, Math.min(200, parseInt(b.count, 10) || 0));
    const made = [];
    // One batch, because the free plan allows 50 database calls per request and a batch counts as one.
    for (let tries = 0; made.length < n && tries < 5; tries++) {
      const codes = Array.from({ length: n - made.length }, newCode);
      const res = await env.DB.batch(codes.map((c) => env.DB.prepare('INSERT OR IGNORE INTO codes (code, event_id) VALUES (?, ?)').bind(c, ev.id)));
      res.forEach((r, i) => { if (r.meta.changes) made.push(codes[i]); });
    }
    return send(200, { ok: true, codes: made });
  }

  // Move existing badges into this event, e.g. reuse the stickers already written for the next event.
  // Their owners keep their profiles and contacts; new taps count toward this event.
  if (action === 'admin-move-codes') {
    const codes = (Array.isArray(b.codes) ? b.codes : String(b.codes || '').split(/[\s,]+/))
      .map((c) => String(c).trim().toUpperCase()).filter(codeShape).slice(0, 500);
    if (!codes.length) return send(400, { error: 'List the badge codes to move.' });
    const res = await env.DB.batch(codes.map((c) => env.DB.prepare('UPDATE codes SET event_id = ? WHERE code = ?').bind(ev.id, c)));
    const moved = res.reduce((sum, r) => sum + r.meta.changes, 0);
    return send(200, { ok: true, moved });
  }

  // One-time copy from the Vercel version into this event: profiles, contacts, notes and totals.
  // The Vercel site must have the same ADMIN_KEY. Running it again just refreshes the copy.
  if (action === 'admin-import') {
    if (b.data && typeof b.data === 'object') return send(200, Object.assign({ ok: true }, await importData(env, ev.id, b.data)));
    const from = String(b.from || 'https://networker-badges.vercel.app');
    if (!IMPORT_FROM.has(from)) return send(400, { error: 'Can only copy from the old NetWorker site.' });
    const r = await fetch(from + '/api/nw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin-export', adminKey: b.adminKey }) });
    if (!r.ok) return send(502, { error: 'The old site answered ' + r.status + '. Is its admin key the same?' });
    const x = await r.json();
    return send(200, Object.assign({ ok: true }, await importData(env, ev.id, x)));
  }

  return send(400, { error: 'Unknown action.' });
}

const IMPORT_FROM = new Set(['https://networker-badges.vercel.app']);

export async function importData(env, eventId, x) {
  const ops = [];
  let profiles = 0, connections = 0;
  for (const [code, p] of Object.entries(x.profiles || {})) {
    if (!codeShape(code) || !p || !p.ownerHash || !p.name) continue;
    const c = cleanProfile(p);
    ops.push(env.DB.prepare('INSERT OR IGNORE INTO codes (code, event_id) VALUES (?, ?)').bind(code, eventId));
    ops.push(env.DB.prepare('INSERT OR REPLACE INTO profiles (code, name, headline, org, looking_for, links, photo, owner_hash, claimed_at, consent_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(code, c.name, c.headline, c.org, c.lookingFor, JSON.stringify(c.links), c.photo, String(p.ownerHash), p.claimedAt || now(), p.consentAt || p.claimedAt || now(), p.updatedAt || null));
    profiles++;
  }
  for (const k of x.connections || []) {
    if (!codeShape(k.owner) || !codeShape(k.other)) continue;
    ops.push(env.DB.prepare('INSERT OR REPLACE INTO connections (owner, other, how, saved_at, note, note_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(k.owner, k.other, k.how === 'them' ? 'them' : 'you', k.savedAt || now(), clean(k.note, LIMITS.note), k.noteAt || null));
    connections++;
  }
  const s = x.stats || {};
  Object.entries(s.claimed || {}).forEach(([code, at]) => {
    if (codeShape(code)) ops.push(env.DB.prepare('INSERT OR IGNORE INTO claims (event_id, code, at) VALUES (?, ?, ?)').bind(eventId, code, at));
  });
  Object.entries(s.pairs || {}).forEach(([pair, at]) => {
    const [a, b2] = pair.split('-');
    const q = Math.floor(Date.parse(at) / QUARTER) * QUARTER;
    if (codeShape(a) && codeShape(b2) && !isNaN(q)) ops.push(env.DB.prepare('INSERT OR IGNORE INTO pairs (event_id, pair, a, b, at, q) VALUES (?, ?, ?, ?, ?, ?)').bind(eventId, pair, a, b2, at, q));
  });
  const v = s.views || {};
  ops.push(env.DB.prepare('UPDATE events SET v_owner = ?, v_paired = ?, v_public = ?, ended_at = ? WHERE id = ?').bind(v.owner || 0, v.paired || 0, v.public || 0, s.endedAt || null, eventId));
  ops.push(...recount(env, eventId));
  for (let i = 0; i < ops.length; i += 50) await env.DB.batch(ops.slice(i, i + 50));
  return { profiles, connections, claimed: Object.keys(s.claimed || {}).length, pairs: Object.keys(s.pairs || {}).length };
}
