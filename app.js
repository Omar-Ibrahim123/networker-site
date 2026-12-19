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
  // Contact card for a profile.
  function card(p, eventName) {
    var links = p.links || {};
    var li = links.linkedin
      ? '<a class="btn primary" href="' + esc(links.linkedin) + '" target="_blank" rel="noopener">Open LinkedIn</a>' : '';
    var others = LINKS.filter(function (l) { return l.k !== 'linkedin' && links[l.k]; }).map(function (l) {
      if (l.k === 'email') return '<a class="btn small" href="mailto:' + esc(links.email) + '">Email</a>';
      return '<a class="btn small" href="' + esc(links[l.k]) + '" target="_blank" rel="noopener">' + l.label + '</a>';
    }).join('');
    return '<div class="card"><div class="band"></div><div class="body">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span class="eyebrow">' + esc(eventName || 'NetWorker prototype') + '</span>' + (p.sample ? '<span class="tag">Sample</span>' : '') + '</div>' +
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
    return '<form id="pform" class="form" novalidate>' +
      field('f-name', 'Your name', p.name, 'First and last name', 'text', true) +
      field('f-email', 'Email', links.email, 'The email you use on LinkedIn', 'email', true, 'Use the email on your LinkedIn account, so people you meet can find and connect with you there in one go. Only people you connect with see it.') +
      field('f-headline', 'What you do', p.headline, 'Product designer, CS student, founder…') +
      field('f-org', 'Company or school', p.org, 'Where you work or study') +
      field('f-looking', 'Looking for', p.lookingFor, 'What you want to meet people about') +
      '<p class="lbl" style="margin-top:6px">Your links</p>' +
      LINKS.filter(function (l) { return l.k !== 'email'; }).map(function (l) { return field('f-' + l.k, l.label, links[l.k] ? links[l.k].replace(/^https?:\/\/(www\.)?/, '') : '', l.ph, l.k === 'email' ? 'email' : 'text'); }).join('') +
      (opts.consent ? '<label class="check"><input type="checkbox" id="f-consent" required><span>Anyone who taps my badge sees what I enter here. When someone with a paired badge taps mine, we\u2019re added to each other\u2019s contacts. Only people I connect with see my email. Notes stay private. ' + (opts.liveNames ? 'When I connect with someone, our first names may appear on the event\u2019s live screen. ' : '') + 'This is a test prototype, and Omar can delete my profile any time I ask.</span></label>' : '') +
      '<p class="err" id="f-err" role="alert"></p>' +
      '<button class="btn primary" type="submit" id="f-save">' + esc(opts.submit || 'Save') + '</button>' +
    '</form>';
  }
  function readForm() {
    var g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var links = {}; LINKS.forEach(function (l) { links[l.k] = g('f-' + l.k); });
    return { name: g('f-name'), headline: g('f-headline'), org: g('f-org'), lookingFor: g('f-looking'), links: links };
  }
  function csv(contacts) {
    var rows = [['Name', 'What they do', 'Company or school', 'Looking for', 'LinkedIn', 'X', 'GitHub', 'Website', 'Email', 'How you met', 'Note', 'Connected at', 'Badge']];
    contacts.forEach(function (c) {
      var l = c.links || {};
      rows.push([c.name, c.headline, c.org, c.lookingFor, l.linkedin, l.x, l.github, l.website, l.email,
        c.how === 'them' ? 'They tapped your badge' : 'You tapped their badge', c.note, c.savedAt, c.code]);
    });
    return rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\n');
  }
  return { me: me, setMe: setMe, clearMe: clearMe, esc: esc, badge: badge, api: api, time: time, card: card, form: form, readForm: readForm, csv: csv };
})();
