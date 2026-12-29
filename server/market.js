'use strict';
// Coin numbers. Price, market cap, volume and liquidity come from DexScreener (free, no key). Safety comes from the chain.
// Trending comes from GeckoTerminal. Everything is cached and shared, so a thousand people looking costs the same as one.
const chain = require('./chain');
const DEX = () => process.env.DEX_URL || 'https://api.dexscreener.com', GECKO = () => process.env.GECKO_URL || 'https://api.geckoterminal.com/api/v2';
const FRESH = 20000, SAFE = 180000, num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v), str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);

function pick(pairs, mint) { // the deepest pair where this coin is the one being priced
  const l = (Array.isArray(pairs) ? pairs : []).filter((p) => p && p.chainId === 'solana' && p.baseToken && p.baseToken.address === mint).sort((a, b) => (num(b.liquidity && b.liquidity.usd) || 0) - (num(a.liquidity && a.liquidity.usd) || 0)), p = l[0]; if (!p) return null;
  const v = p.volume || {}, c = p.priceChange || {}, t = (p.txns && p.txns.h1) || {}, img = p.info && /^https:\/\/[\w.-]+\.dexscreener\.com\//.test(p.info.imageUrl || '') ? p.info.imageUrl : '';
  return { mint, s: str(p.baseToken.symbol, 12), name: str(p.baseToken.name, 40), img, px: num(p.priceUsd), mc: num(p.marketCap) || num(p.fdv), liq: num(p.liquidity && p.liquidity.usd), v24: num(v.h24), v1: num(v.h1), c5: num(c.m5), c1: num(c.h1), c6: num(c.h6), c24: num(c.h24), buys: num(t.buys), sells: num(t.sells), born: num(p.pairCreatedAt), dex: str(p.dexId, 20), at: Date.now() };
}

function makeMarket({ rpc, rpcUrl, fetchJson, extra, onCoins }) {
  const C = new Map(), seen = new Map(), busy = new Map(), tried = new Map(), miss = new Map(); let trend = { at: 0, l: [] };
  const known = (m) => C.get(m) || null, look = (m) => { const x = extra && extra(m); return x ? { ...(C.get(m) || { mint: m, at: 0 }), ...x } : known(m); };
  function put(c) { const o = C.get(c.mint) || {}; C.set(c.mint, { ...o, ...c, safe: o.safe || c.safe, safeAt: o.safeAt }); if (C.size > 4000) { const old = [...C.values()].sort((a, b) => a.at - b.at).slice(0, 500); old.forEach((x) => C.delete(x.mint)); } return C.get(c.mint); }

  async function many(mints) { // up to 30 at once
    const got = []; for (let i = 0; i < mints.length; i += 30) { const b = mints.slice(i, i + 30), r = await fetchJson(DEX() + '/tokens/v1/solana/' + b.join(',')); for (const m of b) { tried.set(m, Date.now()); const c = pick(r, m); if (c) { miss.delete(m); got.push(put({ ...c, lost: false })); } else if (Array.isArray(r) && r.length && C.has(m) && C.get(m).mc) { const n = (miss.get(m) || 0) + 1; miss.set(m, n); if (n >= 20) got.push(put({ mint: m, lost: true, mc: null, at: Date.now() })); } } if (tried.size > 20000) tried.clear(); } return got;
  }
  // One coin, by its address or by the address of its trading pair, which is what chart links carry.
  async function find(a) {
    const have = look(a); if (have && Date.now() - have.at < FRESH && have.mc) return have; if (busy.has(a)) return busy.get(a);
    const job = (async () => {
      const [c] = await many([a]); if (c) return look(a) || c;
      const r = await fetchJson(DEX() + '/latest/dex/pairs/solana/' + a).catch(() => null), p = r && ((r.pairs && r.pairs[0]) || r.pair), m = p && p.baseToken && p.baseToken.address; if (m && m !== a) { const q = pick([p], m); if (q) return put(q); }
      return look(a);
    })().finally(() => busy.delete(a)); busy.set(a, job); return job;
  }
  // Whether more can be minted, whether wallets can be frozen, and who holds the most.
  async function safety(m) {
    const c = known(m); if (!c || (c.safeAt && Date.now() - c.safeAt < SAFE)) return c && c.safe; c.safeAt = Date.now();
    try { const x = await chain.coinChain(rpc, m, null, rpcUrl(), chain.PUMP), o = C.get(m); if (o) { o.safe = { mint: x.authority ? !!x.authority.mint : null, freeze: x.authority ? !!x.authority.freeze : null, top10: x.top10Pct != null ? +x.top10Pct.toFixed(1) : null, holders: x.holderCount != null ? x.holderCount : null, curve: x.pool && !x.pool.complete ? +x.pool.progress.toFixed(1) : null }; if (onCoins) onCoins([look(m)]); } } catch (e) { /* shown as unknown */ }
    return (known(m) || {}).safe;
  }
  async function trending() {
    if (Date.now() - trend.at < 60000) return trend.l; trend.at = Date.now();
    try { const r = await fetchJson(GECKO() + '/networks/solana/trending_pools?page=1'), ids = []; for (const p of (r && r.data) || []) { const i = p.relationships && p.relationships.base_token && p.relationships.base_token.data && p.relationships.base_token.data.id, m = i && i.replace(/^solana_/, ''); if (m && !ids.includes(m) && m !== 'So11111111111111111111111111111111111111112') ids.push(m); } const l = ids.slice(0, 15); await many(l); trend.l = l.filter((m) => known(m)); } catch (e) { trend.at = Date.now() - 45000; }
    return trend.l;
  }
  const want = (m) => seen.set(m, Date.now()); // somebody is talking about it, so keep it fresh
  async function refresh(always = []) {
    const now = Date.now(); for (const [m, t] of seen) if (now - t > 6 * 3600000) seen.delete(m);
    const l = [...new Set([...[...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 90).map((x) => x[0]), ...always])].filter((m) => !(extra && (extra(m) || {}).demo) && now - (tried.get(m) || 0) > FRESH).sort((a, b) => (tried.get(a) || 0) - (tried.get(b) || 0)).slice(0, 300); if (!l.length) return [];
    const got = await many(l); if (got.length && onCoins) onCoins(got.map((c) => look(c.mint))); return got;
  }
  return { find, look, safety, trending, want, refresh, put, active: () => [...seen.keys()], bySymbol: (s) => [...seen.keys()].map(look).filter((c) => c && (c.s || '').toLowerCase() === s.toLowerCase()) };
}
module.exports = { makeMarket, pick };
