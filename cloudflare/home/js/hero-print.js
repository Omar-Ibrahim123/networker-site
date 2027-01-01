// What's printed on the badge, drawn once per size so it stays sharp. Coordinates: badge units (300 wide), centre at 0,0, y down.
const INK = '#14201A', YELLOW = '#F2C230';
const WAVE = ['M6 8.5a6 6 0 0 1 0 7', 'M10 6a10 10 0 0 1 0 12', 'M14 3.5a14 14 0 0 1 0 17'];

export const fontsReady = () => Promise.all([['900 40px "Archivo Wide"', 'Omar Ibrahim'], ['850 40px "Archivo Wide"', 'NetWorker'], ['400 18px "Plex"', 'Founder, NetWorker']]
  .map(([font, text]) => document.fonts.load(font, text).catch(() => {})));      // a font that won't load is no reason to lose the badge

function sheet(w, h, k) {
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d'); g.scale(c.width / w, c.height / h); g.translate(w / 2, h / 2);
  return [c, g];
}
function wave(g, x, y, s, colour) {
  g.save(); g.translate(x, y); g.scale(s, s); g.translate(-12.6, -12); g.strokeStyle = colour; g.lineWidth = 2.5; g.lineCap = 'round';
  WAVE.forEach(d => g.stroke(new Path2D(d))); g.restore();
}
function words(g, t, x, y, font, track, fit) {
  g.font = font; if ('letterSpacing' in g) g.letterSpacing = track + 'px';
  g.save(); g.translate(x, y); if (fit) { const k = fit / (g.measureText(t).width - track); g.scale(k, k); } g.fillText(t, 0, 0); g.restore();
}

export const CARD = { w: 276, h: 372, y: 12 };       // the paper inside the holder; y = its centre below the holder's
/** Where the sticker is on the badge, y down. About an inch across on a 4-inch badge. hero.html and .hero-tap in hero.css match it. */
export const SPOT = { x: -84, y: 137, r: 32 };

export function front(k, qr) {
  const [c, g] = sheet(CARD.w, CARD.h, k); g.translate(0, -CARD.y);
  g.fillStyle = '#FBFBF9'; g.fillRect(-150, -210, 300, 420);
  g.fillStyle = INK;
  words(g, 'NetWorker', -116, -134, '850 17px "Archivo Wide"', -.3);
  words(g, 'Omar', -118, -70, '900 50.5px "Archivo Wide"', -2);
  words(g, 'Ibrahim', -118, -22, '900 50.5px "Archivo Wide"', -2);
  words(g, 'Founder, NetWorker', -116, 12, '400 18px "Plex"', 0);
  g.save(); g.translate(40, 98); g.scale(3.71, 3.71); g.fill(new Path2D(qr)); g.restore();
  // The sticker's shadow on the paper, seen through the clear front.
  for (const [dx, dy, b, a] of [[-4, 4, 7, .3], [-1.500, 1.500, 3, .4]]) { g.save(); g.shadowColor = `rgba(20,26,20,${a})`; g.shadowBlur = b * k; g.shadowOffsetX = (1000 + dx) * k; g.shadowOffsetY = dy * k; g.beginPath(); g.arc(SPOT.x - 1000, SPOT.y, SPOT.r - .5, 0, 7); g.fill(); g.restore(); }
  return c;
}
export function back(k) {
  const [c, g] = sheet(CARD.w, CARD.h, k); g.translate(0, -CARD.y);
  g.fillStyle = YELLOW; g.fillRect(-150, -210, 300, 420);
  wave(g, 0, -20, 7.4, INK);
  g.fillStyle = INK; g.textAlign = 'center'; words(g, 'NetWorker', 0, 128, '850 34px "Archivo Wide"', -1);
  return c;
}
export function sticker(k) {
  const [c, g] = sheet(96, 96, k);
  g.fillStyle = YELLOW; g.fillRect(-48, -48, 96, 96); wave(g, 0, 0, 2.42, INK);
  return c;
}
/** One repeat of the lanyard's print, white on black: 176 long, 28 across. */
export function ribbon(k) {
  const [c, g] = sheet(176, 28, k);
  g.fillStyle = '#000'; g.fillRect(-90, -20, 180, 40); g.fillStyle = '#fff';
  words(g, 'NetWorker', -52, 5.6, '850 16.500px "Archivo Wide"', -.2); wave(g, -70, 0, .92, '#fff');
  return c;
}
