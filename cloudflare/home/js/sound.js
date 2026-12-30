// The page's sounds. No files: each one is worked out sample by sample the first time it's needed, then replayed.
// Off until the visitor turns it on, and never remembered.
const PEAK = .15;                           // about -18 dBFS once it has been through the bus
const VOICES = 16;                          // most sounds at once
const GAP = { tap: .09, connect: .045, clack: .05, peel: .07, stick: .05, tick: .022, print: .5 };   // seconds between two of a kind
const LEVEL = { peel: .62, tick: .7, print: .5, connect: .9 };   // hissy or frequent ones sit lower
const SCALE = [0, 2, 4, 7, 9];              // major pentatonic, so any two notes agree
const NOTES = 12, LOW = 196;                // from G3 up

/* ---- Small pieces ---- */
const { sin, cos, exp, PI, random, max, min, abs, round } = Math;
const hiss = () => random() * 2 - 1;
/** Second-order filter as a function of one sample. type: 'lp' | 'bp' | 'hp' */
function filter(type, sr, f, q = .7) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2;
  const set = f => {
    const w = 2 * PI * min(f, sr * .45) / sr, c = cos(w), al = sin(w) / (2 * q), a0 = 1 + al;
    if (type === 'lp') { b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; }
    else if (type === 'hp') { b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; }
    else { b0 = al / a0; b1 = 0; b2 = -al / a0; }
    a1 = -2 * c / a0; a2 = (1 - al) / a0;
  };
  set(f);
  const run = x => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  run.set = set;
  return run;
}
/** Adds a struck object: a few ringing tones that die at their own speed. modes = [[Hz, seconds to die, level]] */
function strike(d, sr, at, modes, level = 1) {
  const s = round(at * sr);
  for (const [f, t, g] of modes) {
    const n = min(d.length - s, round(t * 6 * sr)), w = 2 * PI * f / sr;
    for (let i = 0; i < n; i++) d[s + i] += level * g * sin(w * i) * exp(-i / (t * sr)) * min(1, i / (sr * .0006));
  }
}
/** Adds a puff of filtered noise. */
function puff(d, sr, at, type, f, q, t, level) {
  const s = round(at * sr), n = min(d.length - s, round(t * 6 * sr)), flt = filter(type, sr, f, q);
  for (let i = 0; i < n; i++) d[s + i] += level * flt(hiss()) * exp(-i / (t * sr)) * min(1, i / (sr * .0004));
}

/* ---- The sounds: [seconds, draw(samples, rate, step)] ---- */
const MAKE = {
  // A knuckle on wood, then two soft mallet notes, a fourth apart: the phone read the badge.
  tap: [.42, (d, sr) => {
    strike(d, sr, 0, [[205, .02, 1], [430, .012, .5], [910, .006, .25]], .9); puff(d, sr, 0, 'bp', 1300, .8, .004, .7);
    for (const [at, f, g] of [[.045, 880, .34], [.115, 1174.7, .42]]) strike(d, sr, at, [[f, .055, 1], [f * 2.01, .02, .18], [f * 3.98, .009, .16]], g);
  }],
  // A short plucked string (Karplus-Strong), damped like a felt pick.
  connect: [.95, (d, sr, step) => {
    const f = LOW * 2 ** ((12 * Math.floor(step / 5) + SCALE[step % 5]) / 12), period = sr / f - .45, n = Math.floor(period), frac = period - n;
    // The string starts as a triangle pulled up a third of the way along, plus a little scratch from the pick.
    const soft = filter('lp', sr, 260 + f * 1.5, .6), at = .3;
    const line = Float32Array.from({ length: n + 1 }, (_, i) => { const x = i / (n + 1); return (x < at ? x / at : (1 - x) / (1 - at)) - .5 + soft(hiss()) * .5; });
    const keep = 10 ** (-3 / (f * .8));                                  // dies in about 0.8 s at any pitch
    let p = 0, last = 0;
    for (let i = 0; i < d.length; i++) {
      const a = line[p], b = line[(p + 1) % (n + 1)], v = a + (b - a) * (1 - frac);
      d[i] = v * min(1, i / (sr * .001)); line[p] = (v * .55 + last * .45) * keep; last = v; p = (p + 1) % (n + 1);
    }
    strike(d, sr, 0, [[f * .5 + 90, .012, .5]], .25);
  }],
  // Hard plastic meets a metal clip, bounces once.
  clack: [.22, (d, sr) => {
    for (const [at, g] of [[0, 1], [.031, .42], [.052, .16]]) {
      strike(d, sr, at, [[640, .009, .6], [1480, .011, .8], [2350, .008, .6], [3720, .006, .35], [5230, .022, .1], [7110, .018, .06]], g);
      puff(d, sr, at, 'bp', 2600, .7, .003, g * .9);
    }
  }],
  // Glue letting go: many tiny snaps that speed up and brighten.
  peel: [.2, (d, sr) => {
    const f = filter('bp', sr, 1100, .8), low = filter('hp', sr, 500);
    let grain = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length; if (i % 64 === 0) f.set(1100 + 3000 * t * t);
      if (random() < (90 + 520 * t) / sr) grain = .5 + random() * .7;
      grain *= exp(-1 / (sr * .0016));
      d[i] = low(f(hiss() * (grain + .12))) * min(1, t * 9) * (1 - t) ** .8;
    }
  }],
  // A thumb pressing a sticker flat.
  stick: [.19, (d, sr) => {
    let ph = 0;
    for (let i = 0; i < d.length; i++) { const t = i / sr; ph += 2 * PI * (72 + 95 * exp(-t / .016)) / sr; d[i] = sin(ph) * exp(-t / .033) * min(1, t / .0015); }
    puff(d, sr, 0, 'lp', 620, .6, .011, 1.3); puff(d, sr, .004, 'bp', 1900, .7, .004, .22);
  }],
  // One card edge.
  tick: [.045, (d, sr) => { puff(d, sr, 0, 'bp', 3100, .9, .0022, 1); strike(d, sr, 0, [[780, .004, .35], [1650, .003, .3]], .8); }],
  // A receipt printer made of paper: a run of ticks over a faint feed, then the tear.
  print: [1.06, (d, sr) => {
    const feed = filter('bp', sr, 1700, .5);
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = feed(hiss()) * .09 * min(1, t * 25) * min(1, max(0, .93 - t) * 25); }
    for (let k = 0, at = .012; at < .9; k++) { puff(d, sr, at, 'bp', 2500 + (k % 4) * 260 + random() * 200, 1, .0024, .62 + (k % 4 ? 0 : .3) + random() * .12); strike(d, sr, at, [[560 + (k % 2) * 90, .004, .4]], .5); at += .0245 + random() * .003; }
    puff(d, sr, .945, 'bp', 3400, .7, .016, .55);
  }],
};

/** Works on a live or an offline context (the offline one is how the levels are checked). */
export function engine(ac) {
  const made = new Map(), last = {}, live = [];
  // Quiet sounds pass untouched; a pile-up is held down, and the curve at the end can't go past -10 dBFS.
  const bus = ac.createGain(), squash = ac.createDynamicsCompressor(), trim = ac.createGain(), limit = ac.createWaveShaper();
  squash.threshold.value = -17; squash.knee.value = 4; squash.ratio.value = 6; squash.attack.value = .002; squash.release.value = .12;
  trim.gain.value = 10 ** (-17 * (1 - 1 / 6) * .6 / 20);                  // takes back the make-up gain browsers add
  limit.curve = Float32Array.from({ length: 1025 }, (_, i) => { const x = i / 512 - 1; return .32 * Math.tanh(x / .32); });
  bus.connect(squash).connect(trim).connect(limit).connect(ac.destination);

  function buffer(name, step) {
    const key = name + step; if (made.has(key)) return made.get(key);
    const [len, draw] = MAKE[name], sr = ac.sampleRate, b = ac.createBuffer(1, Math.ceil(len * sr), sr), d = b.getChannelData(0);
    draw(d, sr, step);
    let top = 0; for (const v of d) top = max(top, abs(v));
    const end = round(sr * .012);
    for (let i = 0; i < d.length; i++) d[i] *= PEAK * (LEVEL[name] || 1) / top * min(1, (d.length - 1 - i) / end);
    made.set(key, b); return b;
  }
  return {
    bus,
    play(name, { pitch = .5, gain = 1 } = {}, when = ac.currentTime) {
      if (!MAKE[name] || when - (last[name] ?? -9) < GAP[name]) return false;
      while (live.length && live[0].end <= when) live.shift();
      if (live.length >= VOICES) live.shift().g.gain.setTargetAtTime(0, when, .006);   // the oldest makes room
      last[name] = when; pitch = max(0, min(1, pitch));
      const note = name === 'connect', s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = buffer(name, note ? round(pitch * (NOTES - 1)) : 0);
      s.playbackRate.value = note ? 2 ** ((random() - .5) * 10 / 1200) : (.86 + .28 * pitch) * (1 + (random() - .5) * .05);
      g.gain.value = min(1.5, gain) * (.9 + random() * .1);
      s.connect(g).connect(bus); s.start(when);
      live.push({ g, end: when + s.buffer.duration / s.playbackRate.value }); live.sort((a, b) => a.end - b.end);
      return true;
    },
  };
}

const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
let ac, eng;
export const sound = {
  supported: !!Ctx, on: false,
  toggle() {
    if (!Ctx) return false;
    if (!ac) {
      ac = new Ctx({ latencyHint: 'interactive' }); eng = engine(ac);
      document.addEventListener('visibilitychange', () => { if (document.hidden) ac.suspend(); else if (sound.on) ac.resume(); });
    }
    sound.on = !sound.on;
    if (sound.on) { ac.resume(); eng.bus.gain.cancelScheduledValues(0); eng.bus.gain.value = 1; eng.play('tap', {}, ac.currentTime + .06); }
    else { eng.bus.gain.setTargetAtTime(0, ac.currentTime, .015); setTimeout(() => { if (!sound.on) ac.suspend(); }, 120); }
    return sound.on;
  },
  play(name, opts) { if (sound.on && ac.state === 'running') eng.play(name, opts); },
};
