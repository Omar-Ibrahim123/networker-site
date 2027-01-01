// The badge on its lanyard: weight, straps, hands. hero-scene.js draws what this works out.
// Units: the badge is 300 wide and 420 tall, 0,0,0 is its centre at rest, y is up, z is toward you.
import { Vector3 } from 'three';
import { makeScene, EYE, WALL } from './hero-scene.js';
import { SPOT } from './hero-print.js';

const DT = 1 / 240, G = 7600, FAST = 5200, W = 300, H = 420, SLOT = 191.5, LINK = 79, NODES = 13, HALF = 118;
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, px: x, py: y, pz: z, w: 1 });

export async function hang(el, { ctx, small, reach, late, fail, rippleAt }) {
  const box = el.querySelector('.hero-badge'), hit = el.querySelector('.hero-hit'), stage = el.querySelector('.hero-stage'), tap = el.querySelector('.hero-tap'), phoneEl = el.querySelector('.hero-phone');
  const canvas = document.createElement('canvas'); canvas.className = 'hero-gl'; canvas.setAttribute('aria-hidden', 'true');
  const under = document.createElement('canvas'); under.className = 'hero-under'; under.setAttribute('aria-hidden', 'true');
  const scene = await makeScene(canvas, under, el.querySelector('.hero-qr').getAttribute('d'));

  /* ---- Layout ---- */
  let stale = false, dead = false, m = null, top = 0, strapLen = 0, phone = null, steps = [], level = 0;
  function measure() {
    if (m && !seen) { stale = true; return; }          // off screen: resize once, when it's back
    stale = false;
    const w = box.offsetWidth, S = w / W, n = { W: el.clientWidth, H: el.clientHeight, S, cx: box.offsetLeft + w / 2, cy: box.offsetTop + box.offsetHeight / 2 };
    if (m && Object.keys(n).every(k => Math.abs(n[k] - m[k]) < .5)) return;
    m = n; top = m.cy / S + 235; strapLen = 2 * Math.hypot(HALF, top - SLOT - LINK);
    // Never more than about 5.5 million pixels, and at most 2 (1.5 on a phone) per css pixel.
    const cap = Math.min(devicePixelRatio, small.matches ? 1.5 : 2, Math.sqrt(5.5e6 / (m.W * m.H)));
    steps = [cap, Math.max(1, cap * .75), Math.max(.8, cap * .5)];
    stage.style.perspective = EYE * S + 'px'; stage.style.perspectiveOrigin = m.cx + 'px ' + m.cy + 'px'; hit.style.width = w + 'px'; hit.style.height = box.offsetHeight + 'px';
    findPhone(); fit(); wake();
  }
  const fit = () => scene.size(m.W, m.H, steps[level], m.cx, m.cy, m.S);
  function findPhone() {
    phone = null;
    if (phoneEl.offsetWidth) {
      const r = phoneEl.getBoundingClientRect(), o = el.getBoundingClientRect();
      phone = { x: (r.left + r.width / 2 - o.left - m.cx) / m.S, y: (m.cy - (r.top + r.height / 2 - o.top)) / m.S, w: phoneEl.offsetWidth / m.S, h: phoneEl.offsetHeight / m.S, a: 7 * Math.PI / 180, r: parseFloat(getComputedStyle(phoneEl).borderRadius) / m.S };
    }
    scene.phone(phone);
  }

  /* ---- Physics: four points for the badge (joint, two top corners, bottom middle), a chain for each strap ---- */
  const J = V(0, SLOT + LINK), A = V(-W / 2, H / 2), B = V(W / 2, H / 2), C = V(0, -H / 2), body = [J, A, B, C]; J.w = 2; C.w = .55;
  const chains = [-1, 1].map(() => Array.from({ length: NODES }, () => V()));
  let held = null, turn = 0, nod = 0, settle = 0;
  const ux = new Vector3(), uy = new Vector3(), uz = new Vector3(), centre = new Vector3(), slot = new Vector3();
  function pose() {
    ux.set(B.x - A.x, B.y - A.y, B.z - A.z).normalize();
    uy.set((A.x + B.x) / 2 - C.x, (A.y + B.y) / 2 - C.y, (A.z + B.z) / 2 - C.z); uy.addScaledVector(ux, -uy.dot(ux)).normalize();
    uz.crossVectors(ux, uy);
    centre.set(((A.x + B.x) / 2 + C.x) / 2, ((A.y + B.y) / 2 + C.y) / 2, ((A.z + B.z) / 2 + C.z) / 2); slot.copy(centre).addScaledVector(uy, SLOT);
  }
  function link(a, b, d) {
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, l = Math.sqrt(x * x + y * y + z * z) || 1e-6, k = (l - d) / l / (a.w + b.w);
    a.x += x * k * a.w; a.y += y * k * a.w; a.z += z * k * a.w; b.x -= x * k * b.w; b.y -= y * k * b.w; b.z -= z * k * b.w;
  }
  const sT = (H / 2 - SLOT) / H, sK = (1 - sT) / 2;
  function linkSlot() {
    const x = (A.x + B.x) * sK + C.x * sT - J.x, y = (A.y + B.y) * sK + C.y * sT - J.y, z = (A.z + B.z) * sK + C.z * sT - J.z;
    const l = Math.sqrt(x * x + y * y + z * z) || 1e-6, k = (l - LINK) / l / (J.w + sK * sK * (A.w + B.w) + sT * sT * C.w);
    J.x += x * k * J.w; J.y += y * k * J.w; J.z += z * k * J.w;
    for (const [p, q] of [[A, sK], [B, sK], [C, sT]]) { const s = k * q * p.w; p.x -= x * s; p.y -= y * s; p.z -= z * s; }
  }
  // One strap goes round the neck, so its two sides share their length. It gives a little when pulled.
  function strap() {
    const y = J.y - top, a = J.x + HALF, b = J.x - HALF, d1 = Math.sqrt(a * a + y * y + J.z * J.z) || 1e-6, d2 = Math.sqrt(b * b + y * y + J.z * J.z) || 1e-6, over = d1 + d2 - strapLen;
    if (over <= 0) return;
    const gx = a / d1 + b / d2, gy = y / d1 + y / d2, gz = J.z / d1 + J.z / d2, k = over * (held ? .10 : .16) / Math.max(gx * gx + gy * gy + gz * gz, .4);
    J.x -= gx * k; J.y -= gy * k; J.z -= gz * k;
  }
  function move(q, d, g) {
    let x = (q.x - q.px) * d, y = (q.y - q.py) * d, z = (q.z - q.pz) * (d - .004); const v = Math.sqrt(x * x + y * y + z * z), cap = FAST * DT;
    if (v > cap) { x *= cap / v; y *= cap / v; z *= cap / v; }
    q.px = q.x; q.py = q.y; q.pz = q.z; q.x += x; q.y += y - g; q.z += z;
  }
  function step() {
    const sway = (C.x - C.px) / DT, drag = held ? .982 : settle > 0 ? .9835 : Math.abs(sway) > 260 || Math.abs(C.y - C.py) / DT > 260 ? .9925 : .985; settle -= DT;   // big throws keep their speed, small swings die away
    for (const p of body) move(p, drag, G * DT * DT);
    // The strap untwists the badge to face you, or to face where it's looking; quick sideways swings turn it a little.
    pose();
    const yaw = Math.atan2(uz.x, uz.z), tw = (Math.sin((turn - yaw) / 2) * 13000 + (held ? 0 : sway * .34)) * DT * DT, spin = ((A.z - A.pz) - (B.z - B.pz)) * .5 * .02;
    A.x += uz.x * tw; A.y += uz.y * tw; A.z += uz.z * tw - spin; B.x -= uz.x * tw; B.y -= uz.y * tw; B.z -= uz.z * tw - spin;
    C.z += nod * G * DT * DT;
    const side = Math.hypot(W / 2, H);
    for (let e = 0; e < 8; e++) {
      if (held) {
        const h = held, x = (h.x - (A.x * h.a + B.x * h.b + C.x * h.c)) * .085, y = (h.y - (A.y * h.a + B.y * h.b + C.y * h.c)) * .085, z = (h.z - (A.z * h.a + B.z * h.b + C.z * h.c)) * .03, s = h.a * h.a * A.w + h.b * h.b * B.w + h.c * h.c * C.w;
        for (const [p, q] of [[A, h.a], [B, h.b], [C, h.c]]) { const f = q * p.w / s; p.x += x * f; p.y += y * f; p.z += z * f; }
      }
      strap(); linkSlot(); link(A, B, W); link(A, C, side); link(B, C, side);
    }
    for (const p of body) if (p.z < 16 - WALL) { p.z = 16 - WALL; p.pz = p.z; }     // the page is solid
    // The straps you see follow the joint, and go slack when the badge is lifted.
    const d1 = Math.hypot(J.x + HALF, J.y - top, J.z), d2 = Math.hypot(J.x - HALF, J.y - top, J.z), len = Math.max(strapLen, d1 + d2);
    chains.forEach((ch, c) => {
      const seg = len * (c ? d2 : d1) / (d1 + d2) / (NODES - 1);
      for (let i = 1; i < NODES - 1; i++) move(ch[i], .965, G * DT * DT);
      const a = ch[0], z = ch[NODES - 1]; a.w = z.w = 0;
      for (let e = 0; e < 8; e++) { a.x = (c ? 1 : -1) * HALF; a.y = top; a.z = 0; z.x = J.x; z.y = J.y; z.z = J.z; for (let i = 0; i < NODES - 1; i++) link(ch[i], ch[i + 1], seg); }
    });
  }
  /* Lift everything above the page, let go: it falls until the strap catches it. */
  function drop() {
    const up = m.cy / m.S + 330, set = (p, x, y, z, vx = 0, vy = 0, vz = 0) => { p.x = x; p.y = y; p.z = z; p.px = x - vx * DT; p.py = y - vy * DT; p.pz = z - vz * DT; };
    const tilt = .16, r = (x, y) => [x * Math.cos(tilt) - y * Math.sin(tilt) + 70, x * Math.sin(tilt) + y * Math.cos(tilt) + up];
    for (const [p, x, y, z] of [[J, 0, SLOT + LINK, 0], [A, -W / 2, H / 2, 40], [B, W / 2, H / 2, -40], [C, 0, -H / 2, 10]]) set(p, ...r(x, y), z, -260, -900);
    chains.forEach((ch, c) => ch.forEach((p, i) => { const t = i / (NODES - 1), x = (c ? 1 : -1) * HALF; set(p, x + (J.x - x) * t + (c ? 1 : -1) * Math.sin(t * 3.14) * 60, top + (J.y - top) * t, 0); }));
    settle = 1.9;
  }

  /* ---- Drawing ---- */
  const hx = new Vector3(), hy = new Vector3(), hz = new Vector3(), ends = [{}, {}], ring = { x: 0, y: 0, r: 0, k: 0, t0: 0, power: 0 };
  function paint(now) {
    pose();
    hy.set(J.x - slot.x, J.y - slot.y, J.z - slot.z).normalize(); hx.copy(ux).multiplyScalar(.5); hx.x += .5; hx.addScaledVector(hy, -hx.dot(hy)).normalize(); hz.crossVectors(hx, hy);
    const lines = chains.map((ch, c) => { const e = ends[c]; e.x = J.x + hy.x * 6; e.y = J.y + hy.y * 6; e.z = J.z + hy.z * 6; const list = ch.slice(0, -1); return [...list, e]; });
    let r = null;
    if (ring.power) { const t = (now - ring.t0) / 1000, size = Math.max(innerWidth, 700); ring.r = rippleAt(t, size) / m.S; ring.k = ring.power * Math.max(0, 1 - t / 1.5) ** 1.4; if (t > 1.5) ring.power = 0; else r = ring; }
    scene.draw({ c: centre, u: ux, v: uy, n: uz, slot, hx, hy, hz, chains: lines, high: centre.z, ring: r });
    // The same pose for the invisible element on top, so the sticker's button is always where you see the sticker.
    const S = m.S, ox = centre.x - ux.x * W / 2 + uy.x * H / 2, oy = centre.y - ux.y * W / 2 + uy.y * H / 2, oz = centre.z - ux.z * W / 2 + uy.z * H / 2 + 5;
    hit.style.transform = `matrix3d(${[ux.x, -ux.y, ux.z, 0, -uy.x, uy.y, -uy.z, 0, uz.x, -uz.y, uz.z, 0, m.cx + ox * S, m.cy - oy * S, oz * S, 1].map(n => +n.toFixed(5)).join()})`;
    el.classList.toggle('flipped', uz.z < 0);
  }

  let raf = 0, last = 0, acc = 0, calm = 0, seen = true, armed = false, touching = false, nudged = 0, pace = [];
  function frame(now) {
    raf = 0; if (!m || !seen) return;
    const dt = last ? Math.min(.1, (now - last) / 1000) : 1 / 60; if (last) judge(now - last); last = now;
    acc = Math.min(acc + dt, .05); while (acc >= DT) { step(); acc -= DT; }
    look(now);
    if (nudged > now) findPhone();
    paint(now); touchPhone();
    let v = 0; for (const p of body) v = Math.max(v, Math.abs(p.x - p.px), Math.abs(p.y - p.py), Math.abs(p.z - p.pz));
    calm = !held && v / DT < 5 && !ring.power && nudged < now && uz.z > 0 ? calm + dt : 0;
    if (calm > .35) { last = 0; pace = []; return; }
    raf = requestAnimationFrame(frame);
  }
  function wake() { calm = 0; if (!raf && seen && m && ready) { last = 0; raf = requestAnimationFrame(frame); } }
  // Slow frames: draw fewer pixels. A steady 30 or so per second is a screen's or battery saver's own pace, so leave that.
  function judge(ms) {
    pace.push(ms); if (pace.length < 50) return;
    const s = pace.sort((a, b) => a - b), best = s[5], p75 = s[37]; pace = [];
    if (p75 > 26 && (p75 > best * 1.3 || best > 38) && level < 2) { level++; fit(); }
  }

  /* ---- Hands ---- */
  const mouse = { x: 0, y: 0, on: false, moved: false };
  // The badge notices a mouse nearby and turns a little to face it.
  let glance = 0;
  function look(now) {
    if (mouse.moved) { mouse.moved = false; const o = el.getBoundingClientRect(), x = (mouse.x - o.left - m.cx) / m.S, y = (m.cy - mouse.y + o.top) / m.S, near = mouse.on && !held && !ctx.paused && Math.hypot(x, y * .8) < 520; mouse.yaw = near ? Math.max(-1, Math.min(1, x / 260)) * .30 : 0; mouse.nod = near ? Math.max(-1, Math.min(1, y / 300)) * -.075 : 0; }
    const idle = glance > now ? Math.sin((glance - now) / 1100 * Math.PI) * .26 : 0, k = .09;
    turn += ((mouse.yaw || 0) + idle - turn) * k; nod += ((mouse.nod || 0) - nod) * k;
    if (glance > now || Math.abs(turn - (mouse.yaw || 0)) > .004) calm = 0;
  }
  const onMove = e => {
    if (held && e.pointerId === held.id) {
      if (!held.on) { if (Math.hypot(e.clientX - held.sx, e.clientY - held.sy) < 6) return; held.on = dragged = armed = true; held.z = 70; el.classList.add('held'); try { hit.setPointerCapture(e.pointerId); } catch (x) {} }
      aim(e); wake();
    } else if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; mouse.moved = true; if (!ctx.paused) wake(); }
  };
  el.addEventListener('pointermove', onMove, { passive: true });
  el.addEventListener('pointerleave', () => { mouse.on = false; mouse.moved = true; wake(); });
  let dragged = false;
  function aim(e) {
    const o = el.getBoundingClientRect(), f = (EYE - held.z) / EYE; let x = (e.clientX - o.left - m.cx) / m.S * f, y = (m.cy - e.clientY + o.top) / m.S * f;
    // The strap is only so long: past that the hand slips along the edge of what it can reach.
    const dy = y - top, l = Math.hypot(x, dy), far = Math.sqrt(strapLen * strapLen / 4 - HALF * HALF) + LINK + held.arm + 24; if (l > far) { const k = (far + (l - far) * .06) / l; x *= k; y = top + dy * k; }
    held.x = x; held.y = y;
  }
  hit.addEventListener('pointerdown', e => {
    dragged = false; if (!ready || held || !e.isPrimary || e.button) return;
    // Where on the badge? Follow the line of sight to its surface.
    pose(); const o = el.getBoundingClientRect(), eye = new Vector3(0, 0, EYE), dir = new Vector3((e.clientX - o.left - m.cx) / m.S, (m.cy - e.clientY + o.top) / m.S, -EYE), dn = dir.dot(uz); if (Math.abs(dn) < 1) return;
    const p = eye.addScaledVector(dir, centre.clone().sub(eye).dot(uz) / dn), q = p.clone().sub(centre), x = Math.max(-W / 2, Math.min(W / 2, q.dot(ux))), y = Math.max(-H / 2, Math.min(H / 2, q.dot(uy)));
    const c = .5 - y / H, k = (1 - c) / 2; held = { id: e.pointerId, a: k - x / W, b: k + x / W, c, x: p.x, y: p.y, z: p.z, arm: Math.hypot(x, SLOT - y), sx: e.clientX, sy: e.clientY, on: false }; wake();
  });
  const letGo = e => { if (held && e.pointerId === held.id) { held = null; el.classList.remove('held'); if (e.pointerType === 'mouse') mouse.moved = true; wake(); } };
  addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); hit.addEventListener('lostpointercapture', letGo);
  hit.addEventListener('dragstart', e => e.preventDefault());

  // Swung into the phone: that's a tap too. Once per grab, whether it's still held or was thrown.
  function touchPhone() {
    if (!phone || (!armed && !touching)) return;
    const inside = (x, y, pad) => { const dx = x - phone.x, dy = y - phone.y, c = Math.cos(phone.a), s = Math.sin(phone.a); return Math.abs(dx * c - dy * s) < phone.w / 2 - pad && Math.abs(dx * s + dy * c) < phone.h / 2 - pad; };
    const now = inside(centre.x + ux.x * SPOT.x - uy.x * SPOT.y, centre.y + ux.y * SPOT.x - uy.y * SPOT.y, -8) || inside(centre.x, centre.y, 10);
    if (now && !touching && armed) { armed = false; reach(); }
    touching = now;
  }

  /* ---- On and off ---- */
  let ready = false;
  const awake = () => { const v = shown && !document.hidden; if (v !== seen) { seen = v; if (v) { if (stale) measure(); wake(); } else { cancelAnimationFrame(raf); raf = 0; } } };
  let shown = true;
  const io = new IntersectionObserver(l => { shown = l.at(-1).isIntersecting; awake(); }, { rootMargin: '-1px' }); io.observe(el);
  document.addEventListener('visibilitychange', awake);
  let lost = 0;
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; cancelAnimationFrame(raf); raf = 0; if (!dead) lost = setTimeout(() => { end(); fail(); }, 2500); });
  canvas.addEventListener('webglcontextrestored', () => { if (dead) return; clearTimeout(lost); ready = true; fit(); wake(); });    // three uploads everything again on the next draw
  // Sign of life while nobody touches it: a slow turn, so the light slides across.
  const idle = setInterval(() => { if (seen && ready && !raf && !held && !ctx.paused) { glance = performance.now() + 1100; wake(); } }, 7000);
  ctx.on('pause', () => { glance = 0; mouse.moved = true; wake(); });
  const ro = new ResizeObserver(measure);
  function end() { dead = true; ready = false; clearInterval(idle); clearTimeout(lost); cancelAnimationFrame(raf); raf = 0; io.disconnect(); ro.disconnect(); scene.dispose(); canvas.remove(); under.remove(); stage.style.cssText = hit.style.cssText = ''; }

  el.prepend(under); el.insertBefore(canvas, el.querySelector('.hero-badge').nextSibling);
  measure(); await scene.compile();
  if (late()) { end(); return null; }
  ready = true; drop(); for (let i = ctx.paused ? 900 : 24; i > 0; i--) step();     // paused already: start at rest
  paint(performance.now()); el.classList.add('live'); wake();
  ro.observe(el);

  const kick = (vx, vz) => { C.px -= vx * DT; C.pz -= vz * DT; wake(); };
  return {
    dragged: () => { const d = dragged; dragged = false; return d; },
    press: () => kick(-220, -520),
    ripple(x, y, power) { ring.x = (x - m.cx) / m.S; ring.y = (m.cy - y) / m.S; ring.t0 = performance.now(); ring.power = power; nudged = ring.t0 + 900; wake(); },
  };
}
