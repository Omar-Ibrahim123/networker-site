// "Fill in with LinkedIn" (Sign In with LinkedIn using OpenID Connect).
// Fills name, email and photo on the setup and edit forms. LinkedIn doesn't give out the
// profile link on this self-serve product, so people still paste that themselves.
// Nothing from LinkedIn is stored here: the details go back to the person's own browser
// (in the address after #, which never reaches a server) and only land in a profile if they press Save.
//
// Settings (Vercel > project > Settings > Environment Variables). Both needed, or the button stays hidden:
//   LINKEDIN_CLIENT_ID      from the LinkedIn app's Auth tab
//   LINKEDIN_CLIENT_SECRET  from the same tab. Secret: never paste it anywhere else.
// The LinkedIn app must list https://<site>/api/li as an "Authorized redirect URL".
//
// GET /api/li?check=1             -> { enabled }
// GET /api/li?badge=CODE | ?from=me -> sends the person to LinkedIn
// GET /api/li?code=..&state=..    -> LinkedIn sends them back here; we go back to the form
const crypto = require('crypto');

const AUTH_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const USERINFO_URL = 'https://api.linkedin.com/v2/userinfo';
const COOKIE = 'nw_li';

const enabled = () => !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);

function origin(req) {
  const h = req.headers || {};
  const host = String(h['x-forwarded-host'] || h.host || '').split(',')[0].trim();
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = local ? String(h['x-forwarded-proto'] || 'http').split(',')[0].trim() : 'https';
  return proto + '://' + host;
}
const redirectUri = (req) => process.env.LINKEDIN_REDIRECT_URI || origin(req) + '/api/li';

// Where to send them back: their badge's setup page, or the edit page. Nothing else.
function backTo(badge, from) {
  if (from === 'me') return '/me';
  const c = String(badge || '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(c) ? '/s/' + c : '/';
}

function cookie(req, name) {
  const raw = String((req.headers || {}).cookie || '');
  const hit = raw.split(';').map((s) => s.trim()).find((s) => s.indexOf(name + '=') === 0);
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}
function setCookie(res, req, value, maxAge) {
  const secure = origin(req).indexOf('https:') === 0 ? '; Secure' : '';
  res.setHeader('Set-Cookie', COOKIE + '=' + encodeURIComponent(value) + '; Path=/api/li; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + secure);
}
function redirect(res, to) {
  res.statusCode = 302;
  res.setHeader('Location', to);
  res.setHeader('Cache-Control', 'no-store');
  res.end();
}
function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
// Only LinkedIn's own photo server, so a profile can't point at any other image host.
const photoOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'media.licdn.com'; } catch (e) { return false; } };

async function exchange(req, code) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code', code, redirect_uri: redirectUri(req),
    client_id: process.env.LINKEDIN_CLIENT_ID, client_secret: process.env.LINKEDIN_CLIENT_SECRET,
  });
  const t = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!t.ok) throw new Error('LinkedIn token: HTTP ' + t.status);
  const tok = await t.json();
  if (!tok.access_token) throw new Error('LinkedIn token: none returned');
  const u = await fetch(USERINFO_URL, { headers: { Authorization: 'Bearer ' + tok.access_token } });
  if (!u.ok) throw new Error('LinkedIn userinfo: HTTP ' + u.status);
  const info = await u.json();
  const name = clean(info.name || [info.given_name, info.family_name].filter(Boolean).join(' '), 60);
  const out = { name };
  if (info.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.email)) out.email = clean(info.email, 200);
  if (info.picture && photoOk(info.picture)) out.photo = String(info.picture).slice(0, 600);
  return out;
}

module.exports = async function handler(req, res) {
  const q = req.query || {};
  try {
    if (q.check) return json(res, 200, { enabled: enabled() });

    // Back from LinkedIn.
    if (q.state || q.error) {
      const saved = cookie(req, COOKIE);
      setCookie(res, req, '', 0);
      const dot = saved.indexOf('.');
      const state = dot > 0 ? saved.slice(0, dot) : '';
      const back = dot > 0 ? saved.slice(dot + 1) : '/';
      const safeBack = /^\/(s\/[A-Z0-9]{6}|me)$/.test(back) ? back : '/';
      const a = Buffer.from(String(q.state || '')), b = Buffer.from(state);
      if (!state || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return redirect(res, safeBack + '#li_error=expired');
      if (q.error) return redirect(res, safeBack + '#li_error=' + (q.error === 'user_cancelled_login' || q.error === 'user_cancelled_authorize' ? 'cancelled' : 'failed'));
      if (!enabled() || !q.code) return redirect(res, safeBack + '#li_error=failed');
      try {
        const got = await exchange(req, String(q.code));
        return redirect(res, safeBack + '#li=' + Buffer.from(JSON.stringify(got)).toString('base64url'));
      } catch (e) {
        console.error(e && e.message);
        return redirect(res, safeBack + '#li_error=failed');
      }
    }

    // Start: off to LinkedIn.
    const back = backTo(q.badge, q.from);
    if (!enabled()) return redirect(res, back + '#li_error=off');
    const state = crypto.randomBytes(18).toString('base64url');
    setCookie(res, req, state + '.' + back, 600);
    const u = new URL(AUTH_URL);
    u.search = new URLSearchParams({
      response_type: 'code', client_id: process.env.LINKEDIN_CLIENT_ID,
      redirect_uri: redirectUri(req), state, scope: 'openid profile email',
    }).toString();
    return redirect(res, u.toString());
  } catch (e) {
    console.error(e);
    return json(res, 500, { error: 'Something went wrong. Try again in a moment.' });
  }
};
