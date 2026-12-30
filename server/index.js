'use strict';
// ALPHAPAD. The chat at /, the launcher at /launch, the rules at /rules, the office at /admin.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const core = require('./core');
const chain = require('./chain');
const cards = require('./cards');
const { clean, check, findMint, mintOk, HOSTS } = require('./filter');
const { makePeople } = require('./people');
const { makeRooms, REACT } = require('./rooms');
const { makeMarket } = require('./market');
const { makeCalls, RANKED } = require('./calls');
const { makeVisitors } = require('./visitors');
const { makeVoice, POLL } = require('./voice');
const { makePics, BYTES } = require('./pics');
const { makeDemo } = require('./demo');
const { env, cfg, rpcUrl, venueOf, limited, clientIp, send, readBody, jsonBody, baseUrl, hostOf, guardAdmin, loadBook, esc, on, store, PUBLIC, DIST, META_DIR, IMG_DIR, DATA_DIR, SECRET, B58_RE } = core;

const PORT = Number(process.env.PORT) || 3000, TEST = process.env.NODE_ENV === 'test', log = (...a) => { if (!TEST) console.log(...a); };
const DEMO = on('DEMO') && cfg().cluster !== 'mainnet', PRE = DEMO ? 'demo-' : '', HOUR = 3600000;

/* ---------- the outside ---------- */
async function call(url, method, params, tries = 2) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(9000) });
      if (r.status === 429 || r.status >= 500) throw new Error('RPC ' + r.status);
      const j = await r.json(); if (j.error) throw new Error(j.error.message || 'RPC error'); return j.result;
    } catch (e) { last = e; if (i + 1 < tries) await new Promise((ok) => setTimeout(ok, 500 * (i + 1))); }
  }
  throw last;
}
// Coins people talk about are on mainnet, whatever network this site launches on.
const mainRpc = () => env('MARKET_RPC_URL') || (/^https?:\/\//.test(cfg().rpc) ? cfg().rpc : 'https://api.mainnet-beta.solana.com');
async function fetchJson(u) { const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(7000) }); if (!r.ok) throw new Error(u.split('/')[2] + ' ' + r.status); return r.json(); }
let SOL = { at: 0, v: null };
async function solUsd() { if (Date.now() - SOL.at < 60000) return SOL.v; SOL.at = Date.now(); try { const v = +(await fetchJson('https://api.coinbase.com/v2/prices/SOL-USD/spot')).data.amount; if (v > 0) SOL.v = v; } catch (e) { /* keep the last */ } return SOL.v; }

/* ---------- what is kept ---------- */
const dirty = new Set(), keep = { people: store(PRE + 'people.json'), rooms: store(PRE + 'rooms.json'), calls: store(PRE + 'calls.json') }, chat = (id) => store(PRE + 'chat-' + id + '.json');
const demo = DEMO ? makeDemo() : null; if (DEMO) for (const f of fs.readdirSync(DATA_DIR)) if (/^demo-(chat|rooms|calls)/.test(f)) fs.unlinkSync(path.join(DATA_DIR, f));
const P = makePeople({ saved: keep.people.read(), secret: SECRET, onChange: () => dirty.add('people') });
const R = makeRooms({ saved: keep.rooms.read(), history: (id) => chat(id).read(), onEvent: (k, d) => cast(k, d), onRoom: (id) => { dirty.add('rooms'); if (id) dirty.add('chat:' + id); } });
const K = makeCalls({ saved: keep.calls.read() });
// Launched here: who launched it, and what it is called before the charts know it.
let bookMemo = { at: 0, m: new Map() };
function ours() { if (Date.now() - bookMemo.at < 2000) return bookMemo.m; const m = new Map(); for (const pub of [false, true]) for (const l of Object.values(loadBook(cfg(), pub).launched)) if (l.mint) m.set(l.mint, { ...l, pub }); bookMemo = { at: Date.now(), m }; return m; }
function extra(mint) {
  if (demo && demo.coins[mint]) return demo.coins[mint]; const l = ours().get(mint); if (!l) return null; const u = l.uid && P.get(l.uid), c = { launched: { n: u ? u.n : null, ...(l.pub ? {} : { site: 1 }), at: l.at, venue: venueOf(l) } };
  if (cfg().cluster === 'devnet') c.devnet = true; if (l.img) c.img = l.img; c.s = l.symbol; c.name = l.name; return c;
}
const market = makeMarket({ rpc: (m, p) => call(mainRpc(), m, p), rpcUrl: mainRpc, fetchJson, extra, onCoins: moved });
function moved(coins) { const ch = []; for (const c of coins) for (const x of K.price(c)) ch.push(callView(x)); if (ch.length) dirty.add('calls'); cast('coins', { coins, calls: ch }); }
function save() { for (const k of [...dirty]) { dirty.delete(k); if (k.startsWith('chat:')) { const id = k.slice(5), d = R.dump(id); if (d) chat(id).write(d); else chat(id).drop(); } else if (k === 'voice') voiceStore.write(voice.S); else if (k === 'pics') picStore.write(pics.S); else keep[k].write({ people: P, rooms: R, calls: K }[k].S); } }

/* ---------- everybody listening ---------- */
const streams = new Set(), perIp = new Map();
function stream(req, res) {
  const ip = clientIp(req), n = perIp.get(ip) || 0; if (n >= 12 || streams.size >= 8000) return send(res, 429, { error: 'Too many open pages.' }); perIp.set(ip, n + 1);
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\nevent: hello\ndata: ' + JSON.stringify({ seq: R.S.seq, build: BUILD }) + '\n\n'); res.pad = (session(req) || {}).id || ''; streams.add(res); came();
  res.on('close', () => { streams.delete(res); came(); const m = (perIp.get(ip) || 1) - 1; if (m > 0) perIp.set(ip, m); else perIp.delete(ip); });
}
// Who has the site open, each person once however many tabs. Members can choose not to be named.
function here() {
  const ids = new Set(); for (const r of streams) if (r.pad) ids.add(r.pad); const who = []; let guests = 0, quiet = 0;
  for (const id of ids) { const u = P.get(id); if (!u || u.guest) guests++; else if (u.hide) quiet++; else who.push({ n: u.n, ...(u.role === 'mod' ? { m: 1 } : {}) }); }
  who.sort((a, b) => (b.m || 0) - (a.m || 0) || a.n.localeCompare(b.n)); return { n: Math.max(1, ids.size), who: who.slice(0, 300), guests, quiet };
}
let cameT = null, wasHere = ''; const came = () => { if (cameT) return; cameT = setTimeout(() => { cameT = null; const h = here(), j = JSON.stringify(h); if (j !== wasHere) { wasHere = j; cast('online', h); } }, 1000); cameT.unref(); };
function cast(ev, data) { const line = 'event: ' + ev + '\ndata: ' + JSON.stringify(data) + '\n\n'; for (const r of streams) { try { if (r.writableLength < 524288) r.write(line); else r.destroy(); } catch (e) { streams.delete(r); } } }

if (demo) demo.fill(R, K);

/* ---------- who is asking ---------- */
const COOKIE = 'pad', ipKey = (req) => 'ip:' + crypto.createHmac('sha256', SECRET).update('ip.' + clientIp(req)).digest('base64url').slice(0, 16);
const tokenOf = (req) => { const m = /(?:^|;\s*)pad=([^;]+)/.exec(req.headers.cookie || ''); return m ? m[1] : ''; };
const session = (req) => { const s = P.read(tokenOf(req)); return s && s.user; };
const setCookie = (req, v, age) => ({ 'Set-Cookie': COOKIE + '=' + v + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (age == null ? 5184000 : age) + (/^https/.test(baseUrl(req)) ? '; Secure' : '') });
const me = (u) => (u ? { id: u.id, n: u.n, guest: !!u.guest, mod: u.role === 'mod', wallet: u.wallet || null, hide: !!u.hide } : null);
const tag = (u) => ({ id: u.id, n: u.n, ...(u.guest ? { g: 1 } : {}), ...(u.role === 'mod' ? { m: 1 } : {}) });
const member = (req) => { const u = session(req); return u && !u.guest && !P.stopped(u, ipKey(req)) ? u : null; };
async function holds(u, mint) { // does the linked wallet have any of it
  if (!u.wallet || (demo && demo.coins[mint])) return false; const url = (ours().has(mint)) ? rpcUrl(cfg()) : mainRpc();
  try { const a = await call(url, 'getTokenAccountsByOwner', [u.wallet, { mint }, { encoding: 'jsonParsed' }]); return ((a && a.value) || []).some((x) => Number(x.account.data.parsed.info.tokenAmount.uiAmount) > 0); } catch (e) { return false; }
}

/* ---------- coins and calls ---------- */
async function coinOf(a) {
  if (demo && demo.coins[a]) return demo.coins[a]; let c = await market.find(a);
  const l = ours().get(a); if (l && (!c || !c.mc)) { try { const x = await chain.coinChain((m, p) => call(rpcUrl(cfg()), m, p), a, l.wallet, rpcUrl(cfg()), venueOf(l) === 'pump' ? chain.PUMP : chain.PROGRAMS[cfg().cluster]), s = await solUsd(); if (x.pool && x.pool.marketCapSol && s) market.put({ mint: a, mc: x.pool.marketCapSol * s, at: Date.now(), dex: 'launch curve' }); } catch (e) { /* no numbers yet */ } c = market.look(a); }
  return c;
}
const LINKS = (c) => (c.demo ? [] : c.devnet ? [['Explorer', 'https://explorer.solana.com/address/' + c.mint + '?cluster=devnet']] : [/pump$/.test(c.mint) || /pump/i.test(c.dex || '') || (c.launched && c.launched.venue === 'pump') ? ['pump.fun', 'https://pump.fun/coin/' + c.mint] : ['Jupiter', 'https://jup.ag/tokens/' + c.mint], ['DexScreener', 'https://dexscreener.com/solana/' + c.mint], ['GMGN', 'https://gmgn.ai/sol/token/' + c.mint], ['RugCheck', 'https://rugcheck.xyz/tokens/' + c.mint]]);
function callView(c) { const x = K.x(c); return { id: c.id, n: c.n, mint: c.mint, s: c.s, at: c.at, mc0: c.mc0, peak: x.peak, now: x.now, mc: c.mc, why: c.why, holds: c.holds, dev: c.dev, ex: c.ex, line: (c.line || []).concat([[+((c.mcAt - c.at) / 60000).toFixed(1), +x.now.toFixed(3)]]) }; }
const tallyFor = (mint) => { const t = K.tally(mint); return { mint, in: t.in, watch: t.watch, pass: t.pass, held: t.held, who: t.who, v: t.v }; };
function dress(msgs) { // the coins, calls and votes that a list of messages needs
  const coins = {}, calls = {}, votes = {}; for (const m of msgs) { if (m.mint) { const c = market.look(m.mint); if (c) coins[m.mint] = c; votes[m.mint] = tallyFor(m.mint); } if (m.call) { const c = K.get(m.call); if (c) calls[c.id] = callView(c); } } return { coins, calls, votes };
}
// Sent just before the message that needs it, so a card never arrives without its numbers.
function show(m) { if (!m.mint) return; cast('coins', { votes: { [m.mint]: tallyFor(m.mint) }, coins: m.mint ? [market.look(m.mint)].filter(Boolean) : [], calls: m.call ? [callView(K.get(m.call))] : [] }); }

/* ---------- saying things ---------- */
const NOCOIN = 'No Solana coin with a market at that address. Check that you copied the whole thing. A brand new coin can take a minute to show up.';
async function say(req, res, u, b) {
  const pic = b.pic === undefined ? null : pics.take(u, String(b.pic)); if (b.pic !== undefined && (!pic || !pics.S.on)) return send(res, 400, { error: 'That picture isn\u2019t here any more. Add it again.' });
  const room = String(b.room || ''), mod = R.rules(u, room), raw = String(b.text || ''), cmd = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(raw.trim()), re = b.re ? R.quote(b.re, room) : null;
  const what = cmd && cmd[1].toLowerCase(), rest = ((cmd && cmd[2]) || '').trim();
  if (cmd && !['ca', 'call', 'c', 'coin'].includes(what)) return send(res, 400, { error: 'There\u2019s no /' + what.slice(0, 20) + ' command. Type /help to see them all.' });
  if (cmd && what === 'call' && u.guest) return send(res, 401, { error: 'Calls go on your record, so you need a username first.', join: true });
  if (cmd && pic) return send(res, 400, { error: 'Send the picture on its own, without a command.' });
  const mint = findMint(raw); if (cmd && !mint) return send(res, 400, { error: /^\$?[a-z0-9]{1,12}$/i.test(rest) ? 'Use the coin\u2019s address. Anybody can copy a ticker.' : 'Add the coin\u2019s address, like /' + what + ' 7xKX\u2026' });
  const bare = pic && !raw.trim(), ok = R.may(u, room, bare ? 'picture' : raw, mod); if (ok.error) return send(res, ok.wait ? 429 : 400, { error: ok.error });
  if (!cmd) {
    const m = { u: tag(u), t: bare ? '' : ok.text, ...(pic ? { pic } : {}), ...(re ? { re } : {}) };
    if (mint && !bare && !limited('coin:' + clientIp(req), 200)) { const c = await coinOf(mint).catch(() => null); if (c && c.s) { m.mint = c.mint; talk(c.mint); } }
    show(m); const x = R.add(room, m); if (!x) return send(res, 404, { error: 'That room is gone.' }); if (pic) pics.sent(pic.id, x); return send(res, 200, { ok: true, id: x.id });
  }
  if (limited('coin:' + clientIp(req), 200)) return send(res, 429, { error: 'That\u2019s a lot of coins. Give it a while.' });
  let c; try { c = await coinOf(mint); } catch (e) { return send(res, 502, { error: 'The price service didn\u2019t answer. Try again in a moment.' }); } if (!c || !c.s) return send(res, 404, { error: NOCOIN });
  const why = clean(rest.replace(mint, '').replace(/https?:\/\/\S*/g, '').replace(/\s+/g, ' '), 200).text || ''; talk(c.mint);
  if (what !== 'call') { show({ mint: c.mint }); const x = R.add(room, { k: 'ca', u: tag(u), mint: c.mint, t: why, ...(re ? { re } : {}) }); if (!x) return send(res, 404, { error: 'That room is gone.' }); return send(res, 200, { ok: true, id: x.id }); }
  if (c.devnet) return send(res, 400, { error: 'That\u2019s a devnet test coin, so there\u2019s nothing to track.' });
  const l = ours().get(c.mint), dev = !!l && (l.uid === u.id || (!!u.wallet && l.wallet === u.wallet)), r = K.add(u, c, { why, holds: await holds(u, c.mint), dev, ex: !!c.demo }); if (r.error) return send(res, 400, r); dirty.add('calls'); save();
  let x; show({ mint: c.mint, call: r.call.id }); for (const id of room === 'calls' || !R.room('calls') ? [room] : [room, 'calls']) { const y = R.add(id, { k: 'call', u: tag(u), mint: c.mint, call: r.call.id, t: why }); x = x || y; }
  send(res, 200, { ok: true, id: x && x.id, call: r.call.id });
}
const talk = (mint) => { market.want(mint); if (!(demo && demo.coins[mint])) market.safety(mint).catch(() => {}); };

const launch = require('./launch')({
  member, changed() { bookMemo.at = 0; cast('launches', {}); },
  listed(rec, req, b) {
    bookMemo.at = 0; const u = rec.uid ? P.get(rec.uid) : null, by = u ? tag(u) : { id: 'site', n: 'AlphaPad', m: 1 }, p = clean(b.pitch, 200), t = !p.error && !check(p.text, { guest: true }) ? p.text : ''; talk(rec.mint); log('Launched $' + rec.symbol + ' ' + rec.mint);
    const to = [...new Set(['launches', R.room(String(b.room || '')) ? String(b.room) : ''])].filter((id) => id && R.room(id) && !(u && (R.room(id).muted[u.id] || 0) > Date.now())); show({ mint: rec.mint }); for (const id of to) R.add(id, { k: 'launch', u: by, mint: rec.mint, t }); coinOf(rec.mint).then((c) => c && moved([c])).catch(() => {}); return { room: to[to.length - 1] || 'launches' };
  },
});

/* ---------- what the page asks for ---------- */
const noticeStore = store('notice.json'), visitors = makeVisitors({ file: path.join(DATA_DIR, 'visitors.json'), secret: SECRET });
function start(req, res) {
  let u = session(req), h = {}; if (!u) { if (limited('guest:' + clientIp(req), 200)) return send(res, 429, { error: 'Too many new guests from this address. Try again later.' }); u = P.guest(); h = setCookie(req, P.cookie(u)); } visitors.seen(crypto.createHash('sha256').update(u.id).digest('hex').slice(0, 24), true);
  const n = noticeStore.read(); send(res, 200, { me: me(u), rooms: R.rooms(), react: REACT, hosts: HOSTS, voice: voice.state(), pics: pics.S.on, online: here(), members: P.count(), cluster: cfg().cluster, launching: launch.publicOn(), support: core.supportWallet() ? { to: core.supportWallet(), cluster: cfg().cluster, devnetProxy: cfg().cluster === 'devnet' && !!core.devnetRpc() } : null, notice: n && Date.now() - n.at < 6 * HOUR ? n : null, demo: DEMO, now: Date.now(), build: BUILD }, h);
}
function roomApi(req, res, id, q) { if (!R.room(id)) return send(res, 404, { error: 'That room is gone.' }); const l = R.list(id, Number(q.get('before')) || 0), d = dress(l); Object.keys(d.votes).slice(-40).forEach(market.want); send(res, 200, { msgs: l, ...d, seq: R.S.seq }); }
async function coinApi(req, res, a) {
  if (limited('coin:' + clientIp(req), 600)) return send(res, 429, { error: 'That\u2019s a lot of coins. Give it a while.' }); let c; try { c = await coinOf(a); } catch (e) { return send(res, 502, { error: 'The price service didn\u2019t answer. Try again in a moment.' }); } if (!c || !c.s) return send(res, 404, { error: NOCOIN });
  market.want(c.mint); if (!c.demo && !c.devnet) { await Promise.race([market.safety(c.mint), new Promise((ok) => setTimeout(ok, 3500))]).catch(() => {}); c = market.look(c.mint); } send(res, 200, { coin: c, links: LINKS(c), votes: tallyFor(c.mint), calls: K.on(c.mint).map(callView) });
}
function whoApi(req, res, n) {
  const u = P.byName(n), d = !u && demo && demo.people.find((x) => x.n.toLowerCase() === n.toLowerCase()); if (!u && !d) return send(res, 404, { error: 'Nobody here has that name.' }); const id = (u || d).id;
  send(res, 200, { id, n: (u || d).n, ex: !!d, mod: !!u && u.role === 'mod', since: u ? u.at : null, wallet: !!(u && u.wallet), record: K.record(id), need: RANKED, calls: K.of(id).slice(0, 30).map(callView), rooms: R.rooms().filter((r) => r.by === id).map((r) => ({ id: r.id, name: r.name })), launches: [...ours().values()].filter((l) => l.uid === id).slice(-10).map((l) => ({ mint: l.mint, s: l.symbol, name: l.name, at: l.at })) });
}
async function movingApi(req, res) {
  if (demo) return send(res, 200, { list: Object.values(demo.coins).sort((a, b) => b.v1 - a.v1), from: 'example' }); const l = await market.trending(); send(res, 200, { list: l.map(market.look).filter((c) => c && c.mc), here: market.active().map(market.look).filter((c) => c && c.mc).slice(0, 10), from: 'GeckoTerminal' });
}

const picStore = store(PRE + 'pics.json'), pics = makePics({ dir: path.join(DATA_DIR, PRE + 'media'), saved: picStore.read(), onSave: () => dirty.add('pics'), message: (id) => R.get(id) });
async function addPic(req, res) {
  const u = session(req); if (!u) return send(res, 401, { error: 'Reload the page.', reload: true }); const s = P.stopped(u, ipKey(req)) || pics.may(u); if (s) return send(res, 403, { error: s }); if (limited('pic:' + u.id, 30) || limited('pic:' + clientIp(req), 60)) return send(res, 429, { error: 'That\u2019s a lot of pictures. Give it a while.' });
  if (!/^image\/jpeg$/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'That picture couldn\u2019t be read. Try another one.' }); let b; try { b = await readBody(req, BYTES, true); } catch (e) { return e.status ? send(res, 413, { error: 'That picture is too big.' }) : undefined; } const r = pics.put(u, b); send(res, r.error ? 400 : 200, r);
}
const jpeg = (res, f, more) => { let b; try { b = fs.readFileSync(f); } catch (e) { return send(res, 404, 'Not found'); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Robots-Tag': 'noindex', ...more }); res.end(b); };
const dropPic = (m) => { if (m && m.pic) { pics.erase(m.pic.id); delete m.pic; } };
const ban = (u) => { P.mute(u.id, 36500 * 24 * HOUR); voice.drop(u.id).catch(() => {}); };
// Take a picture down for good. With `out`, its poster is banned and all their other pictures go too.
function killPic(id, out) { const p = pics.get(id); if (!p) return { error: 'That picture is gone already.' }; const u = P.get(p.uid); if (out && u && u.role === 'mod') return { error: 'That\u2019s a moderator. Take that away from them first.' }; for (const q of out ? pics.of(p.uid) : [p]) { const m = q.msg && R.get(q.msg); if (m) { const r = R.remove(q.msg, 'mod'); if (!r.error) dropPic(m); } pics.erase(q.id); } if (out && u) ban(u); save(); return { ok: true }; }
// Child abuse material: nobody can see it from here on, the file is kept, the poster is out, and their other pictures wait for the admin.
function lockPic(id, by) { const p = pics.get(id); if (!p) return { error: 'That picture is gone already.' }; const m = p.msg && R.get(p.msg), u = P.get(p.uid); pics.lock(id, by, m && m.t); if (m) { const r = R.remove(m.id, 'locked'); if (!r.error) { delete m.pic; delete m.t; } } for (const q of pics.of(p.uid)) { pics.hold(q.id); if (q.msg) R.hide(q.msg); } if (u && u.role !== 'mod') ban(u); log('A picture was locked away. See /admin.'); save(); return { ok: true }; }

const voiceStore = store(PRE + 'voice.json');
const voice = makeVoice({ env, saved: voiceStore.read(), onSave: () => dirty.add('voice'), cast: (k, d) => cast(k, d), person: (id) => P.get(id), blocked: (id) => { const u = P.get(id); return !!u && !!P.stopped(u, ''); }, log });

/* ---------- accounts ---------- */
const enter = (req, res, u, wallet) => send(res, 200, { ok: true, me: me(u) }, setCookie(req, P.cookie(u, wallet)));
const auth = {
  async register(req, res, b) { if (limited('reg:' + clientIp(req), 40)) return send(res, 429, { error: 'Too many tries. Wait an hour.' }); if (P.stopped({ id: '' }, ipKey(req))) return send(res, 403, { error: 'You can\u2019t do that right now.' }); if (limited('new:' + clientIp(req), 6, true)) return send(res, 429, { error: 'That\u2019s enough new names from one address for now.' }); const r = await P.register(String(b.name || '').trim(), b.password); if (r.error) return send(res, 400, r); limited('new:' + clientIp(req), 6); save(); enter(req, res, r.user); },
  async login(req, res, b) { const a = 'in:' + clientIp(req), n = 'as:' + String(b.name || '').toLowerCase().slice(0, 20) + ':' + clientIp(req); if (limited(a, 60, true) || limited(n, 12, true)) return send(res, 429, { error: 'Too many wrong tries. Wait an hour.' }); const r = await P.login(b.name, b.password); if (r.error) { limited(a, 60); limited(n, 12); return send(res, 401, r); } enter(req, res, r.user); },
  logout(req, res) { send(res, 200, { ok: true }, setCookie(req, '', 0)); },
  nonce(req, res) { if (limited('nonce:' + clientIp(req), 60)) return send(res, 429, { error: 'Too many tries. Wait a while.' }); send(res, 200, P.nonce(hostOf(req))); },
  wallet(req, res, b) { // signed in: link it. Signed out: sign in with it.
    const w = String(b.wallet || ''); if (!mintOk(w) || !P.proven(hostOf(req), w, String(b.nonce || ''), String(b.signature || ''))) return send(res, 400, { error: 'The signature didn\u2019t check out. Try again.' });
    const u = session(req); if (u && !u.guest && !b.enter) { const r = P.link(u, w); return send(res, r.error ? 409 : 200, r.error ? r : { ok: true, me: me(u) }); }
    const o = P.byWallet(w); if (!o) return send(res, 404, { error: 'No account has that wallet linked. Pick a username first, then link it.' }); enter(req, res, o, true);
  },
  unlink(req, res) { const u = session(req); if (!u || u.guest) return send(res, 401, { error: 'Sign in first.' }); P.unlink(u); send(res, 200, { ok: true, me: me(u) }); },
  async password(req, res, b) { const s = P.read(tokenOf(req)); if (!s || s.user.guest) return send(res, 401, { error: 'Sign in first.' }); if (limited('pw:' + s.user.id, 10)) return send(res, 429, { error: 'Too many tries. Wait an hour.' }); const r = await P.password(s.user, b.old, b.next, s.wallet); if (r.error) return send(res, 400, r); save(); enter(req, res, s.user, s.wallet); },
};

/* ---------- things people do ---------- */
const HUSH = { 600: 600000, 3600: HOUR, 86400: 24 * HOUR, 0: 0 };
const acts = {
  say,
  async vote(req, res, u, b) { const c = market.look(String(b.mint || '')); if (!c) return send(res, 404, { error: NOCOIN }); if (limited('vote:' + u.id, 200) || (u.guest && limited('gvote:' + clientIp(req), 60))) return send(res, 429, { error: 'Slow down a little.' }); K.vote(u, c.mint, b.v, b.v === 'in' && !u.guest && await holds(u, c.mint)); dirty.add('calls'); const t = tallyFor(c.mint); cast('votes', t); send(res, 200, { ok: true, votes: t }); },
  react(req, res, u, b) { if (limited('rx:' + u.id, 600)) return send(res, 429, { error: 'Slow down a little.' }); const r = R.react(u, b.id, b.e); send(res, r.error ? 404 : 200, r); },
  report(req, res, u, b) { if (limited('rep:' + clientIp(req), 30)) return send(res, 429, { error: 'Thanks. That\u2019s enough reports for now.' }); const r = R.report({ id: u.guest ? ipKey(req) : u.id }, b.id, b.why), m = R.get(b.id); if (m && m.x === 'reported' && m.pic) pics.hold(m.pic.id); send(res, r.error ? 404 : 200, r); },
  remove(req, res, u, b) { const m = R.get(b.id); if (!m) return send(res, 404, { error: 'That message is gone.' }); const own = m.u && m.u.id === u.id, mod = R.rules(u, m.c); if (!own && !mod) return send(res, 403, { error: 'That isn\u2019t yours to remove.' }); if (m.x === 'reported' && u.role !== 'mod') return send(res, 403, { error: 'A moderator is looking at that one.' }); const r = R.remove(b.id, own ? 'self' : 'mod'); if (!r.error) dropPic(m); send(res, r.error ? 400 : 200, r.error ? r : { ok: true }); },
  picmod(req, res, u, b) { if (u.role !== 'mod') return send(res, 403, { error: 'Only moderators can do that.' }); const m = R.get(b.id), id = m && !m.x && m.pic && m.pic.id; if (!id) return send(res, 404, { error: 'That picture is gone already.' }); const r = b.what === 'lock' ? lockPic(id, u.n) : b.what === 'ban' ? killPic(id, true) : { error: 'Nothing to do.' }; send(res, r.error ? 400 : 200, r); },
  hush(req, res, u, b) { // a room's owner mutes in the room, a site mod everywhere
    const id = String(b.uid || ''), t = P.get(id), ms = HUSH[b.s]; if (ms === undefined || !/^[ug][0-9a-f]+$/.test(id)) return send(res, 400, { error: 'Nobody to mute.' }); if (u.guest || (t && t.role === 'mod') || id === u.id) return send(res, 403, { error: 'You can\u2019t mute them.' });
    if (u.role === 'mod') { P.mute(id, ms); if (ms) voice.drop(id).catch(() => {}); return send(res, 200, { ok: true }); } if (!R.rules(u, String(b.room))) return send(res, 403, { error: 'Only the owner of this room can do that.' }); const r = R.hush(String(b.room), id, ms); send(res, r.error ? 404 : 200, r);
  },
  quiet(req, res, u, b) { if (u.guest) return send(res, 401, { error: 'Sign in first.' }); if (limited('quiet:' + u.id, 60)) return send(res, 429, { error: 'Slow down a little.' }); u.hide = !!b.hide; dirty.add('people'); came(); send(res, 200, { ok: true, me: me(u) }); },
  voicejoin(req, res, u) { if (limited('voice:' + clientIp(req), 60)) return send(res, 429, { error: 'That\u2019s a lot of joining. Wait a while.' }); const { status, ...r } = voice.enter(u); if (r.ok) voice.soon(4000); send(res, status || 200, r); },
  voiceping(req, res, u) { if (!limited('vping:' + u.id, 400)) voice.soon(); send(res, 200, { ok: true }); },
  async voicemod(req, res, u, b) { const id = String(b.uid || ''), t = P.get(id); if (u.role !== 'mod') return send(res, 403, { error: 'Only moderators can do that.' }); if (id === u.id || (t && t.role === 'mod')) return send(res, 403, { error: 'You can\u2019t do that to them.' }); if (!['mic', 'kick'].includes(b.what)) return send(res, 400, { error: 'Nothing to do.' }); let r; try { r = await voice.mod(id, b.what); } catch (e) { r = { status: 502, error: 'Voice didn\u2019t answer. Try again.' }; } const { status, ...x } = r; send(res, status || 200, x); },
  open(req, res, u, b) { if (u.guest) return send(res, 401, { error: 'Pick a username to open a room.', join: true }); if (limited('open:' + u.id, 5)) return send(res, 429, { error: 'Try again in an hour.' }); const r = R.open(u, b.name, b.about); send(res, r.error ? 400 : 200, r.error ? r : { ok: true, id: r.room.id }); },
  edit(req, res, u, b) { const r = R.rules(u, String(b.room)) ? R.edit(String(b.room), b) : { error: 'Only the owner of this room can do that.' }; send(res, r.error ? 403 : 200, r); },
  close(req, res, u, b) { const o = R.room(String(b.room)), r = o && o.by && o.by === u.id ? R.close(o.id) : { error: 'Only the owner of this room can do that.' }; send(res, r.error ? 403 : 200, r); },
};
const QUIET = new Set(['quiet', 'report', 'remove', 'voiceping']); // still open to somebody who is muted

/* ---------- the office (admin) ---------- */
const admin = {
  state(req, res) {
    const c = cfg(), rows = []; for (const pub of [false, true]) { const d = loadBook(c, pub); for (const k of Object.keys(d.launched)) { const L = d.launched[k], u = L.uid && P.get(L.uid); rows.push({ id: k, pub, name: L.name, symbol: L.symbol, mint: L.mint, by: u ? u.n : null, venue: venueOf(L), shareBps: L.shareBps || 0, wallet: L.wallet, at: L.at }); } } rows.sort((a, b) => b.at - a.at);
    const now = Date.now(), banned = Object.entries(P.S.bans).filter(([k, t]) => t > now && k[0] !== 'i').map(([k, t]) => ({ id: k, n: (P.get(k) || {}).n || k, until: t }));
    send(res, 200, { cluster: c.cluster, devnetProxy: c.cluster === 'devnet' && !!core.devnetRpc(), maxBuy: c.maxBuy, program: chain.PROGRAMS[c.cluster], platformId: core.platformFor(c), ownPlatform: !!c.platformId, pump: c.pump, rows, reports: R.S.reports, rooms: R.rooms(), banned, mods: Object.values(P.S.users).filter((u) => u.role === 'mod').map((u) => u.n), members: P.count(), calls: K.S.calls.length, online: streams.size, notice: noticeStore.read(), launching: launch.publicOn(), voice: voice.admin(), support: core.supportWallet(), demo: DEMO, openDoor: core.adminOpen(), persistent: DATA_DIR === '/data' || !!process.env.DATA_DIR, privateRpc: /^https?:\/\//.test(c.rpc) || !!env('MARKET_RPC_URL') });
  },
  visitors(req, res) { send(res, 200, { ok: true, now: streams.size, ...visitors.stats() }); },
  notice(req, res, b) { const t = String(b.text || '').replace(/\s+/g, ' ').trim(); if (!t) { noticeStore.drop(); cast('notice', null); return send(res, 200, { ok: true }); } if (t.length > 200 || /[<>]/.test(t)) return send(res, 400, { error: 'Up to 200 characters, without < or >.' }); const m = { id: Date.now(), text: t, at: Date.now() }; noticeStore.write(m); cast('notice', m); send(res, 200, { ok: true }); },
  message(req, res, b) { const m = R.get(b.id), r = b.what === 'restore' ? R.restore(b.id) : b.what === 'keep' ? (R.S.reports = R.S.reports.filter((x) => x.id !== Number(b.id)), { ok: true }) : R.remove(b.id, 'mod'); if (!r.error && m && m.pic) { if (b.what === 'restore') pics.free(m.pic.id); else if (b.what !== 'keep') dropPic(m); } dirty.add('rooms'); send(res, r.error ? 400 : 200, r.error ? r : { ok: true }); },
  person(req, res, b) {
    const u = P.byName(b.name) || P.get(String(b.uid || '')); if (!u) return send(res, 404, { error: 'Nobody has that name.' });
    if (b.what === 'mod' || b.what === 'unmod') { if (u.guest) return send(res, 400, { error: 'Guests can\u2019t be mods.' }); u.role = b.what === 'mod' ? 'mod' : ''; dirty.add('people'); } else P.mute(u.id, { mute: 24 * HOUR, ban: 36500 * 24 * HOUR, free: 0 }[b.what] || 0); if (P.stopped(u, '')) voice.drop(u.id).catch(() => {}); save(); send(res, 200, { ok: true });
  },
  pics(req, res, b) {
    const id = String(b.id || ''); let r = { ok: true }; if (b.what === 'on' || b.what === 'off') { pics.S.on = b.what === 'on'; dirty.add('pics'); save(); cast('pics', { on: pics.S.on }); } else if (b.what === 'delete') r = killPic(id); else if (b.what === 'ban') r = killPic(id, true); else if (b.what === 'lock') r = lockPic(id, 'admin'); if (r.error) return send(res, 400, r);
    send(res, 200, { ok: true, on: pics.S.on, list: pics.list(), mb: Math.round(pics.size() / 1048576), locked: pics.S.locked.map((l) => ({ id: l.id, n: l.n, at: l.at, room: l.room, by: l.by, lockedAt: l.lockedAt })), folder: path.join(DATA_DIR, PRE + 'media', 'locked') });
  },
  picfile(req, res, b) { const f = pics.file(String(b.id || '')); return f ? jpeg(res, f, { 'Cache-Control': 'no-store' }) : send(res, 404, { error: 'That picture is gone.' }); },
  async voice(req, res, b) { send(res, 200, await voice.power(!!b.on)); },
  room(req, res, b) { const r = b.what === 'close' ? R.close(String(b.id)) : R.open(null, b.name, b.about, true); send(res, r.error ? 400 : 200, r.error ? r : { ok: true }); },
};

/* ---------- pages and files ---------- */
const PAGE = { 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "script-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'", 'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()' };
const TYPES = { '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const BUILD = (() => { try { return fs.readFileSync(path.join(DIST, 'build.txt'), 'utf8'); } catch (e) { return 'dev'; } })();
const zipped = new Map();
function file(req, res, f, extra) {
  let st; try { st = fs.statSync(f); } catch (e) { return send(res, 404, 'Not found'); }
  const ext = path.extname(f), etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"', h = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache', ETag: etag, ...extra };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  if (/\.(js|css|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { const k = f + etag; if (!zipped.has(k)) zipped.set(k, zlib.gzipSync(fs.readFileSync(f), { level: 8 })); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; res.writeHead(200, h); return res.end(zipped.get(k)); }
  res.writeHead(200, h); res.end(fs.readFileSync(f));
}
function page(req, res, name, m = {}, status = 200, extra) {
  let html; try { html = fs.readFileSync(path.join(PUBLIC, name + '.html'), 'utf8'); } catch (e) { return send(res, 404, 'Not found'); }
  const base = baseUrl(req), title = m.title || 'AlphaPad', desc = m.desc || 'One place to talk about Solana coins. Live rooms, instant coin lookups, and calls with a record nobody can edit.', img = base + (m.img || '/og.png');
  const head = `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="AlphaPad"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(base + (m.path || '/'))}"><meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon-180.png"><link rel="manifest" href="/app.webmanifest"><meta name="apple-mobile-web-app-title" content="AlphaPad">`;
  html = html.replace('<!--HEAD-->', () => head).split('%B%').join(BUILD); res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache', ...PAGE, ...extra }); res.end(html);
}
const pngs = new Map();
function png(res, key, make) { let b = pngs.get(key); if (!b) { b = make(); pngs.set(key, b); if (pngs.size > 120) pngs.delete(pngs.keys().next().value); } res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=600', 'X-Content-Type-Options': 'nosniff' }); res.end(b); }
const times = (v) => (v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(1) : v.toFixed(2)) + 'x';
function siteCard(req, res) { const host = hostOf(req); png(res, 'site|' + host, () => cards.siteCard({ host })); }
function callCard(req, res, id) { const c = K.get(id); if (!c) return siteCard(req, res); const x = K.x(c), host = hostOf(req); png(res, ['call', c.id, times(x.peak), times(x.now), host, Math.floor(Date.now() / 600000)].join('|'), () => cards.callCard({ host, who: c.n, s: c.s, mc0: c.mc0, at: c.at, peak: times(x.peak), now: times(x.now), up: x.now >= 1, dev: c.dev, ex: c.ex, line: callView(c).line })); }

const POSTS = {};
for (const [k, pub] of [['launch', true], ['admin', false]]) Object.assign(POSTS, { ['/api/' + k + '/challenge']: (q, r) => launch.challenge(q, r, pub), ['/api/' + k + '/reserve']: (q, r) => launch.reserve(q, r, pub), ['/api/' + k + '/metadata']: (q, r) => launch.createMetadata(q, r, pub), ['/api/' + k + '/launched']: (q, r) => launch.launched(q, r, pub), ['/api/' + k + '/release']: (q, r) => launch.releaseHold(q, r, pub) });
Object.assign(POSTS, { '/api/pic': addPic, '/api/launch/state': launch.publicLaunchState, '/api/admin/attach': launch.adminAttach, '/api/admin/remove': launch.adminRemove });
for (const k of Object.keys(auth)) POSTS['/api/auth/' + k] = async (req, res) => { const b = await jsonBody(req, res, 2048); if (b) await auth[k](req, res, b); };
for (const k of Object.keys(acts)) POSTS['/api/' + k] = async (req, res) => { const b = await jsonBody(req, res, 4096); if (!b) return; const u = session(req); if (!u) return send(res, 401, { error: 'Reload the page.', reload: true }); const s = QUIET.has(k) ? null : P.stopped(u, ipKey(req)); if (s) return send(res, 403, { error: s }); await acts[k](req, res, u, b); };
for (const k of Object.keys(admin)) POSTS['/api/admin/' + k] = async (req, res) => { if (!guardAdmin(req, res)) return; const b = await jsonBody(req, res, 4096); if (b) await admin[k](req, res, b); };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname); let m;
    if (req.method === 'POST') {
      const o = req.headers.origin; if (o && o !== 'null' && o.replace(/^https?:\/\//, '') !== req.headers.host && o !== env('PUBLIC_URL').replace(/\/+$/, '')) return send(res, 403, { error: 'Not from here.' });
      if (Object.prototype.hasOwnProperty.call(POSTS, p)) return await POSTS[p](req, res); if ((m = /^\/api\/rpc\/(mainnet|devnet)$/.exec(p))) return await launch.rpcProxy(req, res, m[1]);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    switch (p) {
      case '/': return page(req, res, 'index');
      case '/launch': return page(req, res, 'launch', { title: 'Launch a coin on AlphaPad', desc: 'Launch a Solana coin from your own wallet and call it out in the chat.', path: '/launch' });
      case '/rules': return page(req, res, 'rules', { title: 'How AlphaPad works', desc: 'How calls are scored, what the coin checks mean, and how to stay safe.', path: '/rules' });
      case '/admin': return page(req, res, 'office', { title: 'The office, AlphaPad' }, 200, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
      case '/api/start': return start(req, res);
      case '/api/stream': return stream(req, res);
      case '/api/callers': return send(res, 200, { list: K.board(), need: RANKED, recent: K.recent(12).map(callView) });
      case '/api/moving': return await movingApi(req, res);
      case '/api/health': return send(res, 200, { ok: true });
      case '/og.png': return siteCard(req, res);
      case '/robots.txt': return send(res, 200, 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n');
    }
    if ((m = /^\/api\/room\/([a-z0-9-]{1,30})$/.exec(p))) return roomApi(req, res, m[1], url.searchParams);
    if ((m = /^\/api\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(p))) return mintOk(m[1]) ? await coinApi(req, res, m[1]) : send(res, 400, { error: 'That isn\u2019t a coin address.' });
    if ((m = /^\/api\/who\/([A-Za-z0-9_]{3,16})$/.exec(p))) return whoApi(req, res, m[1]);
    if ((m = /^\/r\/([a-z0-9-]{1,30})$/.exec(p))) { const r = R.room(m[1]); return page(req, res, 'index', r ? { title: r.name + ' on AlphaPad', desc: r.about || undefined, path: p } : {}); }
    if ((m = /^\/coin\/([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(p))) { const c = market.look(m[1]); return page(req, res, 'index', c && c.s ? { title: '$' + c.s + ' on AlphaPad', desc: 'See the numbers, who\u2019s in, and who called it.', path: p } : {}); }
    if ((m = /^\/u\/([A-Za-z0-9_]{3,16})$/.exec(p))) return page(req, res, 'index', { title: m[1] + '\u2019s calls on AlphaPad', desc: 'Every call they made, winners and losers.', path: p });
    if ((m = /^\/call\/(\d{1,9})$/.exec(p))) { const c = K.get(m[1]); if (!c) { res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' }); return res.end(); } const x = K.x(c); return page(req, res, 'index', { title: c.n + ' called $' + c.s, desc: 'Peak ' + times(x.peak) + ', now ' + times(x.now) + '. Stamped when it was made and never edited.', img: '/og/call/' + c.id + '.png', path: p }); }
    if ((m = /^\/og\/call\/(\d{1,9})\.png$/.exec(p))) return callCard(req, res, m[1]);
    if ((m = /^\/(launch|pad|voice|launchpage|office|plain)\.js$/.exec(p))) return fs.existsSync(path.join(DIST, m[1] + '.js')) ? file(req, res, path.join(DIST, m[1] + '.js'), url.searchParams.get('b') === BUILD ? { 'Cache-Control': 'public, max-age=604800, immutable' } : {}) : send(res, 404, 'Not built yet. Run npm run build.');
    if ((m = /^\/(pad\.css|favicon\.svg|icon-(?:180|192|512)\.png|app\.webmanifest|fonts\/[a-z0-9-]+\.woff2|fonts\/LICENSES\.txt)$/.exec(p))) return file(req, res, path.join(PUBLIC, m[1]), /^fonts/.test(m[1]) ? { 'Cache-Control': 'public, max-age=604800' } : {});
    if ((m = /^\/metadata\/([a-f0-9]{16})\.json$/.exec(p))) return file(req, res, path.join(META_DIR, m[1] + '.json'), { 'Access-Control-Allow-Origin': '*' });
    if ((m = /^\/pic\/([a-f0-9]{32})\.jpg$/.exec(p))) { const f = session(req) && !/^cross-site$/.test(req.headers['sec-fetch-site'] || '') && pics.open(m[1]); return f ? jpeg(res, f, { 'Cache-Control': 'private, max-age=60' }) : send(res, 404, 'Not found'); }
    if ((m = /^\/images\/([a-f0-9]{16})\.png$/.exec(p))) return file(req, res, path.join(IMG_DIR, m[1] + '.png'), { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=86400' });
    return send(res, 404, 'Not found');
  } catch (e) {
    if (e instanceof URIError || e.code === 'ERR_INVALID_URL') return send(res, 400, 'Bad request');
    console.error(e); if (!res.headersSent) send(res, 500, { error: 'Something broke on our side. Try again.' });
  }
});

/* ---------- the clock ---------- */
async function refresh() { if (demo) return moved(demo.step()); await market.refresh(K.following()); }
const every = (fn, ms) => setInterval(() => { Promise.resolve().then(fn).catch((e) => log(e.message)); }, ms).unref();
if (!TEST) { every(refresh, DEMO ? 5000 : 30000); } every(save, 4000); if (!TEST) { every(() => voice.tick(), POLL); voice.soon(1500); } every(() => visitors.save(), 60000); every(() => pics.sweep(), 5 * 60000);
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { save(); visitors.save(); } catch (e) { console.error(e); } process.exit(0); });
if (require.main === module) server.listen(PORT, '0.0.0.0', () => {
  console.log('AlphaPad on ' + PORT + ', launching on ' + cfg().cluster + ', data in ' + DATA_DIR + (DEMO ? ', with example talk' : ''));
  if (core.adminOpen()) console.warn('ADMIN_OPEN is on: the office accepts any password.'); else if (!env('ADMIN_TOKEN')) console.log('ADMIN_TOKEN is not set: the office is locked.');
});
module.exports = server; module.exports._ = { voice, pics, P, R, K, market, refresh, save, ours };
