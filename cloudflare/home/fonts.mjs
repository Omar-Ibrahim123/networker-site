// Makes the page's two font files from the full ones (run by hand, only when the character set changes):
//   npm i --no-save @fontsource-variable/archivo @fontsource/ibm-plex-sans subset-font && node home/fonts.mjs
// Archivo is pinned to its widest cut, so the browser and canvas drawings always agree on letter widths.
import subset from 'subset-font';
import { readFileSync, writeFileSync } from 'node:fs';
const from = process.env.FONTS || 'node_modules';
let text = '';
for (let c = 32; c < 127; c++) text += String.fromCharCode(c);
for (let c = 160; c < 383; c++) text += String.fromCharCode(c);
text += '\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u20ac\u2122';
const jobs = [
  ['@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2', 'archivo-wide.woff2', { variationAxes: { wdth: 125, wght: { min: 600, max: 900 } } }],
  ['@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2', 'plex-400.woff2', {}],
  ['@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2', 'plex-600.woff2', {}],
];
for (const [src, out, opt] of jobs) {
  const buf = await subset(readFileSync(`${from}/${src}`), text, { targetFormat: 'woff2', ...opt });
  writeFileSync(`public/fonts/${out}`, buf);
  console.log(out, buf.length);
}
