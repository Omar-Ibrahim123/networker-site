// "Fill in with LinkedIn" (Sign In with LinkedIn using OpenID Connect), Cloudflare version of prototype/api/li.js.
// Fills name, email and photo on the setup and edit forms. LinkedIn doesn't give out the
// profile link on this self-serve product, so people still paste that themselves.
// Nothing from LinkedIn is stored here: the details go back to the person's own browser
// (in the address after #, which never reaches a server) and only land in a profile if they press Save.
//
// Settings (Cloudflare > Workers > networker > Settings > Variables and secrets). Both needed, or the button stays hidden:
//   LINKEDIN_CLIENT_ID      from the LinkedIn app's Auth tab
//   LINKEDIN_CLIENT_SECRET  from the same tab (add it as a Secret). Never paste it anywhere else.
// The LinkedIn app must list https://<site>/api/li as an "Authorized redirect URL".
//
// GET /api/li?check=1               -> { enabled }
// GET /api/li?badge=CODE | ?from=me -> sends the person to LinkedIn
// GET /api/li?code=..&state=..      -> LinkedIn sends them back here; we go back to the form
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';

const AUTH_URL = 'https://www.linkedin.com/oauth/v2/authorization';
const TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken';
const USERINFO_URL = 'https://api.linkedin.com/v2/userinfo';
const COOKIE = 'nw_li';

const enabled = (env) => !!(env.LINKEDIN_CLIENT_ID && env.LINKEDIN_CLIENT_SECRET);
const redirectUri = (env, url) => env.LINKEDIN_REDIRECT_URI || url.origin + '/api/li';

// Where to send them back: their badge's setup page, or the edit page. Nothing else.
function backTo(badge, from) {
  if (from === 'me') return '/me';
  const c = String(badge || '').toUpperCase();
  return /^[A-Z0-9]{6}$/.test(c) ? '/s/' + c : '/app';
}
function cookie(request, name) {
  const raw = String(request.headers.get('cookie') || '');
  const hit = raw.split(';').map((s) => s.trim()).find((s) => s.indexOf(name + '=') === 0);
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}
function cookieHeader(url, value, maxAge) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return COOKIE + '=' + encodeURIComponent(value) + '; Path=/api/li; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + secure;
}
function redirect(to, setCookie) {
  const h = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  if (setCookie) h.append('Set-Cookie', setCookie);
  return new Response(null, { status: 302, headers: h });
}
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
// Only LinkedIn's own photo server, so a profile can't point at any other image host.
const photoOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'media.licdn.com'; } catch (e) { return false; } };

async function exchange(env, url, code) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code', code, redirect_uri: redirectUri(env, url),
    client_id: env.LINKEDIN_CLIENT_ID, client_secret: env.LINKEDIN_CLIENT_SECRET,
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

export async function handleLinkedIn(request, env) {
  const url = new URL(request.url);
  const q = Object.fromEntries(url.searchParams);
  try {
    if (q.check) return json(200, { enabled: enabled(env) });

    // Back from LinkedIn.
    if (q.state || q.error) {
      const clear = cookieHeader(url, '', 0);
      const saved = cookie(request, COOKIE);
      const dot = saved.indexOf('.');
      const state = dot > 0 ? saved.slice(0, dot) : '';
      const back = dot > 0 ? saved.slice(dot + 1) : '/app';
      const safeBack = /^\/(s\/[A-Z0-9]{6}|me)$/.test(back) ? back : '/app';
      const a = Buffer.from(String(q.state || '')), b = Buffer.from(state);
      if (!state || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return redirect(safeBack + '#li_error=expired', clear);
      if (q.error) return redirect(safeBack + '#li_error=' + (q.error === 'user_cancelled_login' || q.error === 'user_cancelled_authorize' ? 'cancelled' : 'failed'), clear);
      if (!enabled(env) || !q.code) return redirect(safeBack + '#li_error=failed', clear);
      try {
        const got = await exchange(env, url, String(q.code));
        return redirect(safeBack + '#li=' + Buffer.from(JSON.stringify(got)).toString('base64url'), clear);
      } catch (e) {
        console.error(e && e.message);
        return redirect(safeBack + '#li_error=failed', clear);
      }
    }

    // Start: off to LinkedIn.
    const back = backTo(q.badge, q.from);
    if (!enabled(env)) return redirect(back + '#li_error=off');
    const state = crypto.randomBytes(18).toString('base64url');
    const u = new URL(AUTH_URL);
    u.search = new URLSearchParams({
      response_type: 'code', client_id: env.LINKEDIN_CLIENT_ID,
      redirect_uri: redirectUri(env, url), state, scope: 'openid profile email',
    }).toString();
    return redirect(u.toString(), cookieHeader(url, state + '.' + back, 600));
  } catch (e) {
    console.error(e);
    return json(500, { error: 'Something went wrong. Try again in a moment.' });
  }
}
