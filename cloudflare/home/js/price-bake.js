// Draws the little badge people for the price crowd: the picture public/people.webp and its measurements, price-people.js.
// Run by hand, only to change how they look: node home/js/price-bake.js   (needs Playwright, and Python with Pillow). Not part of the page.
// Each person is modelled and lit here (key light from the upper left, soft sky, shadows), so the page only has to paste pictures.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const CW = 140, CH = 228, UNIT = 222, FOOT = 26;            // cell size, px per body height, floor line above the cell's bottom
const SW = 300, SH = 150;                                   // the shadow picture
const YAWS = [-.82, -.42, 0, .42, .82], SS = 3;
const hex = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const INK = '#17241D', FELT = '#0E4630', GREEN = '#1F7A55', SAGE = '#93A599', PALE = '#E6EAE3', DEEP = '#2B3D33';
// jacket, skin, hair colour, hair shape, pose
const PEOPLE = [
  [INK, '#C98F68', '#20160F', 'short', 'plain'], [FELT, '#8A5638', '#15100D', 'bun', 'plain'], [GREEN, '#EBC3A0', '#6B432A', 'bob', 'phone'],
  [SAGE, '#5E3A27', '#14100E', 'short', 'plain'], [INK, '#F0CBAE', '#B98A52', 'long', 'plain'], [PALE, '#A9714B', '#1A1310', 'short', 'phone'],
  [FELT, '#E3B48C', '#A9AFA8', 'short', 'plain'], [DEEP, '#B9825A', '#93A599', 'scarf', 'plain'], [GREEN, '#6E4430', '#120E0C', 'afro', 'plain'], [INK, '#DDA982', '#3A2418', 'bob', 'phone'],
];

const len = Math.hypot, clamp = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t;
const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); };
const norm = v => { const l = len(...v); return v.map(c => c / l); };
function cap(x, y, z, ax, ay, az, bx, by, bz, r1, r2) {      // a tapered limb
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return len(px - dx * h, py - dy * h, pz - dz * h) - mix(r1, r2, h);
}
const ell = (x, y, z, a, b, c) => { const k = len(x / a, y / b, z / c), g = len(x / a / a, y / b / b, z / c / c); return g < 1e-6 ? -Math.min(a, b, c) : k * (k - 1) / g; };

/* Distance to a person, plus which part it is: 0 jacket 1 skin 2 hair 3 badge 4 phone 5 lanyard */
let hitPart = 0;
const BY = .455, TILT = -.34;                               // badge centre height, and its lean: it rests on the belly, facing up at us, so the sticker looks round
function torso(x, y, z) {
  const zz = z / .8;
  let d = cap(x, y, zz, 0, .1, 0, 0, .55, 0, .172, .118) * .82;
  d = smin(d, cap(x, y, zz, -.075, .588, 0, .075, .588, 0, .078, .078) * .82, .06);
  return Math.max(d, -y);
}
function person(x, y, z, p, parts) {
  let d = torso(x, y, z), part = 0;
  const phone = p[4] === 'phone';
  const l = Math.min(cap(x, y, z, -.158, .555, 0, -.196, .4, .012, .05, .043), cap(x, y, z, -.196, .4, .012, -.183, .275, .06, .043, .036));
  const r = phone ? Math.min(cap(x, y, z, .158, .555, 0, .205, .4, .03, .05, .043), cap(x, y, z, .215, .4, .03, .205, .42, .175, .043, .036))
    : Math.min(cap(x, y, z, .158, .555, 0, .196, .4, .012, .05, .043), cap(x, y, z, .196, .4, .012, .183, .275, .06, .043, .036));
  d = smin(d, Math.min(l, r), .018);
  const hands = Math.min(len(x + .182, y - .25, z - .068) - .036, phone ? len(x - .2, y - .43, z - .19) - .036 : len(x - .182, y - .25, z - .068) - .036);
  const skin = Math.min(hands, ell(x, y - .815, z - .008, .108, .128, .113), cap(x, y, z, 0, .62, 0, 0, .74, 0, .05, .05));
  if (skin < d) { d = skin; part = 1; }
  let h = 9;                                                // hair: a shell a little bigger than the head, open at the face
  const face = .62 * (z - .035) - .5 * (y - .845), shell = ell(x, y - .828, z + .008, .122, .132, .126);
  if (p[3] === 'short') h = Math.max(shell, face, .77 - y);
  if (p[3] === 'bun') h = Math.min(Math.max(shell, face, .77 - y), len(x, y - .955, z + .045) - .052);
  if (p[3] === 'bob') h = smin(Math.max(shell, face), Math.max(ell(x, y - .775, z + .035, .134, .125, .11), z - .055, .69 - y), .02);
  if (p[3] === 'long') h = smin(Math.max(shell, face), Math.max(ell(x, y - .715, z + .06, .135, .2, .095), z - .035, .56 - y), .02);
  if (p[3] === 'afro') h = Math.max(ell(x, y - .865, z + .025, .168, .155, .155), face - .015);
  if (p[3] === 'scarf') h = smin(Math.max(ell(x, y - .822, z + .006, .128, .142, .13), -(ell(x, y - .815, z - .12, .078, .1, .09))), cap(x, y, z, 0, .625, .005, 0, .69, 0, .12, .1), .04);
  if (h < d) { d = h; part = 2; }
  const c = Math.cos(TILT), s = Math.sin(TILT), by = y - BY, bz = z - .178, v = by * c + bz * s, w = bz * c - by * s;   // badge
  const q0 = Math.abs(x) - .078, q1 = Math.abs(v) - .106, q2 = Math.abs(w) - .003;
  const badge = len(Math.max(q0, 0), Math.max(q1, 0), Math.max(q2, 0)) + Math.min(Math.max(q0, q1, q2), 0) - .009;
  if (badge < d) { d = badge; part = 3; }
  if (phone) { const a = Math.abs(x - .175) - .024, b = Math.abs((y - .49) * .8 - (z - .215) * .6) - .05, e = Math.abs((y - .49) * .6 + (z - .215) * .8) - .003; const f = len(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0)) - .006; if (f < d) { d = f; part = 4; } }
  if (parts) {
    hitPart = part;
    if (part === 0 && z > 0 && y > BY + .08 && Math.abs(Math.abs(x) - (y - BY - .07) * .52 - .008) < .0125) hitPart = 5;
  }
  return d;
}

const L = norm([-.55, 1, .3]);
/* How much of the key light reaches a point (soft edges), and how open the sky is above it. */
function shade(x, y, z, nx, ny, nz, p, wide) {
  let s = 1;
  for (let t = .02; t < .9;) { const d = Math.min(person(x + L[0] * t, y + L[1] * t, z + L[2] * t, p), 1); s = Math.min(s, .5 + .5 * d / (wide * t)); if (s < 0) { s = 0; break; } t += clamp(d * .7, .012, .07); }
  s = s * s * (3 - 2 * s);
  let o = 0; for (let i = 1; i <= 5; i++) { const h = i * .035; o += Math.max(0, h - Math.min(person(x + nx * h, y + ny * h, z + nz * h, p), y + ny * h)) * .75 ** i; }
  return [s, clamp(1 - o * 5.2, 0, 1)];
}
function paint(part, x, y, p) {
  if (part === 0) return hex(p[0]);
  if (part === 1) return hex(p[1]);
  if (part === 2) return hex(p[2]);
  if (part === 4) return hex('#101613');
  if (part === 5) return hex(p[0] === PALE || p[0] === SAGE ? '#17241D' : '#F2C230');
  const v = (y - BY) / Math.cos(TILT);                      // the badge: a name, and the sticker
  const dot = len(x, v + .03) - .062;
  if (dot < 0) {
    const a = x + .024, b = v + .03;                        // three little arcs
    for (const r of [.015, .032, .048]) if (Math.abs(len(a, b) - r) < .0036 && a > Math.abs(b) * .75) return hex('#14201A');
    return hex('#FFC61C');
  }
  if (Math.abs(v - .069) < .012 && Math.abs(x) < .05) return hex('#14201A');
  return hex('#FFFFFF');
}

function drawPerson(p, yaw) {
  const out = new Uint8ClampedArray(CW * CH * 4), cy = Math.cos(yaw), sy = Math.sin(yaw), map = (x, y, z, f) => f(x * cy - z * sy, y, x * sy + z * cy);
  const Lb = [L[0] * cy - L[2] * sy, L[1], L[0] * sy + L[2] * cy], saved = [...L]; L[0] = Lb[0]; L[1] = Lb[1]; L[2] = Lb[2];   // light in the person's own space
  const D = [-(-.8) * sy, -.6, -.8 * cy];                   // looking down at about 37 degrees
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    let R = 0, G = 0, B = 0, A = 0;
    for (let k = 0; k < SS * SS; k++) {
      const u = (i + (k % SS + .5) / SS - CW / 2) / UNIT, v = (CH - FOOT - j - ((k / SS | 0) + .5) / SS) / UNIT;
      const wy = v * .8 + 1.5 * .6, wz = -v * .6 + 1.5 * .8;
      let [x, y, z] = map(u, wy, wz, (a, b, c) => [a, b, c]), t = 0, hit = false;
      for (let n = 0; n < 70 && t < 2.6; n++) { const d = person(x + D[0] * t, y + D[1] * t, z + D[2] * t, p); if (d < .0012) { hit = true; break; } t += d * .85; }
      if (!hit) continue;
      x += D[0] * t; y += D[1] * t; z += D[2] * t;
      person(x, y, z, p, true); const part = hitPart, e = .0025;
      const n = norm([person(x + e, y, z, p) - person(x - e, y, z, p), person(x, y + e, z, p) - person(x, y - e, z, p), person(x, y, z + e, p) - person(x, y, z - e, p)]);
      const [s, ao] = shade(x + n[0] * .008, y + n[1] * .008, z + n[2] * .008, ...n, p, .16);
      const nl = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]), sky = .5 + .5 * n[1], c = paint(part, x, y, p);
      const hv = norm([L[0] - D[0], L[1] - D[1], L[2] - D[2]]), nh = Math.max(0, n[0] * hv[0] + n[1] * hv[1] + n[2] * hv[2]);
      const rim = (1 - Math.max(0, -(n[0] * D[0] + n[1] * D[1] + n[2] * D[2]))) ** 3;
      const spec = part === 3 ? 0 : nh ** 28 * .1 * s + rim * .07 * ao, low = mix(.72, 1, clamp(y / .35, 0, 1));
      const lit = part === 3 ? .5 + .52 * nl * s : 1.02 * nl * s, amb = (part === 3 ? .34 : .5 * sky + .16) * ao * low;
      R += c[0] * (lit * 1.02 + amb) + spec; G += c[1] * (lit + amb * 1.03) + spec; B += c[2] * (lit * .95 + amb) + spec; A++;
    }
    const o = (j * CW + i) * 4; if (!A) continue;
    out[o] = 255 * Math.min(1, R / A) ** (1 / 2.2); out[o + 1] = 255 * Math.min(1, G / A) ** (1 / 2.2); out[o + 2] = 255 * Math.min(1, B / A) ** (1 / 2.2); out[o + 3] = 255 * A / (SS * SS);
  }
  L.splice(0, 3, ...saved);
  return out;
}
/* The shadow one person leaves on the floor, foot point at (90, 95). */
function drawShadow() {
  const out = new Uint8ClampedArray(SW * SH * 4), p = PEOPLE[2];
  for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
    const x = (i + .5 - 90) / UNIT, z = (j + .5 - 95) / .6 / UNIT;
    const [s, ao] = shade(x, .001, z, 0, 1, 0, p, .3);
    const edge = Math.min(1, i / 14, j / 14, (SW - i) / 14, (SH - j) / 14);
    const a = (1 - (1 - (1 - s) * .34) * (1 - (1 - ao) * .5)) * edge, o = (j * SW + i) * 4;
    out[o] = 16; out[o + 1] = 38; out[o + 2] = 28; out[o + 3] = 255 * a;
  }
  return out;
}

if (!isMainThread) {
  parentPort.on('message', ([i, y]) => parentPort.postMessage([i, y, i < 0 ? drawShadow() : drawPerson(PEOPLE[i], YAWS[y])]));
} else {
  const jobs = [[-1, 0]]; PEOPLE.forEach((_, i) => YAWS.forEach((_, y) => jobs.push([i, y])));
  const done = [], self = fileURLToPath(import.meta.url);
  await Promise.all([0, 1, 2, 3].map(() => new Promise((ok, bad) => {
    const w = new Worker(self), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); ok(); } };
    w.on('message', m => { done.push(m); next(); }); w.on('error', bad); next();
  })));
  const W = CW * PEOPLE.length, H = CH * YAWS.length + SH;   // a row per direction, a column per person, the shadow underneath
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
  const b = await chromium.launch(), pg = await b.newPage();
  const url = await pg.evaluate(async ({ W, H, cells }) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    for (const [x, y, w, h, b64] of cells) g.putImageData(new ImageData(Uint8ClampedArray.from(atob(b64), s => s.charCodeAt(0)), w, h), x, y);
    return c.toDataURL();
  }, { W, H, cells: done.map(([i, y, px]) => i < 0 ? [0, CH * YAWS.length, SW, SH, Buffer.from(px).toString('base64')] : [i * CW, y * CH, CW, CH, Buffer.from(px).toString('base64')]) });
  await b.close();
  // Pillow packs WebP a fifth smaller than the browser does.
  const png = Buffer.from(url.split(',')[1], 'base64'), out = join(dirname(self), '../../public/people.webp');
  if (process.env.PREVIEW) writeFileSync(process.env.PREVIEW, png);
  execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.stdin.buffer).save(sys.argv[1], quality=55, method=6)', out], { input: png });
  writeFileSync(join(dirname(self), 'price-people.js'), `// Made by price-bake.js: how /people.webp is laid out. ${PEOPLE.length} people, each turned ${YAWS.length} ways, and their shadow.\nexport const KINDS = ${PEOPLE.length}, TURNS = ${YAWS.length}, YAWS = [${YAWS}], CW = ${CW}, CH = ${CH}, UNIT = ${UNIT}, FOOT = ${FOOT}, SW = ${SW}, SH = ${SH};\n`);
  console.log('people.webp', Math.round(statSync(out).size / 1024) + 'KB');
}
