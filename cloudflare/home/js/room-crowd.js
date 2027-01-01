// Who stands where. Loose groups of 2 to 5, people drifting between them, making way for the visitor.
// Knows nothing about drawing: the 3D room steps it 60 times a second, the still picture settles it once.
import { people, edges, haveMet, YOU } from './data.js';
import { CARD, place } from './room-view.js';

const { sin, cos, abs, min, max, hypot, floor, PI, atan2, exp, sign } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const STEP = 1 / 60;

export function makeCrowd(count) {
  let seed = 20;                                                     // same opening arrangement every time, so it can be composed
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let hush = false, parted = false, view, block = [], soft = [], num = null, time = 0, idle = 0;
  const p = [], q = [], s = [];
  const agent = id => ({ id, x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, s: 1, yaw: 0, lean: CARD.lean, roll: 0, vr: 0, turn: 0, lift: 0, phase: rnd() * 9, pulse: 9, look: null, lookT: 0, hold: 0, stay: 0, g: null, hopAt: 0, kick: null, spin: 0, twirl: 0, nod: rnd() * 9 });
  const crowd = people.filter(m => !m.you).slice(0, count).map(m => agent(m.id));
  const you = Object.assign(agent(YOU), { s: 1.3, tx: 0, tz: 0, top: 9 });
  const cast = [...crowd, you], byId = new Map(cast.map(a => [a.id, a]));
  const groups = [];

  /* Somewhere on the visible floor, or a little past its edges so the room runs on. */
  function spot() {
    const { W, H } = view, u = view.phone ? 130 : 90;
    const far = view.floor(0, H * .02, p)[1], near = view.floor(0, H + view.unit * 1.7, p)[1];
    const z = far + (near - far) * rnd(), y = view.project(0, 0, z, p)[1];
    return { x: view.floor(-u + rnd() * (W + u * 2), y, p)[0], z };
  }
  /* Words and controls keep the floor under them clear. out = which way to step to get clear, in world units. */
  function blocked(x, z, out, list = block) {
    view.project(x, 0, z, p);
    const w = p[2] * .62, h = p[2] * 1.38;
    for (const b of list) {
      const l = p[0] - b.l + w, r = b.r + w - p[0], t = p[1] - b.t, d = b.b + h - p[1];
      if (l > 0 && r > 0 && t > 0 && d > 0) {
        if (out) {
          const m = min(b.l > 0 ? l : 1e9, b.r < view.W ? r : 1e9, b.up ? t : 1e9, b.down ? d : 1e9);
          out[0] = (m === l ? -l : m === r ? r : 0) / p[2]; out[1] = (m === t ? -t : m === d ? d : 0) / p[2] / .75;
        }
        return true;
      }
    }
    return false;
  }
  const onNumber = (x, z) => num && abs(x) < num.half * (!view.phone || parted ? 1.02 : edges.length > 99 ? .95 : .8) + (view.phone ? 0 : .4) && z > num.z0 + .1 && z < num.t1 + 1.3;

  /* Best of many random spots: clear of other groups and mostly off the number, so it stays readable. */
  function settle(g) {
    let best = -1e9; const on = groups.filter(o => o !== g && o.x != null && onNumber(o.x, o.z)).length;
    for (let i = 0; i < 50; i++) {
      const c = spot(); if (blocked(c.x, c.z) || blocked(c.x, c.z + 1) || blocked(c.x, c.z, q, soft)) continue;
      view.project(c.x, 0, c.z, p); const x = p[0], y = p[1], u = view.unit;
      let d = 9; for (const o of groups) if (o !== g && o.x != null) { view.project(o.x, 0, o.z, p); d = min(d, hypot(p[0] - x, (p[1] - y) * 1.1) / u); }
      if (onNumber(c.x, c.z)) d -= on < (view.phone || parted ? 0 : 3) ? .4 : 7;
      if (d > best) { best = d; g.x = c.x; g.z = c.z; }
    }
    g.x ??= 0;
  }
  function leave(a) { if (a.g) { a.g.m.splice(a.g.m.indexOf(a), 1); a.g = null; } }
  function join(a, g) { leave(a); a.g = g; g.m.push(a); a.stay = 7 + rnd() * 20; }
  function wander(a) {
    const from = a.g; let best = null, score = 1e9;
    for (const g of groups) if (g !== from && g.m.length < g.cap) { const d = hypot(g.x - a.x, g.z - a.z) + rnd() * 9 - (g.m.length === 1 ? 4 : 0); if (d < score) { score = d; best = g; } }
    if (best) join(a, best); else a.stay = 5;
    if (!from.m.length) { from.x = null; settle(from); from.cap = 2 + floor(rnd() * rnd() * 4.4); }
  }
  function slot(g, i) {
    const n = g.m.length, r = n < 2 ? 0 : n === 2 ? .7 : .5 + n * .16, an = (n === 2 ? .25 * sin(g.a) : g.a) + i / n * PI * 2;
    s[0] = g.x + cos(an) * r; s[1] = g.z + sin(an) * r * 1.2;
  }

  function start() {
    // People stand with someone they've already met where they can, so old threads stay short.
    const left = new Set(crowd), friends = new Map(crowd.map(a => [a.id, []]));
    for (const e of edges) { friends.get(e.a)?.push(e.b); friends.get(e.b)?.push(e.a); }
    while (left.size) {
      const g = { m: [], cap: 2 + floor(rnd() * 3.6), a: rnd() * 6, x: null, z: 0 }; groups.push(g);
      const first = left.values().next().value; left.delete(first); join(first, g);
      while (g.m.length < g.cap - (rnd() < .4 ? 1 : 0) && left.size) {
        const f = g.m.flatMap(m => friends.get(m.id)).map(i => byId.get(i)).find(a => left.has(a)) || [...left][floor(rnd() * left.size)];
        left.delete(f); join(f, g);
      }
    }
    arrange();
    const c = view.floor(view.W * (view.phone ? 1.12 : .9), view.H + view.unit * 1.8);
    you.x = you.tx = c[0]; you.z = you.tz = c[1];
    for (let i = 0; i < 150; i++) step();
  }
  /* Everyone straight to a place that suits the current shape of the screen. */
  function arrange() {
    for (const g of groups) g.x = null;
    groups.forEach(settle);
    for (const g of groups) g.m.forEach((a, i) => { slot(g, i); a.x = s[0]; a.z = s[1]; a.stay = 2 + rnd() * 24; });
  }

  /* Spatial grid, 1.6 units a cell. */
  const cells = new Map(), cell = (x, z) => floor(x / 1.6) * 4096 + floor(z / 1.6);

  function step() {
    const dt = STEP; time += dt; if (!hush) idle += dt;
    cells.clear();
    for (const a of crowd) { const k = cell(a.x, a.z), c = cells.get(k); c ? c.push(a) : cells.set(k, [a]); }
    for (const a of crowd) {
      if (!hush && (a.stay -= dt) < 0 && !a.hold) wander(a);
      a.hold = max(0, a.hold - dt);
      slot(a.g, a.g.m.indexOf(a));
      const dx = s[0] - a.x, dz = s[1] - a.z, d = hypot(dx, dz) || 1, sp = hush || a.hold || d < .12 ? 0 : min(1.7, d * 1.6);
      const grip = a.y > .25 ? .5 : 5;                                       // nothing to push against in the air
      let ax = (dx / d * sp - a.vx) * grip, az = (dz / d * sp - a.vz) * grip;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of cells.get(cell(a.x + i * 1.6, a.z + j * 1.6)) || []) {
        if (b === a) continue;
        const x = a.x - b.x, z = (a.z - b.z) * .84, r = hypot(x, z) || .01;
        if (r < 1.12) { const f = (1.12 - r) * 26 / r; ax += x * f; az += z * f; }
      }
      const x = a.x - you.x, z = a.z - you.z, r = hypot(x, z) || .01;                       // make way for the visitor
      if (r < 1.7) { const f = (1.7 - r) * (a.hold ? 14 : 24) / r; ax += (x || .1) * f; az += z * f; }
      if (blocked(a.x, a.z, q) || (d < 1.2 && blocked(a.x, a.z, q, soft))) { ax += clamp(q[0] * 12, -14, 14) + sign(q[0]) * 5; az += clamp(q[1] * 12, -14, 14) + sign(q[1]) * 5; }
      if (!hush && !a.hold && onNumber(a.x, a.z) && !onNumber(a.g.x, a.g.z)) ax += sign(a.x) * 7;        // passers-by don't linger on the number
      a.vx += ax * dt; a.vz += az * dt;
      const v = hypot(a.vx, a.vz);
      a.x += a.vx * dt; a.z += a.vz * dt;
      hop(a, dt); clear(a); aside(a);
      // Walking is a waddle: a badge has no legs, so it rocks and hops a little.
      const go = min(1, v / 1.4); a.phase += dt * (3 + v * 5); a.lift = abs(sin(a.phase)) * .07 * go;
      let want = 0; const n = a.g.m.length;
      if (a.lookT && a.look) want = atan2(a.look.x - a.x, abs(a.look.z - a.z) * .5 + .75);
      else if (go > .45) want = clamp(a.vx * .45, -.7, .7);
      else want = n < 2 ? .15 * sin(idle * .3 + a.nod) : atan2(a.g.x - a.x, .95) + .07 * sin(idle * .7 + a.nod * 3);
      a.turn += (clamp(want, -.95, .95) - a.yaw) * 90 * dt; a.turn *= exp(-13 * dt); a.yaw += a.turn * dt;
      const talk = !hush && go < .3 ? max(0, sin(time * .9 + a.nod * 7) - .75) * sin(time * 9 + a.nod) * .16 : 0;
      a.roll += (sin(a.phase) * .075 * go - clamp(a.vx * .018, -.08, .08) - a.roll) * min(1, 14 * dt);
      a.lean += (CARD.lean + talk - a.vz * .02 - a.lean) * min(1, 9 * dt);
    }
    walk(dt);
  }
  /* Nobody crosses the page's words, not even mid-jump: the heading works like a wall and a ceiling. */
  function clear(a) {
    view.project(a.x, a.y, a.z, p);
    const u = p[2], w = u * .54 * a.s, top = p[1] - u * 1.3 * a.s;
    for (const b of block) {
      const r = b.r + w - p[0], l = p[0] + w - b.l, d = b.b - top, t = p[1] - b.t;
      if (b.up) {                                                     // buttons and small print at the bottom: a kerb, eased back over
        if (r <= 0 || l <= 0 || t <= 0) continue;
        if (t > u * 1.7 && r < t) { a.x += min(r / u, .08); a.vx = max(a.vx, 0); } else { a.z -= min(t / u / .72, .08); a.vz = min(a.vz, 0); }
        view.project(a.x, a.y, a.z, p); continue;
      }
      if (r <= 0 || l <= 0 || d <= 0) continue;
      if (b.r < view.W && r < d && r <= l) { a.x += r / u; a.vx = max(a.vx, 0); }
      else if (b.l > 0 && l < d) { a.x -= l / u; a.vx = min(a.vx, 0); }
      else { const y = min(a.y, d / u / .67), z = d / u - y * .67; a.y -= y; a.vy = min(a.vy, 0); if (z > 0) { a.z += min(z / .72, .12); a.vz = max(a.vz, 0); } }
      view.project(a.x, a.y, a.z, p);
    }
  }
  /* The words on the floor stay uncovered too: people slide off them toward the middle. */
  function uncover(a) {
    for (const b of soft) {
      if (!b.words || a.y > .4) continue;
      view.project(a.x, a.y, a.z, p); const u = p[2], w = u * .54 * a.s, top = p[1] - u * 1.3 * a.s;
      const r = b.r + w - p[0], l = p[0] + w - b.l, t = p[1] + 6 - b.t, d = b.b - top;
      if (r <= 0 || l <= 0 || t <= 0 || d <= 0) continue;
      const side = min(b.l < 0 ? r : 1e9, b.r > view.W ? l : 1e9), dir = b.l < 0 ? 1 : -1;
      if (side < t && side < d) a.x += dir * min(side / u, .07);
      else { a.z += t < d || !b.down ? -min(t / u / .72, .07) : min(d / u / .72, .07); a.x += dir * .025; }
    }
  }
  /* Nobody stands between the visitor's badge and the viewer: they step to the side, at least a badge's width. */
  function aside(a) {
    uncover(a);
    const z = a.z - you.z, x = a.x - you.x; if (z < .05 || z > 2.1) return;
    const need = 1.24 - abs(x); if (need > 0) { a.x += (x < 0 ? -1 : 1) * min(need, .13); if (a.vx * x < 0) a.vx = 0; }
  }
  function hop(a, dt) {
    a.pulse += dt; a.lookT = max(0, a.lookT - dt);
    if (a.hopAt && time > a.hopAt) {
      a.hopAt = 0; const k = a.kick; a.kick = null; a.vy = k ? k[2] : 5.4;
      if (k) { a.vx = k[0]; a.vz = k[1]; a.spin = k[3]; a.twirl = abs(k[3]) / (2 * a.vy / 17); }        // one or two full turns, done on landing
    }
    a.spin = sign(a.spin) * max(0, abs(a.spin) - a.twirl * dt);
    a.vy -= 17 * dt; a.y += a.vy * dt;
    if (a.y < 0) { a.y = 0; a.vy = a.vy < -2.5 ? -a.vy * .25 : 0; }
  }
  /* The visitor arrives with weight: a soft spring with a capped pull, so it leans in, runs, overshoots a touch and settles. */
  function walk(dt) {
    let ax = (you.tx - you.x) * 34, az = (you.tz - you.z) * 34; const f = hypot(ax, az), cap = 62;
    if (f > cap) { ax *= cap / f; az *= cap / f; }
    ax -= you.vx * 9.5; az -= you.vz * 9.5;
    if (blocked(you.x, you.z, q)) { ax += clamp(q[0] * 50, -70, 70); az += clamp(q[1] * 50, -70, 70); }
    you.vx += ax * dt; you.vz += az * dt;
    const v = hypot(you.vx, you.vz); if (v > you.top) { you.vx *= you.top / v; you.vz *= you.top / v; }
    you.x += you.vx * dt; you.z += you.vz * dt;
    hop(you, dt); clear(you); if (v < .8) uncover(you);
    const go = min(1, v / 3); you.phase += dt * (2 + v * 2.6); you.lift = abs(sin(you.phase)) * .1 * go;
    const want = you.lookT && you.look ? atan2(you.look.x - you.x, abs(you.look.z - you.z) * .5 + .9) * .8 : clamp(you.vx * .1, -.5, .5);
    you.turn += (want - you.yaw) * 110 * dt; you.turn *= exp(-14 * dt); you.yaw += you.turn * dt;
    you.vr += ((-ax * .0055 - you.vx * .018 + sin(you.phase) * .04 * go - you.roll) * 190 - you.vr * 15) * dt;
    you.roll = clamp(you.roll + you.vr * dt, -.42, .42);
    you.lean += (CARD.lean - clamp(you.vz * .035 + az * .002, -.3, .3) - you.lean) * min(1, 12 * dt);
  }

  return {
    crowd, you, byId, start, step, arrange,
    get time() { return time; },
    /** blocks: page words and buttons, always kept clear. light: words on the floor, walked over but not stood on. */
    layout(v, blocks, light, number) { view = v; block = blocks; soft = light; num = number; for (const g of groups) if (blocked(g.x, g.z)) settle(g); },
    /** Middle of a badge's tap mark, where threads tie on. */
    sticker: (a, out) => place(a, CARD.sx, CARD.sy, CARD.t, out),
    /** Paused: nobody moves unless the visitor moves them. */
    set hush(v) { hush = v; },
    /** Has everyone come to rest? */
    get calm() { return cast.every(a => abs(a.vx) + abs(a.vz) + abs(a.turn) < .03 && !a.y && !a.spin && !a.hopAt && a.pulse > 1 && !a.lookT); },
    /** Clear the number for a moment: whoever stands on it leaps off the nearest side. */
    part(v) {
      parted = v; if (!v) return;
      for (const g of groups) if (onNumber(g.x, g.z)) { g.x = null; settle(g); }
      for (const a of crowd) if (onNumber(a.x, a.z)) {
        const out = [num.z0 - 1 - a.z, num.t1 + 1.5 - a.z, (a.x < 0 ? -1 : 1) * (num.half + 1) - a.x], up = 7.5 + rnd() * 1.5, k = 17 / 2 / up;
        const i = view.phone || abs(out[2]) < min(-out[0], out[1]) * 1.6 ? 2 : -out[0] < out[1] ? 0 : 1;
        a.kick = [i === 2 ? out[2] * k : 0, i < 2 ? out[i] * k : 0, up, (a.x < 0 ? 1 : -1) * PI * 2]; a.hopAt = time + .02 + rnd() * .25; a.hold = 0;
      }
    },
    /** Two people greet: turn, hop, stickers pulse. */
    greet(a, b) { for (const [m, o] of [[a, b], [b, a]]) { m.look = o; m.lookT = 1.5; m.hold = 1.3; m.pulse = 0; m.vy = max(m.vy, 2.1); m.stay = max(m.stay, 2.5); } },
    /** Closest person within r who the visitor hasn't met. */
    stranger(r, x = you.x, z = you.z) { let best = null; for (const a of crowd) { const d = hypot(a.x - x, a.z - z); if (d < r && !haveMet(a.id, YOU)) { r = d; best = a; } } return best; },
    /** Two people standing together, on screen, who haven't met yet. */
    pair(reach = 2.6) {
      for (let i = 0; i < 60; i++) {
        const a = crowd[floor(rnd() * crowd.length)], pool = crowd.filter(b => b !== a && hypot(b.x - a.x, b.z - a.z) < reach && !haveMet(a.id, b.id));
        view.project(a.x, 0, a.z, p); if (!pool.length || p[0] < 0 || p[0] > view.W || p[1] < 60 || p[1] > view.H) continue;
        return [a, pool[floor(rnd() * pool.length)]];
      }
      return null;
    },
    /** Everyone up in the air, out from the middle, and into new groups. */
    shake(cx, cz) {
      for (const a of crowd) {
        const x = a.x - cx, z = a.z - cz, d = hypot(x, z) || 1, k = 1 + rnd() * 2.2;
        a.kick = [x / d * k + (rnd() - .5) * 4, z / d * k + (rnd() - .5) * 4, 7 + rnd() * 5.5, (rnd() < .5 ? -1 : 1) * PI * 2 * (rnd() < .3 ? 2 : 1)];
        a.hopAt = time + .02 + d * .028; a.hold = 0; a.stay = .9 + rnd() * .8;
      }
      you.kick = [you.vx, you.vz, 9.5, PI * 4]; you.hopAt = time + .01;
    },
  };
}
