'use strict';
// How calls are scored, and that a bad record can't be dressed up.
const { makeCalls } = require('../server/calls'), { pick, makeMarket } = require('../server/market');
let failed = 0; const check = (l, ok, x) => { console.log((ok ? 'PASS ' : 'FAIL ') + l + (ok ? '' : ' ' + (x === undefined ? '' : JSON.stringify(x)))); if (!ok) failed++; };
let T = 1e12; const K = makeCalls({ now: () => T }), A = { id: 'u1', n: 'ann' }, B = { id: 'u2', n: 'bob' }, coin = (mint, mc, o) => ({ mint, s: mint.toUpperCase(), mc, liq: 9000, ...o });
(async () => {
  const c = K.add(A, coin('a', 100)).call; check('a call is stamped', c.mc0 === 100 && c.peak === 100 && c.at === T);
  T += 60000; K.price(coin('a', 300)); T += 60000; K.price(coin('a', 50)); check('it follows the peak and the latest', c.peak === 300 && c.mc === 50 && K.x(c).now === 0.5); check('and keeps a line', c.line.length === 3 && c.line[1][1] === 3, c.line);
  K.price(coin('a', 9000, { liq: 100 })); check('a spike with no liquidity is not a peak', c.peak === 300);
  check('the same coin once a day', !!K.add(A, coin('a', 100)).error); check('no market, no call', !!K.add(A, coin('z', null)).error); check('too thin to track', !!K.add(A, coin('z', 100, { liq: 50 })).error); check('a coin still on its launch curve is fine', !!K.add(B, coin('cv', 100, { liq: null, dex: 'pumpfun' })).call); check('an unknown pool with no liquidity shown is not', !!K.add(B, coin('un', 100, { liq: null, dex: 'orca' })).error);
  check('two calls are not ranked', K.board().length === 0); K.add(A, coin('b', 100)); K.add(A, coin('c', 100)); T += 60000; K.price(coin('b', 110)); K.price(coin('c', 5000));
  const r = K.record('u1'); check('the middle call counts, not the lucky one', r.ranked && r.peak === 3 && r.n === 3, r); check('the board names them', K.board()[0].name === 'ann' && K.board()[0].n === 3, K.board());
  K.add(A, coin('own', 100), { dev: true }); T += 60000; K.price(coin('own', 90000)); check('calls on your own launch never count', K.record('u1').n === 3 && K.of('u1').length === 4);
  K.price({ mint: 'c', lost: true, mc: null }); check('a coin that vanished counts as zero', K.x(K.on('c')[0]).now === 0 && K.on('c')[0].peak === 5000);
  T += 15 * 86400000; K.price(coin('b', 99999)); check('following stops after two weeks', K.on('b')[0].peak === 110 && K.following().length === 0);
  const L = K.add(B, coin('long', 100)).call; for (let i = 0; i < 5000; i++) { T += 30000; K.price(coin('long', 100 + i % 700)); } check('the line stays small and keeps the peak', L.line.length <= 91 && Math.max(...L.line.map((p) => p[1])) > 7.5, L.line.length); for (let i = 0; i < 12; i++) K.add(B, coin('m' + i, 100)); check('twelve calls a day at most', !!K.add(B, coin('m99', 100)).error);
  K.vote(A, 'a', 'in', true); K.vote(B, 'a', 'pass'); let v = K.tally('a'); check('votes are counted', v.in === 1 && v.pass === 1 && v.held === 1); K.vote(A, 'a', 'watch'); v = K.tally('a'); check('a new vote replaces the old', v.in === 0 && v.watch === 1); K.vote(A, 'a', 'watch'); check('the same vote again takes it back', K.tally('a').watch === 0); T += 86400001; check('votes last a day', K.tally('a').pass === 0);

  const P = (mint, liq, mc, o) => ({ chainId: 'solana', baseToken: { address: mint, symbol: 'X\u202e', name: 'x' }, quoteToken: { address: 'q' }, liquidity: { usd: liq }, marketCap: mc, priceUsd: '1', ...o });
  check('the deepest pool is used', pick([P('m', 5, 10), P('m', 50, 20)], 'm').mc === 20); check('a pool where the coin is only the payment side is not', pick([P('other', 5, 10)], 'm') === null); check('hidden characters are dropped from tickers', pick([P('m', 1, 1)], 'm').s === 'X'); check('images only come from DexScreener', pick([P('m', 1, 1, { info: { imageUrl: 'https://evil.xyz/a.png' } })], 'm').img === '' && pick([P('m', 1, 1, { info: { imageUrl: 'https://cdn.dexscreener.com/a.png' } })], 'm').img !== '');
  let asked = 0; const M = makeMarket({ rpc: async () => { throw new Error('no'); }, rpcUrl: () => 'x', fetchJson: async () => { asked++; await new Promise((ok) => setTimeout(ok, 5)); return [P('m', 5000, 10)]; } }); await Promise.all(Array.from({ length: 50 }, () => M.find('m'))); await M.find('m'); check('fifty people looking is one question', asked === 1, asked);
  console.log(failed ? failed + ' failed' : 'Calls pass'); process.exit(failed ? 1 : 0);
})();
