// The room: you are the yellow badge. Walk up to someone, say hello, and the number on the floor counts it.
// This file is the visitor's side: controls, threads, the count. room-crowd.js moves people, room-gl.js or room-still.js draws them.
import { people, edges, connect, haveMet, onEdge, YOU, roomSize, GOAL } from './data.js';
import { makeView, floorPlan, banner, reels, numberWidth } from './room-view.js';
import { makeCrowd, STEP } from './room-crowd.js';
import { fonts, badgeSheet, youSheet, digitSheet, floorWords, goalWords } from './room-paint.js';

const GAP = .07, { max, min, exp, sin, hypot, abs } = Math;

export async function mount(el, ctx) {
  const $ = s => el.querySelector(s), stage = $('.room-stage'), input = $('.room-name'), shake = $('.room-shake');
  let canvas = $('.room-canvas');
  const total = () => { $('.room-n').textContent = edges.length; $('.room-goal').textContent = edges.length >= GOAL ? 'Goal reached.' : `Goal ${GOAL}.`; };
  total(); await fonts();
  const crowd = makeCrowd(roomSize), { you } = crowd, cast = [...crowd.crowd, you], phone = el.clientWidth < 700;
  const mine = youSheet(), digits = digitSheet(phone ? 380 : 620), words = floorWords(), goal = goalWords(phone);
  mine.print(input.value ||= ctx.last?.name || ''); 

  const spotAt = phone ? [.5, .82] : [.62, .905];                    // where the visitor's badge waits
  let gfx = null, still = null, won = edges.length >= GOAL, wonAt = -99, acted = false, stillWon = -1e5;
  /* ---- Layout: measure the words, give the rest to the room ---- */
  let view, plan, size;
  function layout() {
    const W = el.clientWidth, H = el.clientHeight, o = el.getBoundingClientRect();
    view = makeView(W, H);
    const box = (s, up, pad = 10) => { const r = $(s).getBoundingClientRect(); const l = r.left - o.left - pad, rt = r.right - o.left + pad; return { l: l < 90 ? -1e4 : l, r: rt > W - 90 ? 1e4 : rt, t: up ? -1e4 : r.top - o.top - pad, b: up ? r.bottom - o.top + pad : 1e4, up: !up, down: up }; };
    const text = [box('.room-intro h2', true), box('.room-intro .say', true)], gut = $('.room-intro').offsetLeft, bar = { ...(W < 1000 ? { l: W / 2 - 212, r: W / 2 + 212 } : { l: W - gut - 416, r: 1e4 }), t: -1e4, b: view.phone ? 66 : 76, up: false, down: true },      // the page's header pill, which stays on top
      desk = [box('.room-tag', false), box('.room-shake', false), box('.room-small', false, 24)];
    let top = text[1].b + (view.phone ? 24 : 6), bottom = desk[0].t - (view.phone ? 4 : 0);
    const wide = (d, f) => numberWidth(reels(d), digits.widths, GAP)[0] * f;
    { const h = min(bottom - top, W * .93 / wide(max(90, edges.length), 1) * 2.05 + 54), slack = bottom - top - h; top += slack * (view.phone ? .7 : .42); bottom = top + h; }
    plan = floorPlan(view, top, bottom);
    const strip = [-1, 1].map(k => { const a = view.project(k * plan.half, 0, plan.l0), w = view.phone ? 160 : 210; return { l: k < 0 ? -1e4 : a[0] - w * (view.phone ? .6 : 1), r: k < 0 ? a[0] + w : 1e4, words: true, t: a[1] - 6, b: view.phone ? 1e4 : view.project(0, 0, plan.t1)[1] - 6, up: true, down: !view.phone }; });
    const r = [W * spotAt[0], H * spotAt[1]]; strip.push({ l: r[0] - 95, r: r[0] + 95, t: r[1] - 70, b: r[1] + 110, up: true, down: true });
    crowd.layout(view, [...text, bar, ...desk], strip, plan);
    // Drawn on the floor, stretched deep enough to read as upright from here, like letters on a road.
    const mid = view.project(0, 0, (plan.z0 + plan.z1) / 2)[2], tall = view.project(0, 0, plan.z1)[1] - view.project(0, 0, plan.z0)[1];
    words.print(won ? 'Goal reached.' : 'Goal ' + GOAL, 2 * plan.half * view.project(0, 0, plan.t0)[2] / (view.project(0, 0, plan.t1)[1] - view.project(0, 0, plan.t0)[1])); gfx?.words(true);
    size = { foot: plan.z1, deep: plan.z1 - plan.z0, natural: tall / mid };
  }
  const across = r => { const [w] = numberWidth(r, digits.widths, GAP); return min(size.natural, plan.wide / w); };

  /* ---- Threads ---- */
  const threads = [];
  const thread = (e, old) => {
    const a = crowd.byId.get(e.a), b = crowd.byId.get(e.b); if (!a || !b) return;
    const s = sin(threads.length * 12.9898) * 43758.5453 % 1, s2 = sin(threads.length * 78.233) * 43758.5453 % 1;
    threads.push({ a, b, mine: e.mine, born: old || still ? -99 : crowd.time, fresh: !!still && !old, b1: s * 1.4, b2: s2 * .9, pa: [], pb: [], flashAt: 1e9 });
  };
  function strings() {
    const now = crowd.time, n = threads.length;
    threads.forEach((t, i) => {
      const age = now - t.born, lit = now - t.flashAt, lift = lit > 0 ? min(1, lit * 7) * (1 - ease((lit - .4) / .7)) : 0;
      crowd.sticker(t.a, t.pa); crowd.sticker(t.b, t.pb);
      const rest = t.mine ? .5 : 1;
      t.grown = min(1, age / .14); t.slack = ease((age - .85) / 1.1) * rest * (1 - lift);
      t.twang = age < 1.2 ? .16 * exp(-4.5 * age) * sin(age * 48) : lift ? .1 * exp(-4 * lit) * sin(lit * 40) : 0;
      t.bead = age < 1.4 ? (age - .1) * 2.1 : lit > 0 && lit < 1 ? lit * 2.2 : -9;
      const quiet = t.mine ? .92 : t.fresh && n - i < 15 ? .7 : .32 * max(0, 1 - (n - i) / 85);       // older than that they've been swept up, or it's a hairball
      t.alpha = quiet + (1 - quiet) * (1 - ease((age - 1.2) / 2.5)); t.flash = lift * .8;
      t.wide = (t.mine ? .026 : .017) + t.flash * .012;
    });
  }
  const ease = k => { k = max(0, min(1, k)); return k * k * (3 - 2 * k); };

  /* ---- The count ---- */
  const live = $('.room-live'); let shown = edges.length, speed = 0, fill = edges.length / GOAL, flash = 0, said = 0, sayT = 0;
  const say = () => { if (!acted) return; clearTimeout(sayT); sayT = setTimeout(() => { said = performance.now(); live.textContent = `${edges.length} connections tracked.${won ? ' Goal reached.' : ''}`; }, max(600, 3000 - (performance.now() - said))); };
  let streak = 0, lastMine = -9;
  onEdge(e => {
    thread(e); total();
    const a = crowd.byId.get(e.a), b = crowd.byId.get(e.b);
    if (a && b) crowd.greet(a, b);
    if (e.mine) { streak = crowd.time - lastMine < 1.8 ? min(10, streak + 1) : 0; lastMine = crowd.time; ctx.sound.play('connect', { pitch: streak / 10 }); say(); }
    if (edges.length >= GOAL && !won) win(e);
    still?.();
  });
  /* Goal: every thread lifts and lights, starting at the newest hello and running through the people it reaches. */
  function win(e) {
    won = true; wonAt = crowd.time; total(); say(); words.print('Goal reached.'); gfx?.words();
    const far = new Map([[e.a, 0], [e.b, 0]]), queue = [e.a, e.b];
    while (queue.length) { const i = queue.shift(); for (const t of threads) { const o = t.a.id === i ? t.b.id : t.b.id === i ? t.a.id : null; if (o != null && !far.has(o)) { far.set(o, far.get(i) + 1); queue.push(o); } } }
    for (const t of threads) t.flashAt = crowd.time + .12 + min(far.get(t.a.id) ?? 6, far.get(t.b.id) ?? 6) * .13;
    for (const a of cast) a.hopAt = crowd.time + .12 + (far.get(a.id) ?? 6 + hypot(a.x, a.z) * .03) * .13;
    stillWon = performance.now(); if (gfx) { crowd.part(true); parting = true; } else { crowd.part(true); for (let i = 0; i < 110; i++) crowd.step(); setTimeout(() => { crowd.part(false); still?.(); }, 2600); }
    flash = 1; ctx.sound.play('stick');
  }

  total();
  layout(); crowd.start(); edges.forEach(e => thread(e, true));

  /* ---- Drawing ---- */
  const sheets = { badges: badgeSheet(roomSize), you: mine.canvas, digits, words: words.canvas, goal: goal.canvas };
  const sign = () => { const k = performance.now() - stillWon < 2500 ? 1 : 0; return { ...banner(view, plan, goal.shape, k), k }; };
  async function picture() {                                         // the finished still version
    if (ctx.gl) { const c = canvas.cloneNode(); canvas.replaceWith(c); canvas = c; el.classList.add('flat'); }     // a WebGL canvas can't be drawn on in 2D
    const { drawStill } = await import('./room-still.js');
    still = () => { strings(); drawStill(el, canvas, { view, plan, size, across, gap: GAP, people: cast, threads, sheets, count: edges.length, say: sign(), fill: min(1, edges.length / GOAL) }); };
    rest(); you.x = you.tx; you.z = you.tz; for (let i = 0; i < 40; i++) crowd.step();
    still(); el.dataset.ready = 'still';
  }

  /* ---- The visitor's badge ---- */
  let mode = 'wait', stops = [], stopT = 0, chase = null, cool = 0, keys = new Set(), big = 0;
  const p = [], q = [];
  const send = (x, z) => { you.tx = x; you.tz = z; };
  const take = m => { acted = true; wake(); if (mode !== m) { mode = m; stops = []; you.top = 9; } };
  const toward = (cx, cy) => { const o = el.getBoundingClientRect(); view.floor(max(0, min(view.W, cx - o.left)), max(0, min(view.H, cy - o.top)) + view.unit * .75, p); send(p[0], p[1]); };
  function control() {
    cool -= STEP;
    if (mode === 'auto' && (stops.length || chase)) {
      if (!chase || haveMet(chase.id, YOU) || (stopT += STEP) > 2.4) {
        if (chase && stopT < .55) { stopT += STEP; } else {
          stopT = 0; const s = stops.shift(); chase = null;
          if (s === 'rest') { rest(); } else if (s) { chase = nearestTo(s); }
        }
      }
    }
    if (keys.size) { const k = 3.1; send(you.x + ((keys.has('ArrowRight') - keys.has('ArrowLeft')) * k), you.z + ((keys.has('ArrowDown') - keys.has('ArrowUp')) * k)); keep(); }
    if (chase) {                                                     // walk up beside them, not onto them
      const x = you.x - chase.x, z = you.z - chase.z, d = hypot(x, z) || 1, side = abs(x) > .3 ? Math.sign(x) : 1;
      send(chase.x + side * 1.12, chase.z + max(-.2, min(.55, z / d))); chase.hold = .3; chase.look = you; chase.lookT = max(chase.lookT, d < 4 ? .2 : 0);
      if (mode !== 'auto' && haveMet(chase.id, YOU) && d < 1.5) chase = null;
    }
    if (cool <= 0 && mode !== 'wait' && !(ctx.paused && !chase && hypot(you.vx, you.vz) < .3)) { const s = chase && !haveMet(chase.id, YOU) ? (hypot(chase.x - you.x, chase.z - you.z) < 1.62 ? chase : null) : crowd.stranger(mode === 'auto' ? 0 : 1.62); if (s) { cool = .16; connect(YOU, s.id); } }
    const want = document.activeElement === input ? 1.75 : 1.3; big += ((want - you.s) * 160 - big * 18) * STEP; you.s += big * STEP;
  }
  const keep = () => { view.project(you.tx, 0, you.tz, p); view.floor(max(20, min(view.W - 20, p[0])), max(110, min(view.H - 8, p[1])), q); send(q[0], q[1]); };
  const nearestTo = ([fx, fy]) => { view.floor(view.W * fx, view.H * fy, q); return crowd.stranger(6, q[0], q[1]); };
  /* A clear bit of floor in front of the number, where the badge waits to be used. */
  function rest() { view.floor(view.W * spotAt[0], view.H * spotAt[1], q); send(q[0], q[1]); }
  function enter() {
    if (mode !== 'wait') return;
    mode = 'auto'; you.top = 6.5; stops = view.phone ? [[.8, .8], [.62, .9], 'rest'] : [[.84, .86], [.8, .55], [.7, .9], 'rest']; stopT = 9;
  }

  /* ---- Input: handlers only store what happened ---- */
  const usable = t => !t.closest?.('.room-desk');
  let down = null;
  el.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') { if (down && !down.drag && abs(e.clientX - down.x) > 10) { down.drag = true; } if (down?.drag) { take('hand'); chase = null; toward(e.clientX, e.clientY); } return; }
    if (usable(e.target)) { take('hand'); chase = null; toward(e.clientX, e.clientY); }
  }, { passive: true });
  stage.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') { down = { x: e.clientX, y: e.clientY, drag: false }; stage.setPointerCapture?.(e.pointerId); } else if (gfx) you.vy = 3; });
  stage.addEventListener('pointercancel', () => { down = null; });
  stage.addEventListener('pointerup', e => {
    const tap = e.pointerType !== 'touch' || (down && !down.drag && abs(e.clientY - down.y) < 12); down = null; if (!tap || (gfx && e.pointerType !== 'touch')) return;
    const o = el.getBoundingClientRect(), x = e.clientX - o.left, y = e.clientY - o.top; let best = null, bd = 34;
    for (const a of crowd.crowd) { view.project(a.x, .6, a.z, p); const d = max(0, max(abs(p[0] - x) - p[2] * .5, abs(p[1] - y) - p[2] * .55)); if (d < bd) { bd = d; best = a; } }
    if (still) { if (best) connect(YOU, best.id); return; }
    take('hand'); chase = best; if (!best) toward(e.clientX, e.clientY);
  });
  stage.addEventListener('keydown', e => {
    if (!e.key.startsWith('Arrow') || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault();
    if (still) { if (!e.repeat) { const s = crowd.stranger(99); if (s) connect(YOU, s.id); } return; }
    take('hand'); chase = null; keys.add(e.key);
  });
  stage.addEventListener('keyup', e => keys.delete(e.key)); stage.addEventListener('blur', () => keys.clear());
  input.addEventListener('focus', () => {                            // step up to the front so the print can be read while it changes
    if (!gfx) return; take('hand'); chase = null;
    const o = el.getBoundingClientRect(), r = $('.room-tag').getBoundingClientRect();
    if (view.phone) view.floor(view.W * .5, r.top - o.top - 24, q); else view.floor(r.right - o.left + 120, r.bottom - o.top - 6, q);
    send(q[0], q[1]);
  });
  const reprint = v => { wake(); mine.print(v); gfx?.print(); still?.(); if (gfx) { you.vy = max(you.vy, 1.9); you.turn += 2.5; } };
  input.addEventListener('input', () => { const v = input.value.trim(); reprint(v); ctx.emit('name', v); ctx.sound.play('print'); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  ctx.on('name', v => { if (v !== input.value.trim()) { input.value = v; reprint(v); } });

  let burst = [], jolt = 0, joltV = 0;
  shake.addEventListener('click', () => {
    ctx.sound.play('clack'); acted = true; wake();
    if (still) { for (let i = 0; i < 12; i++) { const s = crowd.pair(4.5); if (s) connect(s[0].id, s[1].id); } say(); return; }
    if (!ctx.paused) enter(); else if (mode === 'wait') take('hand'); crowd.shake(you.x, you.z); joltV = 3.2;
    burst = Array.from({ length: 13 }, (_, i) => crowd.time + .5 + i * .115);
  });

  /* ---- Clock ---- */
  let raf = 0, last = 0, acc = 0, seen = false, light = 0, social = 3, dpr = 1, rested = 0, wokeAt = 0, bigK = 0, sayV = 0, parting = false;
  function tick() {
    crowd.step(); control();
    if (burst.length && crowd.time > burst[0]) { burst.shift(); const s = crowd.pair(3.4); if (s) { connect(s[0].id, s[1].id); ctx.sound.play('connect', { pitch: 1 - burst.length / 13 }); if (!burst.length) say(); } }
    if (!ctx.paused && (social -= STEP) < 0) { const s = crowd.pair(); social = 1.7 + Math.random() * 1.6; if (s) connect(s[0].id, s[1].id); }
    speed += ((edges.length - shown) * 210 - speed * 21) * STEP; shown += speed * STEP;
    if (abs(edges.length - shown) < .002 && abs(speed) < .01) { shown = edges.length; speed = 0; }
    fill += (min(1, edges.length / GOAL) - fill) * (1 - exp(-9 * STEP)); flash *= exp(-2.6 * STEP);
    joltV += (-jolt * 260 - joltV * 13) * STEP; jolt += joltV * STEP;
    const on = crowd.time - wonAt; sayV += (((on > .45 && on < 3.7 ? 1 : 0) - bigK) * 170 - sayV * 24) * STEP; bigK += sayV * STEP; if (abs(bigK) + abs(sayV) < .001) bigK = sayV = 0;
    if (on > 4 && parting) { parting = false; crowd.part(false); }
    if (seen) light = min(1, light + STEP / 1.25);
  }
  /* Slow phone? Draw fewer pixels, and keep that only if it helped: a phone held at 30 a second gets its sharpness back. */
  const pace = { t: [], was: 0, old: 0, skip: 30, done: 0 };
  function measure(ms) {
    if (pace.done > 3 || pace.skip-- > 0 || pace.t.push(ms) < 70) return;
    const s = pace.t.sort((a, b) => a - b), p75 = s[52]; pace.t = [];
    if (pace.was && p75 > pace.was * .88) { pace.done = 9; dpr = pace.old; gfx.lite(false); gfx.size(view, plan, sharp()); return; }
    if (p75 > 22) { pace.was = p75; pace.old = dpr; pace.done++; pace.skip = 10; dpr = max(.8, dpr * .78); if (pace.done > 1) gfx.lite(true); gfx.size(view, plan, sharp()); } else pace.done = 9;
  }
  const sharp = () => min(dpr, Math.sqrt(5.5e6 / (view.W * view.H)));                          // no more than 5.5 megapixels, however big the screen
  const drift = [0, 0, 0, 0];
  function render() {
    strings();
    // The camera breathes toward the visitor a little; the shake gives it a knock.
    drift[0] += (you.x * .035 - drift[0]) * .04; drift[1] = jolt * .5; drift[3] = jolt * .012;
    const r = reels(shown), b = banner(view, plan, goal.shape, bigK);
    gfx.draw({ people: cast, threads, reels: r, gap: GAP, across: across(r) * b.across * (1 + flash * .05), foot: b.foot, deep: b.deep * (1 + flash * .05), say: { ...b, k: max(0, min(1, bigK)) }, half: plan.half, fill, light: ease(light), flash, cam: drift });
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const ms = t - last; last = t; if (ms < 200) measure(ms);
    acc = min(acc + min(ms, 100) / 1000, .1); while (acc >= STEP) { tick(); acc -= STEP; }
    render();
    // Paused: once whatever the visitor did has played out, stop drawing too.
    if (ctx.paused) { rested = light === 1 && !keys.size && !burst.length && shown === edges.length && abs(jolt) < .001 && bigK < .001 && !chase && crowd.time > lastMine + 4 && crowd.time > wonAt + 5 && crowd.time > wokeAt + (crowd.calm ? 1 : 5) ? rested + 1 : 0; if (rested > 20) run(); }
  }
  let on = false; const run = () => { const go = gfx && on && !(ctx.paused && rested > 20) && !document.hidden && !lost; if (go && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); } else if (!go && raf) { cancelAnimationFrame(raf); raf = 0; keys.clear(); } };
  let lost = false;
  function wake() { rested = 0; wokeAt = crowd.time; if (gfx) run(); }
  ctx.on('pause', p => { crowd.hush = p; if (p) { stops = []; chase = null; if (mode === 'auto') { mode = 'hand'; you.tx = you.x; you.tz = you.z; } } else if (seen && mode === 'wait') enter(); wake(); });
  const fit = wider => { layout(); if (wider) { crowd.arrange(); rest(); you.x = you.tx; you.z = you.tz; for (let i = 0; i < 60; i++) crowd.step(); } if (gfx) { gfx.size(view, plan, sharp()); if (!raf) render(); } else still?.(); };

  /* The graphics card went away and didn't come back: carry on with the picture on a fresh canvas. */
  function giveUp() { if (!lost || !gfx) return; gfx = null; picture(); }
  if (ctx.gl) {
    try {
      const { makeGL } = await import('./room-gl.js');
      dpr = min(devicePixelRatio || 1, phone ? 1.5 : 2);
      gfx = makeGL(canvas, cast.length, sheets); gfx.size(view, plan, sharp()); await gfx.ready(); render();
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; run(); setTimeout(giveUp, 2500); });
      canvas.addEventListener('webglcontextrestored', () => { lost = false; fit(); run(); });
    } catch (e) { console.warn('room: still version', e); gfx = null; }
  }
  crowd.hush = !!ctx.paused;
  if (gfx) el.dataset.ready = 'gl'; else await picture();
  let w = el.clientWidth, h = el.clientHeight;
  new ResizeObserver(() => { if (el.clientWidth !== w || el.clientHeight !== h) { const wider = el.clientWidth !== w; w = el.clientWidth; h = el.clientHeight; fit(wider); } }).observe(el);
  new IntersectionObserver(l => {
    const e = l.at(-1); on = e.isIntersecting;
    if (e.intersectionRatio > .35 && !seen) { seen = true; if (ctx.paused) { rest(); you.x = you.tx; you.z = you.tz; mode = 'hand'; light = 1; } else setTimeout(() => ctx.paused || enter(), 500); }
    run();
  }, { threshold: [0, .36], rootMargin: '-1px' }).observe(el);
  document.addEventListener('visibilitychange', run);
}
