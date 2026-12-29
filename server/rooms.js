'use strict';
// Rooms and what is said in them. Official rooms come with the site. Members can open rooms of their own and look after them.
const crypto = require('crypto');
const { clean, check, SLUR } = require('./filter');
const KEEP = 400, HIDE_AT = 4, HIDE_PIC = 2, MINE = 2, MAX_ROOMS = 300;
const OFFICIAL = [['lobby', 'Lobby', 'Say hello and talk about anything'], ['calls', 'Calls', 'Every call lands here, stamped with its market cap'], ['launches', 'Launches', 'New coins, launched from this page'], ['pumping', 'Pumping', 'Whatever is moving right now'], ['rugs', 'Rug watch', 'Warn people. Bring receipts'], ['offtopic', 'Off topic', 'Anything but coins']];
const REACT = ['\u{1F525}', '\u{1F440}', '\u{1F48E}', '\u{1F923}', '\u{1F480}', '\u{1F6A9}'];

function makeRooms({ saved, history, onEvent, onRoom }) {
  const S = Object.assign({ rooms: [], seq: 0, reports: [] }, saved || {}), M = new Map(), at = new Map(), said = new Map();
  if (!S.rooms.length) S.rooms = OFFICIAL.map(([id, name, about]) => ({ id, name, about, by: null, at: Date.now(), slow: 0, muted: {} }));
  for (const r of S.rooms) { const h = (history && history(r.id)) || []; M.set(r.id, h); for (const m of h) at.set(m.id, m); S.seq = Math.max(S.seq, ...h.map((m) => m.id)); }
  const room = (id) => S.rooms.find((r) => r.id === id) || null, emit = (k, d) => onEvent && onEvent(k, d), dirty = (id) => onRoom && onRoom(id);

  function add(id, m) { const l = M.get(id); if (!l) return null; const x = { id: ++S.seq, c: id, at: Date.now(), ...m }; l.push(x); at.set(x.id, x); while (l.length > KEEP) at.delete(l.shift().id); dirty(id); emit('msg', view(x)); return x; }
  // Everything the page may know about a message. Hidden and deleted ones lose their words.
  function view(m) { if (m.x) return { id: m.id, c: m.c, at: m.at, u: m.u, x: m.x }; const { reps, ip, ...o } = m; return o; }
  const list = (id, before, n = 60) => { const l = M.get(id) || [], e = before ? l.filter((m) => m.id < before) : l; return e.slice(-n).map(view); };

  // Whether this person may say this here, right now. Mods skip the waits.
  function may(u, id, raw, mod) {
    const r = room(id); if (!r) return { error: 'That room is gone.' }; if ((r.muted[u.id] || 0) > Date.now()) return { error: 'The owner of this room has muted you here.' };
    const c = clean(raw); if (c.error) return c; const e = check(c.text, { guest: u.guest }); if (e) return { error: e };
    const now = Date.now(), k = said.get(u.id) || { t: [], last: '', rooms: {} };
    if (!mod) {
      const gap = Math.max(u.guest ? 3000 : 700, (r.slow || 0) * 1000), left = (k.rooms[id] || 0) + gap - now; if (left > 0) return { error: r.slow ? 'Slow mode is on. ' + Math.ceil(left / 1000) + ' s to go.' : 'Slow down a little.', wait: true };
      k.t = k.t.filter((t) => now - t < 60000); if (k.t.length >= (u.guest ? 8 : 25)) return { error: 'That\u2019s a lot of messages. Give it a minute.' };
      if (c.text.length > 12 && k.last === c.text && now - k.at < 60000) return { error: 'You just said that.' };
    }
    k.t.push(now); k.rooms[id] = now; k.last = c.text; k.at = now; said.set(u.id, k); if (said.size > 20000) said.clear();
    return { text: c.text };
  }
  function quote(re, id) { const m = at.get(Number(re)); return m && m.c === id && !m.x && m.u ? { id: m.id, n: m.u.n, t: (m.t || (m.k === 'call' ? 'a call' : m.pic ? 'a picture' : 'a coin')).slice(0, 90) } : null; }
  function react(u, id, e) { const m = at.get(Number(id)); if (!m || m.x || !REACT.includes(e)) return { error: 'That message is gone.' }; const rx = m.rx || (m.rx = {}), l = rx[e] || (rx[e] = []), i = l.indexOf(u.id); if (i >= 0) l.splice(i, 1); else if (l.length < 200) l.push(u.id); if (!l.length) delete rx[e]; dirty(m.c); emit('rx', { id: m.id, c: m.c, rx: m.rx }); return { ok: true }; }

  /* ---------- keeping order ---------- */
  // Site mods can act anywhere. A room's owner can act in their own room.
  const rules = (u, id) => { const r = room(id); return !!u && !u.guest && (u.role === 'mod' || (r && r.by === u.id)); };
  function remove(id, how) { const m = at.get(Number(id)); if (!m || m.x === 'locked') return { error: 'That message is gone.' }; if (how === 'self' && m.x) return { error: 'A moderator is looking at that one.' }; if (m.k === 'call') return { error: 'Calls stay up. That\u2019s the point of them.' }; m.x = how; S.reports = S.reports.filter((r) => r.id !== m.id); dirty(m.c); emit('gone', { id: m.id, c: m.c, x: how }); return { ok: true, m }; }
  // Out of sight at once, waiting for the admin.
  function hide(id) { const m = at.get(Number(id)); if (!m || m.x || m.k === 'call') return; m.x = 'reported'; if (m.u && !S.reports.some((r) => r.id === m.id)) S.reports.unshift({ id: m.id, c: m.c, by: m.u.n, uid: m.u.id, t: (m.t || (m.pic ? 'A picture' : '')).slice(0, 200), at: Date.now(), why: [], n: 0 }); dirty(m.c); emit('gone', { id: m.id, c: m.c, x: 'reported' }); }
  function restore(id) { const m = at.get(Number(id)); if (!m || !m.x || m.x === 'locked') return { error: 'Nothing to put back.' }; if (!m.t && !m.pic && !m.mint) return { error: 'That picture was deleted.' }; delete m.x; m.reps = []; m.ok = true; S.reports = S.reports.filter((r) => r.id !== m.id); dirty(m.c); emit('back', view(m)); return { ok: true }; }
  function report(u, id, why) {
    const m = at.get(Number(id)); if (!m || m.x || !m.u) return { error: 'That message is gone.' }; if (m.ok) return { ok: true }; m.reps = m.reps || []; if (m.reps.includes(u.id)) return { ok: true }; m.reps.push(u.id);
    let r = S.reports.find((x) => x.id === m.id); if (!r) { r = { id: m.id, c: m.c, by: m.u.n, uid: m.u.id, t: (m.t || (m.pic ? 'A picture' : m.k) || '').slice(0, 200), at: Date.now(), why: [], n: 0 }; S.reports.unshift(r); S.reports = S.reports.slice(0, 200); } r.n = m.reps.length; if (why) r.why = r.why.concat(String(why).slice(0, 60)).slice(-6);
    if (r.n >= (m.pic ? HIDE_PIC : HIDE_AT) && m.k !== 'call') { m.x = 'reported'; emit('gone', { id: m.id, c: m.c, x: 'reported' }); } dirty(m.c); return { ok: true };
  }
  function hush(id, uid, ms) { const r = room(id); if (!r) return { error: 'That room is gone.' }; if (ms > 0) r.muted[uid] = Date.now() + ms; else delete r.muted[uid]; dirty(); return { ok: true }; }

  /* ---------- opening rooms ---------- */
  function open(u, name, about, official) {
    const n = String(name || '').replace(/\s+/g, ' ').trim(), a = String(about || '').replace(/\s+/g, ' ').trim().slice(0, 100); if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'&!-]{1,23}$/u.test(n)) return { error: 'A room name is 2 to 24 letters or numbers.' };
    if (SLUR.test(n + ' ' + a) || (!official && /official|admin|support|alphapad/i.test(n))) return { error: 'That name isn\u2019t available.' }; if (a && check(a, { guest: true })) return { error: 'The description can\u2019t carry links.' };
    if (S.rooms.some((r) => r.name.toLowerCase() === n.toLowerCase())) return { error: 'There\u2019s already a room called that.' }; if (!official && S.rooms.filter((r) => r.by === u.id).length >= MINE) return { error: 'You can run ' + MINE + ' rooms. Close one first.' }; if (S.rooms.length >= MAX_ROOMS) return { error: 'There are no rooms left. Ask an admin.' };
    let id = n.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'room'; while (room(id)) id = id.slice(0, 20) + '-' + crypto.randomInt(10, 99);
    const r = { id, name: n, about: a, by: official ? null : u.id, byn: official ? null : u.n, at: Date.now(), slow: 0, muted: {} }; S.rooms.push(r); M.set(id, []); dirty(id); emit('rooms', rooms()); return { ok: true, room: r };
  }
  function edit(id, b) { const r = room(id); if (!r) return { error: 'That room is gone.' }; if (b.about !== undefined) { const a = String(b.about).replace(/\s+/g, ' ').trim().slice(0, 100); if (a && check(a, { guest: true })) return { error: 'The description can\u2019t carry links.' }; r.about = a; } if (b.slow !== undefined) r.slow = [0, 5, 15, 30, 60, 300].includes(Number(b.slow)) ? Number(b.slow) : r.slow; dirty(); emit('rooms', rooms()); return { ok: true }; }
  function close(id) { const r = room(id); if (!r) return { error: 'That room is gone.' }; if (id === 'lobby') return { error: 'The lobby stays.' }; S.rooms = S.rooms.filter((x) => x !== r); for (const m of M.get(id) || []) at.delete(m.id); M.delete(id); dirty(id); emit('rooms', rooms()); return { ok: true }; }
  const rooms = () => S.rooms.map((r) => ({ id: r.id, name: r.name, about: r.about, by: r.by, byn: r.byn || null, slow: r.slow || 0, last: ((M.get(r.id) || []).slice(-1)[0] || {}).id || 0 }));
  return { S, room, rooms, add, list, view, may, quote, react, rules, remove, hide, restore, report, hush, open, edit, close, get: (id) => at.get(Number(id)) || null, dump: (id) => M.get(id) || null };
}
module.exports = { makeRooms, REACT, OFFICIAL };
