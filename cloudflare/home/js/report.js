// The report: every connection in the room is one dot, and the dots arrange themselves into three ways of reading the event.
// Words are real text in the page. The dots are one canvas on top, measured from empty boxes in that text (.plot, .lane, .block).
import { edges, people, YOU, COMPANIES, companyTotals, onEdge, roomSize } from './data.js';

const TAU = Math.PI * 2, STEP = 1 / 120, HOLD = 4000, TILT = -1.7;
const WAVE = new Path2D('M6 8.5a6 6 0 0 1 0 7M10 6a10 10 0 0 1 0 12M14 3.5a14 14 0 0 1 0 17');   // the NetWorker mark, on dots big enough to carry it
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const met = n => plural(n, 'connection', 'connections'), crowdOf = n => plural(n, 'person', 'people');
const firmsOf = e => [...new Set([people[e.a].company, people[e.b].company])].filter(c => c >= 0);
const PARTS = 10, partOf = e => Math.min(PARTS - 1, Math.floor(e.t * PARTS));      // which tenth of the event a connection falls in

/** The event in four numbers, for the given connections. */
function figures(list) {
  const each = new Map();                               // person -> how many people they met
  for (const e of list) for (const p of [e.a, e.b]) each.set(p, (each.get(p) || 0) + 1);
  const crowd = roomSize + (each.has(YOU) ? 1 : 0);     // everyone the room draws wears a badge; the visitor counts once they've met someone
  const three = [...each.values()].filter(n => n >= 3).length;
  return {
    made: list.length, people: crowd,
    per: (list.length * 2 / crowd).toFixed(1),          // a connection belongs to both people in it
    three: Math.round(three / crowd * 100) + '%',       // share of everyone with a badge
  };
}
/** What you'd tell a sponsor, in the three lines it is set in. */
function sentence(i) {
  const c = companyTotals()[i];
  return [c.name + (c.name.endsWith('s') ? '’' : '’s'), `${crowdOf(c.people)} made`, `${met(c.connections)}.`];
}
/** Biggest square cells that fit n dots in w by h. */
function pack(n, w, h, cap = 1e9) {
  let best = { cell: 0, rows: 1 };
  for (let rows = 1; rows <= 40; rows++) { const cell = Math.min(w / Math.ceil(n / rows), h / rows, cap); if (cell > best.cell + .01) best = { cell, rows }; }
  return best;
}
const make = (tag, text) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; return n; };

export function mount(el, ctx) {
  if (el.classList.contains('set')) return;              // already running
  const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
  const sheet = $('.sheet'), canvas = $('canvas'), g = canvas.getContext('2d');
  const tabs = $$('[role=tab]'), views = $$('.view'), mark = $('.mark');
  const plot = $('.plot'), yours = $('.yours'), key = $('.key'), block = $('.block'), line = $('.line'), select = $('select'), copy = $('.tools .btn');
  const figs = Object.fromEntries($$('[data-fig]').map(d => [d.dataset.fig, d]));
  const still = () => ctx.reduce || ctx.paused;          // paused: nothing here moves unless the visitor moves it
  let view = 0, sponsor = COMPANIES.findIndex(c => c.sponsor), hot = -1;
  let dots = [], begun = false, seen = false, region = null, tall = false;

  /* ---- Words ---- */
  COMPANIES.forEach((c, i) => c.sponsor && select.add(new Option(c.name, i)));
  const parts = Array.from({ length: PARTS }, (_, i) => { const b = make('button'); b.type = 'button'; b.tabIndex = i ? -1 : 0; b.append(make('span')); $('.parts').append(b); return b; });
  const cells = parts.map((_, i) => { const r = $('.whole tbody').insertRow(), h = make('th', 'Part ' + (i + 1)); h.scope = 'row'; r.append(h); return r.insertCell(); });
  const rows = Array.from({ length: COMPANIES.length + 1 }, () => { const li = make('li'), words = make('div'), lane = make('div'); lane.className = 'lane'; li.append(words, lane); $('.firms ul').append(li); return { words, lane }; });
  let order = [];                                       // companies, most connections first; fixed while you look at them
  const rank = () => { const t = companyTotals(); order = t.map((_, i) => i).sort((a, b) => t[b].connections - t[a].connections || a - b); };

  function words() {
    // The numbers count what has landed: 0 until the entrance, and never ahead of the dots.
    const f = figures(dots.filter(d => !d.twin && d.landed).map(d => d.e));
    for (const k in f) if (figs[k].textContent !== String(f[k])) figs[k].textContent = f[k];
    const t = companyTotals();
    order.forEach((c, i) => {
      const w = rows[i].words, sum = `${crowdOf(t[c].people)}, ${met(t[c].connections)}`;
      if (w.dataset.is === c + sum) return;
      w.dataset.is = c + sum; const top = make('div'); top.append(make('b', t[c].name));
      if (t[c].sponsor) top.append(' ', make('em', 'Sponsor'));
      w.replaceChildren(top, make('p', sum));
    });
    rows.at(-1).words.replaceChildren(make('p', `and ${edges.filter(e => !firmsOf(e).length).length} more from everyone else`));
    const s = sentence(sponsor); if (line.textContent !== s.join(' ')) line.replaceChildren(...s.flatMap((t, i) => i ? [' ', make('span', t)] : [make('span', t)]));
    const mine = edges.filter(e => e.mine).length;
    key.hidden = !mine; key.style.visibility = view ? 'visible' : 'hidden'; key.lastElementChild.textContent = 'Yours';
  }

  /* ---- Where every dot belongs, in sheet pixels ---- */
  let boxes = {};
  /** An element's box inside some parent, ignoring the sheet's tilt. */
  const box = (n, root = sheet) => { let x = 0, y = 0; for (let p = n; p && p !== root; p = p.offsetParent) { x += p.offsetLeft; y += p.offsetTop; } return { x, y, w: n.offsetWidth, h: n.offsetHeight }; };
  function measure() {
    boxes = { plot: box(plot), lanes: rows.map(r => box(r.lane)), block: box(block) };
    mark.style.setProperty('--y', tabs[view].offsetTop + 'px'); mark.style.setProperty('--x', tabs[view].offsetLeft + 'px'); mark.style.setProperty('--w', tabs[view].offsetWidth + 'px');
  }
  const LABELS = 60;                                    // room above the tallest stack for its number and yours
  const arrange = () => [whole, firms, one][view]();

  function whole() {
    const { x, y, w, h } = boxes.plot, bw = w / PARTS, count = Array(PARTS).fill(0);
    edges.forEach(e => count[partOf(e)]++);
    // k dots side by side in each stack: the tallest stacks whose dots are still close to the biggest that would fit.
    const max = Math.max(1, ...count), fits = [1, 2, 3, 4, 5, 6, 7, 8].map(n => Math.min(bw * .86 / n, (h - LABELS) / Math.ceil(max / n)));
    const k = fits.findIndex(c => c >= Math.max(...fits) * .76) + 1, cell = fits[k - 1];
    const at = Array(PARTS).fill(0), spot = new Map();
    [...edges.filter(e => !e.mine), ...edges.filter(e => e.mine)].forEach(e => {      // the visitor's own on top, where they can be found
      const b = partOf(e), n = at[b]++;
      spot.set(e, { x: x + bw * (b + .5) + ((n % k) - (k - 1) / 2) * cell, y: y + h - 1 - (Math.floor(n / k) + .5) * cell });
    });
    dots.forEach(d => { d.to = spot.get(d.e); d.tr = cell * .455; d.ta = hot < 0 || partOf(d.e) === hot ? 1 : .28; });
    label(count, count.map(n => Math.ceil(n / k) * cell), bw, h, y, spot);
  }
  function firms() {
    const lanes = rows.map(() => []);
    dots.forEach(d => { const c = firmsOf(d.e)[d.twin ? 1 : 0]; lanes[c === undefined ? 6 : order.indexOf(c)].push(d); });
    const L = boxes.lanes, lane = Math.min(...L.map(l => l.h)), six = pack(Math.max(1, ...lanes.slice(0, 6).map(l => l.length)), L[0].w, lane);
    const rest = pack(Math.max(1, lanes[6].length), L[0].w, lane, six.cell * .55);  // everyone else: a quiet line of small dots, not a seventh bar
    lanes.forEach((l, i) => l.forEach((d, j) => {                                 // filled column by column, so length can be compared between rows
      const { cell, rows: n } = i === 6 ? rest : six;
      d.to = { x: L[i].x + (Math.floor(j / n) + .5) * cell, y: L[i].y + L[i].h / 2 + (j % n - (n - 1) / 2) * cell };
      d.tr = cell * .455; d.ta = i === 6 ? .55 : 1;
    }));
  }
  function one() {
    const b = boxes.block, spot = new Map(), theirs = edges.filter(e => firmsOf(e).includes(sponsor));
    const { cell, rows: n } = pack(Math.max(1, theirs.length), b.w, b.h, 90), across = Math.ceil(theirs.length / n);
    theirs.forEach((e, j) => spot.set(e, { x: b.x + (j % across + .5) * cell, y: b.y + (Math.floor(j / across) + .5) * cell }));
    dots.forEach(d => {
      const to = spot.get(d.e);
      if (to) Object.assign(d, { to, tr: cell * .455, ta: 1 });
      else Object.assign(d, { to: { x: d.x, y: d.y + 26 }, tr: 1, ta: 0 });        // the others drop away
    });
  }
  /** Numbers on the stacks: the busiest one always, the rest when pointed at, and which dots are the visitor's. */
  function label(count, top, bw, h, y0, spot) {
    const max = Math.max(...count), peak = count.indexOf(max);
    parts.forEach((b, i) => {
      const n = count[i]; b.classList.toggle('peak', i === peak && max > 0); b.style.setProperty('--h', top[i] + 'px');
      b.firstChild.textContent = i === peak ? 'Busiest, ' + n : n; b.setAttribute('aria-label', `Part ${i + 1} of ${PARTS}: ${met(n)}`); cells[i].textContent = n;
    });
    const mine = edges.filter(e => e.mine); yours.hidden = !mine.length; if (!mine.length) return;
    yours.firstChild.textContent = 'Your ' + mine.length;
    // Points at the top one of theirs, in whichever column and from whichever side needs the shortest stem and stays clear of "Busiest".
    const W = boxes.plot.w, w = yours.offsetWidth, tops = new Map(), over = x => Math.max(0, ...top.filter((_, i) => (i + 1) * bw > x && i * bw < x + w));
    mine.forEach(e => { const p = spot.get(e), b = partOf(e); if (!tops.has(b) || p.y < tops.get(b).y) tops.set(b, p); });
    const at = [...tops].flatMap(([b, p]) => { const px = p.x - boxes.plot.x, base = h - (p.y - y0); return [px - w + 8, px - w / 2, px - 8].map(x => {
      x = Math.max(0, Math.min(W - w, x)); let y = over(x) + 8;
      const near = Math.abs(x + w / 2 - (peak + .5) * bw) < w / 2 + 50 && Math.abs(y - top[peak]) < 30; if (near) y = top[peak] + 30;
      return { x, y, px, drop: near && b === peak ? 0 : y - base - 6, cost: y - base + (near ? 60 : 0) };
    }); }).reduce((a, b) => b.cost < a.cost ? b : a);
    yours.style.transform = `translate(${at.x}px,${-at.y}px)`;
    yours.style.setProperty('--stem', at.px - at.x - 1 + 'px'); yours.style.setProperty('--drop', Math.max(0, at.drop) + 'px');
    // Pointing at a column shows its number; if that lands on this label, the label steps aside.
    yours.classList.toggle('aside', hot >= 0 && Math.abs((hot + .5) * bw - at.x - w / 2) < w / 2 + (hot === peak ? 50 : 18) && Math.abs(top[hot] - at.y) < 28);
  }

  /* ---- Motion ---- */
  /** A connection between two companies belongs to both: its twin sits exactly behind it until the views pull them apart. */
  function add(e) {
    const pair = (firmsOf(e).length === 2 ? [0, 1] : [0]).map(i => ({ e, twin: i === 1, x: 0, y: 0, vx: 0, vy: 0, r: 0, a: 1, mode: 'rest', wait: 0, squash: 0, landed: false, stiff: 165 + 6 * ((e.a * 7 + e.b * 3) % 10) }));
    dots.push(...pair); return pair;
  }
  const settle = d => Object.assign(d, { x: d.to.x, y: d.to.y, vx: 0, vy: 0, squash: 0, r: d.tr, a: d.ta, mode: 'rest', wait: 0, go: null, landed: true });
  const paper = { rot: TILT, v: 0, y: 0, vy: 0, flat: false };
  function snap() {
    arrange(); dots.forEach(settle); Object.assign(paper, { rot: 0, v: 0, y: 0, vy: 0, flat: true });
    stop(); if (tall) dry(); words(); draw();
  }

  /** Sends every dot to its place in the current view. Dots already moving keep their speed and bend toward the new place. */
  function fly(spread = .3) {
    arrange();
    const w = sheet.offsetWidth;
    for (const d of dots) {
      if (d.mode === 'fall') { if (d.wait > 0) continue; d.vx = d.fx || 0; d.landed = true; }
      const dx = d.to.x - d.x, dy = d.to.y - d.y, far = Math.hypot(dx, dy);
      d.mode = 'spring'; d.wait = 0; d.go = null;
      if (far < .5 || !spread) continue;
      const side = (d.twin ? -1 : 1) * (dx < 0 ? -1 : 1) * 3.4;                    // twins bow opposite ways, so one dot is seen to split
      d.wait = spread * (.75 * d.to.x / w + .25 * ((d.e.a * 13 + d.e.b) % 17) / 17) + (d.twin ? .03 : 0);
      d.go = { x: dy * side, y: -dx * side };
    }
    wake();
  }
  /** Drops dots in from above: from the top edge of the section on the first run, from the top of the sheet later. */
  function drop(list, first) {
    const latest = Math.max(.01, ...edges.map(e => e.t));
    list.forEach(d => {
      const n = ((d.e.a * 73 + d.e.b * 151) % 997) / 997;
      Object.assign(d, { mode: 'fall', vx: 0, vy: 0, landed: false, a: 1, r: d.tr, y: region.y - 24, top: region.y - 24, from: first ? region.x + region.w * n : d.to.x + (n - .5) * 90, time: first ? .6 : .5, wait: first ? .74 * d.e.t / latest + n * .07 : 0 });
      d.x = d.from;
    });
    wake();
  }
  function glide(d, to, dt) {
    const c = 1.56 * Math.sqrt(d.stiff);
    d.vx += ((to.x - d.x) * d.stiff - d.vx * c) * dt; d.vy += ((to.y - d.y) * d.stiff - d.vy * c) * dt;
    d.x += d.vx * dt; d.y += d.vy * dt;
  }
  function step(dt) {
    let busy = false, landed = 0;
    for (const d of dots) {
      if (d.wait > 0) { d.wait -= dt; busy = true; if (d.mode === 'spring' && d.last) glide(d, d.last, dt); continue; }   // still on its way to the old place
      if (d.mode === 'rest') continue;
      const q = 1 - Math.exp(-dt * 11); d.r += (d.tr - d.r) * q; d.a += (d.ta - d.a) * q;
      if (d.mode === 'fall') {
        const D = d.to.y - d.top; d.vy += 2 * D / (d.time * d.time) * dt; d.y += d.vy * dt;
        const p = d.landed ? 1 : Math.max(0, Math.min(1, (d.y - d.top) / D)), x = d.to.x + (d.from - d.to.x) * (1 - p) ** 2;   // the rain narrows onto its stack
        d.fx = (x - d.x) / dt; d.x = x; busy = true;
        if (d.y >= d.to.y && d.vy > 0) {
          d.y = d.to.y; d.squash = Math.min(.42, d.vy / 5200);
          if (!d.landed) { d.landed = true; if (!d.twin) { landed++; knock(d); } }
          if (d.vy > 260) d.vy *= -.2; else { d.vy = 0; d.mode = 'spring'; }
        }
      } else {
        if (d.go) { d.vx += d.go.x; d.vy += d.go.y; d.go = null; }
        glide(d, d.to, dt);
        if (Math.abs(d.vx) + Math.abs(d.vy) < 5 && Math.abs(d.x - d.to.x) + Math.abs(d.y - d.to.y) < .15 && Math.abs(d.r - d.tr) < .05 && Math.abs(d.a - d.ta) < .01 && !d.squash) settle(d); else busy = true;
      }
      if (d.squash) { d.squash *= Math.exp(-dt * 14); if (d.squash < .01) d.squash = 0; }
    }
    // The sheet lies a little crooked, gives under each landing dot, then squares up.
    const goal = paper.flat ? 0 : TILT;
    paper.v += ((goal - paper.rot) * 120 - paper.v * 15) * dt; paper.rot += paper.v * dt;
    paper.vy += (-paper.y * 260 - paper.vy * 20) * dt; paper.y += paper.vy * dt;
    if (Math.abs(paper.rot - goal) < .004 && Math.abs(paper.v) < .02 && Math.abs(paper.y) < .05 && Math.abs(paper.vy) < 1) Object.assign(paper, { rot: goal, v: 0, y: 0, vy: 0 }); else busy = true;
    return { busy, landed };
  }
  let ticked = 0;
  function knock(d) {
    paper.vy += tall ? 5 : 16; paper.v += (d.x / sheet.offsetWidth - .5) * (tall ? .5 : 2);
    const t = performance.now(); if (t - ticked < 34) return;
    ticked = t; ctx.sound.play('tick', { pitch: dots.filter(o => o.landed).length / dots.length });
  }

  /* ---- Drawing ---- */
  let dpr = 1, most = Math.min(devicePixelRatio || 1, 2);
  /** The canvas covers the whole section for the entrance, then only the sheet. */
  function fit() {
    const m = 28, s = box(sheet, el);
    dpr = tall && el.offsetWidth <= 640 ? Math.min(most, 1.5) : most;            // phones: full sharpness only once the canvas is small
    region = tall ? { x: -s.x, y: -s.y, w: el.offsetWidth, h: s.y + s.h + m } : { x: -m, y: -m, w: s.w + 2 * m, h: s.h + 2 * m };
    const W = Math.round(region.w * dpr), H = Math.round(region.h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    canvas.style.cssText = `transform:translate(${region.x}px,${region.y}px);width:${region.w}px;height:${region.h}px`;   // not left/top: that counts as the page shifting
  }
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, region.w, region.h); g.translate(-region.x, -region.y);
    let mate = null;
    for (const d of dots) {
      const hidden = d.twin && Math.abs(d.x - mate.x) + Math.abs(d.y - mate.y) < .5;       // a twin still behind its other half
      mate = d;
      if (hidden || d.a < .01 || d.r < .3 || (d.mode === 'fall' && d.wait > 0)) continue;
      const speed = Math.hypot(d.vx, d.vy), lift = Math.min(1, speed / 1400), s = Math.min(.3, speed / 7000), turn = speed > 20 ? Math.atan2(d.vy, d.vx) : 0;
      const rx = d.r * (1 + s + d.squash * .5), ry = d.r * (1 - s * .6 - d.squash), y = d.y + d.r * d.squash, rim = .5 + d.r * .07;
      const oval = (dx, dy) => { g.beginPath(); g.ellipse(d.x + dx, y + dy, rx, ry, turn, 0, TAU); g.fill(); };
      g.globalAlpha = d.a * (.16 - .06 * lift); g.fillStyle = '#14201A'; oval(lift * 5, rim + .8 + d.r * .06 + lift * 12);   // the higher it flies, the further its shadow
      g.globalAlpha = d.a; g.fillStyle = d.e.mine ? '#000' : '#C08F06'; oval(0, rim);
      g.fillStyle = d.e.mine ? '#1C2C24' : '#F2C230'; oval(0, 0);
      if (forced.matches) { g.strokeStyle = getComputedStyle(sheet).color; g.lineWidth = 1.5; g.stroke(); }
      if (d.r > 9.5) {                                                                                        // big enough: it's the sticker
        g.save(); g.globalAlpha = d.a * Math.min(1, (d.r - 9.5) / 4); g.translate(d.x, y); g.scale(rx * .05, ry * .05); g.translate(-12.3, -12);
        g.lineWidth = 2.7; g.lineCap = 'round'; g.strokeStyle = d.e.mine ? '#F2C230' : '#14201A'; g.stroke(WAVE); g.restore();
      }
    }
    g.globalAlpha = 1;
    sheet.style.rotate = paper.rot ? paper.rot.toFixed(3) + 'deg' : 'none'; sheet.style.translate = paper.y ? `0 ${paper.y.toFixed(2)}px` : 'none';
  }

  const forced = matchMedia('(forced-colors:active)'); forced.addEventListener('change', () => begun && draw());

  /** On paper: the dots become a drawing inside each box, which scales with the page where the canvas can't. */
  function ink() {
    if (!begun) begin(); snap(); blot();
    const S = (tag, set, parent) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in set) n.setAttribute(k, set[k]); parent.append(n); return n; };
    const at = [[[plot, 'xMidYMax']], rows.map(r => [r.lane, 'xMinYMid']), [[block, 'xMinYMin']]][view];
    at.forEach(([n, fit]) => {
      const b = box(n), svg = S('svg', { class: 'ink', viewBox: `0 0 ${b.w} ${b.h}`, preserveAspectRatio: fit + ' meet' }, n);
      dots.forEach(d => { if (d.a > .01 && !(d.twin && view !== 1) && d.y >= b.y && d.y <= b.y + b.h) S('circle', { cx: d.x - b.x, cy: d.y - b.y, r: d.r, fill: d.e.mine ? '#1C2C24' : '#F2C230', stroke: d.e.mine ? '#000' : '#C08F06', 'stroke-width': .75 }, svg); });
      if (n !== plot) return;
      const p = parts.find(p => p.classList.contains('peak')); if (p) S('text', { x: p.offsetLeft + p.offsetWidth / 2, y: b.h - parseFloat(p.style.getPropertyValue('--h')) - 12, 'text-anchor': 'middle' }, svg).textContent = p.textContent;
    });
  }
  const blot = () => $$('.ink').forEach(n => n.remove());
  addEventListener('beforeprint', ink); addEventListener('afterprint', blot);

  /** The entrance is over. */
  function dry() { tall = false; el.classList.remove('raining'); fit(); }

  let raf = 0, last = 0, bank = 0, guard = 0, pace = [];
  function stop() { cancelAnimationFrame(raf); clearTimeout(guard); raf = 0; }
  function wake() {
    if (ctx.reduce || document.hidden) return snap();
    if (raf) return;
    last = 0; raf = requestAnimationFrame(frame);
    guard = setTimeout(snap, 600);                      // a browser that never gives us a frame still gets the finished picture
  }
  function frame(t) {
    clearTimeout(guard);
    const dt = last ? (t - last) / 1000 : 1 / 60; last = t;
    if (dt < .2) pace.push(dt); if (pace.length > 40) slow();
    bank = Math.min(bank + dt, .05);
    let busy = true, landed = 0;
    while (bank >= STEP) { bank -= STEP; const s = step(STEP); busy = s.busy; landed += s.landed; }
    if (landed) { paper.flat ||= dots.filter(d => d.landed).length > dots.length * .55; words(); }
    draw();
    if (busy) { raf = requestAnimationFrame(frame); return; }
    raf = 0; if (tall) { dry(); draw(); play(); }
  }
  /** Fewer pixels if this screen can't keep its own best pace. */
  function slow() {
    const s = pace.sort((a, b) => a - b), behind = s[30] > Math.max(s[4] * 1.7, .021); pace = [];
    if (behind && most > 1) { most = Math.max(1, most - .5); fit(); }
  }

  /* ---- Showing a view ---- */
  function show(n, spread = .3) {
    dots.forEach(d => { d.last = d.to; }); view = n; hot = -1;
    tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; views[i].classList.toggle('on', i === n); });
    if (n === 1) rank();
    words(); measure(); if (begun) fly(spread); else begin();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { if (i !== view) { ctx.sound.play('tap'); show(i); } });
    t.addEventListener('keydown', e => {
      const n = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i + 2, ArrowLeft: i + 2, Home: 0, End: 2 }[e.key]; if (n === undefined) return;
      e.preventDefault(); tabs[n % 3].focus(); show(n % 3);
    });
  });
  select.addEventListener('change', () => { line.setAttribute('aria-live', 'polite'); sponsor = +select.value; show(2, .16); });
  let copied = 0;
  copy.addEventListener('click', async () => {
    clearTimeout(copied); ctx.sound.play('tap');
    try { await navigator.clipboard.writeText(line.textContent); copy.textContent = 'Copied'; }
    catch { getSelection().selectAllChildren(line); copy.textContent = 'Line selected'; }     // no clipboard access: ready for the visitor to copy
    copied = setTimeout(() => { copy.textContent = 'Copy this line'; }, 2200);
  });
  parts.forEach((b, i) => {
    const point = n => { if (hot === n) return; hot = n; if (begun && !tall && view === 0) fly(0); };
    b.addEventListener('pointermove', e => { if (e.movementX || e.movementY) { halt(); point(i); } });      // not when the page merely scrolls under the mouse
    b.addEventListener('pointerleave', () => point(-1)); b.addEventListener('blur', () => point(-1));
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) point(i); });
    b.addEventListener('keydown', e => {
      const n = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, Home: 0, End: 9 }[e.key]; if (n === undefined) return;
      e.preventDefault(); const to = parts[Math.max(0, Math.min(PARTS - 1, n))]; parts.forEach(p => { p.tabIndex = p === to ? 0 : -1; }); to.focus();
    });
  });

  /* Shows each view once by itself, until the visitor touches anything here. */
  let auto = true, timer = 0;
  function play() { clearTimeout(timer); if (auto && !still() && view < 2 && seen) timer = setTimeout(() => { if (seen && !document.hidden) { show(view + 1); play(); } }, HOLD); }
  function halt() { auto = false; clearTimeout(timer); }
  for (const n of ['pointerdown', 'click', 'keydown', 'focusin']) el.addEventListener(n, halt, { passive: true, capture: true });

  /* ---- Start, new connections, size changes ---- */
  function begin() {
    begun = true; edges.forEach(add); rank(); measure();
    if (still()) { tall = true; return snap(); }
    tall = true; fit(); arrange(); words(); drop(dots, true); ctx.sound.play('print');
  }
  onEdge(e => {
    if (!begun) return words();
    const fresh = add(e); arrange();
    if (!seen || still() || document.hidden) return snap();
    fresh.forEach(settle); fly(0);                      // the others shuffle up to make room
    if (fresh.some(d => d.ta)) drop(fresh, false);
    words();
  });
  const named = n => { const p = $('.for'); n = String(n?.name ?? n ?? '').trim().slice(0, 40); p.hidden = !n; p.lastElementChild.textContent = n; };
  ctx.on('name', named); if (ctx.last?.name) named(ctx.last.name);

  new IntersectionObserver(list => {
    const e = list.at(-1);                              // on a busy page several changes arrive at once: only the last is true
    seen = e.isIntersecting;
    if (!begun) { if (e.intersectionRatio >= .45 || e.intersectionRect.height > innerHeight * .75) begin(); }
    else if (!seen) { clearTimeout(timer); if (raf) snap(); }
    else if (!raf) play();
  }, { threshold: [0, .2, .3, .45, .6] }).observe(sheet);
  document.addEventListener('visibilitychange', () => { if (!begun) return; if (document.hidden) { if (raf) snap(); } else play(); });
  let size = '';
  const refit = () => {
    const now = [el.offsetWidth, ...[sheet, plot, block, rows[0].lane].flatMap(n => Object.values(box(n, el)))].join(); if (now === size) return; size = now;
    measure(); if (begun) { fit(); snap(); }
  };
  // From here on this script says what the sheet shows: nothing yet, or everything at once if it isn't to move.
  rank(); words(); el.classList.add('set', 'raining'); refit(); if (still()) begin();
  ctx.on('pause', () => { if (!still()) return begun && play(); clearTimeout(timer); if (!begun) begin(); else if (raf) snap(); });
  const ro = new ResizeObserver(refit); [el, sheet, plot, block].forEach(n => ro.observe(n));
  document.fonts?.ready.then(refit);
}
