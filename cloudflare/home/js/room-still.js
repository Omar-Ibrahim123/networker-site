// The room as one finished picture, for reduced motion, data saver and no WebGL. Same camera, people, light and number as the 3D room.
import { people, YOU, GOAL } from './data.js';
import { CARD, LIGHT, place, reels, numberWidth, fit } from './room-view.js';

const FELT = '#0C3F2C', LO = '#08301F', STICKER = '#F2C230', SHADE = '#B18809', INK = '#14201A';
const { min, max, hypot, exp, sin, PI, sqrt } = Math, { w: CW, h: CH } = CARD;
const layer = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d')]; };
let soft, big, words;
/** White on black to white on nothing. */
function masked(from) {
  const [c, g] = layer(); c.width = from.width; c.height = from.height; g.drawImage(from, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i]; g.putImageData(d, 0, 0); return c;
}

export function drawStill(el, canvas, s) {
  const { view, plan } = s, { W, H } = view, dpr = min(2, devicePixelRatio || 1), p = [], q = [];
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const c = canvas.getContext('2d'), at = (x, y, z) => { view.project(x, y, z, p); return [p[0], p[1]]; };
  const base = () => c.setTransform(dpr, 0, 0, dpr, 0, 0); base();
  const poly = (g, pts) => pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));

  /* Felt, then window light lying across it. */
  c.fillStyle = LO; c.fillRect(0, 0, W, H);
  c.save(); c.translate(W / 2, H * .55); c.scale(W * .85, H * .72);
  const g = c.createRadialGradient(0, 0, .35, 0, 0, 1); g.addColorStop(0, FELT); g.addColorStop(1, LO); c.fillStyle = g; c.fillRect(-3, -3, 6, 6); c.restore();
  const l = hypot(LIGHT[0], LIGHT[2]), dx = -LIGHT[0] / l, dz = -LIGHT[2] / l, k = view.phone ? .62 : 1.05;
  c.fillStyle = 'rgba(64,170,118,.13)'; c.beginPath();
  for (let i = -3; i < 4; i++) for (const b of [-3, .1]) for (let j = 0; j < 4; j++) {
    const a0 = (-8.6 + j * 4.3 + .12 - (view.phone ? .4 : 1.2)) * k, a1 = a0 + 4.06 * k, b0 = (i * 8.2 + b - (view.phone ? 1.2 : 2.6)) * k, b1 = b0 + 2.9 * k;
    poly(c, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([a, b]) => at(a * dx - b * dz, 0, a * dz + b * dx))); c.closePath();
  }
  c.fill();

  /* The number: drawn flat once, then laid on the floor one thin row at a time. */
  const r = reels(s.count), gap = s.gap, [nw, cw] = numberWidth(r, s.sheets.digits.widths, gap), cap = 520;
  big ||= layer(); const [bc, bg] = big, across = s.across(r); bc.width = Math.ceil(nw * cap); bc.height = cap + 20;
  bg.font = '900 100px "Archivo Wide"'; bg.font = `900 ${100 * cap / bg.measureText('H').actualBoundingBoxAscent}px "Archivo Wide"`;
  let x = 0; r.forEach(([d], i) => { if (d > 9) return; bg.fillText(d, x + bg.measureText(d).actualBoundingBoxLeft, cap + 10); x += (cw[i] + gap) * cap; });
  /* A flat picture (pad px of air above and below) laid on the floor between two depths, w0 units wide: shadow, side, top. */
  const lay = (src, w0, far, near, pad) => {
    const g = src.getContext('2d'), y0 = at(0, 0, far)[1], y1 = at(0, 0, near)[1], step = 1 / dpr, tall = src.height - pad * 2;
    const row = y => pad + (view.floor(W / 2, y, q)[1] - far) / (near - far) * tall;
    for (const [f, ox, oy, al] of [['#02160D', 5, 5, .45], [SHADE, 0, 4, 1], [STICKER, 0, 0, 1]]) {
      g.globalCompositeOperation = 'source-in'; g.fillStyle = f; g.fillRect(0, 0, src.width, src.height); g.globalCompositeOperation = 'source-over'; c.globalAlpha = al;
      for (let y = y0 - 3; y < y1 + 3; y += step) {
        const a = row(y), b = row(y + step); if (a < 0 || a > src.height) continue;
        view.project(0, 0, view.floor(W / 2, y, q)[1], p); const w = w0 * p[2];
        c.drawImage(src, 0, a, src.width, max(.5, b - a), W / 2 - w / 2 + ox, y + oy, w, step * 1.6);
      }
    }
  };
  lay(bc, nw * across * s.say.across, s.say.foot - s.say.deep, s.say.foot, 10);
  if (s.say.k) lay(words ||= masked(s.sheets.goal), s.say.half * 2, s.say.z0, s.say.z1, 0);

  /* Goal line and its words. */
  const h = plan.half, bar = (f, col) => { c.fillStyle = col; c.beginPath(); poly(c, [at(-h, 0, plan.l0), at(-h + 2 * h * f, 0, plan.l0), at(-h + 2 * h * f, 0, plan.l1), at(-h, 0, plan.l1)]); c.fill(); };
  bar(1, 'rgba(255,255,255,.24)'); bar(s.fill, STICKER);
  const tz = (plan.t0 + plan.t1) / 2, tl = at(-h, 0, tz), tr = at(h, 0, tz);
  c.fillStyle = '#fff'; c.font = `600 ${view.phone ? 15 : 19}px "Plex"`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText('connections tracked', tl[0], tl[1]);
  c.textAlign = 'right'; c.fillText(s.fill >= 1 ? 'Goal reached.' : 'Goal ' + GOAL, tr[0], tr[1]);

  /* Shadows, all in one shape so they never double up, then softened by scaling. */
  soft ||= layer(); const [sc, sg] = soft, q4 = .3; sc.width = W * q4; sc.height = H * q4; sg.scale(q4, q4); sg.beginPath();
  for (const a of s.people) {
    const pts = [[-.5, 0], [.5, 0], [.5, CH], [-.5, CH]].map(([u, v]) => { place(a, u * CW, v, 0, q); const t = q[1] / LIGHT[1]; return at(q[0] - LIGHT[0] * t, 0, q[2] - LIGHT[2] * t); });
    const area = pts.reduce((m, [x, y], i) => { const n = pts[(i + 1) % 4]; return m + x * n[1] - n[0] * y; }, 0);
    poly(sg, area < 0 ? pts.reverse() : pts); sg.closePath();
  }
  sg.fill(); c.globalAlpha = .52; c.drawImage(sc, 0, 0, W, H); c.globalAlpha = 1;

  /* People and threads, back to front: threads lie on the floor, so they go under everyone except their own two badges. */
  const string = t => {
    const A = t.pa, B = t.pb, ex = B[0] - A[0], ez = B[2] - A[2], len = hypot(ex, ez) + .001; c.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = i / 40, e = (t.b1 * sin(u * PI) + t.b2 * sin(u * 2 * PI)) * (.18 + .06 * len), k = t.slack, sag = min(.1 + .05 * len, .45 * min(A[1], B[1]) + .1) * 4 * u * (1 - u);
      const hang = .03 + A[1] * exp(-u * len * 5) + B[1] * exp(-(1 - u) * len * 5), y = max(.03, (A[1] + (B[1] - A[1]) * u - sag) * (1 - k) + hang * k);
      const o = at(A[0] + ex * u - ez / len * e * k, y, A[2] + ez * u + ex / len * e * k); i ? c.lineTo(...o) : c.moveTo(...o);
    }
    c.strokeStyle = STICKER; c.globalAlpha = t.alpha; c.lineWidth = max(1, t.wide * 2 * view.unit); c.lineCap = 'round'; c.stroke(); c.globalAlpha = 1;
  };
  const strong = t => t.alpha > .5;
  s.threads.filter(t => !strong(t)).forEach(string);
  for (const a of [...s.people].sort((a, b) => a.z - b.z)) badge(a);
  s.threads.filter(strong).forEach(string);

  function badge(a) {
    const you = a.id === YOU, m = people[a.id], corner = (u, v, z) => { place(a, u, v, z, q); return at(q[0], q[1], q[2]); };
    const u = 100, face = z => { const o = corner(-.5, CH, z), x = corner(.5, CH, z), y = corner(-.5, 0, z), h = CH * u; c.setTransform((x[0] - o[0]) / u * dpr, (x[1] - o[1]) / u * dpr, (y[0] - o[0]) / h * dpr, (y[1] - o[1]) / h * dpr, o[0] * dpr, o[1] * dpr); };
    const card = f => { c.fillStyle = f; c.beginPath(); c.roundRect(0, 0, u, CH * u, CARD.r * u); c.fill(); };
    const lit = max(0, min(1, .72 - a.yaw * .45)) * max(.25, 1.25 - hypot((a.x) / (view.phone ? 6 : 13), a.z / 9)), mix = (a, b) => Math.round(a + (b - a) * min(1, lit));
    face(0); card(you ? '#D9D3BE' : '#93A89D'); face(CARD.t); card(you ? '#fff' : `rgb(${mix(196, 255)},${mix(213, 254)},${mix(204, 248)})`);
    if (you) { c.fillStyle = STICKER; c.beginPath(); c.roundRect(5.5, 5.5, u - 11, CH * u - 11, 5); c.fill(); }
    c.fillStyle = LO; c.beginPath(); c.roundRect(38, 9.5, 24, 4, 2); c.fill();
    c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = INK;
    const name = you ? el.querySelector('.room-name').value.trim() || 'You' : m.name; fit(c, name, you ? 900 : 800, you ? 27 : 23, you ? 80 : 88); c.fillText(name, you ? 10 : 6, 42);
    c.fillStyle = you ? INK : '#4E5B54'; fit(c, m.role, 600, you ? 11 : 12.5, 88, 'Plex'); c.fillText(m.role, you ? 10.5 : 6.5, 57);
    const sx = you ? 29 : 25, sy = (CH - (you ? .34 : .3)) * u, sr = you ? 18 : 16.5; c.fillStyle = you ? INK : STICKER; c.beginPath(); c.arc(sx, sy, sr, 0, 7); c.fill();
    c.strokeStyle = you ? STICKER : INK; c.lineWidth = sr * .155; c.lineCap = 'round';
    for (const [cx, r, h] of [[-10.87, 6, 3.5], [-10, 10, 6], [-9.12, 14, 8.5]]) { const n = Math.atan2(h, sqrt(r * r - h * h)); c.beginPath(); c.arc(sx + cx * sr / 17, sy, r * sr / 17, -n, n); c.stroke(); }
    base();
  }
}
