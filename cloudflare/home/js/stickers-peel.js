// Draws one round sticker, flat or bent, on a 2D canvas.
// Bending works like real paper. Take a line across the sticker: everything past it (arc length `a`) has let go,
// wraps half way round a cylinder of radius r, then lies flat again upside down. Seen from above, a point that is
// s past the line sits at r*sin(s/r) behind it while it's on the cylinder, and comes forward again after that.
const { sin, cos, PI, sqrt, max, min, abs, hypot } = Math;
export const CURL = .24;                       // cylinder radius, as a share of the sticker's radius (.12 of its width)
const L = norm(-.44, -.6, .7), H = norm(L[0], L[1], L[2] + 1);          // light from the top left, and half way to the eye
function norm(x, y, z) { const n = hypot(x, y, z); return [x / n, y / n, z / n]; }

/** How far the free edge has moved when an arc `a` has let go. */
export const travel = (a, r) => a < PI * r ? a - r * sin(a / r) : 2 * a - PI * r;
/** The other way round: how much has let go once the edge has moved `d`. */
export function lifted(d, r) {
  if (d <= 0) return 0; if (d >= PI * r) return (d + PI * r) / 2;
  let lo = 0, hi = PI * r; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; travel(m, r) < d ? lo = m : hi = m; }
  return lo;
}

function sheet(px) { const c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.scale(px / 100, px / 100); return [c, g]; }
/** The two sides, painted once per size. */
export function sides(R, dpr) {
  const px = Math.ceil(R * 2 * dpr);
  const [face, f] = sheet(px), [back, b] = sheet(px), disc = (g, r) => { g.beginPath(); g.arc(50, 50, r, 0, 7); };
  // Front: yellow vinyl, printed wave.
  f.fillStyle = '#F2C230'; disc(f, 50); f.fill();
  let gr = f.createLinearGradient(16, 6, 80, 96); gr.addColorStop(0, 'rgba(255,240,170,.3)'); gr.addColorStop(.45, 'rgba(255,236,160,0)'); gr.addColorStop(1, 'rgba(150,96,0,.13)');
  f.fillStyle = gr; disc(f, 50); f.fill();
  f.lineWidth = 1.1; gr = f.createLinearGradient(20, 10, 80, 90); gr.addColorStop(0, 'rgba(255,248,214,.95)'); gr.addColorStop(.5, 'rgba(160,110,0,.25)'); gr.addColorStop(1, 'rgba(110,70,0,.55)');
  f.strokeStyle = gr; disc(f, 49.3); f.stroke();
  f.strokeStyle = '#14201A'; f.lineWidth = 2.5; f.lineCap = 'round'; f.translate(23.5, 23); f.scale(2.25, 2.25);
  for (const p of ['M6 8.5a6 6 0 0 1 0 7', 'M10 6a10 10 0 0 1 0 12', 'M14 3.5a14 14 0 0 1 0 17']) f.stroke(new Path2D(p));
  // Back: pale glue side. The antenna and its chip show through, as they do on the real thing.
  b.fillStyle = '#F1E7C6'; disc(b, 50); b.fill();
  b.strokeStyle = '#B9A878'; b.lineWidth = 1.15; b.beginPath();
  for (let t = 0, r; (r = 42 - t * 2.35 / (2 * PI)) > 26; t += .12) b[t ? 'lineTo' : 'moveTo'](50 + r * cos(t), 50 + r * sin(t));
  b.stroke(); b.beginPath(); b.moveTo(92, 50); b.lineTo(70, 47); b.moveTo(76, 50.5); b.lineTo(66, 50.5); b.lineWidth = 1.6; b.stroke();
  b.fillStyle = '#5B5540'; b.fillRect(65, 45.5, 6.5, 6.5);
  b.strokeStyle = 'rgba(120,96,30,.35)'; b.lineWidth = 1; disc(b, 49.4); b.stroke();
  return { face, back, R };
}

/** Brightness of a surface facing n, next to one lying flat: below 0 is darker, above is lighter. */
function shade(nx, ny, nz, lx, ly, hx, hy, gloss) {
  const d = max(0, nx * lx + ny * ly + nz * L[2]) / L[2], s = max(0, nx * hx + ny * hy + nz * H[2]);
  return min(.75, (d - 1) * .62 + gloss * (s ** 24 - H[2] ** 24));
}
const tone = v => v < 0 ? `rgba(38,26,2,${min(.72, -v).toFixed(3)})` : `rgba(255,253,240,${min(.85, v).toFixed(3)})`;

const pts = [];                                // outline scratch, so nothing is allocated while drawing
/** Outline of the part between t0 and t1 (distance along the pull), placed by map. */
function strip(g, R, t0, t1, map) {
  const N = 14; pts.length = 0;
  const u0 = Math.acos(max(-1, min(1, t0 / R))), u1 = Math.acos(max(-1, min(1, t1 / R)));
  g.beginPath();
  for (let i = 0; i <= N; i++) { const q = u0 + (u1 - u0) * i / N, x = map(R * cos(q)), y = R * sin(q); pts.push(x, y); g[i ? 'lineTo' : 'moveTo'](x, y); }
  for (let i = N; i >= 0; i--) g.lineTo(pts[i * 2], -pts[i * 2 + 1]);
  g.closePath();
}

/**
 * o: x,y centre; rot turn of the print; ang direction of the pull; a arc let go; z height 0..1 (shadow only);
 * scale squash; slide where the reflection sits, 0..1; dpr
 */
export function drawSticker(g, s, o) {
  const { face, back, R } = s, r = CURL * R, z = o.z || 0, dpr = o.dpr, a = max(0, min(o.a, 1.96 * R)), size = o.scale || 1;
  const bent = a > .012 * R, f = bent ? a - R : -R, ca = cos(o.ang), sa = sin(o.ang), turn = o.rot - o.ang;
  const lx = L[0] * ca + L[1] * sa, ly = -L[0] * sa + L[1] * ca, hx = H[0] * ca + H[1] * sa, hy = -H[0] * sa + H[1] * ca;
  const front = q => f - r * sin(min(PI, (f - q) / r)), over = q => { const w = f - q; return w < PI * r ? f - r * sin(w / r) : f + w - PI * r; };
  const side = max(-R, f - PI / 2 * r), flapped = a > PI / 2 * r, FAR = 20000;
  g.save(); g.translate(o.x, o.y); g.rotate(o.ang); g.scale(size, size);

  /* Shadow. Drawn far off the page and thrown back, which works in every browser (canvas filters don't). */
  const cast = (dx, dy, blur, alpha) => { g.save(); g.shadowColor = `rgba(20,32,26,${alpha})`; g.shadowBlur = blur * dpr; g.shadowOffsetX = (dx + FAR) * dpr; g.shadowOffsetY = dy * dpr; g.fillStyle = '#000'; g.translate(-FAR * ca / size, FAR * sa / size); };
  const flatPath = () => { g.beginPath(); if (bent) { const q = Math.acos(max(-1, min(1, f / R))); g.arc(0, 0, R, -q, q); } else g.arc(0, 0, R, 0, 7); g.closePath(); };
  const whole = () => { flatPath(); g.fill(); if (bent) { strip(g, R, side, f, front); g.fill(); } if (flapped) { strip(g, R, -R, f - PI / 2 * r, over); g.fill(); } };
  if (z > .01) {
    cast(z * R * .3, z * R * .52, z * R * .46 + 2, .3 - z * .08); whole(); g.restore();
    cast(z * R * .1, z * R * .17, z * R * .16 + 1, .22); whole(); g.restore();
  } else {
    cast(.4, 1, 2, .4); flatPath(); g.fill(); g.restore();
    if (bent) { const up = min(1, a / (PI * r)) * r * 2; cast(up * .42, up * .62, up * .55 + 1, .34); strip(g, R, side, f, front); g.fill(); if (flapped) { strip(g, R, -R, f - PI / 2 * r, over); g.fill(); } g.restore(); }
  }

  /* The part that still lies flat. */
  const paint = (img) => { g.rotate(turn); g.drawImage(img, -R, -R, R * 2, R * 2); };
  g.save(); if (bent) { flatPath(); g.clip(); }
  g.save(); paint(face); g.restore();
  // A soft window reflection that stays put while the sticker moves under it.
  const at = ((o.slide || 0) % 1 + 1) % 1 * 5 * R - 2.5 * R, gx = cos(-.95 - o.ang), gy = sin(-.95 - o.ang);
  let gr = g.createLinearGradient(gx * (at - .62 * R), gy * (at - .62 * R), gx * (at + .62 * R), gy * (at + .62 * R));
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(.2, 'rgba(255,255,255,.2)'); gr.addColorStop(.62, 'rgba(255,255,255,.26)'); gr.addColorStop(.7, 'rgba(255,255,255,0)'); gr.addColorStop(.78, 'rgba(255,255,255,.13)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.globalAlpha = max(0, 1 - a / (.7 * R)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * .985, 0, 7); g.fill();
  g.restore();
  if (!bent) { g.restore(); return; }

  /** Paints an image bent over the cylinder, a sliver at a time. */
  const wrap = (img, t0, t1, map, n) => {
    for (let i = 0; i < n; i++) {
      const p = t0 + (t1 - t0) * i / n, q = t0 + (t1 - t0) * (i + 1) / n, x0 = map(p), x1 = map(q), k = (x1 - x0) / (q - p); if (abs(x1 - x0) < .02) continue;
      g.save(); g.beginPath(); g.rect(min(x0, x1) - .35, -R, abs(x1 - x0) + .7, R * 2); g.clip(); g.translate(x0 - p * k, 0); g.scale(k, 1); paint(img); g.restore();
    }
  };
  /** Light on the cylinder between angles w0 and w1; dir -1 is the yellow side, 1 the glue side. */
  const light = (x0, x1, w0, w1, under, gloss) => {
    if (abs(x1 - x0) < .05) return tone(0);
    const gr = g.createLinearGradient(x0, 0, x1, 0), n = 9;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (x1 - x0) * i / n, w = under ? PI - Math.asin(max(-1, min(1, (f - x) / r))) : Math.asin(max(-1, min(1, (f - x) / r))), c = cos(w), m = -sin(w);
      gr.addColorStop(i / n, tone(under ? shade(m, 0, -c, lx, ly, hx, hy, gloss) - .05 : shade(m, 0, c, lx, ly, hx, hy, gloss)));
    }
    return gr;
  };

  /* Yellow side, going up over the curl. */
  g.save(); strip(g, R, side, f, front); g.clip(); wrap(face, side, f, front, 7);
  g.fillStyle = light(front(side), f, 0, 0, false, 1); g.fillRect(front(side) - 1, -R, f - front(side) + 2, R * 2); g.restore();

  // The crease: deepest where the sticker leaves the surface, more so when the curl stands between it and the light.
  gr = g.createLinearGradient(f - r * .8, 0, f + r * 1.7, 0); const deep = min(1, a / r) * (.07 + .3 * max(0, -lx));
  gr.addColorStop(0, 'rgba(60,38,0,0)'); gr.addColorStop(.36, `rgba(60,38,0,${deep.toFixed(3)})`); gr.addColorStop(1, 'rgba(60,38,0,0)');
  const under = () => { g.beginPath(); const q = Math.acos(max(-1, min(1, (f - r) / R))); g.arc(0, 0, R, -q, q); g.closePath(); };
  g.save(); under(); g.clip(); g.fillStyle = gr; g.fillRect(f - r, -R, r * 2.8, R * 2);
  if (flapped) { const t = min(1, (a / r - PI / 2) / 1.5); cast(r * .42 * t, r * .8 * t, r * (.5 + .6 * t), .4 * t); strip(g, R, -R, f - PI / 2 * r, over); g.fill(); g.restore(); }
  g.restore();

  /* Glue side, coming over the top and lying back. */
  if (flapped) {
    const t1 = f - PI / 2 * r, tm = max(-R, f - PI * r), edge = over(-R), x0 = f - r;
    g.save(); strip(g, R, -R, t1, over); g.clip(); wrap(back, tm, t1, over, 7);
    if (tm > -R) { g.save(); g.beginPath(); g.rect(f - .4, -R, edge - f + 2, R * 2); g.clip(); g.translate(2 * f - PI * r, 0); g.scale(-1, 1); paint(back); g.restore(); }
    const xm = min(f, edge); g.fillStyle = light(x0, xm, 0, 0, true, .55); g.fillRect(x0 - 1, -R, xm - x0 + 1, R * 2);
    if (edge > f) {   // springs up a little toward the free edge
      const gr = g.createLinearGradient(f, 0, edge, 0), v = shade(0, 0, 1, lx, ly, hx, hy, .55) - .05, e = shade(sin(.32), 0, cos(.32), lx, ly, hx, hy, .4) - .02;
      gr.addColorStop(0, tone(v)); gr.addColorStop(1, tone(e)); g.fillStyle = gr; g.fillRect(f, -R, edge - f + 1, R * 2);
    }
    g.restore();
    g.lineWidth = max(.7, R * .014); g.strokeStyle = 'rgba(255,252,235,.9)'; strip(g, R, -R, t1, over); g.save(); g.clip(); g.stroke(); g.restore();
    g.lineWidth = .6; g.strokeStyle = 'rgba(70,48,0,.3)'; strip(g, R, -R, t1, over); g.stroke();
  } else { g.lineWidth = max(.7, R * .014); g.strokeStyle = 'rgba(255,250,220,.75)'; g.beginPath(); for (let i = -8; i <= 8; i++) { const q = PI + i / 8 * .9, t = R * cos(q); if (t < f) g.lineTo(front(t), R * sin(q)); } g.stroke(); }
  g.restore();
}
