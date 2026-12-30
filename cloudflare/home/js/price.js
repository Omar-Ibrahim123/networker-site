// The price slider is a crowd: one person on the floor for every guest it says, up to 3,000.
import { KINDS, TURNS, YAWS, CW, CH, UNIT, FOOT, SW, SH } from './price-people.js';

/* The slider moves through sizes people actually plan for, so small events get most of the travel. */
const SIZES = [];
for (let n = 25; n < 100; n += 5) SIZES.push(n);
for (let n = 100; n < 1000; n += 25) SIZES.push(n);
for (let n = 1000; n <= 3000; n += 100) SIZES.push(n);
const MOST = 3000, LEAST = 25;
const rate = n => n <= 100 ? 3 : n <= 500 ? 2.5 : n <= 1500 ? 2 : 1.5;
const cost = n => Math.max(150, n * rate(n));
const say = n => n.toLocaleString('en-CA'), dollars = n => '$' + say(Math.round(cost(n)));

export function mount(el, ctx) {
  const $ = s => el.querySelector(s), slider = $('input'), status = $('[role=status]'), tries = [...el.querySelectorAll('[data-n]')];
  slider.max = SIZES.length - 1;
  const roll = odometer($('.price-total'), el), crowd = makeCrowd(el, $('canvas'), ctx);
  let n = 0, later = 0, lastTick = 0;

  function set(next, quiet) {
    if (next === n) return;
    const was = n; n = next;
    const i = SIZES.indexOf(n), text = `${say(n)} people, ${dollars(n)}`;
    slider.value = i; slider.setAttribute('aria-valuetext', text);
    slider.style.setProperty('--p', i / (SIZES.length - 1));
    slider.style.setProperty('--lean', Math.sign(n - was) * 9 + 'deg');
    roll(Math.round(cost(n)), dollars(n));
    $('.price-for b').textContent = say(n);
    $('.price-each span').textContent = '$' + (cost(n) / n).toFixed(2);
    tries.forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n));
    crowd.set(n);
    if (quiet) return ctx.emit('people', n);
    const t = performance.now();
    if (t - lastTick > 45) { lastTick = t; ctx.sound.play('tick', { pitch: i / (SIZES.length - 1) }); }
    clearTimeout(later); later = setTimeout(() => ctx.emit('people', n), 250);
  }
  slider.addEventListener('input', () => set(SIZES[+slider.value]));
  // A finger that lands on the slider but goes on to scroll the page leaves the number as it was.
  let held = 0;
  slider.addEventListener('pointerdown', () => { held = n; });
  slider.addEventListener('pointercancel', () => { if (held) set(held); });
  tries.forEach(b => b.addEventListener('click', () => { set(+b.dataset.n); status.textContent = slider.getAttribute('aria-valuetext'); }));
  set(SIZES[+slider.value] || 300, true);                   // a browser may bring back where the slider was
}

/* Price figures that roll. The real number stays in the page for screen readers. */
function odometer(box, el) {
  const strip = '0123456789'.split('').map(d => `<span>${d}</span>`).join('');
  box.innerHTML = `<span class="vh"></span><span aria-hidden="true">$</span>` + ['off', '', '', ''].map((c, i) => `<span class="price-reel ${c}" aria-hidden="true" style="--d:0"><i>${strip}</i></span>` + (i ? '' : '<span class="price-reel comma off" aria-hidden="true">,</span>')).join('');
  const reels = [...box.querySelectorAll('.price-reel:not(.comma)')], comma = box.querySelector('.comma'), read = box.firstChild;
  const fit = () => {                                       // every place as wide as the widest figure, so nothing shifts as it rolls
    const c = document.createElement('canvas').getContext('2d'); c.font = '900 100px "Archivo Wide"';
    box.style.setProperty('--fig', Math.max(...'0123456789'.split('').map(d => c.measureText(d).width)) / 100 - .052 + 'em');
    box.style.setProperty('--comma', c.measureText(',').width / 100 - .012 + 'em');
  };
  fit(); document.fonts.load('900 40px "Archivo Wide"', '$0123').then(fit);
  return (value, text) => {
    const s = String(value).padStart(4, ' ');
    reels.forEach((r, i) => { const off = s[i] === ' '; r.classList.toggle('off', off); if (!off) r.style.setProperty('--d', s[i]); });
    comma.classList.toggle('off', value < 1000); read.textContent = text;
  };
}

/* ---- The crowd ----
   Everyone has a fixed spot on a big sunflower of spots around a middle point, person 1 at the centre. Changing the number
   moves the camera (closer for few, further for many) and lets more or fewer spots in; spots near the words are skipped. */
const SPOTS = 60000, FLAT = .6;                             // FLAT: how much the floor is squashed by looking down at it
const hash = i => { let h = Math.imul(i + 1, 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
const FW = 220, FH = CH + 30, FX = 72;                      // cells of the big-crowd copies, and where the feet are in them
let spots;
function makeSpots() {
  spots = new Float32Array(SPOTS * 2);
  for (let i = 0; i < SPOTS; i++) {
    const r = Math.sqrt((i + .6) / Math.PI), a = i * 2.399963, j = .3;
    spots[i * 2] = Math.cos(a) * r + (hash(i) - .5) * j * 2; spots[i * 2 + 1] = Math.sin(a) * r + (hash(i + 7e5) - .5) * j * 2;
  }
  // Small events stand in little groups: lean the first spots toward the nearest of a wider set of points.
  const G = 90, gx = [], gy = [];
  for (let g = 0; g < G; g++) { const r = Math.sqrt((g + .5) * 4.6 / Math.PI), a = g * 2.399963 + 1; gx.push(Math.cos(a) * r); gy.push(Math.sin(a) * r); }
  spots.lean = new Float32Array(600);
  for (let i = 0; i < 300; i++) {
    let best = 0, bd = 1e9; for (let g = 0; g < G; g++) { const d = (gx[g] - spots[i * 2]) ** 2 + (gy[g] - spots[i * 2 + 1]) ** 2; if (d < bd) { bd = d; best = g; } }
    spots.lean[i * 2] = gx[best] - spots[i * 2]; spots.lean[i * 2 + 1] = gy[best] - spots[i * 2 + 1];
  }
}

function makeCrowd(el, canvas, ctx) {
  const g = canvas.getContext('2d'), still = ctx.reduce;
  if (!spots) makeSpots();
  let W = 0, H = 0, box = [0, 0, 1, 1], side = 0, top = 0, end = 0, mid = { x: 0, y: 0 }, full = { d: 20, h: 45 }, near = { d: 90, h: 150 }, deep = 2000, plans = new Map();
  let want = 0, seated = 0, tall = 0, vTall = 0, goalTall = 0;   // person height in px, on its own spring: the camera
  const folk = new Map(); let list = [];
  let pics = null, far = null, dpr = 1, blur = 1, scale = 1, moved = 0, best = 99, raf = 0, last = 0, bank = 0, seen = false, first = true, entered = false, idle = 0;
  const hand = { x: 0, y: 0, on: false, moved: false };

  const pic = new Image();
  pic.src = '/people.webp';
  pic.decode().then(() => {
    const sheetAt = (w, h, u, paint) => { const c = document.createElement('canvas'); c.width = Math.round(w * u); c.height = Math.round(h * u); const k = c.getContext('2d'); k.scale(u, u); k.imageSmoothingQuality = 'high'; paint(k); return c; };
    pics = [1, .5].map(u => sheetAt(pic.width, pic.height, u, k => k.drawImage(pic, 0, 0)));
    // For big crowds: smaller copies with each person's shadow already under them, so everyone is one picture to draw.
    const from = pics[1];
    far = [.5, .25, .125].map((u, level) => sheetAt(FW * KINDS, FH * TURNS, u, k => {
      const a = from.width / pic.width;
      for (let t = 0; t < TURNS; t++) for (let q = 0; q < KINDS; q++) {
        const x = q * FW, y = t * FH, w = YAWS[t];
        k.drawImage(from, 0, CH * TURNS * a, SW * a, SH * a, x + FX - 63, y + CH - FOOT - 95, SW * .7, SH);
        k.drawImage(from, q * CW * a, t * CH * a, CW * a, CH * a, x + FX - CW / 2, y, CW, CH);
        if (level) { k.fillStyle = '#FFC61C'; k.beginPath(); k.ellipse(x + FX + .2 * Math.sin(w) * UNIT, y + CH - FOOT - (.342 - .12 * Math.cos(w)) * UNIT, .066 * Math.cos(w) * UNIT, .064 * UNIT, 0, 0, 7); k.fill(); }   // from far away the sticker's mark is mush: plain yellow reads better
      }
    }));
    wake();
  }).catch(() => {});                                       // no picture: the slider and price still work

  /* Where people may stand: beside the words on a wide screen, between the words and the slider on a phone. The crowd's
     front is uneven, like a real one. */
  const wave = v => Math.sin(v * 5.1 + 1) * .5 + Math.sin(v * 12.7 + 2.2) * .3 + Math.sin(v * 27 + .5) * .2;
  let phone = false;
  const front = y => side + (W - side) * (.075 + .085 * wave(y / H));
  const back = x => top + 30 + 14 * wave(x / W + .4);
  function measure() {
    const b = el.getBoundingClientRect(); if (!b.width) return;
    W = b.width; H = b.height; plans.clear(); phone = W < 861 && H > W * .9;
    const at = q => el.querySelector(q).getBoundingClientRect(), pick = at('.price-pick');
    if (phone) {
      side = 0; top = at('.price-cost').bottom - b.top; end = pick.top - b.top - 2;
      const gap = end - top - 24; mid = { x: W / 2, y: end - gap * .42 }; near.h = Math.min(150, gap * .36, W * .21);
      box = [0, top, W, end + 10];
    } else {
      side = pick.right - b.left + 10; top = 0; end = H;
      mid = { x: side + (W - side) * .52, y: H * .56 }; near.h = Math.min(178, (W - side) * .25, H * .23);
      box = [side - 10, 0, W, H];
    }
    near.d = near.h * .6; deep = H * 2.6;
    const guess = Math.sqrt((W - side) * (end - top) / MOST / FLAT);   // the tightest packing: 3,000 people just fill the floor
    let lo = guess * .6, hi = guess * 1.4;
    for (let i = 0; i < 9; i++) { full.d = (lo + hi) / 2; full.h = full.d * 2.25; if (plan(MOST, true).length < MOST * 3) hi = full.d; else lo = full.d; }
    full.d = lo; full.h = lo * 2.25;
    const [l, t, r, m] = box; Object.assign(canvas.style, { left: l + 'px', top: t + 'px', right: 'auto', bottom: 'auto', width: r - l + 'px', height: m - t + 'px' });
    sizeCanvas(1);
  }
  /* Only the floor is canvas, at most about 5.5 million pixels, and fewer while moving on a device that needs it. */
  function sizeCanvas(k) {
    const w = box[2] - box[0], h = box[3] - box[1];
    dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.5e6 / w / h)) * k; scale = k;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const zoom = n => Math.log(MOST / n) / Math.log(MOST / LEAST);
  const heightFor = n => full.h * (near.h / full.h) ** zoom(n);

  /* Where everyone stands for n guests: [spot, x, y, spot, x, y, ...]. */
  function plan(n, fresh, squeeze = 1) {
    if (!fresh && plans.has(n)) return plans.get(n);
    const z = zoom(n), d = full.d * (near.d / full.d) ** z * squeeze, tallest = heightFor(n) * Math.sqrt(squeeze), huddle = Math.max(0, z * 1.25 - .55) * .5, out = [];
    for (let i = 0; i < SPOTS && out.length < n * 3; i++) {
      let wx = spots[i * 2], wy = spots[i * 2 + 1];
      if (i < 300 && huddle) { wx += spots.lean[i * 2] * huddle; wy += spots.lean[i * 2 + 1] * huddle; }
      const t = wy * d * FLAT, p = 1 / Math.max(.2, 1 - t / deep), x = mid.x + wx * d * p, y = mid.y + t * p, h = tallest * p;
      if (x > W + .06 * h || x < side) continue;
      if (phone ? y - h * .95 < back(x) || y + h * .1 > end : y < h * .5 || y > H + h * .3 || x - h * (.25 + .4 * hash(i + 41)) < front(y)) continue;
      out.push(i, x, y);
    }
    if (!fresh && out.length < n * 3 && squeeze > .5) return plan(n, false, squeeze * .97);   // never fewer people than the number says
    if (!fresh) plans.set(n, out);
    return out;
  }

  const TURN = (TURNS - 1) / 2;
  const restTurn = (i, x, y) => {                           // face your group when there are few, or the room
    const l = i < 300 ? spots.lean[i * 2] : 0;
    return Math.max(-TURN, Math.min(TURN, l * 2.6 * zoom(want) + (hash(i + 31) - .5) * 3.2 * (1 - zoom(want) * .55) + (mid.x - x) / W));
  };
  function seat(snap) {
    seated = want; moved = performance.now(); const p = plan(want), k = goalTall = heightFor(want), here = new Set();
    const few = p.length / 3;
    for (let q = 0; q < p.length; q += 3) {
      const i = p[q], x = p[q + 1], y = p[q + 2]; here.add(i);
      let f = folk.get(i);
      if (!f) {
        const a = Math.atan2((y - mid.y) / FLAT, x - mid.x) + (hash(i + 5) - .5) * .9, r = (first ? .7 : 1.1) * k + 50 + hash(i + 9) * 90;
        f = { i, x: x + Math.cos(a) * r, y: y + Math.sin(a) * r * FLAT, vx: 0, vy: 0, s: 0, vs: 0, wait: Math.min(.3, .03 + .3 * Math.sqrt(q / 3 / few) * hash(i + 3) + (first ? .2 * q / 3 / few : 0)),
          kind: Math.floor(hash(i + 77) * KINDS), size: .93 + hash(i + 13) * .14, stiff: 150 + hash(i + 21) * 110, turn: 0, walk: hash(i) * 6, up: 0, vu: 0 };
        folk.set(i, f);
      } else if (f.gone) f.wait = 0;
      f.gone = false; f.tx = x; f.ty = y; f.ts = 1; f.face = restTurn(i, x, y);
      if (snap) { f.x = x; f.y = y; f.vx = f.vy = f.vs = f.wait = 0; f.s = 1; f.turn = f.face; }
    }
    for (const f of folk.values()) if (!here.has(f.i)) {
      if (snap || f.wait > 0 || f.s < .02) { folk.delete(f.i); continue; }
      if (!f.gone) { const a = Math.atan2((f.y - mid.y) / FLAT, f.x - mid.x); f.gone = true; f.ts = 0; f.wait = 0; f.tx = f.x + Math.cos(a) * (40 + goalTall); f.ty = f.y + Math.sin(a) * (40 + goalTall) * FLAT; }
    }
    if (snap || first) { tall = goalTall; vTall = 0; }
    list = [...folk.values()]; first = false;
  }

  function step(STEP) {
    vTall += ((goalTall - tall) * 210 - vTall * 27) * STEP; tall += vTall * STEP;
    let busy = Math.abs(goalTall - tall) > .05;
    const R = Math.max(70, tall * 1.25), look = R * 2.4;
    for (const f of list) {
      if (f.wait > 0) { f.wait -= STEP; busy = true; continue; }
      let tx = f.tx, ty = f.ty, face = f.face;
      if (hand.on && !f.gone) {                             // make room for the pointer, and look at it
        const dx = f.tx - hand.x, dy = (f.ty - tall * .35 - hand.y) / FLAT, q = Math.hypot(dx, dy) || 1;
        if (q < R) { const k = (1 - q / R) ** 1.3 * R * .5; tx += dx / q * k; ty += dy / q * k * FLAT; }
        if (q < look) face = Math.max(-TURN, Math.min(TURN, -dx / tall * 1.7));
      }
      f.vx += ((tx - f.x) * f.stiff - f.vx * 25) * STEP; f.vy += ((ty - f.y) * f.stiff - f.vy * 25) * STEP;
      f.x += f.vx * STEP; f.y += f.vy * STEP;
      const goal = f.ts && (phone ? f.y - tall * .7 > top - 4 : f.x > side) ? 1 : 0;   // nobody walks across the words: they duck out of sight
      f.vs += ((goal - f.s) * 260 - f.vs * (goal ? 23 : 34)) * STEP; f.s += f.vs * STEP;
      const go = Math.abs(f.vx) + Math.abs(f.vy);
      f.walk += Math.min(go, tall * 9) * STEP / (tall * .11);
      f.turn += (face - f.turn) * STEP * 14;
      if (f.up > 0 || f.vu > 0) { f.vu -= 2300 * STEP * tall / 100; f.up += f.vu * STEP; if (f.up < 0) f.up = f.vu = 0; else busy = true; }
      if (go > 1.5 || Math.abs(tx - f.x) + Math.abs(ty - f.y) > .3 || Math.abs(goal - f.s) > .004 || Math.abs(face - f.turn) > .06) busy = true;
    }
    return busy;
  }

  function draw() {
    if (!pics || !W) return;
    list = list.filter(f => !(f.gone && f.s < .03) || (folk.delete(f.i), false)).sort((a, b) => a.y - b.y);
    const need = tall * dpr / UNIT, ox = -box[0] * dpr, oy = -box[1] * dpr, many = list.length > 700 && need < .6;
    g.setTransform(1, 0, 0, 1, ox, oy); g.clearRect(-ox, -oy, canvas.width, canvas.height);
    let m = 0; const set = many ? far : pics, u0 = many ? .5 : 1; while (m < set.length - 1 && u0 * .5 ** (m + 1) > need * .85) m++;
    const src = set[m], u = u0 * .5 ** m, cell = many ? FW : CW, tallCell = many ? FH : CH, cx = many ? FX : CW / 2, cw = cell * u, ch = tallCell * u, sw = SW * u, sh = SH * u, shY = CH * TURNS * u;
    if (!many) for (const f of list) {
      if (f.wait > 0 || f.s <= .02) continue;
      const q = tall * f.size * (1 + (f.y - mid.y) / deep) / UNIT * Math.min(1.1, f.s) * dpr;
      g.drawImage(src, 0, shY, sw, sh, f.x * dpr - 90 * q, f.y * dpr - 95 * q, SW * q, SH * q);
    }
    for (const f of list) {
      if (f.wait > 0 || f.s <= .02) continue;
      const q = tall * f.size * (1 + (f.y - mid.y) / deep) / UNIT * dpr * f.s, t = Math.max(0, Math.min(TURNS - 1, Math.round(f.turn + TURN)));
      const go = Math.min(1, (Math.abs(f.vx) + Math.abs(f.vy)) / (tall * 2.2)), a = Math.sin(f.walk) * .1 * go, up = (Math.abs(Math.cos(f.walk)) * go * .045 * tall + f.up) * dpr;
      if (!many && (a > .004 || a < -.004)) {   // a waddle, too small to see in a big crowd
         const c = Math.cos(a), s = Math.sin(a); g.setTransform(c, s, -s, c, f.x * dpr + ox, f.y * dpr - up + oy); g.drawImage(src, f.kind * cw, t * ch, cw, ch, -cx * q, -(CH - FOOT) * q, cell * q, tallCell * q); g.setTransform(1, 0, 0, 1, ox, oy); }
      else g.drawImage(src, f.kind * cw, t * ch, cw, ch, f.x * dpr - cx * q, f.y * dpr - up - (CH - FOOT) * q, cell * q, tallCell * q);
    }
  }

  /* Runs only while someone is moving. */
  const pace = [];
  function frame(now) {
    raf = 0;
    const STEP = list.length > 700 ? 1 / 60 : 1 / 120;
    pace.push(now - last); bank += Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;
    if (pace.length === 12) {                               // slow frames: draw fewer pixels while moving, all of them at rest
      const p = pace.splice(0).sort((a, b) => a - b); best = Math.min(best, Math.max(6, p[1]));
      if (p[7] > 24 && (p[7] > best * 1.5 || p[7] > 40)) blur = Math.max(.5, blur - .2);
    }
    let busy = true; while (bank >= STEP) { busy = step(STEP); bank -= STEP; }
    if (want !== seated) { busy = true; setTimeout(() => { if (want !== seated) seat(); }); }   // after this frame is on screen, so the slider never waits for it
    const k = busy && now - moved < 900 ? blur : 1;         // only while the whole crowd is on the move, not for a glance or a hop
    if (k !== scale) sizeCanvas(k);
    draw();
    if (busy && seen && !document.hidden) raf = requestAnimationFrame(frame); else if (!busy) glance();
  }
  function wake() {
    if (!pics || !W || !want) return;
    if (still) { seat(true); return draw(); }
    if (ctx.paused && first) { seat(true); if (seen) draw(); return; }
    if (!raf && seen && !document.hidden) { if (first) seat(); last = performance.now(); pace.length = 0; raf = requestAnimationFrame(frame); }
  }
  /* At rest, now and then a few people look around or give a little hop. */
  function glance() {
    clearTimeout(idle); if (still || ctx.paused) return;
    idle = setTimeout(() => {
      if (!seen || ctx.paused || document.hidden || raf || !list.length) return;
      for (let k = 0; k < Math.min(14, 2 + list.length / 60); k++) { const f = list[Math.floor(Math.random() * list.length)]; f.face = Math.max(-TURN, Math.min(TURN, f.face + (Math.random() < .5 ? -1.6 : 1.6))); if (k % 3 === 0) f.vu = tall * 1.5; }
      wake();
    }, 900 + Math.random() * 1100);
  }

  const over = e => { const b = el.getBoundingClientRect(); hand.x = e.clientX - b.left; hand.y = e.clientY - b.top; };
  if (!still) {
    el.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; over(e); hand.on = !e.target.closest('.price-pick') || !e.buttons; wake(); }, { passive: true });
    el.addEventListener('pointerleave', () => { hand.on = false; wake(); });
    el.addEventListener('click', e => {                     // tap the floor and the crowd jumps, outward from there
      if (e.target.closest('.price-pick') || !tall) return;
      over(e); if (e.detail === 0) return;
      for (const f of list) { const q = Math.hypot(f.x - hand.x, (f.y - hand.y) / FLAT); if (q < tall * 7) setTimeout(() => { if (f.up <= 0) { f.vu = tall * 2.6 * (1 - q / tall / 9); wake(); } }, q * .7); }
      wake();
    });
  }
  // The first guests walk in once the section is properly on screen, not while it's still a sliver.
  new IntersectionObserver(l => {
    const e = l.at(-1);
    seen = e.isIntersecting && (entered || e.intersectionRect.height > innerHeight * .3); if (seen) entered = true;
    if (seen) wake(); else { cancelAnimationFrame(raf); raf = 0; clearTimeout(idle); }
  }, { threshold: [0, .1, .2, .3, .4] }).observe(el);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('contextrestored', () => { draw(); wake(); });
  ctx.on('pause', p => { if (p) clearTimeout(idle); else if (seen) glance(); });
  const refit = () => { measure(); if (!want || !W || first) return wake(); seat(true); draw(); };
  new ResizeObserver(refit).observe(el);
  document.fonts.ready.then(refit);
  measure();
  return { set(n) { want = n; if (!W) measure(); if (still) requestAnimationFrame(wake); else wake(); } };
}
