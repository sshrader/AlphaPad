'use strict';
// Calls and who is in. A call is stamped with the market cap at that moment, then followed for two weeks. It cannot be
// changed or taken back, so a caller's record is everything they called and not only the winners.
const DAY = 86400000, FOLLOW = 14 * DAY, WINDOW = 30 * DAY, ONCE = DAY, MIN_LIQ = 500, RANKED = 3, VOTE = DAY;
// Coins still on a launch curve have no pool, so DexScreener gives no liquidity for them.
const liquid = (c) => (c.liq == null ? /pump|launch|moon|bonk|bags/i.test(c.dex || '') || !!c.launched : c.liq >= MIN_LIQ);
const med = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };

function makeCalls({ saved, now = Date.now }) {
  const S = Object.assign({ calls: [], seq: 0, votes: {} }, saved || {}), by = new Map(S.calls.map((c) => [c.id, c]));
  function add(u, coin, { why = '', holds = false, dev = false, ex = false } = {}) {
    if (!coin || !(coin.mc > 0)) return { error: 'There\u2019s no market for that coin yet, so there\u2019s nothing to stamp.' }; if (!ex && !liquid(coin)) return { error: 'Too little liquidity to track fairly. It needs at least $' + MIN_LIQ + '.' };
    const t = now(), d = S.calls.find((c) => c.u === u.id && c.mint === coin.mint && t - c.at < ONCE); if (d) return { error: 'You already called $' + d.s + ' today. That call still counts.' }; if (S.calls.filter((c) => c.u === u.id && t - c.at < DAY).length >= 12) return { error: 'That\u2019s 12 calls in a day. Save some for tomorrow.' };
    const c = { id: ++S.seq, u: u.id, n: u.n, mint: coin.mint, s: coin.s, img: coin.img || '', at: t, mc0: coin.mc, peak: coin.mc, peakAt: t, mc: coin.mc, mcAt: t, why, holds: !!holds, dev: !!dev, line: [[0, 1]] }; if (ex) c.ex = true; S.calls.push(c); by.set(c.id, c); if (S.calls.length > 20000) S.calls = S.calls.slice(-20000); return { call: c };
  }
  // Peaks only count while there is enough liquidity to have sold into. A coin whose market is gone counts as zero.
  function price(coin) { const { mint, mc } = coin; if (!(mc > 0) && !coin.lost) return []; const t = now(), out = []; for (const c of S.calls) if (c.mint === mint && t - c.at < FOLLOW) { c.mc = coin.lost ? 0 : mc; c.mcAt = t; if (!coin.lost && mc > c.peak && (c.ex || liquid(coin))) { c.peak = mc; c.peakAt = t; } trace(c, t); out.push(c); } return out; }
  // The line on a call's card: minutes since the call, and the multiple. Thinned as it grows, so it stays small.
  function trace(c, t) { const l = c.line || (c.line = [[0, 1]]), at = +((t - c.at) / 60000).toFixed(1), last = l[l.length - 1]; if (at - last[0] < Math.max(0.4, at / 60)) return; l.push([at, +(c.mc / c.mc0).toFixed(3)]); if (l.length > 90) { const top = l.reduce((a, b) => (b[1] > a[1] ? b : a)); c.line = l.filter((p, i) => i % 2 === 0 || p === top || i === l.length - 1); } }
  const following = () => { const t = now(); return [...new Set(S.calls.filter((c) => t - c.at < FOLLOW).map((c) => c.mint))]; };
  const x = (c) => ({ peak: c.peak / c.mc0, now: c.mc / c.mc0 });
  // Medians, so one lucky call can't carry a bad record. Calls on your own launches are shown but never ranked.
  function record(uid, days) { const t = now(), l = S.calls.filter((c) => c.u === uid && !c.dev && t - c.at < (days ? days * DAY : WINDOW)), p = l.map((c) => x(c).peak); return { n: l.length, peak: med(p), now: med(l.map((c) => x(c).now)), twice: l.length ? p.filter((v) => v >= 2).length / l.length : null, best: p.length ? Math.max(...p) : null, ranked: l.length >= RANKED }; }
  function board() { const ids = [...new Set(S.calls.filter((c) => now() - c.at < WINDOW).map((c) => c.u))]; return ids.map((id) => { const last = S.calls.filter((c) => c.u === id).pop(); return { u: id, name: last.n, ex: last.ex, ...record(id) }; }).filter((r) => r.ranked).sort((a, b) => b.peak - a.peak || b.n - a.n).slice(0, 50); }

  /* ---------- in, watching, passing ---------- */
  function vote(u, mint, v, holds) { const o = S.votes[mint] || (S.votes[mint] = {}), was = o[u.id]; if (!['in', 'watch', 'pass'].includes(v) || (was && was.v === v)) delete o[u.id]; else o[u.id] = { v, n: u.n, h: v === 'in' && !!holds, t: now() }; if (!Object.keys(o).length) delete S.votes[mint]; return tally(mint); }
  function tally(mint) { const o = S.votes[mint] || {}, t = now(), r = { in: 0, watch: 0, pass: 0, held: 0, who: [], v: {} }; for (const [id, x] of Object.entries(o)) { if (t - x.t > VOTE) { delete o[id]; continue; } r[x.v]++; r.v[id] = x.v; if (x.v === 'in') { if (x.h) r.held++; if (r.who.length < 40) r.who.push([x.n, x.h ? 1 : 0]); } } return r; }
  return { S, add, price, following, record, board, x, vote, tally, get: (id) => by.get(Number(id)) || null, of: (uid) => S.calls.filter((c) => c.u === uid).slice(-50).reverse(), on: (mint) => S.calls.filter((c) => c.mint === mint).slice(-30).reverse(), recent: (n) => S.calls.slice(-n).reverse() };
}
module.exports = { makeCalls, RANKED, MIN_LIQ };
