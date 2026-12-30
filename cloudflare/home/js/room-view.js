// The camera and the badge shape, shared by the 3D room and the still picture so both show the same scene.
// World: floor is y = 0, x goes right, z comes toward the viewer. One badge is 1 unit wide.
export const CARD = { w: 1, h: 1.32, r: .085, t: .045, lean: .36, sx: -.25, sy: .3, sr: .165 };
export const LIGHT = [-.74, .62, .3];                                // points toward the key light

export function makeView(W, H) {
  const phone = W < 700, pitch = phone ? .9 : .84, fov = phone ? .66 : .6;
  const unit = phone ? Math.max(42, W / 9.1) : Math.max(44, Math.min(W / 25, H / 14));
  const f = H / 2 / Math.tan(fov / 2), D = f / unit, S = Math.sin(pitch), C = Math.cos(pitch), cy = D * S, cz = D * C;
  return {
    W, H, phone, pitch, fov, unit, D, cy, cz,
    /** World to screen: out = [x, y, px per unit there]. */
    project(x, y, z, out = []) {
      const ry = y - cy, rz = z - cz, d = -ry * S - rz * C;
      out[0] = W / 2 + f * x / d; out[1] = H / 2 - f * (ry * C - rz * S) / d; out[2] = f / d; return out;
    },
    /** Screen to floor: out = [x, z]. */
    floor(sx, sy, out = []) {
      const u = (H / 2 - sy) / f, dy = -S + u * C, dz = -C - u * S, k = cy / Math.max(.05, -dy);
      out[0] = (sx - W / 2) / f * k; out[1] = cz + dz * k; return out;
    },
  };
}

/** A point on a badge (badge space, feet at 0) to world. Must match place() in room-gl.js. */
export function place(a, x, y, z, out = []) {
  x *= a.s; y *= a.s; z *= a.s;
  const cr = Math.cos(a.roll), sr = Math.sin(a.roll), cw = Math.cos(a.yaw + a.spin), sw = Math.sin(a.yaw + a.spin), cl = Math.cos(a.lean), sl = Math.sin(a.lean);
  const x1 = x * cr - y * sr, y1 = x * sr + y * cr, x2 = x1 * cw + z * sw, z2 = -x1 * sw + z * cw;
  out[0] = a.x + x2; out[1] = a.y + (a.lift || 0) + y1 * cl + z2 * sl; out[2] = a.z - y1 * sl + z2 * cl; return out;
}

/** Odometer: per wheel [digit now, next digit, how far between]. 10 = blank, for leading zeros. */
export function reels(v) {
  v = Math.max(0, v);
  const out = []; let turn = v - Math.floor(v);
  for (let i = 0, p = 1; i < 3; i++, p *= 10) {
    const n = Math.floor(v / p + 1e-9), a = n % 10;
    out.unshift([i && !n ? 10 : a, (a + 1) % 10, turn]);
    if (a !== 9) turn = 0;                                            // a wheel moves only while all those after it pass 9
  }
  return out;
}

/** Shrinks text to fit a width. */
export function fit(c, text, weight, size, width, family = 'Archivo Wide') {
  c.font = `${weight} ${size}px "${family}"`;
  const w = c.measureText(text).width;
  if (w > width) c.font = `${weight} ${size = size * width / w}px "${family}"`;
  return size;
}

/** Where the number and its goal line lie on the floor, worked out from the space the words leave (px). */
export function floorPlan(view, top, bottom) {
  const line = view.phone ? 48 : 60, nb = bottom - line, nt = top, W = view.W;
  const z0 = view.floor(W / 2, nt)[1], z1 = view.floor(W / 2, nb)[1], px = view.project(0, 0, z1)[2];
  const wide = Math.min(W * (view.phone ? .895 : .9), 1800) / px;          // widest the number may get
  return { z0, z1, wide, half: wide / 2, l0: view.floor(0, nb + 12)[1], l1: view.floor(0, nb + (view.phone ? 18 : 20))[1], t0: view.floor(0, nb + (view.phone ? 24 : 27))[1], t1: view.floor(0, nb + line)[1] };
}
/** While the goal is celebrated the number shares its floor with two words: it steps back (k = 1) and they roll in below it. */
export function banner(view, plan, shape, k) {
  const D = plan.z1 - plan.z0, part = view.phone ? .52 : .42, z0 = plan.z1 - D * part, z1 = plan.z1 - D * .015, px = view.project(0, 0, (z0 + z1) / 2)[2];
  const tall = view.project(0, 0, z1)[1] - view.project(0, 0, z0)[1];
  return { z0, z1, half: Math.min(plan.half * .98, tall / px * shape * .5), foot: plan.z1 - D * (part + .05) * k, deep: D * (1 - (part + .05) * k), across: 1 - (view.phone ? 0 : .22) * k };
}
/** Width (in cap heights) of the number shown, with wheels part way through. */
export function numberWidth(r, widths, gap) {
  let w = 0; const out = r.map(([a, b, f]) => { const e = f * f * (3 - 2 * f), cw = widths[a] * (1 - e) + widths[b] * e; w += cw + (a === 10 ? gap * e : gap); return cw; });
  return [w - gap, out];
}
