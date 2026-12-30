// How coins, calls and votes are drawn. Every card is redrawn in place when new numbers arrive.
import { el, btn, link, num, cash, price, pct, times, ago } from './ui.js';
import { post } from './net.js';
export const D = { coins: {}, calls: {}, votes: {}, me: null };
export const act = { coin() {}, who() {}, say() {}, toast() {}, join() {} };
export const take = (d) => { Object.assign(D.coins, d.coins || {}); Object.assign(D.calls, d.calls || {}); Object.assign(D.votes, d.votes || {}); };
const hue = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export function face(n, cls = 'face') { const f = el('span', cls, (n.startsWith('guest-') ? '?' : n[0]).toUpperCase()); f.style.setProperty('--h', hue(n)); f.setAttribute('aria-hidden', 'true'); return f; }
export function logo(c) { const f = face(c.s || '?', 'logo'); if (c.img) { const i = new Image(); i.alt = ''; i.referrerPolicy = 'no-referrer'; i.loading = 'lazy'; i.onload = () => f.replaceChildren(i); i.src = c.img; } return f; }
export const move = (v, label) => { const s = el('span', v > 0 ? 'up' : v < 0 ? 'down' : '', pct(v)); return label ? el('span', 'mv', label + ' ', s) : s; };
const tone = (x) => (x >= 1.005 ? 'up' : x < 0.995 ? 'down' : '');
const fact = (k, v, t) => { const d = el('div', '', el('dt', '', k), el('dd', '', v)); if (t) d.title = t; return d; };
export const facts = (...l) => el('dl', 'facts', ...l.filter(Boolean).map((x) => fact(...x)));

// What the chain says about it. Unknown is said out loud and never shown as fine.
export function checks(c) {
  const s = c.safe, r = []; if (!s) return [['ask', 'Safety checks haven\u2019t come back yet']];
  r.push(s.mint === null ? ['ask', 'Couldn\u2019t check whether more can be minted'] : s.mint ? ['bad', 'The creator can still mint more'] : ['ok', 'No more can be minted']); r.push(s.freeze === null ? ['ask', 'Couldn\u2019t check whether wallets can be frozen'] : s.freeze ? ['bad', 'The creator can freeze your wallet\u2019s tokens'] : ['ok', 'Wallets can\u2019t be frozen']);
  r.push(s.top10 == null ? ['ask', 'Couldn\u2019t read the biggest holders'] : [s.top10 > 40 ? 'bad' : s.top10 > 25 ? 'ask' : 'ok', 'Top 10 wallets hold ' + s.top10.toFixed(0) + '%']); if (c.liq != null && c.mc && c.liq / c.mc < 0.03) r.push(['bad', 'Very little liquidity for its size, so selling could be hard']); return r;
}
export function votes(mint) {
  const w = el('div', 'votes'), draw = () => {
    const v = D.votes[mint] || { in: 0, watch: 0, pass: 0, held: 0, v: {} }, mine = D.me && v.v[D.me.id];
    w.replaceChildren(...[['in', 'I\u2019m in', v.in], ['watch', 'Watching', v.watch], ['pass', 'Passing', v.pass]].map(([k, n, c]) => { const b = btn('', async (e) => { e.stopPropagation(); const r = await post('vote', { mint, v: k }); if (r.error) return act.toast(r.error); D.votes[mint] = r.votes; redraw(); }, 'vote ' + k); b.append(n, el('b', '', num(c))); b.setAttribute('aria-pressed', mine === k); return b; }));
  }; w.redraw = draw; w.dataset.live = '1'; draw(); return w;
}
const open = (mint, node, label) => { const b = btn('', () => act.coin(mint), 'open'); b.append(node); b.setAttribute('aria-label', label); return b; };
const name = (c) => el('span', 'cn', el('b', '', '$' + c.s), el('small', '', c.name));
export const flags = (c) => [c.demo ? el('span', 'flag', 'Example') : null, c.devnet ? el('span', 'flag', 'Test coin') : null, c.launched ? el('span', 'flag', c.launched.site ? 'Official AlphaPad coin' : 'Launched here' + (c.launched.n ? ' by ' + c.launched.n : '')) : null].filter(Boolean);

export function coinCard(mint) {
  const a = el('article', 'coin'), v = votes(mint), top = el('div');
  a.redraw = () => {
    const c = D.coins[mint]; if (!c) { top.replaceChildren(el('p', 'dim', 'Numbers for this coin aren\u2019t available right now.')); return; } const bad = checks(c).filter((x) => x[0] === 'bad');
    const mc = el('span', 'mc', el('b', '', cash(c.mc)), c.mc ? move(c.c24) : null);
    top.replaceChildren(open(mint, el('span', 'head', logo(c), name(c), mc), 'Open $' + c.s), ...(flags(c).length ? [el('p', 'flags', ...flags(c))] : []), c.lost ? el('p', 'warn', 'Its market has disappeared.') : c.mc ? facts(['Volume 24h', cash(c.v24)], ['Liquidity', c.liq == null ? 'On the curve' : cash(c.liq)], ['1 hour', move(c.c1)], ['Age', c.born ? ago(c.born) : '\u2013']) : el('p', 'dim', 'No market yet. Numbers appear after the first trades.'), ...(bad.length ? [el('p', 'warn', bad.map((x) => x[1]).join('. ') + '.')] : []));
  }; a.dataset.live = '1'; a.append(top, v); a.redraw(); return a;
}
// The line since the call. It starts at the ring, the dashes are the price it was called at, and the dot is now.
function chart(c) {
  const N = 'http://www.w3.org/2000/svg', l = c.line || [], s = document.createElementNS(N, 'svg'), W = 400, H = 76, P = 7; s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('class', 'trace'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Since the call: peak ' + times(c.peak) + ', now ' + times(c.now));
  const put = (t, a) => { const e = document.createElementNS(N, t); for (const k of Object.keys(a)) e.setAttribute(k, a[k]); s.append(e); }, T = Math.max(1, l.length ? l[l.length - 1][0] : 1), v = l.map((p) => p[1]), lo = Math.min(...v, 0.9), hi = Math.max(...v, 1.1), X = (m) => P + m / T * (W - 2 * P), Y = (x) => H - P - (x - lo) / (hi - lo) * (H - 2 * P);
  s.innerHTML = '<defs><linearGradient id="heat" x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#a9570a"/><stop offset=".5" stop-color="#7c2482"/><stop offset="1" stop-color="#1c3fb4"/></linearGradient></defs>';
  put('path', { d: 'M' + P + ' ' + Y(1).toFixed(1) + 'H' + (W - P), class: 'base' }); if (l.length > 1) put('path', { d: l.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''), class: 'ln' }); put('circle', { cx: P, cy: Y(1), r: 5, class: 'from' }); if (l.length > 1) put('circle', { cx: X(l[l.length - 1][0]), cy: Y(l[l.length - 1][1]), r: 5, class: 'to' }); return s;
}
// A call: the one loud thing in the chat.
export function ticket(id, { votes: withVotes = true } = {}) {
  const a = el('article', 'ticket'), top = el('div');
  a.redraw = () => {
    const c = D.calls[id]; if (!c) { top.replaceChildren(el('p', '', 'This call isn\u2019t available.')); return; } const coin = D.coins[c.mint] || { s: c.s, name: '' };
    const who = btn(c.n, () => act.who(c.n), 'who'), share = btn('Share', async () => { const u = location.origin + '/call/' + c.id; try { if (navigator.share) await navigator.share({ title: c.n + ' called $' + c.s, url: u }); else { await navigator.clipboard.writeText(u); act.toast('Link copied'); } } catch (e) { /* closed */ } }, 'share');
    top.replaceChildren(el('div', 'tape', el('span', '', who, ' called it ' + ago(c.at) + ' ago'), share), open(c.mint, el('span', 'head', logo(coin), el('b', 'tk', '$' + c.s)), 'Open $' + c.s), chart(c), el('dl', 'marks', el('div', '', el('dt', '', 'Called at'), el('dd', '', cash(c.mc0))), el('div', '', el('dt', '', 'Peak'), el('dd', tone(c.peak), times(c.peak))), el('div', '', el('dt', '', 'Now'), el('dd', tone(c.now), times(c.now)))), ...(c.why ? [el('p', 'why', c.why)] : []), ...((c.holds || c.dev || c.ex) ? [el('p', 'flags', c.ex ? el('span', 'flag', 'Example') : null, c.dev ? el('span', 'flag', 'They launched this coin') : null, c.holds ? el('span', 'flag', 'Held it when calling') : null)] : []));
  }; a.dataset.live = '1'; a.append(top); a.redraw(); const c = D.calls[id]; if (withVotes && c) a.append(votes(c.mint)); return a;
}
export function redraw() { document.querySelectorAll('[data-live]').forEach((e) => { if (e.redraw && !e.matches(':active')) e.redraw(); }); }

/* ---------- the side panel ---------- */
export const coinRow = (c, rank) => { const b = btn('', () => act.coin(c.mint), 'crow'); b.append(logo(c), rank ? el('span', 'cn', el('b', '', rank + '. $' + c.s), el('small', '', cash(c.v1) + ' traded')) : name(c), el('span', 'mc', el('b', '', cash(c.mc)), move(c.c1))); return b; };
export function callRow(c) { const b = btn('', () => act.coin(c.mint), 'crow call'); b.append(el('span', 'cn', el('b', '', '$' + c.s), el('small', '', 'at ' + cash(c.mc0) + ', ' + ago(c.at) + ' ago')), el('span', 'pk', el('small', '', 'peak '), el('b', tone(c.peak), times(c.peak))), el('span', 'pk', el('small', '', 'now '), el('b', tone(c.now), times(c.now)))); return b; }
export function coinView({ coin: c, links, calls }) {
  const w = el('div', 'stack'), head = el('div', 'stack'); w.dataset.live = '1';
  w.redraw = () => {
    const x = D.coins[c.mint] || c, v = D.votes[c.mint] || {};
    head.replaceChildren(el('div', 'head', logo(x), name(x), el('span', 'mc', el('b', '', cash(x.mc)), el('small', '', price(x.px)))), ...(flags(x).length ? [el('p', 'flags', ...flags(x))] : []), el('p', 'mvs', move(x.c5, '5m'), move(x.c1, '1h'), move(x.c6, '6h'), move(x.c24, '24h')), facts(['Volume 24h', cash(x.v24)], ['Volume 1h', cash(x.v1)], ['Liquidity', x.liq == null ? (x.mc ? 'On the curve' : '\u2013') : cash(x.liq)], ['Buys / sells 1h', x.buys == null ? '\u2013' : num(x.buys) + ' / ' + num(x.sells)], x.safe && x.safe.holders ? ['Holders', num(x.safe.holders)] : null, ['Age', x.born ? ago(x.born) : '\u2013']), el('ul', 'checks', ...checks(x).map(([k, t]) => el('li', k, t))), votes(c.mint), ...(v.in ? [el('p', 'ins', el('b', '', 'In: '), ...v.who.slice(0, 20).flatMap(([n, h], i) => [i ? ', ' : '', n, h ? el('span', 'held', ' (holds it)') : null].filter((q) => q !== null && q !== ''))), el('p', 'dim', v.held ? num(v.held) + ' of ' + num(v.in) + ' showed they hold it, with a linked wallet. The rest is their word.' : 'Nobody has shown they hold it. This is their word.')] : []));
  };
  const copy = btn('Copy address', async () => { try { await navigator.clipboard.writeText(c.mint); act.toast('Address copied'); } catch (e) { act.toast(c.mint); } }, 'b small');
  w.append(head, el('div', 'acts', btn('Call it', () => act.say('/call ' + c.mint + ' '), 'b main'), btn('Post it here', () => act.say('/ca ' + c.mint, true), 'b')), links.length ? el('div', 'acts', ...links.map(([n, u]) => link(n, u, 'b small', true)), copy) : el('div', 'acts', copy), el('h3', '', 'Calls'), calls.length ? el('div', 'list', ...calls.map((k) => { const r = callRow(k); r.querySelector('b').textContent = k.n; r.onclick = null; return r; })) : el('p', 'dim', 'Nobody has called this one yet.')); w.redraw(); return w;
}
export function recordView(r) {
  const g = r.record, w = el('div', 'stack', el('div', 'head', face(r.n), el('span', 'cn', el('b', '', r.n), el('small', '', r.ex ? 'Example' : (r.mod ? 'Moderator. ' : '') + (r.since ? 'Here since ' + new Date(r.since).toLocaleDateString([], { month: 'short', year: 'numeric' }) : '')))));
  if (g.n) w.append(facts(['Calls, 30 days', num(g.n)], ['Typical peak', times(g.peak)], ['Typical now', times(g.now)], ['Doubled', Math.round(g.twice * 100) + '%']), el('p', 'dim', 'Typical means the middle call, so one lucky one doesn\u2019t carry the rest.' + (g.ranked ? '' : ' It takes ' + r.need + ' calls to be ranked.'))); w.append(el('h3', '', 'Every call'), r.calls.length ? el('div', 'list', ...r.calls.map(callRow)) : el('p', 'dim', 'No calls yet.'));
  if (r.launches.length) w.append(el('h3', '', 'Launched here'), el('div', 'list', ...r.launches.map((l) => { const b = btn('', () => act.coin(l.mint), 'crow'); b.append(el('span', 'cn', el('b', '', '$' + l.s), el('small', '', l.name)), el('small', '', ago(l.at) + ' ago')); return b; }))); return w;
}
export function boardView(r) {
  const w = el('div', 'stack', el('p', 'dim', 'Ranked by typical peak over 30 days. It takes ' + r.need + ' calls to be ranked, and calls on coins people launched themselves don\u2019t count.'));
  w.append(r.list.length ? el('ol', 'list board', ...r.list.map((x, i) => { const b = btn('', () => act.who(x.name), 'crow call'); b.append(el('span', 'cn', el('b', '', (i + 1) + '. ' + x.name), el('small', '', num(x.n) + ' calls, ' + Math.round(x.twice * 100) + '% doubled')), el('span', 'pk', el('small', '', 'peak '), el('b', 'up', times(x.peak))), el('span', 'pk', el('small', '', 'now '), el('b', tone(x.now), times(x.now)))); return el('li', '', b); })) : el('p', '', 'Nobody has made ' + r.need + ' calls yet. The first people to do it will be listed here.')); return w;
}
