'use strict';
// Accounts, guests and sessions. An account is a username and a password. An email is never asked for, so a linked wallet is
// the only way back in after a lost password. Guests get a number for a name, so nobody can pose as somebody else.
const crypto = require('crypto');
const { promisify } = require('util');
const { verifySignature } = require('./core');
const { SLUR } = require('./filter');
const scrypt = promisify(crypto.scrypt);
const NAME = /^[A-Za-z][A-Za-z0-9_]{2,15}$/, DAY = 86400000, LAST = 60 * DAY, NONCE = 5 * 60000;
// Names people would trust for the wrong reason, also when spelled with look-alike digits.
const TAKEN = 'admin administrator mod mods moderator support help helpdesk staff team official system alphapad owner root security phantom solana solflare pumpfun raydium everyone here null undefined'.split(' ');
const flat = (n) => n.toLowerCase().replace(/0/g, 'o').replace(/[1i]/g, 'l').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/_+/g, '');

function makePeople({ saved, secret, onChange }) {
  const S = Object.assign({ users: {}, seq: 0, bans: {} }, saved || {}), byName = new Map(), byWallet = new Map(), nonces = new Map(); let guests = new Map();
  for (const u of Object.values(S.users)) { byName.set(u.n.toLowerCase(), u); if (u.wallet) byWallet.set(u.wallet, u); }
  const sign = (b) => crypto.createHmac('sha256', secret).update('session.' + b).digest('base64url').slice(0, 32), touch = () => onChange && onChange();
  const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const hash = async (pw, salt) => (await scrypt(String(pw).normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 })).toString('base64url');

  function badName(n) {
    if (!NAME.test(n || '')) return 'A username is 3 to 16 letters, numbers or underscores, and starts with a letter.';
    if (TAKEN.some((t) => flat(t) === flat(n)) || /^guest/i.test(n) || flat(n).includes(flat('alphapad')) || /^(admin|support|alphapad|official)|(_admin|_support|_mod|_official)$/i.test(n) || SLUR.test(n)) return 'That name isn\u2019t available.';
    if (byName.has(n.toLowerCase()) || [...byName.values()].some((u) => flat(u.n) === flat(n))) return 'That name is taken, or too close to one that is.';
    return null;
  }
  async function register(n, pw) {
    const e = badName(n); if (e) return { error: e }; if (typeof pw !== 'string' || pw.length < 8 || pw.length > 200) return { error: 'Use a password of at least 8 characters.' }; if (pw.toLowerCase() === n.toLowerCase() || /^(password|12345678|qwertyui)/i.test(pw)) return { error: 'That password is too easy to guess.' };
    const salt = crypto.randomBytes(16).toString('base64url'), h = await hash(pw, salt), again = badName(n); if (again) return { error: again };
    const u = { id: 'u' + (++S.seq), n, salt, h, at: Date.now(), role: '', wallet: null, v: 1 }; S.users[u.id] = u; byName.set(n.toLowerCase(), u); touch(); return { user: u };
  }
  async function login(n, pw) { const u = byName.get(String(n || '').toLowerCase()), h = await hash(String(pw || '').slice(0, 200), u ? u.salt : 'nobody'); return u && same(h, u.h) ? { user: u } : { error: 'Wrong username or password.' }; }
  async function password(u, old, next, viaWallet) { if (!viaWallet && !same(await hash(String(old || ''), u.salt), u.h)) return { error: 'The current password is wrong.' }; if (typeof next !== 'string' || next.length < 8 || next.length > 200) return { error: 'Use a password of at least 8 characters.' }; u.salt = crypto.randomBytes(16).toString('base64url'); u.h = await hash(next, u.salt); u.v++; touch(); return { ok: true }; }

  /* ---------- sessions, kept in a signed cookie ---------- */
  const cookie = (u, wallet) => { const b = [u.id, u.guest ? u.n.slice(6) : u.v, Date.now() + LAST, wallet ? 1 : 0].join('.'); return b + '.' + sign(b); };
  function read(tok) {
    const p = String(tok || '').split('.'); if (p.length !== 5 || !same(sign(p.slice(0, 4).join('.')), p[4]) || Number(p[2]) < Date.now()) return null;
    if (p[0][0] === 'g') { let g = guests.get(p[0]); if (!g) { g = { id: p[0], n: 'guest-' + p[1], guest: true, at: Date.now() }; guests.set(g.id, g); if (guests.size > 20000) guests = new Map([...guests].slice(-10000)); } return { user: g }; }
    const u = S.users[p[0]]; return u && String(u.v) === p[1] ? { user: u, wallet: p[3] === '1' } : null;
  }
  const guest = () => { const g = { id: 'g' + crypto.randomBytes(8).toString('hex'), n: 'guest-' + crypto.randomInt(1000, 99999), guest: true, at: Date.now() }; guests.set(g.id, g); return g; };

  /* ---------- wallets ---------- */
  const words = (host, nonce) => 'ALPHAPAD\n\nSign to show this wallet is yours at ' + host + '.\nThis costs nothing and sends no transaction.\n\nNonce: ' + nonce;
  function nonce(host) { const now = Date.now(); if (nonces.size > 5000) for (const [k, t] of nonces) if (now - t > NONCE) nonces.delete(k); const n = crypto.randomBytes(12).toString('hex'); nonces.set(n, now); return { nonce: n, message: words(host, n) }; }
  function proven(host, w, n, sig) { const t = nonces.get(n); nonces.delete(n); return !!t && Date.now() - t < NONCE && verifySignature(w, words(host, n), sig); }
  function link(u, w) { const o = byWallet.get(w); if (o && o !== u) return { error: 'That wallet is linked to another account.' }; if (u.wallet) byWallet.delete(u.wallet); u.wallet = w; byWallet.set(w, u); touch(); return { ok: true }; }
  function unlink(u) { if (u.wallet) byWallet.delete(u.wallet); u.wallet = null; touch(); }

  /* ---------- being told off ---------- */
  function stopped(u, ipKey) { const now = Date.now(), b = Math.max(u.mute || 0, S.bans[u.id] || 0, S.bans[ipKey] || 0); if (b <= now) return null; return b - now > 3650 * DAY ? 'You can\u2019t post here.' : 'You can\u2019t post for another ' + (b - now > 3600000 ? Math.ceil((b - now) / 3600000) + ' h.' : Math.ceil((b - now) / 60000) + ' min.'); }
  function mute(id, ms, ipKey) { const until = ms > 0 ? Date.now() + ms : 0; if (until) { S.bans[id] = until; if (ipKey && id[0] === 'g') S.bans[ipKey] = Math.min(until, Date.now() + DAY); } else delete S.bans[id]; for (const k of Object.keys(S.bans)) if (S.bans[k] < Date.now()) delete S.bans[k]; touch(); }
  return { S, register, login, password, cookie, read, guest, nonce, proven, link, unlink, stopped, mute, byWallet: (w) => byWallet.get(w) || null, byName: (n) => byName.get(String(n || '').toLowerCase()) || null, get: (id) => S.users[id] || guests.get(id) || null, count: () => byName.size, badName };
}
module.exports = { makePeople };
