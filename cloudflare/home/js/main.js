// Starts the page. Words and buttons work before any of this runs; each section's script loads just before it's needed.
import { onEdge, edges, YOU, people } from './data.js';
import { sound } from './sound.js';

const $ = id => document.getElementById(id), root = document.documentElement;
const reduce = root.classList.contains('still'), gl = root.classList.contains('gl');

/* What every section gets. on/emit: 'tap' (hero badge tapped, detail {x,y} in client px), 'name' (visitor typed a name). */
const bus = new EventTarget();
const ctx = {
  reduce, gl, sound, paused: false,
  on: (n, f) => bus.addEventListener(n, e => f(e.detail)),
  last: {},                                                             // what was last said, for sections that start later
  emit: (n, detail) => { ctx.last[n] = detail; bus.dispatchEvent(new CustomEvent(n, { detail })); },
};

/* Header: counts the visitor's own connections, folds into a pill past the hero. */
let mine = 0;
function count() {
  mine++;
  $('tally').hidden = false; $('tally-n').textContent = mine;
  if (!reduce) $('tally-n').animate([{ transform: 'translateY(-9px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.23,1,.32,1)' });
}
ctx.on('tap', d => { if (d?.first) count(); });
onEdge(e => { if (e.mine) count(); });
const fold = () => $('top').classList.toggle('pill', scrollY > 40);
addEventListener('scroll', fold, { passive: true }); fold();

const sb = $('sound');
sb.hidden = !sound.supported;
sb.addEventListener('click', () => { const on = sound.toggle(); sb.setAttribute('aria-pressed', on); });

/* Pause: stops everything that moves by itself. What the visitor does still moves. */
const pb = $('pause');
pb.hidden = reduce;
pb.addEventListener('click', () => { ctx.paused = !ctx.paused; pb.setAttribute('aria-pressed', ctx.paused); ctx.emit('pause', ctx.paused); });

/* Sections. The hero starts once the headline has painted; the rest after it, when they're about a screen away. */
const load = {
  hero: () => import('./hero.js'), room: () => import('./room.js'), report: () => import('./report.js'),
  stickers: () => import('./stickers.js'), price: () => import('./price.js'),
};
async function start(name, el) {
  try { await (await load[name]()).mount(el, ctx); }
  catch (e) { root.classList.add('failed-' + name); console.error(name, e); }   // the plain version of the section stays
}
const near = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { near.unobserve(e.target); start(e.target.dataset.part, e.target); } }), { rootMargin: '900px 0px' });
const parts = [...document.querySelectorAll('[data-part]')], go = parts.filter(el => el.dataset.part !== 'hero');
const rest = () => go.splice(0).forEach(el => near.observe(el));          // once, whichever asks first
addEventListener('scroll', rest, { passive: true, once: true });          // whoever scrolls at once doesn't wait for the hero
requestAnimationFrame(() => setTimeout(async () => {
  const el = parts.find(p => p.dataset.part === 'hero');
  if (el) await Promise.race([start('hero', el), new Promise(r => setTimeout(r, 4000))]);
  setTimeout(rest, 1800);                                                 // let the badge land before loading more
}, 0));

/* Film: a still picture until it's asked for, so nobody downloads a video they don't watch. */
const film = $('video');
if (film) {
  const v = film.querySelector('video'), b = film.querySelector('.playbig');
  new IntersectionObserver((l, o) => { if (l.at(-1).isIntersecting) { v.poster = '/film-poster.jpg'; o.disconnect(); } }, { rootMargin: '1200px 0px' }).observe(film);
  const fail = () => { film.classList.add('gone'); };
  v.querySelector('source').addEventListener('error', fail); v.addEventListener('error', fail);
  b.addEventListener('click', () => { film.classList.add('on'); v.controls = true; v.play().catch(() => {}); v.focus({ preventScroll: true }); });
  document.querySelectorAll('a[href="#video"]').forEach(a => a.addEventListener('click', () => b.click()));
  new IntersectionObserver(l => { if (!l.at(-1).isIntersecting && !v.paused) v.pause(); }).observe(film);
}

/* Contact: the email is half written already, with the event size once the visitor has picked one. */
const TO = 'omaribrahim8002@gmail.com', mail = $('mail'), gmail = $('gmail'), copy = $('copy');
function draft(n) {
  const subject = encodeURIComponent('NetWorker demo');
  const body = encodeURIComponent(`Hi Omar,\n\nI'm planning a networking event${n ? ` for about ${n.toLocaleString('en-CA')} people` : ''} and would like a demo.\n\nEvent date: \n${n ? '' : 'About how many people: \n'}A good time to talk: \n`);
  mail.href = `mailto:${TO}?subject=${subject}&body=${body}`;
  gmail.href = `https://mail.google.com/mail/?view=cm&fs=1&to=${TO}&su=${subject}&body=${body}`;
}
if (mail) {
  let first = true;
  draft(); ctx.on('people', n => { if (first) first = false; else draft(n); });   // the first one is only the slider's starting point
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(TO); copy.textContent = 'Copied'; } catch (e) { getSelection().selectAllChildren($('addr')); copy.textContent = 'Selected, now copy it'; }
    setTimeout(() => { copy.textContent = 'Copy the address'; }, 2500);
  });
}
