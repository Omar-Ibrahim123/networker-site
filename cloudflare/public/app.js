// Shared helpers for the NetWorker badge prototype.
// A phone is "paired" once its owner sets up their own badge. The pairing key lives in this browser.
var NW = (function () {
  var ME_KEY = 'nw_me_v1';
  var LINKS = [
    { k: 'linkedin', label: 'LinkedIn', ph: 'linkedin.com/in/yourname' },
    { k: 'x', label: 'X', ph: '@yourhandle' },
    { k: 'github', label: 'GitHub', ph: 'github.com/yourname' },
    { k: 'website', label: 'Website', ph: 'yoursite.com' },
    { k: 'email', label: 'Email', ph: 'you@example.com' }
  ];
  function me() {
    try { var v = JSON.parse(localStorage.getItem(ME_KEY) || 'null'); return v && v.code && v.key ? v : null; }
    catch (e) { return null; }
  }
  function setMe(code, key) { try { localStorage.setItem(ME_KEY, JSON.stringify({ code: code, key: key })); return true; } catch (e) { return false; } }
  function clearMe() { try { localStorage.removeItem(ME_KEY); } catch (e) {} }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // viewer is only counted (owner / paired / public) for the host's totals.
  function badge(code, viewer) {
    return fetch('/api/nw?action=badge&code=' + encodeURIComponent(code) + (viewer ? '&viewer=' + viewer : ''), { cache: 'no-store' })
      .then(function (r) { return r.json().then(function (j) { j.httpStatus = r.status; return j; }); });
  }
  function api(action, body) {
    var m = me();
    var payload = Object.assign({ action: action }, m ? { me: m.code, key: m.key } : {}, body || {});
    return fetch('/api/nw', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().then(function (j) { j.httpStatus = r.status; return j; }); });
  }
  function time(ts) {
    try { return new Date(ts).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return ''; }
  }
  // Round face: the LinkedIn photo, or initials when there's none (or it fails to load).
  function initials(name) {
    var w = String(name || '').trim().split(/\s+/).filter(Boolean);
    return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
  }
  function face(p) {
    var ini = '<span class="face-ini">' + esc(initials(p.name)) + '</span>';
    return '<span class="face" aria-hidden="true">' + ini +
      (p.photo ? '<img src="' + esc(p.photo) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>';
  }
  // Contact card for a profile.
  function card(p, eventName) {
    var links = p.links || {};
    var li = links.linkedin
      ? '<a class="btn primary" href="' + esc(links.linkedin) + '" target="_blank" rel="noopener noreferrer">Open LinkedIn</a>' : '';
    var others = LINKS.filter(function (l) { return l.k !== 'linkedin' && links[l.k]; }).map(function (l) {
      if (l.k === 'email') return '<a class="btn small" href="mailto:' + esc(links.email) + '">Email</a>';
      return '<a class="btn small" href="' + esc(links[l.k]) + '" target="_blank" rel="noopener noreferrer">' + l.label + '</a>';
    }).join('');
    return '<div class="card"><div class="band"></div><div class="body">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="eyebrow">' + esc(eventName || 'NetWorker prototype') + '</span>' + (p.sample ? '<span class="tag">Sample</span>' : '') + '</div>' +
      (p.photo ? '<span class="avatar">' + face(p) + '</span>' : '') +
      '<h1 class="name">' + esc(p.name) + '</h1>' +
      (p.headline ? '<p class="headline">' + esc(p.headline) + '</p>' : '') +
      (p.org ? '<p class="org">' + esc(p.org) + '</p>' : '') +
      (p.lookingFor ? '<div class="looking"><b>Looking for</b>' + esc(p.lookingFor) + '</div>' : '') +
      li + (others ? '<div class="links">' + others + '</div>' : '') +
      (!li && !others ? '<p class="muted">' + (p.sample ? 'Sample profile, no links.' : 'No links added yet.') + '</p>' : '') +
    '</div></div>';
  }
  // Profile form, used for setup and editing.
  function form(p, opts) {
    p = p || {}; var links = p.links || {}; opts = opts || {};
    function field(id, label, val, ph, type, req, hint) {
      return '<div class="field"><label for="' + id + '">' + label + (req ? '' : ' <span class="opt">optional</span>') + '</label>' +
        '<input id="' + id + '" name="' + id + '" type="' + (type || 'text') + '" value="' + esc(val || '') + '" placeholder="' + esc(ph || '') + '"' + (req ? ' required' : '') + ' autocomplete="' + (type === 'email' ? 'email' : 'off') + '"' + (hint ? ' aria-describedby="' + id + '-hint"' : '') + '>' +
        (hint ? '<span class="hint" id="' + id + '-hint">' + hint + '</span>' : '') + '</div>';
    }
    // opts.linkedin: { badge: CODE } or { from: 'me' } when the LinkedIn keys are set (see api/li.js).
    var liBtn = opts.linkedin
      ? '<div class="li-fill"><a class="btn li" id="f-li" href="/api/li?' + (opts.linkedin.from === 'me' ? 'from=me' : 'badge=' + encodeURIComponent(opts.linkedin.badge)) + '">' +
          '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect width="24" height="24" rx="4" fill="#0A66C2"/><path fill="#fff" d="M7 9.5h2.6V18H7zM8.3 5.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11.2 9.5h2.5v1.2c.4-.7 1.3-1.4 2.6-1.4 2.8 0 3.3 1.8 3.3 4.2V18H17v-4c0-1 0-2.2-1.4-2.2s-1.6 1.1-1.6 2.1V18h-2.8z"/></svg>' +
          'Fill in with LinkedIn</a><span class="hint">Fills your name, email and photo. You still add your LinkedIn link below.</span></div>'
      : '';
    var photo = '<input type="hidden" id="f-photo" value="' + esc(p.photo || '') + '">' +
      '<div class="photo-row" id="f-photo-row"' + (p.photo ? '' : ' hidden') + '><img id="f-photo-img" src="' + esc(p.photo || '') + '" alt="Your photo" width="56" height="56" referrerpolicy="no-referrer"><button type="button" class="linkbtn" id="f-photo-del">Remove photo</button></div>';
    return '<form id="pform" class="form" novalidate>' + liBtn + photo +
      field('f-name', 'Your name', p.name, 'First and last name', 'text', true) +
      field('f-email', 'Email', links.email, 'The email you use on LinkedIn', 'email', true, 'Use the email on your LinkedIn account, so people you meet can find and connect with you there in one go. Only people you connect with see it.') +
      field('f-headline', 'What you do', p.headline, 'Product designer, CS student, founder…') +
      field('f-org', 'Company or school', p.org, 'Where you work or study') +
      field('f-looking', 'Looking for', p.lookingFor, 'What you want to meet people about') +
      '<p class="lbl" style="margin-top:6px">Your links</p>' +
      LINKS.filter(function (l) { return l.k !== 'email'; }).map(function (l) {
        var hint = l.k === 'linkedin' ? 'In the LinkedIn app, open your profile, tap \u22ef, then Share profile and Copy link. Paste it here. Your username works too.' : '';
        return field('f-' + l.k, l.label, links[l.k] ? links[l.k].replace(/^https?:\/\/(www\.)?/, '') : '', l.ph, 'text', false, hint);
      }).join('') +
      (opts.consent ? '<label class="check"><input type="checkbox" id="f-consent" required><span>Anyone who taps my badge sees what I enter here. When someone with a paired badge taps mine, we\u2019re added to each other\u2019s contacts. Only people I connect with see my email. Notes stay private. The event host sees totals, such as connections per company, but never who I met. ' + (opts.liveNames ? 'When I connect with someone, our first names may appear on the event\u2019s live screen. ' : '') + 'This is a test prototype, and Omar can delete my profile any time I ask.</span></label>' : '') +
      '<p class="err" id="f-err" role="alert"></p>' +
      '<button class="btn primary" type="submit" id="f-save">' + esc(opts.submit || 'Save') + '</button>' +
    '</form>';
  }
  function readForm() {
    var g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var links = {}; LINKS.forEach(function (l) { links[l.k] = g('f-' + l.k); });
    return { name: g('f-name'), headline: g('f-headline'), org: g('f-org'), lookingFor: g('f-looking'), photo: g('f-photo'), links: links };
  }
  // Wires up the LinkedIn button and photo, and fills the form when LinkedIn sends the person back
  // (details arrive after # in the address, which never reaches a server). Call right after form() is on the page.
  var DRAFT_KEY = 'nw_draft_v1';
  function setVal(id, v) { var el = document.getElementById(id); if (el && v != null) el.value = v; }
  function setPhoto(url) {
    setVal('f-photo', url || '');
    var row = document.getElementById('f-photo-row'), img = document.getElementById('f-photo-img');
    if (!row) return;
    row.hidden = !url;
    if (url) img.src = url; else img.removeAttribute('src');
  }
  function linkedinFill() {
    var btn = document.getElementById('f-li'), del = document.getElementById('f-photo-del'), err = document.getElementById('f-err');
    var img = document.getElementById('f-photo-img');
    if (img) img.addEventListener('error', function () { setPhoto(''); });
    if (del) del.addEventListener('click', function () { setPhoto(''); });
    // Keep what they already typed while they're away at LinkedIn.
    if (btn) btn.addEventListener('click', function () { try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(readForm())); } catch (e) {} });
    var h = location.hash;
    if (!/^#li(_error)?=/.test(h)) return null;
    history.replaceState(null, '', location.pathname + location.search);
    var draft = null;
    try { draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null'); sessionStorage.removeItem(DRAFT_KEY); } catch (e) {}
    if (draft) {
      setVal('f-name', draft.name); setVal('f-headline', draft.headline); setVal('f-org', draft.org); setVal('f-looking', draft.lookingFor);
      LINKS.forEach(function (l) { setVal('f-' + l.k, (draft.links || {})[l.k]); });
      setPhoto(draft.photo);
    }
    var m = h.match(/^#li_error=(\w+)/);
    if (m) {
      if (err) err.textContent = m[1] === 'cancelled' ? 'LinkedIn sign-in was cancelled. You can fill this in yourself.' : 'Couldn\u2019t get your details from LinkedIn. Try again, or fill this in yourself.';
      return false;
    }
    var got = null;
    try { got = JSON.parse(atob(h.slice(4).replace(/-/g, '+').replace(/_/g, '/'))); } catch (e) {}
    if (!got) return false;
    if (got.name) setVal('f-name', got.name);
    if (got.email) setVal('f-email', got.email);
    if (got.photo) setPhoto(got.photo);
    var li = document.getElementById('f-linkedin');
    if (li && !li.value) li.focus();
    return true;
  }
  function csv(contacts) {
    var rows = [['Name', 'What they do', 'Company or school', 'Looking for', 'LinkedIn', 'X', 'GitHub', 'Website', 'Email', 'How you met', 'Note', 'Connected at', 'Badge']];
    contacts.forEach(function (c) {
      var l = c.links || {};
      rows.push([c.name, c.headline, c.org, c.lookingFor, l.linkedin, l.x, l.github, l.website, l.email,
        c.how === 'them' ? 'They tapped your badge' : 'You tapped their badge', c.note, c.savedAt, c.code]);
    });
    return rows.map(function (r) {
      return r.map(function (v) {
        var t = String(v == null ? '' : v);
        // A cell starting with = + - @ (or a tab or return) would run as a spreadsheet formula: keep it plain text.
        if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
        return '"' + t.replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\n');
  }
  // Moving from the old address: the forwarder passes this phone's pairing along after # (never sent to any server).
  // Only taken when the page really came from one of NetWorker's old addresses: a link from anywhere else
  // could carry someone else's pairing and quietly collect the contacts this phone makes.
  var OLD_ORIGINS = ['https://networker.omarironboy1.workers.dev', 'https://networker-badges.vercel.app', 'https://www.net-worker.ca'];
  (function carryPairing() {
    var m = location.hash.match(/^#nwpair=([^&]+)/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    var from = '';
    try { from = document.referrer ? new URL(document.referrer).origin : ''; } catch (e) {}
    if (OLD_ORIGINS.indexOf(from) < 0) return;
    try {
      var v = JSON.parse(decodeURIComponent(m[1]));
      if (!me() && v && /^[A-Z0-9]{6}$/.test(v.code) && typeof v.key === 'string' && v.key.length >= 20 && v.key.length < 100) setMe(v.code, v.key);
    } catch (e) {}
  })();
  return { me: me, setMe: setMe, clearMe: clearMe, esc: esc, badge: badge, api: api, time: time, face: face, card: card, form: form, readForm: readForm, linkedinFill: linkedinFill, csv: csv };
})();
