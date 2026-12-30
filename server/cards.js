'use strict';
// Link previews (1200 x 630), drawn in plain JS, with letters from assets/atlas.json.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { encodePng } = require('./png');

const ASSETS = path.join(__dirname, '..', 'assets'), RAW = JSON.parse(fs.readFileSync(path.join(ASSETS, 'atlas.json'), 'utf8')), FONT = {};
for (const k of Object.keys(RAW)) FONT[k] = Object.assign({}, RAW[k], { a: zlib.gunzipSync(Buffer.from(RAW[k].data, 'base64')) });
const W = 1200, H = 630, INK = [20, 23, 26], DIM = [49, 55, 61], PLATE = [214, 219, 223], GREEN = [4, 69, 42], RED = [132, 23, 13], HEAT = [[176, 97, 15], [124, 36, 130], [28, 63, 180]];

const glyph = (f, ch) => f.glyphs[ch.codePointAt(0)] || f.glyphs[63];
const measure = (font, s, k) => [...s].reduce((w, ch) => w + glyph(FONT[font], ch)[2] * k, 0);
function draw(px, font, s, x, y, k, col, alpha = 1) {
  const f = FONT[font];
  for (const ch of s) {
    const [gx, gw, adv] = glyph(f, ch), w = Math.ceil(gw * k), h = Math.ceil(f.H * k), n = Math.max(1, Math.round(1 / k));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = Math.round(x - f.pad * k) + i, Y = Math.round(y) + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      let a = 0, c = 0;
      for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) { const sx = gx + Math.floor((i + u / n) / k), sy = Math.floor((j + v / n) / k); if (sx < gx + gw && sy < f.H) a += f.a[sy * f.W + sx]; c++; }
      a = a / c / 255 * alpha; if (a <= 0) continue;
      const o = (Y * W + X) * 3; for (let q = 0; q < 3; q++) px[o + q] = px[o + q] * (1 - a) + col[q] * a;
    }
    x += adv * k;
  }
  return x;
}
const fitK = (font, s, max, want) => Math.min(want, max / Math.max(1, measure(font, s, 1)));
const rect = (px, x0, y0, w, h, c) => { for (let y = Math.max(0, y0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0); x < Math.min(W, x0 + w); x++) { const o = (y * W + x) * 3; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; } };
function dot(px, cx, cy, r, c) { for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const a = Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - cx, y - cy))); if (!a) continue; const o = (y * W + x) * 3; for (let q = 0; q < 3; q++) px[o + q] = px[o + q] * (1 - a) + c[q] * a; } }
// The colours steel turns as it heats, from left to right.
const heat = (x) => { const k = Math.max(0, Math.min(1.999, (x - 60) / 1080 * 2)), i = Math.floor(k); return HEAT[i].map((v, q) => v + (HEAT[i + 1][q] - v) * (k - i)); };
function trace(px, pts, r) { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) || 1; for (let k = 0; k <= n; k++) dot(px, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, r, heat(a[0] + (b[0] - a[0]) * k / n)); } }
function plot(line, x, y, w, h) { const T = Math.max(1, line[line.length - 1][0]), v = line.map((p) => p[1]), lo = Math.min(...v, 0.9), hi = Math.max(...v, 1.1); return { pts: line.map((p) => [x + p[0] / T * w, y + h - (p[1] - lo) / (hi - lo) * h]), one: y + h - (1 - lo) / (hi - lo) * h }; }
// The logo, 72 pixels square, as drawn by tools/make-logo.py.
const LOGO = fs.readFileSync(path.join(ASSETS, 'logo.rgba'));
function logo(px, x, y) { for (let j = 0; j < 72; j++) for (let i = 0; i < 72; i++) { const s = (j * 72 + i) * 4, o = ((y + j) * W + x + i) * 3, a = LOGO[s + 3] / 255; for (let q = 0; q < 3; q++) px[o + q] = px[o + q] * (1 - a) + LOGO[s + q] * a; } }
function sheet(host) { const px = Buffer.alloc(W * H * 3); const S = [[0, 178], [0.34, 224], [0.64, 184], [1, 208]]; for (let y = 0; y < H; y++) { const n = ((Math.sin(y * 91.7) * 4375.85) % 1) * 5; for (let x = 0; x < W; x++) { const f = Math.round((x / W * 0.8 + y / H * 0.2) * 150) / 150, i = f < 0.34 ? 0 : f < 0.64 ? 1 : 2, v = S[i][1] + (S[i + 1][1] - S[i][1]) * (f - S[i][0]) / (S[i + 1][0] - S[i][0]) + n, o = (y * W + x) * 3; px[o] = v - 4; px[o + 1] = v + 1; px[o + 2] = v + 6; } } logo(px, 60, 24); draw(px, 'bold', 'AlphaPad', 148, 40, 1, INK); draw(px, 'bold', host, W - 60 - measure('bold', host, 0.7), 48, 0.7, DIM); return px; }
const usd = (v) => (v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v));
const DEMO = [[0, 1], [4, 1.05], [8, 0.96], [13, 1.2], [18, 1.12], [24, 1.5], [30, 1.42], [36, 2], [42, 2.6], [47, 2.3], [53, 2.9], [60, 3.4]];
function siteCard({ host }) {
  const px = sheet(host), p = plot(DEMO, 60, 390, 1080, 170); trace(px, p.pts, 5); dot(px, ...p.pts[0], 13, INK); dot(px, ...p.pts[0], 7, PLATE); dot(px, ...p.pts[p.pts.length - 1], 13, HEAT[2]);
  const a = 'Everybody calls coins.', b = 'Here it\u2019s on the record.', k = Math.min(fitK('black', a, 1080, 1), fitK('black', b, 1080, 1)); draw(px, 'black', a, 60, 130, k, INK); draw(px, 'black', b, 60, 130 + 100 * k * 1.15, k, INK); return encodePng(px, W, H);
}
function callCard({ host, who, s, mc0, at, peak, now, up, dev, ex, line }) {
  const px = sheet(host); draw(px, 'bold', who + ' called', 60, 118, 0.95, DIM); draw(px, 'black', '$' + s, 60, 158, fitK('black', '$' + s, 1080, 1.05), INK);
  if (line && line.length > 1) { const p = plot(line, 60, 318, 1080, 110); for (let x = 60; x < 1140; x += 16) rect(px, x, Math.round(p.one), 8, 2, DIM); trace(px, p.pts, 4); dot(px, ...p.pts[0], 11, INK); dot(px, ...p.pts[0], 6, PLATE); dot(px, ...p.pts[p.pts.length - 1], 11, HEAT[2]); }
  [['Called at', usd(mc0), INK], ['Peak', peak, GREEN], ['Now', now, up ? GREEN : RED]].forEach(([l, v, c], i) => { const x = 60 + i * 370; draw(px, 'bold', l, x, 456, 0.7, DIM); draw(px, 'black', v, x, 484, fitK('black', v, 340, 0.66), c); });
  draw(px, 'bold', ex ? 'Example. Not a real coin.' : dev ? 'They launched this coin themselves.' : new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) + '. Calls can\u2019t be edited or deleted.', 60, 572, 0.66, DIM); return encodePng(px, W, H);
}
module.exports = { siteCard, callCard };
