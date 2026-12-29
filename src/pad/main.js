// The chat: rooms, messages, and the panel beside them.
import { $, el, btn, link, num, clock, theme } from './ui.js';
import { get, post, listen } from './net.js';
import { D, act, take, face, coinCard, ticket, votes, redraw, coinRow, coinView, recordView, boardView, callRow } from './coins.js';
import { voice } from './voice.js';
import { picture, picState, addPic, sendPic, dropPic, hasPic } from './pics.js';
import { support } from './support.js';
import { dialog, field, form, join, account } from './account.js';
theme();
const S = { rooms: [], room: null, logs: {}, unread: {}, react: [], hosts: [], re: null, panel: null, seq: 0, build: null, launching: true }, wide = matchMedia('(min-width: 1080px)'), touch = matchMedia('(hover: none)');
let toastT; act.toast = (t) => { const e = $('toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, 3500); };
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('pad:' + k)) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('pad:' + k, JSON.stringify(v)); } catch (e) { /* private window */ } } };
const roomOf = (id) => S.rooms.find((r) => r.id === id), my = () => D.me && !D.me.guest, runs = (id) => my() && (D.me.mod || (roomOf(id) || {}).by === D.me.id);
act.join = (why, tab) => join((me) => { setMe(me); act.toast('Signed in as ' + me.n); connect(); voice.me(); }, why, tab);

/* ---------- who you are ---------- */
function setMe(m) { D.me = m; const b = $('me'); b.replaceChildren(face(m.n), el('span', '', m.guest ? 'Join' : m.n)); b.title = m.guest ? 'You\u2019re ' + m.n : 'Your account'; $('hint').textContent = m.guest ? 'You\u2019re ' + m.n + '.' : ''; $('pick').hidden = !m.guest; $('newroom').hidden = false; redraw(); }
$('me').addEventListener('click', () => (D.me.guest ? act.join() : account(D.me, { changed: setMe, record: () => act.who(D.me.n), left: () => location.reload() }))); $('pick').addEventListener('click', () => act.join());

/* ---------- rooms ---------- */
function drawRooms() {
  const row = (r) => { const n = S.unread[r.id] || {}, b = btn('', () => go(r.id), 'room'); b.append(el('span', '', r.name)); if (n.n && r.id !== S.room) b.append(el('i', n.at ? 'at' : '', n.n > 99 ? '99+' : String(n.n))); if (r.id === S.room) b.setAttribute('aria-current', 'page'); b.classList.toggle('new', !!n.n && r.id !== S.room); return b; };
  $('official').replaceChildren(...S.rooms.filter((r) => !r.by).map(row)); const m = S.rooms.filter((r) => r.by).sort((a, b) => b.last - a.last); $('members').replaceChildren(...(m.length ? m.map(row) : [el('p', 'dim', 'Nobody has opened a room yet.')]));
  const t = Object.entries(S.unread).filter(([k]) => k !== S.room).reduce((a, [, v]) => a + (v.n || 0), 0), at = Object.values(S.unread).some((v) => v.at); $('dot').hidden = !t; $('dot').className = at ? 'at' : ''; document.title = (at ? '(@) ' : '') + ((roomOf(S.room) || {}).name || 'Chat') + ' | AlphaPad';
}
function drawHead() { const r = roomOf(S.room); if (!r) return; $('rname').textContent = r.name; $('rabout').textContent = r.about + (r.byn ? (r.about ? '. ' : '') + 'Run by ' + r.byn : '') + (r.slow ? '. Slow mode, ' + r.slow + ' s' : ''); $('rset').hidden = !(my() && r.by === D.me.id) && !(r.by && my() && D.me.mod); $('say').placeholder = 'Message ' + r.name; }
const log = $('log'); let stick = true;
const near = () => log.scrollHeight - log.scrollTop - log.clientHeight < 80, down = () => { log.scrollTop = log.scrollHeight; stick = true; $('newer').hidden = true; };
async function go(id, push = true) {
  if (!roomOf(id)) id = 'lobby'; closeSheets(); S.room = id; S.unread[id] = {}; seen(id); quote(null); drawRooms(); drawHead(); if (push) history.pushState({}, '', id === 'lobby' ? '/' : '/r/' + id); mem.set('room', id);
  if (S.logs[id] && S.logs[id].ok) return draw(); log.replaceChildren(el('p', 'dim empty', 'Loading\u2026')); await load(id); if (S.room === id) draw();
}
async function load(id) { const r = await get('/api/room/' + id); if (r.error) { if (S.room === id) log.replaceChildren(el('div', 'empty', el('p', '', r.error), btn('Try again', () => go(id, false)))); return; } take(r); S.logs[id] = { list: r.msgs, ok: true, more: r.msgs.length >= 60 }; }
const seen = (id) => { const r = roomOf(id), m = mem.get('seen', {}); if (r) { m[id] = Math.max(r.last, m[id] || 0); mem.set('seen', m); } };
const EMPTY = { calls: 'No calls yet. Type /call and a coin\u2019s address to make the first one.', launches: 'No launches yet. Coins launched from this page show up here.', pumping: 'Quiet so far. Paste a coin\u2019s address to show everybody what it\u2019s doing.', rugs: 'Nothing reported yet. Paste a coin\u2019s address and say what you saw.' };
function draw() {
  const l = S.logs[S.room]; if (!l || !l.ok) return; log.replaceChildren(); if (l.more) log.append(btn('Show older messages', older, 'b small older')); let p = null; for (const m of l.list) { const day = !p || new Date(p.at).toDateString() !== new Date(m.at).toDateString(); if (day && l.list.length) log.append(el('p', 'day', new Date(m.at).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))); log.append(bubble(m, day ? null : p)); p = m; }
  if (!l.list.length) log.append(el('p', 'empty dim', EMPTY[S.room] || 'Nobody has said anything here yet. Go first.')); down();
}
async function older() { const l = S.logs[S.room], id = S.room, r = await get('/api/room/' + id + '?before=' + l.list[0].id); if (r.error) return act.toast(r.error); take(r); l.list = r.msgs.concat(l.list); l.more = r.msgs.length >= 60; if (id !== S.room) return; const h = log.scrollHeight, t = log.scrollTop; draw(); log.scrollTop = log.scrollHeight - h + t; stick = near(); }

/* ---------- messages ---------- */
const TOKEN = /(https?:\/\/[^\s<>"']+)|(@[A-Za-z][A-Za-z0-9_]{2,15})|([1-9A-HJ-NP-Za-km-z]{32,44})/g;
const okHost = (u) => { try { const h = new URL(u).hostname; return S.hosts.some((x) => h === x || h.endsWith('.' + x)); } catch (e) { return false; } };
function rich(t) {
  const out = []; let i = 0; for (const m of t.matchAll(TOKEN)) { out.push(t.slice(i, m.index)); i = m.index + m[0].length; if (m[1]) { const u = m[1].replace(/[.,!?)]+$/, ''); i -= m[1].length - u.length; out.push(okHost(u) ? link(u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 60), u, 'lk', true) : u); } else if (m[2]) { const n = m[2].slice(1), b = btn(m[2], () => act.who(n), 'mention'); if (D.me && n.toLowerCase() === D.me.n.toLowerCase()) b.classList.add('me'); out.push(b); } else { const a = m[3]; out.push(btn(a.slice(0, 4) + '\u2026' + a.slice(-4), () => act.coin(a), 'mention')); } } out.push(t.slice(i)); return out.filter((x) => x !== '');
}
const hits = (m) => my() && ((m.t && new RegExp('@' + D.me.n + '\\b', 'i').test(m.t)) || (m.re && m.re.n === D.me.n && m.u.id !== D.me.id));
const GONE = { self: 'They removed this message', mod: 'A moderator removed this message', reported: 'Hidden after reports', locked: 'A moderator removed this message' };
function bubble(m, prev) {
  const same = prev && prev.u && m.u && prev.u.id === m.u.id && m.at - prev.at < 300000 && !m.re && !prev.x, a = el('div', 'msg-row' + (same ? ' same' : '')); a.id = 'm' + m.id; a.dataset.id = m.id;
  if (m.x) { a.append(el('span', 'gut'), el('p', 'dim gone', GONE[m.x] || GONE.mod)); return a; } if (hits(m)) a.classList.add('forme');
  const body = el('div', 'body'); if (!same) { const w = m.u.g ? el('span', 'by', m.u.n) : btn(m.u.n, () => act.who(m.u.n), 'by'); body.append(el('p', 'meta', w, m.u.m ? el('span', 'flag', 'Mod') : null, el('time', '', clock(m.at)))); }
  if (m.re) { const q = btn('', () => { const t = $('m' + m.re.id); if (t) { t.scrollIntoView({ block: 'center' }); t.classList.add('flash'); setTimeout(() => t.classList.remove('flash'), 1200); } }, 'quote'); q.append(el('b', '', m.re.n), ' ' + m.re.t); body.append(q); }
  if (m.k === 'call') body.append(ticket(m.call)); else { if (m.k === 'launch') body.append(el('p', 'said', 'I just launched this' + (m.t ? ':' : '.'))); if (m.t) body.append(el('p', 'said', ...rich(m.t))); if (m.pic) body.append(picture(m.pic, m.u.n)); if (m.mint) body.append(coinCard(m.mint)); }
  const rx = el('div', 'rx'); body.append(rx); drawRx(rx, m); a.append(same ? el('span', 'gut') : face(m.u.n), body, tools(m)); a.addEventListener('click', (e) => { if (!touch.matches || e.target.closest('button,a,.coin,.ticket')) return; const o = a.classList.contains('on'); document.querySelectorAll('.msg-row.on').forEach((x) => x.classList.remove('on')); a.classList.toggle('on', !o); }); return a;
}
function drawRx(box, m) { box.replaceChildren(...Object.entries(m.rx || {}).map(([e, l]) => { const b = btn(e + ' ' + l.length, () => react(m, e), ''); b.setAttribute('aria-pressed', l.includes(D.me.id)); return b; })); }
const react = async (m, e) => { const r = await post('react', { id: m.id, e }); if (r.error) act.toast(r.error); };
function tools(m) { const t = el('div', 'tools'); t.append(...S.react.map((e) => { const b = btn(e, () => { react(m, e); t.parentNode.classList.remove('on'); }, ''); b.setAttribute('aria-label', 'React ' + e); return b; }), btn('Reply', () => { quote(m); t.parentNode.classList.remove('on'); }, ''), btn('More', () => more(m), '')); return t; }
function more(m) {
  const mine = m.u.id === D.me.id, box = el('div', 'stack'), d = dialog(m.u.n, box), doIt = (n, path, b, okText) => btn(n, async () => { const r = await post(path, b); d.close(); act.toast(r.error || okText); });
  if (!m.u.g) box.append(btn('See their record', () => { d.close(); act.who(m.u.n); })); if (m.t) box.append(btn('Copy text', () => { navigator.clipboard.writeText(m.t).then(() => act.toast('Copied'), () => {}); d.close(); }));
  if (!mine && m.u.id !== 'site') box.append(doIt('Report', 'report', { id: m.id }, 'Reported. Thank you.')); if ((mine || runs(m.c)) && m.k !== 'call') box.append(doIt('Remove message', 'remove', { id: m.id }, 'Removed')); else if (m.k === 'call') box.append(el('p', 'dim', 'Calls can\u2019t be removed, by anybody.'));
  if (m.pic && D.me.mod && !mine) {
    const sure = (n, ask, what, ok) => { const b = btn(n, async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = ask; return; } const r = await post('picmod', { id: m.id, what }); d.close(); act.toast(r.error || ok); }, 'b bad'); return b; };
    box.append(sure('Delete picture and ban them', 'Ban them and erase all their pictures?', 'ban', 'Deleted and banned'), sure('Child abuse: lock it away', 'Hide it from everybody, keep it as evidence, and ban them?', 'lock', 'Locked away. Tell the admin now, it has to be reported.'));
  }
  if (runs(m.c) && !mine && /^[ug]/.test(m.u.id)) box.append(doIt('Mute for 10 minutes', 'hush', { room: m.c, uid: m.u.id, s: 600 }, 'Muted'), doIt('Mute for a day', 'hush', { room: m.c, uid: m.u.id, s: 86400 }, 'Muted'), doIt('Unmute', 'hush', { room: m.c, uid: m.u.id, s: 0 }, 'Unmuted'));
}
function arrived(m) {
  if (m.k === 'call' && m.c === 'calls' && m.u.id !== D.me.id) voice.called(m);
  const r = roomOf(m.c); if (r) r.last = m.id; S.seq = Math.max(S.seq, m.id); const l = S.logs[m.c]; if (l && l.ok) { if (l.list.some((x) => x.id === m.id)) return; const p = l.list[l.list.length - 1]; l.list.push(m); if (l.list.length > 500) l.list.splice(0, 100);
    if (m.c === S.room) { const s = near() || (m.u && m.u.id === D.me.id), e = log.querySelector('.empty'); if (e) e.remove(); log.append(bubble(m, p)); while (log.children.length > 420) log.firstChild.remove(); if (s) down(); else $('newer').hidden = false; } }
  if (m.c === S.room && !document.hidden) seen(m.c); else { const u = S.unread[m.c] || (S.unread[m.c] = {}); u.n = (u.n || 0) + 1; if (hits(m)) { u.at = 1; } drawRooms(); }
}
const find = (id, c) => ((S.logs[c] || {}).list || []).find((x) => x.id === id);
const swap = (id, c) => { const l = S.logs[c], i = l ? l.list.findIndex((x) => x.id === id) : -1, e = $('m' + id); if (i >= 0 && e) e.replaceWith(bubble(l.list[i], l.list[i - 1])); };
log.addEventListener('scroll', () => { stick = near(); if (stick) $('newer').hidden = true; }, { passive: true }); $('newer').addEventListener('click', down);
new ResizeObserver(() => { if (stick) log.scrollTop = log.scrollHeight; }).observe(log); document.addEventListener('visibilitychange', () => { if (!document.hidden && S.room) { S.unread[S.room] = {}; seen(S.room); drawRooms(); } });

/* ---------- writing ---------- */
const box = $('say'), CMDS = [['/ca', 'coin address', 'Post a coin\u2019s numbers', '/ca '], ['/call', 'coin address, and why', 'Call it. It\u2019s stamped and tracked, and it can\u2019t be undone', '/call '], ['/launch', '', 'Launch a coin of your own'], ['/top', '', 'See the best callers'], ['/hot', '', 'See what\u2019s moving'], ['/help', '', 'How all of this works']];
function quote(m) { S.re = m; $('re').hidden = !m; if (m) { $('retext').textContent = 'Replying to ' + m.u.n; box.focus(); } }
$('reoff').addEventListener('click', () => quote(null));
const grow = () => { box.style.height = 'auto'; box.style.height = Math.min(140, box.scrollHeight) + 'px'; };
let pick = 0; function menu() {
  const v = box.value, l = /^\/[a-z]*$/i.test(v) ? CMDS.filter((c) => c[0].startsWith(v.toLowerCase())) : []; $('cmds').hidden = !l.length; pick = Math.min(pick, Math.max(0, l.length - 1)); $('cmds').replaceChildren(...l.map((c, i) => { const b = btn('', () => choose(c), i === pick ? 'sel' : ''); b.append(el('b', '', c[0]), c[1] ? el('span', 'dim', ' ' + c[1]) : '', el('small', '', c[2])); return b; })); return l;
}
function choose(c) { box.value = c[3] || ''; $('cmds').hidden = true; grow(); if (c[3]) box.focus(); else local(c[0].slice(1)); }
function local(c) { if (c === 'launch') location.href = '/launch?room=' + S.room; else if (c === 'top') panel('callers'); else if (c === 'hot') panel('moving'); else help(); }
box.addEventListener('input', () => { pick = 0; menu(); grow(); });
box.addEventListener('keydown', (e) => {
  const l = $('cmds').hidden ? [] : menu(); if (l.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); pick = (pick + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length; menu(); return; } if (l.length && (e.key === 'Tab' || (e.key === 'Enter' && !(l.length === 1 && l[0][0] === box.value && !l[0][3])))) { e.preventDefault(); choose(l[pick]); return; }
  if (e.key === 'Escape') { $('cmds').hidden = true; quote(null); } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !touch.matches) { e.preventDefault(); send(); }
});
$('slash').addEventListener('click', () => { if (!box.value) box.value = '/'; box.focus(); menu(); });
let sending = false; async function send() {
  const t = box.value.trim(), c = /^\/(launch|top|hot|help)\b/i.exec(t); if ((!t && !hasPic()) || sending) return; if (c) { box.value = ''; $('cmds').hidden = true; grow(); return local(c[1].toLowerCase()); }
  sending = true; $('send').disabled = true; $('err').textContent = /^\/(ca|call|c|coin)\b/i.test(t) ? 'Looking it up\u2026' : hasPic() ? 'Sending the picture\u2026' : ''; const room = S.room, up = hasPic() ? await sendPic() : null, r = up && up.error ? up : await post('say', { room, text: t, pic: up ? up.id : undefined, re: S.re ? S.re.id : undefined }); sending = false; $('send').disabled = false; $('err').textContent = '';
  if (r.error) { if (r.join) return act.join(r.error); $('err').textContent = r.error; return; } if (up) dropPic(); if (box.value.trim() === t) box.value = ''; $('cmds').hidden = true; quote(null); grow(); if (r.call) act.toast('Called. It\u2019s on your record now.');
}
$('compose').addEventListener('submit', (e) => { e.preventDefault(); send(); });
act.say = (t, now) => { closeSheets(); box.value = t; grow(); if (now) send(); else { box.focus(); $('err').textContent = 'Add why if you like, then send. A call can\u2019t be undone.'; } };
function help() {
  dialog('How it works', el('div', 'stack', el('dl', 'cmdlist', ...CMDS.slice(0, 5).flatMap(([c, a, t]) => [el('dt', '', c + (a ? ' ' : ''), a ? el('span', 'dim', a) : null), el('dd', '', t)])), el('p', '', 'You can also paste a coin\u2019s address on its own.'), el('p', '', 'Calls are stamped with the market cap and followed for two weeks. They can\u2019t be edited or deleted, so everybody\u2019s record is the real one.'), el('p', '', el('b', '', 'Nobody from AlphaPad will ever message you or ask you to connect a wallet to \u201cverify\u201d it.'), ' Never share a recovery phrase.'), link('Read the rules', '/rules', 'b')));
}
$('help').addEventListener('click', help);

/* ---------- opening and running rooms ---------- */
$('newroom').addEventListener('click', () => {
  if (!my()) return act.join('Pick a username to open a room of your own.'); const n = field('Name', { type: 'text', maxlength: 24 }), a = field('What it\u2019s for', { type: 'text', maxlength: 100 }, 'Anybody can join and read it. You can mute people and remove messages there.');
  const d = dialog('Open a room', form([n, a], 'Open room', async () => { const r = await post('open', { name: n.input.value, about: a.input.value }); if (r.error) return r; d.close(); if (!roomOf(r.id)) S.rooms.push({ id: r.id, name: n.input.value, about: a.input.value, by: D.me.id, byn: D.me.n, slow: 0, last: 0 }); go(r.id); return r; }));
});
$('rset').addEventListener('click', () => {
  const r = roomOf(S.room), a = field('What it\u2019s for', { type: 'text', maxlength: 100, value: r.about }), s = el('select'); [[0, 'Off'], [5, '5 seconds'], [15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [300, '5 minutes']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; s.append(o); }); s.value = r.slow;
  const c = btn('Close this room', async () => { if (c.dataset.sure) { const q = await post('close', { room: r.id }); d.close(); act.toast(q.error || 'Room closed'); } else { c.dataset.sure = 1; c.textContent = 'Close it and delete its messages?'; } }, 'b bad'), d = dialog(r.name, form([a, el('label', '', 'Wait between messages', s)], 'Save', async () => { const q = await post('edit', { room: r.id, about: a.input.value, slow: Number(s.value) }); if (!q.error) d.close(); return q; }), r.by === D.me.id ? c : null);
});

/* ---------- the side panel ---------- */
const TITLES = { moving: 'Moving now', callers: 'Top callers' }; let ask = 0;
async function panel(k, arg, push = true) {
  S.panel = { k, arg }; const w = $('pbody'), n = ++ask; document.querySelectorAll('#ptabs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.k === k)); if (!wide.matches) { $('side').classList.remove('open'); $('panel').classList.add('open'); $('veil').hidden = false; } w.replaceChildren(el('p', 'dim', 'Loading\u2026')); w.scrollTop = 0; if (push && (k === 'coin' || k === 'who')) history.replaceState({}, '', k === 'coin' ? '/coin/' + arg : '/u/' + arg);
  if (k === 'here') return drawHere();
  const r = await get(k === 'coin' ? '/api/coin/' + arg : k === 'who' ? '/api/who/' + arg : k === 'callers' ? '/api/callers' : '/api/moving'); if (n !== ask) return; if (r.error) return w.replaceChildren(el('p', '', r.error), btn('Try again', () => panel(k, arg)));
  if (k === 'coin') { D.coins[r.coin.mint] = r.coin; D.votes[r.coin.mint] = r.votes; w.replaceChildren(coinView(r)); } else if (k === 'who') w.replaceChildren(recordView(r)); else if (k === 'callers') w.replaceChildren(boardView(r), ...(r.recent.length ? [el('h3', '', 'Latest calls'), el('div', 'list', ...r.recent.map((c) => { const b = callRow(c); b.querySelector('small').textContent = c.n + ', at ' + b.querySelector('small').textContent.slice(3); return b; }))] : []));
  else { for (const c of r.list.concat(r.here || [])) D.coins[c.mint] = c; const here = (r.here || []).filter((c) => !r.list.some((x) => x.mint === c.mint)); w.replaceChildren(...(r.list.length ? [el('h3', '', 'Top on Solana, last hour'), el('div', 'list', ...r.list.map((c, i) => coinRow(c, i + 1))), el('p', 'dim', r.from === 'example' ? 'These are examples and not real coins.' : 'Ranked by how much was traded in the last hour. Prices and volume from DexScreener, coins found with GeckoTerminal. Volume can be faked, so check before you buy.')].filter(Boolean) : [el('p', 'dim', 'The list isn\u2019t available right now. It tries again every minute.')]), ...(here.length ? [el('h3', '', 'Also talked about here'), el('div', 'list', ...here.map((c) => coinRow(c)))] : [])); }
}
// Who has the site open right now.
function here(o) { S.here = o; $('online').textContent = num(o.n) + ' here now'; $('ptabs').querySelector('[data-k=here]').textContent = 'Here ' + num(o.n); if (S.panel && S.panel.k === 'here' && $('pbody').querySelector('.herelist')) drawHere(); }
function drawHere() {
  const o = S.here, w = $('pbody'), t = w.scrollTop, me = D.me; w.replaceChildren(el('div', 'herelist list', ...o.who.map((p) => { const b = btn('', () => act.who(p.n), 'crow'); b.append(face(p.n), el('span', 'cn', el('b', '', p.n + (p.n === me.n ? ' (you)' : ''))), p.m ? el('span', 'flag', 'Mod') : ''); return b; })), ...[o.who.length ? '' : 'Nobody with a username is here right now.', o.guests ? num(o.guests) + (o.guests === 1 ? ' guest' : ' guests') : '', o.quiet ? num(o.quiet) + (o.quiet === 1 ? ' member who keeps' : ' members who keep') + ' their name hidden' : ''].filter(Boolean).map((x) => el('p', 'dim', x)));
  w.append(me.guest ? btn('Pick a username to be listed', () => act.join(), 'b small') : btn(me.hide ? 'Show my name here' : 'Hide my name here', async () => { const r = await post('quiet', { hide: !me.hide }); if (r.error) return act.toast(r.error); setMe(r.me); act.toast(r.me.hide ? 'Your name is hidden from this list' : 'Your name shows in this list'); drawHere(); }, 'b small')); w.scrollTop = t;
}
$('online').addEventListener('click', () => panel('here'));
act.coin = (m) => panel('coin', m); act.who = (n) => panel('who', n);
document.querySelectorAll('#ptabs button').forEach((b) => b.addEventListener('click', () => panel(b.dataset.k))); $('coins').addEventListener('click', () => panel('moving'));
function closeSheets() { $('side').classList.remove('open'); $('panel').classList.remove('open'); $('veil').hidden = true; if (/^\/(coin|u|call)\//.test(location.pathname) && S.room) history.replaceState({}, '', S.room === 'lobby' ? '/' : '/r/' + S.room); }
$('menu').addEventListener('click', () => { $('side').classList.add('open'); $('veil').hidden = false; }); $('veil').addEventListener('click', closeSheets); $('pclose').addEventListener('click', closeSheets); $('sclose').addEventListener('click', closeSheets); document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('veil').hidden) closeSheets(); });
setInterval(() => { if (!document.hidden && S.panel && S.panel.k === 'moving' && (wide.matches || $('panel').classList.contains('open')) && $('pbody').scrollTop < 40) panel('moving'); }, 60000); setInterval(redraw, 60000);

/* ---------- keeping up ---------- */
function notice(n) { $('notice').hidden = !n; $('notice').textContent = n ? n.text : ''; }
let es = null; function connect() {
  if (es) es.close(); let late = 0;
  es = listen({
    async hello(h) { clearTimeout(late); $('off').hidden = true; if (S.build && h.build !== S.build && !box.value) return location.reload(); S.build = h.build; if (h.seq !== S.seq) { const s = await get('/api/start'); if (!s.error) { voice.state(s.voice); S.rooms = s.rooms; unreadFrom(); } S.logs = {}; if (S.room) { await load(S.room); draw(); } S.seq = h.seq; drawRooms(); } },
    pics: (p) => picState(p.on), msg: arrived, gone(g) { const m = find(g.id, g.c); if (m) { Object.assign(m, { x: g.x, pic: undefined, t: undefined, k: undefined, mint: undefined }); swap(g.id, g.c); } }, back(m) { const l = S.logs[m.c], i = l ? l.list.findIndex((x) => x.id === m.id) : -1; if (i >= 0) { l.list[i] = m; swap(m.id, m.c); } },
    rx(r) { const m = find(r.id, r.c); if (m) { m.rx = r.rx; const e = $('m' + r.id); if (e) drawRx(e.querySelector('.rx'), m); if (stick) down(); } },
    rooms(l) { S.rooms = l; if (S.room && !roomOf(S.room)) { act.toast('That room was closed.'); go('lobby'); } drawRooms(); drawHead(); }, coins(d) { d.coins.forEach((c) => { D.coins[c.mint] = { ...D.coins[c.mint], ...c }; }); d.calls.forEach((c) => { D.calls[c.id] = c; }); Object.assign(D.votes, d.votes || {}); redraw(); }, votes(v) { D.votes[v.mint] = v; redraw(); }, voice: voice.state, online: here, notice,
  }); es.onerror = () => { clearTimeout(late); late = setTimeout(() => { $('off').hidden = false; }, 2500); if (es.readyState === 2) setTimeout(connect, 4000); };
}
function unreadFrom() { const m = mem.get('seen', {}); for (const r of S.rooms) if (r.id !== S.room && m[r.id] && r.last > m[r.id]) S.unread[r.id] = { ...(S.unread[r.id] || {}), n: Math.max(1, (S.unread[r.id] || {}).n || 0) }; else if (!m[r.id]) { m[r.id] = r.last; } mem.set('seen', m); }
// iPhones slide the page up under the keyboard, so the page is kept to the part that shows.
const vv = window.visualViewport; if (vv) { const fit = () => { document.documentElement.style.setProperty('--vh', Math.round(vv.height) + 'px'); if (touch.matches) window.scrollTo(0, 0); }; vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit(); }
addEventListener('popstate', () => { const m = /^\/r\/([a-z0-9-]+)/.exec(location.pathname); go(m ? m[1] : 'lobby', false); });

(async () => {
  const s = await get('/api/start'); if (s.error) { log.replaceChildren(el('div', 'empty', el('p', '', s.error), btn('Try again', () => location.reload()))); return; }
  Object.assign(S, { rooms: s.rooms, react: s.react, hosts: s.hosts, build: s.build, launching: s.launching }); S.seq = Math.max(0, ...s.rooms.map((r) => r.last)); $('launch').hidden = !s.launching; $('support').hidden = !s.support; $('support').onclick = () => { closeSheets(); support(s.support); }; here(s.online); if (s.demo) $('demo').hidden = false; setMe(s.me); voice.start(s.voice, s.build); picState(s.pics); notice(s.notice);
  const p = location.pathname, m = /^\/(r|coin|u|call)\/([^/]+)/.exec(p); unreadFrom(); await go(m && m[1] === 'r' ? m[2] : m ? 'lobby' : p === '/' ? mem.get('room', 'lobby') : 'lobby', false); connect();
  if (m && m[1] === 'coin') panel('coin', m[2], false); else if (m && m[1] === 'u') panel('who', m[2], false); else if (m && m[1] === 'call') { const c = D.calls[m[2]] || ((await get('/api/callers')).recent || []).find((x) => String(x.id) === m[2]); if (c) panel('coin', c.mint, false); else if (wide.matches) panel('moving'); } else if (wide.matches) panel('moving');
})();
