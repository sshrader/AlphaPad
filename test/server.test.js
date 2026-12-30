'use strict';
// The whole server against a fake chain and a fake price service. No packages needed.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

let failed = 0;
function check(label, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ' ' + (extra || ''))); if (!ok) failed++; }

(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pad-')); process.env.LAUNCH_RETRY_MS = '5'; process.env.NODE_ENV = 'test';
  const ADMIN = 'a'.repeat(32), chain = require('../server/chain.js');
  const wallet = () => { const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519'); return { address: chain.b58encode(publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)), sign: (m) => crypto.sign(null, Buffer.from(m), privateKey).toString('base64') }; };
  const txs = {}, held = {}, prices = {}; let trending = [];
  const rpc = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      res.setHeader('Content-Type', 'application/json'); let m;
      if ((m = /^\/tokens\/v1\/solana\/(.+)$/.exec(req.url))) return res.end(JSON.stringify(m[1].split(',').filter((x) => prices[x]).map((x) => ({ chainId: 'solana', dexId: 'raydium', pairAddress: 'p', baseToken: { address: x, symbol: prices[x].s, name: prices[x].s + ' coin' }, quoteToken: { address: 'q' }, priceUsd: '0.1', marketCap: prices[x].mc, liquidity: { usd: prices[x].liq || 20000 }, volume: { h24: 5000, h1: prices[x].v1 || 100 }, priceChange: { h24: 4 }, pairCreatedAt: 1 })))); if (req.url.startsWith('/latest')) return res.end('{"pairs":null}'); if (req.url.startsWith('/networks')) return res.end(JSON.stringify({ data: trending.map((x) => ({ relationships: { base_token: { data: { id: 'solana_' + x } } } })) }));
      const j = JSON.parse(b || '{}'); res.end(JSON.stringify({ jsonrpc: '2.0', id: 1, result: j.method === 'getTransaction' ? txs[j.params[0]] || null : j.method === 'getTokenAccountsByOwner' ? { value: held[j.params[0]] ? [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: held[j.params[0]] } } } } } }] : [] } : j.method === 'getBalance' ? 42 : null }));
    });
  });
  await new Promise((ok) => rpc.listen(0, '127.0.0.1', ok));
  const fake = 'http://127.0.0.1:' + rpc.address().port; Object.assign(process.env, { DEVNET_RPC_URL: fake, MARKET_RPC_URL: fake, DEX_URL: fake, GECKO_URL: fake });

  const server = require('../server/index.js');
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + server.address().port; let jar = '';
  const post = async (p, body, opts = {}) => {
    const h = { 'Content-Type': 'application/json', ...opts.headers }; if (opts.admin !== false) h['X-Admin-Token'] = opts.admin || ADMIN; if (opts.session) h['X-Launch-Session'] = opts.session; const j = opts.jar === undefined ? jar : opts.jar; if (j) h.Cookie = j;
    const r = await fetch(base + p, { method: 'POST', headers: h, body: JSON.stringify(body) }), c = r.headers.get('set-cookie'); return { status: r.status, json: await r.json().catch(() => ({})), jar: c ? c.split(';')[0] : null, cookie: c };
  };
  const get = async (p) => (await fetch(base + p)).json();
  const as = (j, p, b) => post('/api/' + p, b || {}, { admin: false, jar: j });

  // People arriving.
  const st0 = await fetch(base + '/api/start'), ck = st0.headers.get('set-cookie'), s0 = await st0.json(), g = ck.split(';')[0]; check('everybody starts as a guest', s0.me.guest && /^guest-\d+$/.test(s0.me.n) && s0.rooms.length === 6); check('the cookie is out of reach of scripts and other sites', /HttpOnly/.test(ck) && /SameSite=Lax/.test(ck));
  check('without a session nothing can be said', (await as('', 'say', { room: 'lobby', text: 'hi' })).status === 401); check('a guest can talk', (await as(g, 'say', { room: 'lobby', text: 'hello all' })).status === 200); check('it is there for the next person', (await get('/api/room/lobby')).msgs.some((m) => m.t === 'hello all' && m.u.g)); check('a guest cannot post odd links', (await as(g, 'say', { room: 'lobby', text: 'visit www.free-sol.xyz' })).status === 400); check('another site cannot post for you', (await post('/api/say', { room: 'lobby', text: 'x' }, { jar: g, headers: { Origin: 'https://evil.xyz' } })).status === 403);
  const reg = await as(g, 'auth/register', { name: 'ann', password: 'a good password' }), ann = reg.jar; check('a username can be made', reg.status === 200 && reg.json.me.n === 'ann' && !reg.json.me.guest); const bob = (await as('', 'auth/register', { name: 'bob', password: 'a good password' })).jar; check('a taken name is refused', (await as('', 'auth/register', { name: 'Ann', password: 'a good password' })).status === 400); check('signing in', (await as('', 'auth/login', { name: 'ann', password: 'a good password' })).status === 200 && (await as('', 'auth/login', { name: 'ann', password: 'wrong' })).status === 401); check('no password, salt or hash is ever sent', !/"(h|salt|pw)":/.test(JSON.stringify([reg.json, await get('/api/who/ann')])));

  // Coins and calls.
  const slow = () => new Promise((ok) => setTimeout(ok, 750)), coin = wallet().address, gone = wallet().address; prices[coin] = { s: 'WIF', mc: 100000 }; const ca = await as(ann, 'say', { room: 'lobby', text: '/ca ' + coin }); let L = await get('/api/room/lobby'); check('/ca posts the coin with its numbers', ca.status === 200 && L.msgs.some((m) => m.k === 'ca' && m.mint === coin) && L.coins[coin].mc === 100000 && L.coins[coin].v24 === 5000, JSON.stringify(ca.json)); await slow();
  check('an address on its own works too', (await as(ann, 'say', { room: 'lobby', text: 'look at https://dexscreener.com/solana/' + coin })).status === 200 && (await get('/api/room/lobby')).msgs.pop().mint === coin); await slow(); check('an unknown coin says so', (await as(ann, 'say', { room: 'lobby', text: '/ca ' + gone })).status === 404); await slow(); check('a ticker is not enough', /address/.test((await as(ann, 'say', { room: 'lobby', text: '/ca WIF' })).json.error)); check('an unknown command is not posted', (await as(ann, 'say', { room: 'lobby', text: '/nonsense x' })).status === 400);
  check('a guest cannot call', (await as(g, 'say', { room: 'lobby', text: '/call ' + coin })).json.join === true); await slow(); const cl = await as(ann, 'say', { room: 'lobby', text: '/call ' + coin + ' volume is up' }); L = await get('/api/room/calls'); const cm = L.msgs[L.msgs.length - 1]; check('a call lands in the room and in Calls', cl.status === 200 && cm.k === 'call' && L.calls[cm.call].mc0 === 100000 && L.calls[cm.call].why === 'volume is up' && (await get('/api/room/lobby')).msgs.pop().call === cm.call, JSON.stringify(cl.json)); check('nobody can remove it', (await as(ann, 'remove', { id: cm.id })).status === 400 && (await post('/api/admin/message', { what: 'remove', id: cm.id })).json.error !== 'x' && (await get('/api/room/calls')).msgs.pop().k === 'call');
  const { K, market, refresh, save } = server._; prices[coin].mc = 250000; const real = Date.now; Date.now = () => real() + 60000; await refresh(); Date.now = real; const cv = (await get('/api/coin/' + coin)); check('it follows the price', cv.calls[0].peak === 2.5 && cv.calls[0].now === 2.5, JSON.stringify(cv.calls)); check('its own page and card', (await (await fetch(base + '/call/' + cm.call)).text()).includes('/og/call/' + cm.call + '.png') && (await fetch(base + '/og/call/' + cm.call + '.png')).headers.get('content-type') === 'image/png'); const big = wallet().address, usdc = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', thin = wallet().address; Object.assign(prices, { [big]: { s: 'BIG', mc: 5e6, v1: 9000 }, [usdc]: { s: 'USDC', mc: 5e9, v1: 1e9 }, [thin]: { s: 'THIN', mc: 5e6, v1: 1e8, liq: 50 } }); trending = [usdc, thin, big]; const mv = (await get('/api/moving')).list.map((c) => c.s).join(); check('the top list goes by the last hour\u2019s volume, without dollars or empty pools', mv === 'BIG,WIF', mv);
  check('unknown safety is not shown as safe', cv.coin.safe.mint === null && cv.coin.safe.top10 === null, JSON.stringify(cv.coin.safe));

  // Wallets and who is in.
  const w = wallet(), signIn = async (j, x, enter) => { const n = (await as(j, 'auth/nonce')).json; return as(j, 'auth/wallet', { wallet: w.address, nonce: n.nonce, signature: (x || w).sign(n.message), enter }); }; check('a forged signature links nothing', (await signIn(ann, wallet())).status === 400); check('a wallet can be linked', (await signIn(ann)).json.me.wallet === w.address); check('to one account only', (await signIn(bob)).status === 409); check('and signs you back in', (await signIn('', null, true)).json.me.n === 'ann'); await as(bob, 'vote', { mint: coin, v: 'in' }); held[w.address] = 5; const vt = (await as(ann, 'vote', { mint: coin, v: 'in' })).json.votes; check('holding is only shown when it is true', vt.in === 2 && vt.held === 1 && vt.who.find((x) => x[0] === 'ann')[1] === 1 && vt.who.find((x) => x[0] === 'bob')[1] === 0, JSON.stringify(vt));

  // Rooms and keeping order.
  const op = await as(ann, 'open', { name: 'Ann\u2019s Room'.replace('\u2019', "'"), about: 'Mine' }); check('a member can open a room', op.status === 200, JSON.stringify(op.json)); check('a guest cannot', (await as(g, 'open', { name: 'Mine Too' })).status === 401); const rid = op.json.id, bm = await as(bob, 'say', { room: rid, text: 'hi ann' }); check('others can talk there', bm.status === 200); check('only its owner can remove other people\u2019s messages', (await as(g, 'remove', { id: bm.json.id })).status === 403 && (await as(ann, 'remove', { id: bm.json.id })).status === 200); const bid = (await get('/api/who/bob')).id; check('the owner can mute there, and not elsewhere', (await as(ann, 'hush', { room: rid, uid: bid, s: 3600 })).status === 200 && (await as(ann, 'hush', { room: 'lobby', uid: bid, s: 3600 })).status === 403 && (await as(bob, 'say', { room: rid, text: 'hello?' })).status === 400); check('only the owner can close it', (await as(bob, 'close', { room: rid })).status === 403);

  // Off until ADMIN_TOKEN is set.
  check('the launcher is off without ADMIN_TOKEN', (await post('/api/admin/state', {})).status === 503);
  process.env.ADMIN_TOKEN = ADMIN;
  check('a wrong token is refused', (await post('/api/admin/state', {}, { admin: 'b'.repeat(32) })).status === 401);
  check('no token is refused', (await post('/api/admin/challenge', { wallet: wallet().address }, { admin: false })).status === 401);
  const st = (await post('/api/admin/state', {})).json;
  check('the right token opens admin state on devnet', st.cluster === 'devnet' && st.program === chain.PROGRAMS.devnet && Array.isArray(st.rows));
  check('admin state does not leak the RPC address', !JSON.stringify(st).includes(String(rpc.address().port)));

  // The RPC proxy: admin only when public launches are off; open (rate limited) to visitors while they are on.
  process.env.PUBLIC_LAUNCH = 'off';
  check('with PUBLIC_LAUNCH=off the RPC proxy refuses the public', (await post('/api/rpc/devnet', { method: 'getBalance', params: [] }, { admin: false })).status === 401);
  check('with PUBLIC_LAUNCH=off the public launcher is off', (await post('/api/launch/state', {}, { admin: false })).status === 503);
  delete process.env.PUBLIC_LAUNCH;
  const pubRpc = await post('/api/rpc/devnet', { method: 'getBalance', params: ['x'] }, { admin: false });
  check('visitors can reach the RPC proxy for a launch', pubRpc.status === 200 && pubRpc.json.result === 42);
  check('visitors still cannot call other RPC methods', (await post('/api/rpc/devnet', { method: 'getProgramAccounts' }, { admin: false })).status === 400);
  const via = await post('/api/rpc/devnet', { jsonrpc: '2.0', id: 7, method: 'getBalance', params: ['x'] });
  check('the RPC proxy forwards for the admin', via.status === 200 && via.json.result === 42, JSON.stringify(via.json));
  check('an unlisted RPC method is refused', (await post('/api/rpc/devnet', { method: 'getProgramAccounts' })).status === 400);

  // The launch flow.
  const me = wallet();
  const ch = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const forged = await post('/api/admin/reserve', { wallet: me.address, nonce: ch.nonce, signature: wallet().sign(ch.message) });
  check('a signature from another wallet is refused', forged.status === 401);
  const ch2 = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const rs = await post('/api/admin/reserve', { wallet: me.address, nonce: ch2.nonce, signature: me.sign(ch2.message) });
  check('the signed wallet gets a session', rs.status === 200 && !!rs.json.token);
  const session = rs.json.token;
  check('a session alone, without the admin token, is refused', (await post('/api/admin/metadata', {}, { admin: false, session })).status === 401);

  const png = Buffer.alloc(200); Buffer.from('89504e470d0a1a0a', 'hex').copy(png); png.writeUInt32BE(128, 16); png.writeUInt32BE(128, 20);
  const logo = 'data:image/png;base64,' + png.toString('base64');
  const a = await post('/api/admin/metadata', { logo, name: 'Quantum Breach', symbol: 'BREACH' }, { session });
  check('the coin details are saved', a.status === 201 && !!a.json.id, JSON.stringify(a.json));
  check('a second coin in the same session is refused', (await post('/api/admin/metadata', { logo, name: 'Other', symbol: 'OTH' }, { session })).status === 409);
  const meta = await (await fetch(base + '/metadata/' + a.json.id + '.json')).json();
  check('metadata is served publicly', meta.symbol === 'BREACH');

  const fakeTx = (mint, uri, opts = {}) => {
    const program = chain.PROGRAMS.devnet;
    const keys = [opts.payer || me.address, mint, program, chain.poolFor(mint, program), opts.platform || st.platformId];
    return { meta: { err: opts.err || null }, transaction: { message: { header: { numRequiredSignatures: 2 }, accountKeys: keys, instructions: [{ programIdIndex: 2, data: chain.b58encode(Buffer.concat([Buffer.from([1, 2, 3]), Buffer.from(uri)])) }] } } };
  };
  const sigOf = () => chain.b58encode(crypto.randomBytes(64));
  const launch = async (opts, uri) => { const mint = wallet().address, signature = sigOf(); txs[signature] = fakeTx(mint, uri || a.json.uri, opts); return { mint, res: await post('/api/admin/launched', { id: a.json.id, mint, signature }, { session }) }; };
  check('another platform is refused', (await launch({ platform: wallet().address })).res.status === 422);
  check('another wallet\'s transaction is refused', (await launch({ payer: wallet().address })).res.status === 422);
  check('a failed transaction is refused', (await launch({ err: { x: 1 } })).res.status === 422);
  check('different metadata is refused', (await launch({}, 'https://example.com/other.json')).res.status === 422);
  const la = await launch();
  check('a real launch is listed', la.res.status === 200, JSON.stringify(la.res.json));
  check('the session ends after the launch', (await post('/api/admin/metadata', { logo, name: 'X', symbol: 'X' }, { session })).status === 401);

  // pump.fun: listed only with the platform's fee share in it.
  const platform = wallet();
  process.env.PLATFORM_WALLET = platform.address;
  const ch3 = (await post('/api/admin/challenge', { wallet: me.address })).json;
  const s2 = (await post('/api/admin/reserve', { wallet: me.address, nonce: ch3.nonce, signature: me.sign(ch3.message) })).json.token;
  const p1 = await post('/api/admin/metadata', { logo, name: 'Pumped', symbol: 'PMP' }, { session: s2 });
  const pumpTx = (mint, shares) => {
    const keys = [me.address, mint, chain.PUMP, chain.curveFor(mint), chain.PUMP_FEES];
    const ixs = [{ programIdIndex: 2, data: chain.b58encode(Buffer.concat([Buffer.from([214, 144, 76, 236, 95, 139, 49, 180]), Buffer.from(p1.json.uri)])) }];
    if (shares) {
      const parts = shares.map(([who, bps]) => { const x = Buffer.alloc(34); chain.b58decode(who).copy(x); x.writeUInt16LE(bps, 32); return x; });
      ixs.push({ programIdIndex: 4, data: chain.b58encode(Buffer.concat([Buffer.from([111, 251, 49, 6, 78, 78, 106, 18]), Buffer.from([shares.length, 0, 0, 0]), ...parts])) });
    }
    return { meta: { err: null }, transaction: { message: { header: { numRequiredSignatures: 2 }, accountKeys: keys, instructions: ixs } } };
  };
  const pumpLaunch = async (shares) => { const mint = wallet().address, signature = sigOf(); txs[signature] = pumpTx(mint, shares); return { mint, res: await post('/api/admin/launched', { id: p1.json.id, mint, signature }, { session: s2 }) }; };
  check('a pump.fun launch without the share is refused', (await pumpLaunch(null)).res.status === 422);
  check('a share to another wallet is refused', (await pumpLaunch([[me.address, 9900], [wallet().address, 100]])).res.status === 422);
  const pl = await pumpLaunch([[me.address, 9900], [platform.address, 100]]);
  check('a pump.fun launch with the share is listed', pl.res.status === 200, JSON.stringify(pl.res.json));
  const rows = (await post('/api/admin/state', {})).json.rows;
  check('admin sees both coins, newest first', rows.length === 2 && rows[0].mint === pl.mint && rows[0].shareBps === 100);
  delete process.env.PLATFORM_WALLET;

  check('a coin can be taken off the list', (await post('/api/admin/remove', { id: rows[0].id })).status === 200 && (await post('/api/admin/state', {})).json.rows.length === 1);

  // Pinata: with PINATA_JWT the image and metadata are pinned as public IPFS files and the coin's uri points there.
  const pins = [];
  let pinFail = false;
  const pinata = http.createServer(async (rq, rs) => {
    const body = await new Response(rq, { headers: { 'content-type': rq.headers['content-type'] } }).formData().catch(() => null);
    pins.push({ auth: rq.headers.authorization, network: body && body.get('network'), size: body && body.get('file') ? body.get('file').size : 0 });
    rs.setHeader('Content-Type', 'application/json');
    if (pinFail) { rs.statusCode = 403; return rs.end('{"error":"no"}'); }
    rs.end(JSON.stringify({ data: { cid: 'bafkrei' + String(pins.length).padStart(52, 'a') } }));
  }).listen(0);
  await new Promise((ok) => pinata.once('listening', ok));
  process.env.PINATA_JWT = 'test-jwt'; process.env.PINATA_UPLOAD_URL = 'http://127.0.0.1:' + pinata.address().port + '/v3/files';
  const newSession = async () => { const c = (await post('/api/admin/challenge', { wallet: me.address })).json; return (await post('/api/admin/reserve', { wallet: me.address, nonce: c.nonce, signature: me.sign(c.message) })).json.token; };
  const s3 = await newSession();
  const ip = await post('/api/admin/metadata', { logo, name: 'Pinned', symbol: 'PIN' }, { session: s3 });
  check('with PINATA_JWT the metadata uri is on IPFS', ip.status === 201 && ip.json.ipfs === true && ip.json.uri === 'https://ipfs.io/ipfs/bafkrei' + '2'.padStart(52, 'a'), JSON.stringify(ip.json));
  check('the image is pinned first and named in the metadata', ip.json.image === 'https://ipfs.io/ipfs/bafkrei' + '1'.padStart(52, 'a'));
  check('pins are public and sent with the key', pins.length === 2 && pins.every((x) => x.network === 'public' && x.auth === 'Bearer test-jwt' && x.size > 50));
  await post('/api/admin/release', {}, { session: s3 });
  process.env.PINATA_GATEWAY = 'https://mf7.mypinata.cloud/';
  const s4 = await newSession();
  const gw = await post('/api/admin/metadata', { logo, name: 'Gate', symbol: 'GATE' }, { session: s4 });
  check('PINATA_GATEWAY sets the IPFS host', gw.json.uri.startsWith('https://mf7.mypinata.cloud/ipfs/'), JSON.stringify(gw.json));
  await post('/api/admin/release', {}, { session: s4 });
  pinFail = true;
  const s5 = await newSession();
  const bad = await post('/api/admin/metadata', { logo, name: 'Fail', symbol: 'FAIL' }, { session: s5 });
  check('a refused Pinata key stops the launch with a clear error', bad.status === 502 && /PINATA_JWT/.test(bad.json.error), JSON.stringify(bad.json));
  await post('/api/admin/release', {}, { session: s5 });
  delete process.env.PINATA_JWT; delete process.env.PINATA_UPLOAD_URL; delete process.env.PINATA_GATEWAY; pinata.close();

  // Public launches from /launch: no admin token, their own list, and they never take over the site coin.
  check('a guest cannot launch', (await post('/api/launch/state', {}, { admin: false })).status === 401 && (await post('/api/launch/challenge', { wallet: wallet().address }, { admin: false })).status === 401);
  jar = ann;
  const ps = (await post('/api/launch/state', {}, { admin: false })).json;
  check('the public launcher shares the platform settings', ps.program === chain.PROGRAMS.devnet && ps.platformId === st.platformId && !JSON.stringify(ps).includes(String(rpc.address().port)));
  const vis = wallet();
  const pch = (await post('/api/launch/challenge', { wallet: vis.address }, { admin: false })).json;
  const prs = await post('/api/launch/reserve', { wallet: vis.address, nonce: pch.nonce, signature: vis.sign(pch.message) }, { admin: false });
  check('a visitor gets a launch session without the admin token', prs.status === 200 && !!prs.json.token);
  const psess = prs.json.token;
  check('a visitor session does not open admin calls', (await post('/api/admin/metadata', { logo, name: 'Sneaky', symbol: 'SNK' }, { admin: false, session: psess })).status === 401);
  check('a look-alike of the site coin is refused', (await post('/api/launch/metadata', { logo, name: 'AlphaPad Two', symbol: 'DEX' }, { admin: false, session: psess })).status === 400);
  check('the site ticker is refused', (await post('/api/launch/metadata', { logo, name: 'Other', symbol: 'ALPHAPAD' }, { admin: false, session: psess })).status === 400);
  { const w0 = wallet(), n0 = (await post('/api/admin/challenge', { wallet: w0.address })).json, r0 = (await post('/api/admin/reserve', { wallet: w0.address, nonce: n0.nonce, signature: w0.sign(n0.message) })).json, m0 = await post('/api/admin/metadata', { logo, name: 'AlphaPad', symbol: 'ALPHAPAD' }, { session: r0.token }); check('but the admin can use it', m0.status < 300 && !!m0.json.uri, JSON.stringify(m0.json)); await post('/api/admin/release', {}, { session: r0.token }); check('and nobody else gets in that way', (await post('/api/admin/challenge', { wallet: w0.address }, { admin: false })).status === 401); }
  const pm = await post('/api/launch/metadata', { logo, name: 'Visitor Coin', symbol: 'VIS' }, { admin: false, session: psess });
  check('a visitor coin gets metadata', pm.status === 201, JSON.stringify(pm.json));
  const pmeta = await (await fetch(base + '/metadata/' + pm.json.id + '.json')).json();
  check('a visitor coin does not point at this site', pmeta.symbol === 'VIS' && !pmeta.external_url);
  const pmint = wallet().address, psig = sigOf();
  txs[psig] = fakeTx(pmint, pm.json.uri, { payer: vis.address });
  const pl2 = await post('/api/launch/launched', { id: pm.json.id, mint: pmint, signature: psig, room: 'lobby', pitch: 'made this today' }, { admin: false, session: psess });
  check('a visitor launch is confirmed', pl2.status === 200, JSON.stringify(pl2.json));
  const lr = await get('/api/room/launches'), lm = lr.msgs[lr.msgs.length - 1]; check('it is called out, marked as theirs', lm.k === 'launch' && lm.mint === pmint && lm.u.n === 'ann' && lm.t === 'made this today' && lr.coins[pmint].launched.n === 'ann' && lr.coins[pmint].s === 'VIS', JSON.stringify(lm)); check('and in the room they picked', (await get('/api/room/lobby')).msgs.some((m) => m.k === 'launch' && m.mint === pmint)); check('it is on their record', (await get('/api/who/ann')).launches[0].mint === pmint);
  check('the office lists visitor coins as visitors', (await post('/api/admin/state', {})).json.rows.some((r) => r.mint === pmint && r.pub));
  check('the launch page is served', (await fetch(base + '/launch')).status === 200);


  // The office.
  jar = ''; for (const p of ['state', 'visitors', 'notice', 'message', 'person', 'room', 'attach', 'remove']) if ((await post('/api/admin/' + p, {}, { admin: false })).status !== 401) check('the office is locked: ' + p, false);
  await post('/api/admin/person', { what: 'mod', name: 'ann' }); check('a mod can mute everywhere', (await as(ann, 'hush', { room: 'lobby', uid: bid, s: 3600 })).status === 200 && (await as(bob, 'say', { room: 'lobby', text: 'hey hey' })).status === 403 && (await as(bob, 'vote', { mint: coin, v: 'in' })).status === 403); check('a mod cannot be muted by a mod', (await as(ann, 'hush', { room: 'lobby', uid: (await get('/api/who/ann')).id, s: 3600 })).status === 403); await post('/api/admin/person', { what: 'free', name: 'bob' }); check('and let back in', (await as(bob, 'say', { room: 'lobby', text: 'thanks' })).status === 200);
  check('launching can be switched off', (() => { process.env.PUBLIC_LAUNCH = 'off'; return true; })() && (await as(ann, 'launch/state')).status === 503); delete process.env.PUBLIC_LAUNCH;
  const ac = new AbortController(), rd = (await fetch(base + '/api/stream', { signal: ac.signal })).body.getReader(), heard = (async () => { let x = ''; for (let i = 0; i < 40; i++) { const { value, done } = await rd.read(); if (done) break; x += Buffer.from(value).toString(); if (x.includes('back soon')) break; } return x; })(); await slow(); await as(bob, 'say', { room: 'lobby', text: 'live message' }); await post('/api/admin/notice', { text: 'back soon' }); const x = await Promise.race([heard, new Promise((ok) => setTimeout(() => ok('timeout'), 4000))]); check('open pages hear it at once', x.includes('event: hello') && x.includes('live message') && x.includes('back soon')); ac.abort();
  save(); const kept = JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'chat-lobby.json'), 'utf8')); check('messages, accounts and calls are kept', kept.some((m) => m.t === 'live message') && fs.readFileSync(path.join(process.env.DATA_DIR, 'people.json'), 'utf8').includes('"ann"') && fs.readFileSync(path.join(process.env.DATA_DIR, 'calls.json'), 'utf8').includes('volume is up'));

  // Support.
  check('no wallet set, no support button', (await get('/api/start')).support === null); process.env.PLATFORM_WALLET = 'not a wallet'; check('a broken address is not offered', (await get('/api/start')).support === null); process.env.PLATFORM_WALLET = w.address; check('support goes to PLATFORM_WALLET', (await get('/api/start')).support.to === w.address); delete process.env.PLATFORM_WALLET;

  // Pictures.
  {
  const { pics, P: people, R: rooms } = server._, shots = JSON.parse(fs.readFileSync(path.join(__dirname, 'pics.json'), 'utf8')), jpg = (k) => Buffer.from(shots[k], 'base64'), { rebuild } = require('../server/pics'), DAY = 86400000;
  for (const k of ['base', 'prog']) { const r = rebuild(jpg(k)); check('a photo is cleaned: ' + k, jpg(k).includes('SecretCam') && r.w === 60 && r.h === 40 && !/SecretCam|Exif|hidden note/.test(r.data.toString('latin1')) && r.data.length < jpg(k).length); } fs.writeFileSync(path.join(os.tmpdir(), 'pad-clean.jpg'), rebuild(jpg('prog')).data);
  check('anything stuck on the end is dropped', !rebuild(Buffer.concat([jpg('base'), Buffer.from('<script>x</script>')])).data.includes('script')); check('broken, fake and oversized ones are refused', [Buffer.from('<svg onload=alert(1)>'.repeat(20)), jpg('base').subarray(0, 700), Buffer.concat([jpg('base').subarray(0, 40), Buffer.alloc(500, 0xff)]), jpg('wide'), Buffer.alloc(0), Buffer.concat([Buffer.from([0x89, 0x50]), jpg('base')])].every((b) => rebuild(b) === null)); let odd = 0; for (let i = 0; i < 3000; i++) { const b = Buffer.from(jpg('prog')); b[2 + crypto.randomInt(b.length - 2)] = crypto.randomInt(256); try { rebuild(b); } catch (e) { odd++; } } check('damaged files never crash it', odd === 0);
  const up = async (c, body = jpg('base'), h = {}) => { const r = await fetch(base + '/api/pic', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Cookie: c, ...h }, body }); return { status: r.status, json: await r.json().catch(() => ({})) }; }, see = (id, c = bob, h = {}) => fetch(base + '/pic/' + id + '.jpg', { headers: { Cookie: c, ...h } }), office = (b) => post('/api/admin/pics', b, { jar: '' }), A = people.byName('ann'), B = people.byName('bob'); A.role = '';
  check('off until the admin says so', (await up(ann)).status === 403 && (await get('/api/start')).pics === false); await office({ what: 'on' }); check('a guest cannot', (await up(g)).status === 403); check('a brand new account waits a day', /after a day/.test((await up(ann)).json.error)); A.at -= 2 * DAY; B.at -= 2 * DAY; check('another site cannot upload for you', (await up(ann, jpg('base'), { Origin: 'https://evil.xyz' })).status === 403); check('only pictures', (await up(ann, Buffer.from('hello'))).status === 400 && (await up(ann, jpg('base'), { 'Content-Type': 'text/html' })).status === 415);
  const p1 = (await up(ann)).json.id; check('nobody can see it before it is posted', (await see(p1)).status === 404); check('or post somebody else\u2019s', (await as(bob, 'say', { room: 'lobby', text: '', pic: p1 })).status === 400); const s1 = await as(ann, 'say', { room: 'lobby', text: '', pic: p1 }), m1 = (await get('/api/room/lobby')).msgs.pop(); check('it can be posted without words', s1.status === 200 && m1.pic.id === p1 && m1.pic.w === 60 && m1.t === '', JSON.stringify(s1.json)); check('and starts covered', m1.pic.cover === 1); const v1 = await see(p1); check('people here can open it', v1.status === 200 && v1.headers.get('content-type') === 'image/jpeg' && /sandbox/.test(v1.headers.get('content-security-policy')) && !Buffer.from(await v1.arrayBuffer()).includes('SecretCam')); check('other sites and passers-by cannot', (await see(p1, '')).status === 404 && (await see(p1, bob, { 'Sec-Fetch-Site': 'cross-site' })).status === 404); check('the same picture is not posted twice', (await as(ann, 'say', { room: 'lobby', text: 'x', pic: p1 })).status === 400);
  await as(bob, 'report', { id: m1.id }); check('one report is not enough', (await see(p1)).status === 200); await as(g, 'report', { id: m1.id }); check('two hide it from everybody', (await see(p1)).status === 404 && (await get('/api/room/lobby')).msgs.find((m) => m.id === m1.id).x === 'reported'); check('its poster can\u2019t get rid of it now', (await as(ann, 'remove', { id: m1.id })).status !== 200); let of = (await office({})).json; check('it waits in the office', of.list[0].id === p1 && of.list[0].hold); check('where only the admin can open it', (await post('/api/admin/picfile', { id: p1 }, { admin: false, jar: bob })).status === 401 && (await fetch(base + '/api/admin/picfile', { method: 'POST', headers: { 'X-Admin-Token': ADMIN }, body: JSON.stringify({ id: p1 }) })).headers.get('content-type') === 'image/jpeg'); await post('/api/admin/message', { what: 'restore', id: m1.id }); check('and can be put back', (await see(p1)).status === 200);
  const disk = (id, d = 'pics') => fs.existsSync(path.join(process.env.DATA_DIR, 'media', d, id + '.jpg')), send1 = async (c, t = '') => { await slow(); const id = (await up(c)).json.id, r = await as(c, 'say', { room: 'lobby', text: t, pic: id }); return [id, r.json.id]; }; const [p2, m2] = await send1(ann, 'my chart'); await as(ann, 'remove', { id: m2 }); check('removing your own erases the file', !disk(p2) && (await see(p2)).status === 404);
  A.role = 'mod'; const [p3, m3] = await send1(bob), [p4] = await send1(bob); check('a member can\u2019t use the mod tools', (await as(g, 'picmod', { id: m3, what: 'ban' })).status === 403); check('a mod can delete and ban', (await as(ann, 'picmod', { id: m3, what: 'ban' })).status === 200 && !disk(p3) && !disk(p4) && (await as(bob, 'say', { room: 'lobby', text: 'back again' })).status === 403); people.mute(B.id, 0);
  const [p5, m5] = await send1(bob, 'awful'), [p6, m6] = await send1(bob); await as(ann, 'picmod', { id: m5, what: 'lock' }); of = (await office({})).json; check('locking keeps the file where nobody can open it', !disk(p5) && disk(p5, 'locked') && (await see(p5)).status === 404 && (await post('/api/admin/picfile', { id: p5 })).status === 404 && of.locked[0].id === p5 && of.locked[0].by === 'ann'); check('bans them and holds their other pictures', (await see(p6)).status === 404 && disk(p6) && of.list.find((x) => x.id === p6).hold && (await up(bob)).status === 403); check('and nothing brings it back or erases it', (await post('/api/admin/message', { what: 'restore', id: m5 })).status === 400 && (await post('/api/admin/message', { what: 'remove', id: m5 })).status === 400 && disk(p5, 'locked')); people.mute(B.id, 0); await office({ what: 'delete', id: p6 });
  const now0 = Date.now; Date.now = () => now0() + 31 * DAY; pics.sweep(); Date.now = now0; check('old ones are erased, locked ones stay', !disk(p1) && disk(p5, 'locked')); const [p7] = await send1(ann); check('a known mod\u2019s picture opens straight away', !(await get('/api/room/lobby')).msgs.pop().pic.cover); await office({ what: 'off' }); check('switching it off stops new ones', (await up(ann)).status === 403 && (await see(p7)).status === 200); save(); check('the list is kept', fs.readFileSync(path.join(process.env.DATA_DIR, 'pics.json'), 'utf8').includes(p7)); A.role = '';
  }

  // Who is here.
  const tabs = [ann, ann, bob, g].map((c) => { const a = new AbortController(); return fetch(base + '/api/stream', { headers: { Cookie: c }, signal: a.signal }).then(() => a); }); const opened = await Promise.all(tabs); let hr = (await get('/api/start')).online; check('everybody here is listed once', hr.n === 3 && hr.guests === 1 && hr.who.map((x) => x.n).join() === 'ann,bob', JSON.stringify(hr)); check('without ids or wallets', !/"id"|wallet/.test(JSON.stringify(hr)));
  await as(ann, 'quiet', { hide: true }); hr = (await get('/api/start')).online; check('a member can keep their name out of it', hr.who.length === 1 && hr.quiet === 1 && hr.n === 3); check('a guest has nothing to hide', (await as(g, 'quiet', { hide: true })).status === 401); opened.forEach((a) => a.abort()); await slow(); check('and people drop off when they leave', (await get('/api/start')).online.who.length === 0);

  // Pages and odd input.
  for (const p of ['/', '/r/lobby', '/coin/' + coin, '/u/ann', '/launch', '/rules', '/admin', '/og.png', '/pad.css', '/favicon.svg', '/icon-180.png', '/icon-512.png', '/app.webmanifest', '/fonts/archivo.woff2', '/api/health', '/api/callers']) { const r = await fetch(base + p); if (r.status !== 200) check('serves ' + p, false, r.status); }
  const home = await (await fetch(base + '/')).text(); check('the page is filled in', !home.includes('<!--HEAD-->') && !home.includes('%B%')); for (const p of ['/..%2fpackage.json', '/%E0%A4%A', '/fonts/../../server/core.js', '/images/x.png', '/api/room/__proto__', '/api/room/nope', '/api/who/nobody_here', '/call/99999', '/api/coin/' + '1'.repeat(40)]) { const r = await fetch(base + p, { redirect: 'manual' }); check('refuses ' + p, [302, 400, 404].includes(r.status), r.status); }
  check('odd bodies do no harm', (await fetch(base + '/api/say', { method: 'POST', body: '[1' })).status === 400 && (await fetch(base + '/constructor', { method: 'POST', body: '{}' })).status === 405 && (await as(ann, 'say', { room: { a: 1 }, text: ['x'] })).status === 400 && (await as(ann, 'vote', { mint: '__proto__', v: 'in' })).status === 404);

  console.log(failed ? failed + ' failed' : 'Server passes'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
