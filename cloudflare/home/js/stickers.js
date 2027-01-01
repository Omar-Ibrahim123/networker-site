// Peel a sticker off the sheet and put it on a badge you already have. NetWorker does this before the event; here the visitor gets to try it.
// The sticker goes on the back: the badge turns over, takes it, and turns face up again with its "Tap here" mark over the same spot.
// The desk, sheet and badges are ordinary HTML; one canvas on top draws the stickers. Positions come from the CSS.
import { sides, drawSticker, lifted, CURL } from './stickers-peel.js';
const { sin, cos, PI, max, min, abs, hypot, atan2, exp, sqrt } = Math;
const STEP = 1 / 120, POP = 1.26;              // POP: share of the sticker's radius that has to let go before it comes free
const clamp = (v, a, b) => max(a, min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const out = t => 1 - (1 - t) ** 4, inOut = t => t < .5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2;
const turnTo = (a, b, t) => a + atan2(sin(b - a), cos(b - a)) * t;
const SAY = ['Done. Hidden, and ready to track.', 'One to go.', 'Two to go.', 'Three to go.'];

export function mount(el, ctx) {
  const $ = q => el.querySelector(q), desk = $('.desk'), sheetEl = $('.sheet'), status = $('.status'), again = $('.again');
  const cv = document.createElement('canvas'), g = cv.getContext('2d'); if (!g) return;
  cv.className = 'play'; cv.setAttribute('aria-hidden', 'true'); desk.append(cv);

  let R = 56, dpr = 1, art, u = 1, W = 0, H = 0, top = 0, time = 0;
  const slots = [...el.querySelectorAll('.slot')].map(e => ({ el: e, x: 0, y: 0 }));
  const sheet = { x: 0, y: 0, r: 0, dx: 0, dy: 0, vx: 0, vy: 0 };
  const badges = ['hello', 'conf', 'corp'].map(n => {
    const b = $('.' + n); return { name: n, el: b, body: b.querySelector('.body'), sticker: null, f: 0, vf: 0, until: -9, s: 1, vs: 0,   // f: 0 face up, 1 turned over; until: stays turned over till then
      dx: 0, dy: 0, vx: 0, vy: 0, dr: 0, vr: 0 };
  });
  /* mode: rest (lying on something) | pull (being peeled by hand) | held | go (on its own way somewhere) */
  const stickers = slots.map((slot, i) => {
    const grab = document.createElement('i'); grab.className = 'grab'; grab.setAttribute('aria-hidden', 'true'); desk.append(grab);
    return { i, slot, grab, mode: 'rest', on: null, lx: 0, ly: 0, lr: (i * 37 % 11 - 5) * .012, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, a: 0, va: 0, want: 0, ang: 0, z: 0, vz: 0, hit: -9, hitBy: 1, shown: true };
  });
  const rings = [];
  let cap = 2, ox = 0, held = null, ptr = { id: null, x: 0, y: 0, touch: false }, touched = false, seen = false, raf = 0, last = 0, acc = 0;

  /* ---- Where things are ---- */
  function layout() {
    const cs = getComputedStyle(sheetEl);
    u = desk.offsetHeight / parseFloat(getComputedStyle(desk).getPropertyValue('--tall')); W = el.clientWidth;
    const left = desk.offsetLeft, over = 130 * u; top = -over; H = desk.offsetHeight + over + 60 * u;
    sheet.r = parseFloat(cs.getPropertyValue('--r')) * PI / 180;
    sheet.x = sheetEl.offsetLeft + sheetEl.offsetWidth / 2; sheet.y = sheetEl.offsetTop + sheetEl.offsetHeight / 2;
    const c = cos(sheet.r), s = sin(sheet.r);
    for (const q of slots) { const e = q.el, x = e.offsetLeft + e.offsetWidth / 2 - sheetEl.offsetWidth / 2, y = e.offsetTop + e.offsetHeight / 2 - sheetEl.offsetHeight / 2; q.x = sheet.x + x * c - y * s; q.y = sheet.y + x * s + y * c; q.shown = e.offsetWidth > 0; }
    for (const b of badges) { const e = b.el, st = getComputedStyle(e); b.w = e.offsetWidth; b.h = e.offsetHeight; b.x = e.offsetLeft + b.w / 2; b.y = e.offsetTop + b.h / 2; b.r = parseFloat(st.getPropertyValue('--r')) * PI / 180; b.sx = (.5 - parseFloat(st.getPropertyValue('--sx')) / 100) * b.w; b.sy = (parseFloat(st.getPropertyValue('--sy')) / 100 - .5) * b.h; }
    const R2 = slots[0].el.offsetWidth / 2, d = min(devicePixelRatio || 1, cap, sqrt(8e6 / (W * H)));
    if (R2 !== R || d !== dpr || !art) { R = R2; dpr = d; art = sides(R, dpr); }
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.style.left = -left + 'px'; cv.style.top = top + 'px';
    ox = left;
    for (const s of stickers) {
      s.shown = s.slot.shown || !!s.on; s.grab.style.width = s.grab.style.height = R * 2 + 'px'; s.grab.hidden = !s.shown || !!s.on;
      if (s.mode === 'rest') settle(s);
    }
    draw();
  }
  /** Where a sticker lies when it's on the sheet or a badge, wherever that has been nudged to. */
  function pose(s, to = s.on) {
    if (!to) return { x: s.slot.x + sheet.dx, y: s.slot.y + sheet.dy, r: sheet.r + s.lr };
    const r = to.r + to.dr, c = cos(r) * to.s, n = sin(r) * to.s, x = s.lx * to.w * -cos(to.f * PI), y = s.ly * to.h;   // seen from the front, left is right
    return { x: to.x + to.dx + x * c - y * n, y: to.y + to.dy + x * n + y * c, r: r + s.br };
  }
  function settle(s) {
    const p = pose(s); s.x = p.x; s.y = p.y; s.rot = p.r; s.vx = s.vy = s.vr = 0; s.z = 0; s.vz = 0;
    s.grab.style.transform = `translate(${(p.x - R).toFixed(1)}px,${(p.y - R).toFixed(1)}px)`;
  }
  const inside = (b, x, y, pad) => { const dx = x - b.x, dy = y - b.y, c = cos(b.r), n = sin(b.r), lx = dx * c + dy * n, ly = -dx * n + dy * c; return abs(lx) < b.w / 2 + pad && abs(ly) < b.h / 2 + pad ? [lx, ly] : null; };
  /** The empty badge under a point. The one lying on top wins. */
  function badgeAt(x, y) {
    let best = null, d = 1e9;
    for (const b of badges) if (!b.sticker) { const p = inside(b, x, y, R * .3); if (!p) continue; const q = hypot(p[0] / b.w, p[1] / b.h) - (b.name === 'conf' ? 0 : .2); if (q < d) { d = q; best = b; } }
    return best;
  }

  /* ---- Words ---- */
  function report() {
    const n = badges.filter(b => b.sticker).length;
    if (status.textContent !== SAY[3 - n]) status.textContent = SAY[3 - n];
    for (const b of badges) b.el.setAttribute('aria-pressed', !!b.sticker);
    again.hidden = n < 3;
  }

  /* ---- Moves a sticker makes by itself ---- */
  /** Sticks sticker s to badge b at badge-local x, y (px), kept clear of the edges. */
  function claim(s, b, x, y) {
    if (s.on) s.on.sticker = null;
    const mx = max(0, b.w / 2 - R * .92), my = max(0, b.h / 2 - R * .92);
    s.on = b; b.sticker = s; s.lx = clamp(x, -mx, mx) / b.w; s.ly = clamp(y, -my, my) / b.h; s.br = (Math.random() - .5) * .3 - .04;
    s.shown = true; report();
  }
  function release(s) { if (s.on) { s.on.sticker = null; s.on = null; report(); } }
  const start = s => { s.mode = 'go'; s.t = 0; s.from = { x: s.x, y: s.y, r: s.rot, a: s.a, z: s.z, ang: s.ang }; s.grab.hidden = true; wake(); };
  /** Held over a badge and let go: straight down onto it, at its place on the back. */
  function press(s, b) { claim(s, b, b.sx, b.sy); s.plan = 'press'; start(s); }
  /** Peels itself off wherever it is and flies to badge b. */
  function send(s, b, wait = 0) { claim(s, b, b.sx, b.sy); s.plan = 'send'; start(s); s.t = -wait; }
  /** Back to its own place on the sheet. */
  function home(s, wait = 0) {
    const stuck = s.mode === 'rest', b = s.on; s.was = b;
    if (b) { wait += .36; b.until = time + wait + .4; const f = b.f; b.f = 1; settle(s); b.f = f; }      // the badge turns over first
    release(s); s.plan = stuck ? 'unsend' : 'home'; start(s); s.t = -wait; s.side = Math.random() < .5 ? -1 : 1;
  }

  function land(s, hard) {
    s.mode = 'rest'; s.a = 0; s.va = 0; s.want = 0; settle(s); s.hit = time; s.hitBy = hard; s.grab.hidden = !s.shown || !!s.on;
    const b = s.on;
    ctx.sound.play('stick', { pitch: b ? .4 + Math.random() * .3 : .8, gain: hard });
    if (!b) return;
    // The badge takes the push: down, a little away from the thumb, and round if it was hit off centre.
    b.until = time + .62; b.vs -= .62; b.vx += s.lx * 46; b.vy += 34 + s.ly * 30; b.vr += s.lx * .5 * (s.ly < 0 ? -1 : 1);
    rings.push({ s, t: time });
    if (badges.every(q => q.sticker && q.sticker.mode === 'rest')) ready();
  }
  function ready() {
    const p = badges.map(b => b.sticker);
    // All face up again. One after the other, like roll call: a ring from the mark, a note, and the badge gives a small nod.
    p.forEach((s, i) => rings.push({ s, t: time + 1.12 + i * .19, soft: true, pitch: .35 + i * .25 }));
  }

  /** One step of a sticker on its own way. Times are in seconds. */
  function travelStep(s, dt) {
    s.t += dt; const f = s.from, t = s.t; if (t < 0) return;
    const to = pose(s);
    if (s.plan === 'press') {
      const k = min(1, t / .15), e = k * k * (1.6 - .6 * k);
      s.x = mix(f.x, to.x, out(k)); s.y = mix(f.y, to.y, out(k)); s.rot = turnTo(f.r, to.r, out(k)); s.a = f.a * (1 - out(k)); s.z = f.z * (1 - e);
      if (k === 1) land(s, 1);
      return;
    }
    // Peel (if it's stuck), fly in an arc, then lay down from one edge.
    const peel = s.plan === 'home' ? 0 : .21, dist = hypot(to.x - f.x, to.y - f.y), back = s.plan !== 'send';
    const fly = back ? clamp(.42 + dist / 1900, .5, .85) : .37, lay = back ? .2 : .13, aim = atan2(to.y - f.y, to.x - f.x);
    if (t < peel) {
      const k = t / peel; s.ang = aim; s.a = R * POP * (k * k * (3 - 2 * k)); s.z = 0;
      if (!s.rip) { s.rip = true; ctx.sound.play('peel', { pitch: .5, gain: .8 }); }
      return;
    }
    const k = min(1, (t - peel) / fly);
    if (k < 1) {
      const e = back ? .5 - cos(k * PI) / 2 : inOut(k) * .5 + (1 - (1 - k) ** 2) * .5, arc = sin(k * PI), px = -sin(aim), py = cos(aim);
      const sway = back ? sin(k * PI * 3.2) * (1 - k) * R * .55 * s.side : 0, lift = min(dist * .16, R * 1.5) * arc;
      s.x = mix(f.x, to.x, e) + px * sway; s.y = mix(f.y, to.y, e) + py * sway - lift;
      s.z = mix(back ? f.z : .15, .3, k) + arc * .75;
      s.rot = turnTo(f.r, to.r, e) + (back ? sin(k * PI * 3.2 + .6) * .42 * (1 - k) * s.side : arc * .34 * (to.x > f.x ? 1 : -1));
      const open = back ? (s.plan === 'home' ? f.a : R * POP) : R * POP;
      s.a = mix(open, R * .62, min(1, k * 2.4)) + (back ? sin(k * PI * 5) * R * .16 * (1 - k) : 0);
      s.ang = turnTo(peel ? aim : f.ang, back ? aim : aim, min(1, k * 3));
      return;
    }
    const q = min(1, (t - peel - fly) / lay), e = q * q * (3 - 2 * q);
    s.x = to.x; s.y = to.y; s.rot = to.r; s.ang = aim; s.a = R * .62 * (1 - e); s.z = .3 * (1 - out(q));
    if (q === 1) { s.rip = false; land(s, back ? .45 : 1); }
  }

  /* ---- Physics ---- */
  /** Should this badge lie on its face? While a sticker is in the hand or on its way, and a moment after. */
  const over = b => b.sticker ? b.sticker.mode !== 'rest' || time < b.until : held?.mode === 'held' || time < b.until;
  const spring = (o, p, v, to, k, c, dt) => { o[v] += ((to - o[p]) * k - o[v] * c) * dt; o[p] += o[v] * dt; };
  function step(dt) {
    time += dt;
    let px = 0, py = 0;
    for (const s of stickers) {
      if (s.mode === 'rest') {
        spring(s, 'a', 'va', s.want * R, 260, 21, dt); if (s.a < 0) { s.a = 0; s.va *= -.2; }
        settleXY(s);
      } else if (s.mode === 'pull') pullStep(s, dt, v => { px = v[0]; py = v[1]; });
      else if (s.mode === 'held') heldStep(s, dt);
      else travelStep(s, dt);
    }
    spring(sheet, 'dx', 'vx', px, 420, 26, dt); spring(sheet, 'dy', 'vy', py, 420, 26, dt);
    for (const b of badges) {
      spring(b, 'f', 'vf', over(b) ? 1 : 0, 330, 34, dt); if (b.f < 0 || b.f > 1) { b.f = clamp(b.f, 0, 1); b.vf = 0; }
      spring(b, 's', 'vs', 1, 520, 21, dt); spring(b, 'dx', 'vx', 0, 420, 24, dt); spring(b, 'dy', 'vy', 0, 420, 24, dt); spring(b, 'dr', 'vr', 0, 420, 24, dt); }
  }
  function settleXY(s) { const p = pose(s); s.x = p.x; s.y = p.y; s.rot = p.r; }

  function pullStep(s, dt, tug) {
    settleXY(s);
    const mx = ptr.x - s.gx, my = ptr.y - s.gy, d = hypot(mx, my), r = CURL * R;
    // The edge you grabbed leads. Pulling away from it isn't something paper can do, so the fold swings round to suit.
    let aim = d > 4 ? atan2(my, mx) : s.inward;
    if (d > 4) { const lean = atan2(sin(s.inward - aim), cos(s.inward - aim)); aim += clamp(lean, -.75, .75) * s.rim * max(0, 1 - abs(lean) / PI * 1.1) * exp(-d / (R * 1.6)); }
    if (s.a < R * .1 && abs(atan2(sin(aim - s.ang), cos(aim - s.ang))) > 1.2) s.ang = aim; else s.ang = turnTo(s.ang, aim, min(1, dt * 14));
    const along = max(0, mx * cos(s.ang) + my * sin(s.ang)), hold = R + (s.hx * cos(s.ang) + s.hy * sin(s.ang));
    const k = clamp(along / (R * .9), 0, 1), want = max(d < 4 ? R * .24 : 0, lifted(along * .92 + hold * .52 * k * k * (3 - 2 * k), r));
    // Glue doesn't let go evenly: it holds, then slips a few millimetres at a time.
    const patch = s.a / (R * .19), grip = s.a < want ? .28 + 1.5 * (.5 + .5 * sin(patch * 2 * PI + s.i)) ** 2 : 1.5;
    s.va = (want - s.a) * 21 * grip; s.a = max(0, s.a + s.va * dt);
    if (s.a > R * (s.ripped + .3)) { s.ripped += .42; ctx.sound.play('peel', { pitch: min(1, s.ripped * .6), gain: .55 }); }
    if (s.a > R * POP) {
      s.mode = 'held'; s.vz = 9; s.vx = cos(s.ang) * 240; s.vy = sin(s.ang) * 240; ctx.sound.play('peel', { pitch: 1 });
      sheet.vx -= cos(s.ang) * 110; sheet.vy -= sin(s.ang) * 110;
      return;
    }
    const pull = min(1, s.a / R) * R * .07;
    tug([cos(s.ang) * pull, sin(s.ang) * pull]);
  }

  function heldStep(s, dt) {
    // On touch it hangs above the finger, so the finger doesn't hide it.
    const tx = clamp(ptr.x, -ox + R * .4, W - ox - R * .4), ty = clamp(ptr.y - (ptr.touch ? R * .95 : R * .12), top + R * .8, top + H - R * .8);
    spring(s, 'x', 'vx', tx, 380, 25, dt); spring(s, 'y', 'vy', ty, 380, 25, dt);
    const v = hypot(s.vx, s.vy), b = badgeAt(s.x, s.y); s.over = b;
    spring(s, 'rot', 'vr', clamp(s.vx / 1500, -.75, .75) + (b ? b.r * .6 : 0), 130, 11, dt);
    spring(s, 'z', 'vz', b ? .72 : 1.1, 220, 20, dt);
    spring(s, 'a', 'va', R * clamp((v - 120) / 1500, 0, .95), 210, 13, dt); if (s.a < 0) { s.a = 0; s.va *= -.3; }
    if (v > 90) s.ang = turnTo(s.ang, atan2(s.vy, s.vx), min(1, dt * (s.a < R * .15 ? 30 : 9)));
  }

  /* ---- Drawing ---- */
  function ring(q) {
    const t = (time - q.t) / (q.soft ? .6 : .55), s = q.s; if (t <= 0 || t >= 1 || s.mode !== 'rest') return;
    if (q.soft && !q.rung) { q.rung = true; s.beat = time; ctx.sound.play('connect', { pitch: q.pitch }); if (s.on) s.on.vs += .3; }
    const e = out(t), b = s.on, r = R * mix(.3, q.soft ? 1.55 : 1.9, e);
    g.lineWidth = R * .11 * (1 - t) + .4;
    g.globalAlpha = (1 - t) * .8; g.strokeStyle = r < R ? '#14201A' : b && b.name === 'corp' ? '#F2C230' : '#C48F00';
    g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.stroke(); g.globalAlpha = 1;
  }
  function draw() {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(dpr, 0, 0, dpr, ox * dpr, -top * dpr);
    const one = s => {
      if (!s.shown && s.mode === 'rest') return;
      const b = s.mode === 'rest' ? s.on : s.t < 0 ? s.was : null, wide = b ? -cos(b.f * PI) : 1; if (wide < .03) return;   // on the back of a badge that's face up
      const h = time - s.hit, bt = time - (s.beat ?? 1e9);
      let k = h < 1 ? 1 - .1 * s.hitBy * exp(-h * 11) * cos(h * 30) : 1; if (bt > 0 && bt < .5) k += .09 * sin(bt / .5 * PI);
      if (s.mode !== 'rest') k *= 1 + .07 * min(1, s.z);
      const at = b ? pose(s, b) : s;
      if (b) { const r = b.r + b.dr; g.save(); g.translate(at.x, at.y); g.rotate(r); g.scale(wide, 1); g.rotate(-r); g.translate(-at.x, -at.y); }
      drawSticker(g, art, { x: at.x, y: at.y, rot: s.rot, ang: s.ang, a: s.a, z: s.z, scale: k, slide: .3 + (s.x * .8 + s.y) / (13 * R) + s.rot * .2, dpr });
      if (b) g.restore();
    };
    const rest = s => s.mode === 'rest', moving = s => !rest(s) && s.t < 0;
    stickers.filter(s => rest(s) || moving(s)).forEach(one); rings.forEach(ring); stickers.filter(s => !rest(s) && !moving(s)).forEach(one);
    const px = v => v.toFixed(2) + 'px';
    for (const b of badges) {
      const k = b.s * (1 + .04 * sin(b.f * PI)), back = b.f > .5;
      b.body.style.transform = b.f + abs(b.s - 1) + abs(b.dx) + abs(b.dy) + abs(b.dr) * 100 < .002 ? '' : `translate(${px(b.dx)},${px(b.dy)}) rotate(${b.dr.toFixed(5)}rad) scale(${(k * max(.02, abs(cos(b.f * PI)))).toFixed(4)},${k.toFixed(4)})`;
      b.el.classList.toggle('back', back); if (back || ctx.reduce) b.el.classList.toggle('tagged', !!b.sticker);      // the mark changes while nobody sees the front
    }
    sheetEl.style.translate = abs(sheet.dx) + abs(sheet.dy) < .02 ? '' : px(sheet.dx) + ' ' + px(sheet.dy);
  }
  const calm = (...v) => v.every(x => abs(x) < .02);
  function busy() {
    return stickers.some(s => s.mode !== 'rest' || abs(s.a - s.want * R) > .05 || abs(s.va) > .3 || time - s.hit < .8 || (s.beat && time < s.beat + .6))
      || rings.length || !calm(sheet.dx, sheet.dy, sheet.vx / 9, sheet.vy / 9) || badges.some(b => over(b) || !calm(b.f * 9, b.vf, (b.s - 1) * 60, b.vs * 6, b.dx, b.dy, b.vx / 9, b.vy / 9, b.dr * 60, b.vr * 6));
  }
  function frame(now) {
    raf = 0; const dt = min(.05, (now - last) / 1000 || STEP); last = now; acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    for (let i = rings.length; i--;) if (time - rings[i].t > .7) rings.splice(i, 1);
    draw(); pace(dt);
    if (busy() && seen && !document.hidden) raf = requestAnimationFrame(frame);
    else for (const s of stickers) if (s.mode === 'rest') { settle(s); s.a = s.want * R; }
  }
  function wake() { if (!raf && seen && !document.hidden && !ctx.reduce) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  // Fewer pixels if this machine can't keep up. Compared with its own best frame, so a 60 Hz screen isn't called slow.
  const times = []; let best = 1;
  function pace(dt) {
    times.push(dt); if (times.length < 50) return;
    times.sort((a, b) => a - b); best = min(best, times[5]); const p75 = times[37]; times.length = 0;
    if (p75 > max(best * 1.7, .021) && dpr > 1) { cap = max(1, dpr * .75); layout(); }
  }

  /* ---- Hands ---- */
  const at = e => { const q = desk.getBoundingClientRect(); return [e.clientX - q.left, e.clientY - q.top]; };
  const next = () => badges.find(b => !b.sticker);
  /** The sheet's sticker nearest a badge. */
  const nearest = b => stickers.filter(s => !s.on && s.mode === 'rest' && s.slot.shown).sort((p, q) => hypot(p.x - b.x, p.y - b.y) - hypot(q.x - b.x, q.y - b.y))[0];
  function place(s, b) {
    touched = true; s.want = 0;
    if (ctx.reduce) { claim(s, b, b.sx, b.sy); still(s); } else send(s, b);
  }
  /** Without motion a badge simply lies face down with its sticker showing. */
  function still(s) { for (const b of badges) b.f = +!!b.sticker; settle(s); s.grab.hidden = !s.shown || !!s.on; draw(); }
  function edge(s, x, y) { const dx = x - s.x, dy = y - s.y; s.rim = min(1, hypot(dx, dy) / R); s.inward = s.rim > .08 ? atan2(-dy, -dx) : -.7; if (s.a < R * .06) s.ang = s.inward; else s.ang = turnTo(s.ang, s.inward, .25); }
  /* Safari only: a quick push up that starts on a sticker is somebody scrolling, so scroll, and coast a little after. */
  const byHand = !CSS.supports('touch-action', 'pan-down');
  function swipe(s, v) {
    if (ptr.scroll) {
      const dt = max(1, v.timeStamp - ptr.t); ptr.v = mix(ptr.v, (ptr.scroll - v.clientY) / dt, .5); scrollBy({ top: ptr.scroll - v.clientY, behavior: 'instant' }); ptr.scroll = v.clientY; ptr.t = v.timeStamp;
      return true;
    }
    const [x, y] = at(v), dx = x - s.gx, dy = y - s.gy;
    if (s.mode !== 'pull' || s.moved || dy > -7 || abs(dx) > -dy * .8 || v.timeStamp - ptr.t > 260) return false;
    ptr.scroll = v.clientY; ptr.t = v.timeStamp; ptr.v = 0; s.mode = 'rest'; s.moved = true; el.classList.remove('holding');
    return true;
  }
  function coast(v) { let t0 = performance.now(); const go = t => { const dt = t - t0; t0 = t; scrollBy({ top: v * dt, behavior: 'instant' }); v *= exp(-dt / 325); if (abs(v) > .03 && !held) requestAnimationFrame(go); }; requestAnimationFrame(go); }
  for (const s of stickers) {
    const e = s.grab;
    e.addEventListener('pointermove', v => {           // a mouse passing over lifts the nearest edge
      if (v.pointerType !== 'mouse' || held || s.mode !== 'rest' || ctx.reduce) return;
      const [x, y] = at(v); edge(s, x, y); s.want = .34; touched = true; wake();
    });
    e.addEventListener('pointerleave', () => { if (s.mode === 'rest') { s.want = 0; wake(); } });
    e.addEventListener('pointerdown', v => {
      if (held || s.mode !== 'rest' || v.button) return;
      v.preventDefault(); touched = true;
      const [x, y] = at(v); ptr = { id: v.pointerId, x, y, touch: v.pointerType !== 'mouse', t: v.timeStamp }; held = s; s.moved = false;
      if (ctx.reduce) return;
      e.setPointerCapture(v.pointerId); edge(s, x, y); s.gx = x; s.gy = y; s.hx = x - s.x; s.hy = y - s.y; s.ripped = 0; s.want = 0; s.mode = 'pull'; s.grab.style.zIndex = 9; el.classList.add('holding'); wake();
    });
    e.addEventListener('pointermove', v => { if (held === s && v.pointerId === ptr.id) {
      if (byHand && ptr.touch && swipe(s, v)) return; [ptr.x, ptr.y] = at(v); if (!s.moved && !ctx.reduce && hypot(ptr.x - s.gx, ptr.y - s.gy) > 7) s.moved = true; } });
    const up = drop => v => {
      if (held !== s || v.pointerId !== ptr.id) return;
      held = null; el.classList.remove('holding'); s.grab.style.zIndex = '';
      if (ptr.scroll) { if (v.timeStamp - ptr.t < 60) coast(ptr.v); wake(); return; }
      if (s.mode === 'held') {
        const b = drop && (badgeAt(ptr.x, ptr.y) || badgeAt(s.x, s.y));
        if (b) press(s, b); else home(s);
        return;
      }
      if (!ctx.reduce) s.mode = 'rest';                 // not far enough: it rolls flat again
      if (drop && !s.moved) {
        const b = next(); if (b) place(s, b);
      } else if (s.a > R * .3) ctx.sound.play('stick', { pitch: .9, gain: .4 });
      wake();
    };
    e.addEventListener('pointerup', up(true)); e.addEventListener('pointercancel', up(false)); e.addEventListener('lostpointercapture', up(false));
  }
  for (const b of badges) b.el.addEventListener('click', () => {
    touched = true; const s = b.sticker;
    if (s) {                                            // pressed again: take it off (but not on a double click)
      if (s.mode !== 'rest' || performance.now() - b.when < 1100) return;
      if (ctx.reduce) { release(s); still(s); } else home(s);
      return;
    }
    const n = nearest(b); if (n) { b.when = performance.now(); place(n, b); }
  });
  again.addEventListener('click', () => {
    rings.length = 0;
    badges.map(b => b.sticker).forEach((s, i) => { if (!s) return; if (ctx.reduce) { release(s); still(s); } else home(s, i * .11); });
    badges[0].el.focus({ preventScroll: true }); draw();
  });

  /* ---- The invitation: the nearest corner lifts and lies back, twice, unless they've already got the idea. ---- */
  function invite() {
    const s = nearest(badges[0]); if (!s) return;
    s.inward = atan2(badges[0].y - s.y, badges[0].x - s.x);
    [600, 2500].forEach(ms => setTimeout(() => {
      if (touched || !seen || ctx.paused || s.mode !== 'rest') return;
      s.ang = s.inward; s.want = .6; wake(); setTimeout(() => { if (s.want === .6) { s.want = 0; wake(); } }, 620);
    }, ms));
  }

  layout(); el.classList.add('live');
  let invited = false;
  ctx.on('pause', p => { if (p && !touched) { for (const s of stickers) s.want = 0; wake(); } });
  new IntersectionObserver(l => {
    seen = l.at(-1).isIntersecting; if (seen) wake(); else if (held) { const s = held; held = null; el.classList.remove('holding'); if (s.mode === 'held') home(s); else s.mode = 'rest'; }
  }).observe(desk);
  new IntersectionObserver((l, o) => { if (l.at(-1).isIntersecting && !invited && !ctx.reduce && !ctx.paused) { invited = true; o.disconnect(); invite(); } }, { threshold: .9 }).observe(sheetEl);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  new ResizeObserver(() => layout()).observe(el);
}
