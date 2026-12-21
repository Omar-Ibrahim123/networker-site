// NetWorker on Cloudflare: one Worker serves the welcome page, the badge app, per-event pages and the API.
//   /                         welcome page (what NetWorker is)
//   /app                      badge app home (paired phone: My contacts, My badge)
//   /s/<CODE>                 a badge (what NFC tags and QR codes point to)
//   /me, /list                edit my profile, my contacts
//   /<event>                  event page
//   /<event>/live             live dashboard for the room screen
//   /<event>/admin, /report, /print   host tools
//   /live, /admin, /report, /print     old addresses: forwarded to the default event
//   /api/nw, /api/li          API and "Fill in with LinkedIn"
import { handleApi, eventIdOk, cacheMs } from './api.js';
import { handleLinkedIn } from './li.js';

// Pages opened on an old address (workers.dev, www) move to the real domain. A tiny page does it
// in the browser so this phone's badge pairing comes along after # (localStorage is per address).
function moveTo(origin, url) {
  const target = JSON.stringify(origin + url.pathname + url.search);
  const html = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>NetWorker</title><script>(function(){var t=' + target.replace(/</g, '\\u003c') + ',h=location.hash;' +
    "try{var m=localStorage.getItem('nw_me_v1');if(m&&!/^#li/.test(h))h='#nwpair='+encodeURIComponent(m);}catch(e){}" +
    'location.replace(t+h);})();</script></head><body style="font-family:system-ui,sans-serif;padding:32px">' +
    '<p>NetWorker has moved to <a href="' + origin + '/">' + origin.replace('https://', '') + '</a>.</p></body></html>';
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

const EVENT_PAGES = { '': '/event', live: '/live', admin: '/admin', report: '/report', print: '/print' };

function asset(env, request, path) {
  const u = new URL(request.url);
  u.pathname = path;
  return env.ASSETS.fetch(new Request(u.toString(), { method: 'GET', headers: request.headers }));
}

async function stats(request, env, ctx) {
  // Many screens polling the same event share one answer for 5 seconds at Cloudflare's edge.
  if (!cacheMs(env)) return handleApi(request, env, ctx);
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await handleApi(request, env, ctx);
  if (res.status === 200) ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // The API keeps answering on every address, so pages already open there keep working.
    const canon = env.CANONICAL_ORIGIN;
    if (canon && url.origin !== canon && !path.startsWith('/api/') && (request.method === 'GET' || request.method === 'HEAD')) {
      return moveTo(canon, url);
    }

    if (path === '/api/nw') {
      if (request.method === 'GET' && url.searchParams.get('action') === 'stats') return stats(request, env, ctx);
      return handleApi(request, env, ctx);
    }
    if (path === '/api/li') return handleLinkedIn(request, env);

    const s = path.match(/^\/s\/([A-Za-z0-9]{1,12})$/);
    if (s) return asset(env, request, '/s');

    // Old single-event addresses go to the default event.
    const old = path.match(/^\/(live|admin|report|print)$/);
    if (old && env.DEFAULT_EVENT) return Response.redirect(url.origin + '/' + env.DEFAULT_EVENT + '/' + old[1] + url.search, 302);

    const ev = path.match(/^\/([a-z0-9][a-z0-9-]*)(?:\/(live|admin|report|print))?$/);
    if (ev && eventIdOk(ev[1])) return asset(env, request, EVENT_PAGES[ev[2] || '']);

    return env.ASSETS.fetch(request);
  },
};
