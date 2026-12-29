'use strict';
// Pictures in the chat. Only JPEGs, taken apart and put back together without anything hidden in them (place, camera, name),
// kept on the volume for 30 days. Deleting one erases the file. Locking one away is for child abuse material: nobody can open
// it here any more, but it's kept, because it has to be reported and the evidence preserved.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DAY = 86400000, KEEP = 30 * DAY, WAIT = DAY, KNOWN = 7 * DAY, SIDE = 1600, BYTES = 1.5 * 1024 * 1024, TOTAL = 400 * 1024 * 1024;

// Returns the picture without its extras, or null if it isn't a sound JPEG.
function rebuild(b) {
  if (!Buffer.isBuffer(b) || b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return null; const out = [b.subarray(0, 2)]; let i = 2, w = 0, h = 0, scans = 0;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null; while (b[i + 1] === 0xff) i++; const m = b[i + 1]; if (m === 0xd9) { out.push(Buffer.from([0xff, 0xd9])); return w && scans ? { data: Buffer.concat(out), w, h } : null; }
    if (m === 0 || m === 1 || (m >= 0xd0 && m <= 0xd8) || i + 4 > b.length) return null; const len = b.readUInt16BE(i + 2), end = i + 2 + len; if (len < 2 || end > b.length) return null;
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { if (w || len < 11 || ![0xc0, 0xc1, 0xc2].includes(m)) return null; h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); if (!w || !h || w > SIDE || h > SIDE) return null; }
    if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) out.push(b.subarray(i, end)); i = end;
    if (m === 0xda) { scans++; const s = i; while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++; if (i + 1 >= b.length) return null; out.push(b.subarray(s, i)); }
  }
  return null;
}

function makePics({ dir, saved, onSave, message }) {
  const S = Object.assign({ on: false, pics: {}, locked: [] }, saved || {}), folder = path.join(dir, 'pics'), vault = path.join(dir, 'locked'), file = (id) => path.join(folder, id + '.jpg'), now = () => Date.now();
  const erase = (id) => { const p = S.pics[id]; if (!p) return; try { fs.unlinkSync(file(id)); } catch (e) { if (e.code !== 'ENOENT') throw e; } delete S.pics[id]; onSave(); };
  const of = (uid) => Object.values(S.pics).filter((p) => p.uid === uid), get = (id) => (Object.prototype.hasOwnProperty.call(S.pics, id) ? S.pics[id] : null), mod = (u) => u.role === 'mod';
  function may(u) {
    if (!S.on) return 'Pictures are switched off right now.'; if (u.guest) return 'Pick a username to post pictures.'; if (!mod(u) && now() - u.at < WAIT) return 'New accounts can post pictures after a day.';
    const l = of(u.id).filter((p) => now() - p.at < DAY); return !mod(u) && l.length >= 20 ? 'That\u2019s 20 pictures today. More tomorrow.' : null;
  }
  function put(u, body) {
    const r = rebuild(body); if (!r) return { error: 'That picture couldn\u2019t be read. Try another one.' }; fs.mkdirSync(folder, { recursive: true });
    let total = Object.values(S.pics).reduce((a, p) => a + p.size, 0) + r.data.length; for (const p of Object.values(S.pics).sort((a, b) => a.at - b.at)) { if (total <= TOTAL) break; if (!p.hold) { total -= p.size; erase(p.id); } }
    const id = crypto.randomBytes(16).toString('hex'); fs.writeFileSync(file(id), r.data, { mode: 0o600 }); S.pics[id] = { id, uid: u.id, n: u.n, at: now(), w: r.w, h: r.h, size: r.data.length }; onSave(); return { id };
  }
  // Known people's pictures open straight away. Everybody else's are covered until somebody taps them.
  const known = (u) => mod(u) || (now() - u.at > KNOWN && of(u.id).filter((p) => p.msg && !p.hold && now() - p.at > DAY).length >= 3);
  const take = (u, id) => { const p = get(id); return p && p.uid === u.id && !p.msg ? { id, w: p.w, h: p.h, ...(known(u) ? {} : { cover: 1 }) } : null; };
  const sent = (id, m) => { const p = get(id); if (p) { p.msg = m.id; p.room = m.c; onSave(); } };
  const open = (id) => { const p = get(id), m = p && p.msg && message(p.msg); return m && !m.x && m.pic && m.pic.id === id ? file(id) : null; };
  const hold = (id) => { const p = get(id); if (p) { p.hold = 1; onSave(); } }, free = (id) => { const p = get(id); if (p) { delete p.hold; onSave(); } };
  function lock(id, by, text) { const p = get(id); if (!p) return false; fs.mkdirSync(vault, { recursive: true, mode: 0o700 }); fs.renameSync(file(id), path.join(vault, id + '.jpg')); S.locked.push({ id, uid: p.uid, n: p.n, at: p.at, room: p.room, text: text || '', by, lockedAt: now() }); delete S.pics[id]; onSave(); return true; }
  // Old ones, ones never sent, and ones whose message is gone. Reported ones wait for the admin.
  function sweep() { for (const p of Object.values(S.pics)) { if (p.hold) continue; if (!p.msg ? now() - p.at > 10 * 60000 : now() - p.at > KEEP || !message(p.msg)) erase(p.id); } }
  const list = () => Object.values(S.pics).filter((p) => p.msg).sort((a, b) => (b.hold || 0) - (a.hold || 0) || b.at - a.at).slice(0, 120).map((p) => ({ id: p.id, n: p.n, uid: p.uid, at: p.at, room: p.room, msg: p.msg, hold: !!p.hold }));
  return { S, may, put, take, sent, open, erase, hold, free, lock, of, get, sweep, list, file: (id) => (get(id) ? file(id) : null), size: () => Object.values(S.pics).reduce((a, p) => a + p.size, 0) };
}
module.exports = { makePics, rebuild, BYTES, SIDE };
