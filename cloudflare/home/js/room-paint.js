// Everything printed in the room: names on badges, the big digits, the words on the floor. Drawn once to canvases.
// Colour channels are used as masks (red = name, green = role), so the shader can tint and light them.
import { people } from './data.js';
import { fit } from './room-view.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); return [c, g]; };
export const CELL = { w: 256, h: 112, cols: 8 };

export async function fonts() {
  const all = people.map(p => p.name + p.role).join('') + '0123456789 Goal reached.connections tracked';
  await Promise.race([Promise.all(['900 40px "Archivo Wide"', '800 40px "Archivo Wide"', '600 20px "Plex"'].map(f => document.fonts.load(f, all).catch(() => {}))), new Promise(r => setTimeout(r, 2500))]);
}

/** Name and role of everyone, one small cell each. */
export function badgeSheet(n) {
  const rows = Math.ceil(n / CELL.cols), [c, g] = canvas(CELL.w * CELL.cols, rows > 9 ? 2240 : 1024);
  g.globalCompositeOperation = 'lighter'; g.textBaseline = 'alphabetic'; g.letterSpacing = '-1.5px';
  for (let i = 0; i < n; i++) {
    const x = i % CELL.cols * CELL.w + 16, y = Math.floor(i / CELL.cols) * CELL.h;
    g.fillStyle = '#f00'; fit(g, people[i].name, 800, 60, CELL.w - 32); g.fillText(people[i].name, x, y + 54);
    g.fillStyle = '#0f0'; fit(g, people[i].role, 600, 33, CELL.w - 32, 'Plex'); g.fillText(people[i].role, x, y + 95);
  }
  return c;
}

/** The visitor's badge: reprinted on every letter. */
export function youSheet() {
  const [c, g] = canvas(512, 224);
  return { canvas: c, print(name) {
    g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 512, 224); g.globalCompositeOperation = 'lighter';
    g.letterSpacing = '-4px'; g.fillStyle = '#f00'; const s = fit(g, name || 'You', 900, 150, 440); g.fillText(name || 'You', 32, 70 + s * .36);
    g.letterSpacing = '0px'; g.fillStyle = '#0f0'; g.font = '600 56px "Plex"'; g.fillText('Guest', 34, 192);
  } };
}

/** 0 to 9 at one height. widths are in cap heights; cell 10 is empty. */
export function digitSheet(size) {
  const cw = Math.round(size * 1.45), ch = Math.round(size * 1.15), [c, g] = canvas(cw * 4, ch * 3), widths = [];
  g.font = `900 100px "Archivo Wide"`; const cap = g.measureText('H').actualBoundingBoxAscent;
  g.font = `900 ${100 * size / cap}px "Archivo Wide"`; g.fillStyle = '#fff';
  for (let i = 0; i < 10; i++) {
    const m = g.measureText(i), w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
    g.fillText(i, i % 4 * cw + (cw - w) / 2 + m.actualBoundingBoxLeft, Math.floor(i / 4) * ch + (ch + size) / 2);
    widths.push(w / size);
  }
  widths.push(0);
  return { canvas: c, widths, cw: cw / size, ch: ch / size };
}

/** "Goal reached." as big as the number's little sister: one line, or two on a phone. wide, tall in cap heights. */
export function goalWords(phone) {
  const lines = phone ? ['Goal', 'reached.'] : ['Goal reached.'], cap = phone ? 170 : 190, m = document.createElement('canvas').getContext('2d');
  m.font = '900 100px "Archivo Wide"'; const font = `900 ${100 * cap / m.measureText('H').actualBoundingBoxAscent}px "Archivo Wide"`; m.font = font; m.letterSpacing = '-4px';
  const w = Math.ceil(Math.max(...lines.map(l => m.measureText(l).width))) + 24, row = Math.round(cap * 1.34), [c, g] = canvas(w, row * lines.length);
  g.font = font; g.letterSpacing = '-4px'; g.fillStyle = '#fff'; g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, w / 2, row * i + (row + cap) / 2 + 4));
  return { canvas: c, shape: w / (row * lines.length) };
}

/** Words painted on the floor under the number. */
export function floorWords() {
  const h = 72, [c, g] = canvas(2048, h); let w = 2048, was = '';
  /** wide: how many times wider than tall the strip looks on screen, so the letters keep their shape. */
  return { canvas: c, print(right = was, wide) {
    was = right; if (wide) c.width = w = Math.min(4096, Math.round(h * wide));
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textBaseline = 'middle';
    g.font = '600 44px "Plex"'; g.textAlign = 'left'; g.fillText('connections tracked', 2, h / 2);
    g.textAlign = 'right'; g.fillText(right, w - 2, h / 2);
  } };
}
