// The office: reports, people, rooms, launches.
import { $, el, btn, num, ago, theme } from './ui.js';
import { api, short } from './launchform.js';
theme();
let token = ''; try { token = sessionStorage.getItem('pad:admin') || ''; } catch (e) { /* fine */ }
const post = api(() => token), say = (t) => { $('msg').textContent = t || ''; };
const run = async (p, b, ok) => { const r = await post('/api/admin/' + p, b); say(r.ok ? ok || 'Done' : r.json.error); if (r.ok) load(); };
const rows = (id, l, none) => $(id).replaceChildren(...(l.length ? l : [el('p', 'dim', none)])), row = (a, b, ...acts) => el('div', 'orow', el('div', '', el('b', '', a), el('p', 'dim', b)), el('div', 'acts', ...acts));
async function load() {
  const r = await post('/api/admin/state'); if (!r.ok) { $('in').hidden = false; $('office').hidden = true; if (token) say(r.json.error); return; } const s = r.json, v = (await post('/api/admin/visitors')).json; $('in').hidden = true; $('office').hidden = false;
  $('sum').textContent = num(s.online) + ' pages open, ' + num(s.members) + ' members, ' + num(s.calls) + ' calls. Launching on ' + s.cluster + (s.launching ? '.' : ', switched off.');
  const w = []; if (s.openDoor) w.push('ADMIN_OPEN is on, so anybody can get in here. Remove it before you share the site.'); if (!s.persistent) w.push('There\u2019s no volume at /data, so accounts and chats are lost on every deploy. Add one in Railway.'); if (!s.privateRpc) w.push('RPC_URL isn\u2019t set, so safety checks and wallet checks use Solana\u2019s public server, which often refuses.'); if (!s.support) w.push('PLATFORM_WALLET isn\u2019t set, so the Support button is hidden.'); if (s.demo) w.push('DEMO is on. The talk and coins are examples.'); $('warn').replaceChildren(...w.map((t) => el('p', 'warn', t)));
  $('vis').textContent = num(v.today) + ' today, ' + num(v.last7) + ' in 7 days, ' + num(v.all) + ' in all.'; $('ntext').value = s.notice ? s.notice.text : '';
  rows('reports', s.reports.map((x) => row(x.by + ' (' + x.n + (x.n === 1 ? ' report' : ' reports') + ')', x.t + ', ' + ago(x.at) + ' ago in ' + x.c, btn('Remove', () => run('message', { what: 'remove', id: x.id }), 'b small bad'), btn('It\u2019s fine', () => run('message', { what: 'restore', id: x.id }).then(() => run('message', { what: 'keep', id: x.id })), 'b small'), btn('Mute a day', () => run('person', { what: 'mute', uid: x.uid }), 'b small'))), 'Nothing reported.');
  rows('people', [...s.mods.map((n) => row(n, 'Moderator', btn('Remove as mod', () => run('person', { what: 'unmod', name: n }), 'b small'))), ...s.banned.map((b) => row(b.n, b.until - Date.now() > 3e11 ? 'Banned' : 'Muted until ' + new Date(b.until).toLocaleString(), btn('Let back in', () => run('person', { what: 'free', uid: b.id, name: b.n }), 'b small')))], 'No mods yet and nobody is muted.');
  rows('rooms', s.rooms.map((x) => row(x.name, (x.byn ? 'Run by ' + x.byn : 'Official') + (x.about ? '. ' + x.about : ''), x.id === 'lobby' ? null : (() => { const b = btn('Close', () => { if (b.dataset.sure) run('room', { what: 'close', id: x.id }); else { b.dataset.sure = 1; b.textContent = 'Delete it and its messages?'; } }, 'b small bad'); return b; })())), '');
  rows('coins', s.rows.map((x) => row('$' + x.symbol + ', ' + x.name, (x.by || 'You') + ' on ' + (x.venue === 'pump' ? 'pump.fun' : 'LaunchLab') + ', ' + short(x.mint) + ', ' + ago(x.at) + ' ago', btn('Take off the list', () => run('remove', { id: x.id, pub: x.pub }), 'b small'))), 'No launches yet.');
}
$('in').addEventListener('submit', (e) => { e.preventDefault(); token = $('tok').value.trim(); try { sessionStorage.setItem('pad:admin', token); } catch (x) { /* fine */ } load(); });
$('nform').addEventListener('submit', (e) => { e.preventDefault(); run('notice', { text: $('ntext').value }, 'Notice updated'); });
$('pform').addEventListener('submit', (e) => { e.preventDefault(); run('person', { what: $('pwhat').value, name: $('pname').value.trim() }); });
$('rform').addEventListener('submit', (e) => { e.preventDefault(); run('room', { what: 'open', name: $('roname').value, about: $('roabout').value }, 'Room opened'); });
load();
