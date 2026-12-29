'use strict';
// Example people, coins and talk for trying the site out (DEMO=1, never on mainnet). Everything here is marked as an example.
const { b58encode } = require('./chain');
const crypto = require('crypto');
const mintOf = (s) => b58encode(crypto.createHash('sha256').update('example ' + s).digest());
const COINS = [['TOAST', 'Burnt Toast', 84200, 21000, 412000, 38], ['MOTH', 'Moth At The Lamp', 1240000, 152000, 2310000, 12], ['SOUP', 'Soup Of The Day', 31800, 9400, 96000, -22], ['LADDER', 'Ladder With One Step', 412000, 61000, 730000, 154], ['GOOSE', 'Night Shift Goose', 9700, 4100, 18800, -61], ['CHAIR', 'The Good Chair', 208000, 33000, 154000, 7]];
const PEOPLE = ['mossy', 'KateRuns', 'baghodler', 'nine_lives', 'tuesday', 'orbit'];
function makeDemo(now = Date.now()) {
  const coins = {}, walk = {};
  COINS.forEach(([s, name, mc, liq, v24, c24], i) => { const mint = mintOf(s); walk[mint] = mc; coins[mint] = { mint, demo: true, s, name, img: '', px: mc / 1e9, mc, liq, v24, v1: v24 / 14, c5: (i * 7) % 9 - 3, c1: c24 / 4, c6: c24 / 2, c24, buys: 120 + i * 31, sells: 96 + i * 22, born: now - (i + 1) * 5.3 * 3600000, dex: 'example', at: now, safe: { mint: i === 4, freeze: false, top10: [18.2, 11.4, 34.9, 22.6, 61.3, 15][i], holders: [812, 6140, 344, 2210, 97, 1405][i], curve: i === 4 ? 61.2 : null } }; });
  const step = () => { for (const m of Object.keys(coins)) { const c = coins[m]; walk[m] = Math.max(2000, walk[m] * (1 + (Math.random() - 0.495) * 0.03)); c.mc = Math.round(walk[m]); c.px = c.mc / 1e9; c.at = Date.now(); } return Object.values(coins); };
  const people = PEOPLE.map((n, i) => ({ id: 'x' + (i + 1), n })), M = (s) => mintOf(s);
  function fill(rooms, calls) {
    const T = (min) => now - min * 60000, u = (i) => ({ id: people[i].id, n: people[i].n, ex: 1 });
    const call = (i, s, mc0, peak, min, why) => { const c = coins[M(s)], r = calls.add(people[i], { ...c, mc: mc0 }, { ex: true, why }).call; if (!r) return; r.at = T(min); r.peak = Math.max(peak, c.mc); r.peakAt = T(min / 2); r.mc = c.mc; r.mcAt = now;
      const top = r.peak / mc0, end = c.mc / mc0, n = 40, k = 22; r.line = Array.from({ length: n }, (_, j) => { const f = j <= k ? 1 + (top - 1) * (j / k) ** 1.6 : top + (end - top) * ((j - k) / (n - k)) ** 0.8, w = j && j !== k ? 1 + Math.sin(j * 2.3 + i * 5 + mc0 % 7) * 0.05 : 1; return [+(min * j / n).toFixed(1), +Math.min(top, f * w).toFixed(3)]; }); rooms.add('calls', { k: 'call', u: u(i), mint: r.mint, call: r.id, t: why, at: r.at }); return r; };
    [[3, 'MOTH', 390000, 1610000, 2100, 'Same dev as the last two, still holding his bag'], [0, 'CHAIR', 150000, 260000, 1500, ''], [3, 'CHAIR', 190000, 300000, 1300, ''], [0, 'GOOSE', 24000, 31000, 900, 'Tiny. Only what you can lose'], [2, 'SOUP', 88000, 91000, 700, ''], [2, 'GOOSE', 30000, 30500, 640, ''], [2, 'MOTH', 1100000, 1500000, 600, ''], [3, 'LADDER', 150000, 480000, 300, 'Volume is climbing and nobody is talking about it'], [0, 'TOAST', 61000, 96000, 42, 'Holder count doubled in an hour']].forEach((x) => call(...x));
    const say = (r, i, min, t, x) => rooms.add(r, { u: u(i), t, at: T(min), ...x });
    say('lobby', 1, 58, 'morning. anybody watching anything good?'); say('lobby', 4, 55, 'been staring at LADDER since last night');
    const a = say('lobby', 4, 54, '', { k: 'ca', mint: M('LADDER') }); say('lobby', 2, 51, 'top 10 hold 22%, that\u2019s not terrible'); say('lobby', 0, 44, 'this one\u2019s earlier');
    const c = calls.S.calls[calls.S.calls.length - 1]; rooms.add('lobby', { k: 'call', u: u(0), mint: c.mint, call: c.id, t: c.why, at: c.at });
    say('lobby', 5, 38, 'I\u2019m in for a little. not chasing it if it runs though'); say('lobby', 1, 31, 'passing, I got burnt on toast before', { re: { id: a.id, n: 'mossy', t: 'this one\u2019s earlier' } }); say('lobby', 3, 12, 'mint and freeze are both off at least'); say('lobby', 4, 3, 'chart looks tired to me. watching');
    say('rugs', 3, 200, 'GOOSE can still mint more tokens. Be careful with that one'); say('rugs', 3, 199, '', { k: 'ca', mint: M('GOOSE') }); say('pumping', 5, 80, '', { k: 'ca', mint: M('MOTH') });
    [[0, 'TOAST', 'in'], [5, 'TOAST', 'in'], [1, 'TOAST', 'pass'], [4, 'TOAST', 'watch'], [3, 'TOAST', 'in'], [4, 'LADDER', 'in'], [2, 'LADDER', 'watch']].forEach(([i, s, v]) => calls.vote(people[i], M(s), v, i === 3));
  }
  return { coins, people, step, fill };
}
module.exports = { makeDemo };
