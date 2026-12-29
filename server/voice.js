'use strict';
// The trading floor: one live voice room. LiveKit carries the sound. This decides who may come in and who may talk, shows
// everybody who is there, and keeps the minutes inside the free plan. Nothing is recorded.
const crypto = require('crypto');
const ROOM = 'floor', MIN = 60000, HOUR = 60 * MIN, QUIET = 10 * MIN, ALONE = 5 * MIN, POLL = 20000, MAX = 50;
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function sign(key, secret, claims, ttl) { const t = Math.floor(Date.now() / 1000), h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ iss: key, nbf: t - 10, exp: t + ttl, ...claims }); return h + '.' + crypto.createHmac('sha256', secret).update(h).digest('base64url'); }

function makeVoice({ env, saved, onSave, cast, person, blocked, log }) {
  const conf = () => { const url = env('LIVEKIT_URL').replace(/\/+$/, ''), key = env('LIVEKIT_API_KEY'), secret = env('LIVEKIT_API_SECRET'), n = Number(env('VOICE_MINUTES')), any = !!(url || key || secret); return { any, ok: /^(wss|https|ws|http):\/\/[^\s/]+$/.test(url) && !!key && !!secret, url: url.replace(/^http/, 'ws'), api: url.replace(/^ws/, 'http'), key, secret, cap: env('VOICE_MINUTES') !== '' && n >= 0 ? n : 4500 }; };
  const S = Object.assign({ month: '', used: 0, off: false }, saved || {}), month = () => new Date().toISOString().slice(0, 7);
  let people = [], lastSync = 0, talkAt = Date.now(), aloneAt = 0, expect = 0, busy = null, again = null, error = '', shown = '';
  const kicked = new Map(), silenced = new Map(), held = (m, id) => (m.get(id) || 0) > Date.now();
  const roll = () => { if (S.month !== month()) { S.month = month(); S.used = 0; onSave(); } }, full = () => { roll(); return S.used >= conf().cap; };
  const state = () => { const c = conf(); return c.ok ? { open: !S.off && !full(), why: S.off ? 'off' : full() ? 'full' : '', people: people.map(({ id, n, g, mic }) => ({ id, n, ...(g ? { g: 1 } : {}), mic: mic ? 1 : 0 })) } : null; };
  const tell = () => { const j = JSON.stringify(state()); if (j !== shown) { shown = j; cast('voice', state()); } };

  async function api(method, body) {
    const c = conf(), r = await fetch(c.api + '/twirp/livekit.RoomService/' + method, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + sign(c.key, c.secret, { video: { roomAdmin: true, roomCreate: true, room: ROOM } }, 60) }, body: JSON.stringify(body), signal: AbortSignal.timeout(6000) });
    const j = await r.json().catch(() => ({})); if (r.ok) return j; const e = new Error(j.msg || 'LiveKit answered ' + r.status); e.code = j.code; throw e;
  }
  const out = (id) => api('RemoveParticipant', { room: ROOM, identity: id }).catch((e) => { if (e.code !== 'not_found') throw e; });
  async function clear() { try { await api('DeleteRoom', { room: ROOM }); } catch (e) { if (e.code !== 'not_found') throw e; } people = []; expect = 0; tell(); }

  // Who is there now. Minutes are counted here, since every person connected uses them, also when only listening.
  async function look() {
    const c = conf(); if (!c.ok) return; let l; try { l = (await api('ListParticipants', { room: ROOM })).participants || []; error = ''; } catch (e) { if (e.code !== 'not_found') { error = e.message; throw e; } l = []; error = ''; }
    const now = Date.now(), gap = lastSync ? Math.min(now - lastSync, 5 * MIN) : 0, before = new Set(people.map((p) => p.id)); lastSync = now; roll();
    people = l.filter((p) => p.state !== 'DISCONNECTED').map((p) => { const u = person(p.identity); return { id: p.identity, n: u ? u.n : p.name || 'guest', g: !u || !!u.guest, mic: (p.tracks || []).some((t) => (t.source === 'MICROPHONE' || t.source === 2) && !t.muted) }; });
    // Being a little over is better than running out, so everybody who just came in counts for a whole minute.
    if (people.length) { S.used += people.reduce((a, p) => a + (before.has(p.id) ? gap / MIN : 1), 0); onSave(); }
    for (const p of people.slice()) if (held(kicked, p.id) || blocked(p.id)) { people = people.filter((x) => x !== p); await out(p.id); }
    if (people.some((p) => p.mic) || !people.length) talkAt = now; aloneAt = people.length === 1 ? aloneAt || now : 0;
    if (people.length && (S.off || full() || now - talkAt > QUIET || (aloneAt && now - aloneAt > ALONE))) { log('Voice closed: ' + (S.off ? 'switched off' : full() ? 'minutes used up' : aloneAt ? 'one person left' : 'nobody talking')); await clear(); talkAt = now; aloneAt = 0; } tell();
  }
  const sync = () => { if (busy) { again = again || busy.catch(() => {}).then(() => { again = null; return sync(); }); return again; } busy = look().finally(() => { busy = null; }); return busy; };
  let soonT = null, due = 0; const soon = (ms = 600) => { const at = Date.now() + ms; if (soonT) { if (due <= at) return; clearTimeout(soonT); } due = at; soonT = setTimeout(() => { soonT = null; sync().catch((e) => log('Voice: ' + e.message)); }, ms); if (soonT.unref) soonT.unref(); };
  const tick = () => { if (conf().ok && (people.length || Date.now() < expect || Date.now() - lastSync > 5 * MIN)) return sync(); return null; };

  function enter(u) {
    const c = conf(); if (!c.ok) return { status: 404, error: 'Voice isn\u2019t set up here yet.' }; if (S.off) return { status: 503, error: 'The trading floor is closed right now.' }; if (full()) return { status: 503, error: 'Voice has used up its minutes for this month. It opens again on the 1st.' };
    if (held(kicked, u.id)) return { status: 403, error: 'A moderator took you out of voice. Try again in an hour.' }; const others = people.filter((p) => p.id !== u.id); if (others.length >= MAX) return { status: 503, error: 'The trading floor is full. Try again in a moment.' }; if (u.guest && !others.length) return { status: 409, error: 'Nobody\u2019s on the floor yet. Pick a username to open it.', join: true };
    const talk = !u.guest && !held(silenced, u.id); expect = Date.now() + 2 * MIN; aloneAt = 0;
    return { ok: true, url: c.url, talk, token: sign(c.key, c.secret, { sub: u.id, name: u.n, video: { room: ROOM, roomJoin: true, canPublish: talk, canPublishSources: ['microphone'], canPublishData: false, canSubscribe: true } }, 60) };
  }
  async function mod(id, what) {
    if (!people.some((p) => p.id === id)) return { status: 404, error: 'They already left.' };
    if (what === 'kick') { kicked.set(id, Date.now() + HOUR); await out(id); } else { silenced.set(id, Date.now() + HOUR); await api('UpdateParticipant', { room: ROOM, identity: id, permission: { canSubscribe: true, canPublish: false, canPublishData: false } }); } soon(300); return { ok: true };
  }
  async function drop(id) { if (conf().ok && people.some((p) => p.id === id)) { await out(id); soon(300); } }
  async function power(on) { S.off = !on; onSave(); if (S.off && conf().ok) await clear().catch((e) => { error = e.message; }); tell(); return { ok: true }; }
  return { S, enter, mod, drop, power, state, tick, sync, soon, admin: () => { const c = conf(); roll(); return { any: c.any, ok: c.ok, off: S.off, used: Math.round(S.used), cap: c.cap, error, people: people.length }; } };
}
module.exports = { makeVoice, sign, POLL };
