// Small helpers for the pages.
export const $ = (id) => document.getElementById(id);
export function el(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k) => k != null && k !== '')); return e; }
export function btn(text, fn, cls = 'b') { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }
export function link(text, href, cls = 'b', out) { const a = el('a', cls, text); a.href = href; if (out) { a.target = '_blank'; a.rel = 'noopener'; } return a; }
export const num = (n) => Number(n || 0).toLocaleString('en-US');
export const sol = (v) => (v == null ? '\u2013' : (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(1) : v.toFixed(3)) + ' SOL');
export const usd = (v) => (v == null ? '\u2013' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + v.toFixed(v < 1 ? 4 : 0));
export function span(ms) { const m = Math.max(0, Math.round(ms / 60000)); return m < 1 ? 'under a minute' : m < 60 ? m + ' min' : m < 2880 ? Math.floor(m / 60) + ' h ' + (m % 60 ? (m % 60) + ' min' : '') : Math.round(m / 1440) + ' days'; }
export const ago = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? Math.round(s) + 's' : s < 3600 ? Math.round(s / 60) + 'm' : s < 86400 ? Math.round(s / 3600) + 'h' : s < 7776000 ? Math.round(s / 86400) + 'd' : s < 63072000 ? Math.round(s / 2592000) + 'mo' : Math.floor(s / 31536000) + 'y'; };

export const cash = (v) => (v == null ? '\u2013' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2) + 'M' : v >= 1e4 ? '$' + Math.round(v / 1e3) + 'K' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + Math.round(v));
export function price(v) { if (v == null) return '\u2013'; if (v >= 1) return '$' + v.toFixed(2); const z = Math.floor(-Math.log10(v)); return '$' + v.toFixed(Math.min(14, z + 3)); }
export const pct = (v) => (v == null ? '\u2013' : (v > 0 ? '+' : v < 0 ? '\u2212' : '') + (Math.abs(v) >= 1000 ? num(Math.round(Math.abs(v))) : Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0)) + '%');
export const times = (v) => (v == null ? '\u2013' : (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + 'x');
export const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// Steel unless somebody chooses otherwise.
export function theme(set) { let t = 'steel'; try { if (set) localStorage.setItem('pad:theme', set); t = localStorage.getItem('pad:theme') || t; } catch (e) { /* private window */ } const use = t === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'steel') : t; if (use === 'light' || use === 'blue') document.documentElement.dataset.theme = use; else delete document.documentElement.dataset.theme; return t; }
