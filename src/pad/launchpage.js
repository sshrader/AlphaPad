// Launching a coin from the page and calling it out.
import { $, el, btn, theme } from './ui.js';
import { get } from './net.js';
import { launchForm, api, launcher } from './launchform.js';
import { join } from './account.js';
theme();
// Opened from the office, it launches the site's own coin: with the admin password, and with the names nobody else may use.
const official = new URLSearchParams(location.search).has('official'); let token = ''; if (official) try { token = sessionStorage.getItem('pad:admin') || ''; } catch (e) { /* fine */ }
const post = api(() => token), F = launchForm({ post, base: official ? '/api/admin' : '/api/launch', done() {} }), msg = $('msg'), want = new URLSearchParams(location.search).get('room');
if (official) { document.querySelector('h1').textContent = 'Launch AlphaPad\u2019s own coin'; document.querySelector('.lead').textContent = 'This one is posted by AlphaPad and marked as the official coin. It launches from the wallet you connect, and that wallet is its creator.'; $('own').hidden = false; $('mine').hidden = true; }
async function begin() {
  const s = await get('/api/start'); if (s.error) { msg.textContent = s.error; return; } const sel = $('room'), pub = s.rooms.filter((r) => r.id !== 'launches' && r.id !== 'calls'); sel.replaceChildren(...[{ id: '', name: 'Launches only' }, ...pub.map((r) => ({ ...r, name: 'Launches and ' + r.name }))].map((r) => { const o = el('option', '', r.name); o.value = r.id; return o; })); if (pub.some((r) => r.id === want)) sel.value = want;
  if (official) { const r = await post('/api/admin/state'); $('form').hidden = !r.ok; if (!r.ok) { const l = el('a', 'b main', 'Go to the office'); l.href = '/admin'; msg.replaceChildren(el('p', '', 'Open the office with your admin password first, then use the launch button there.'), l); return; } msg.textContent = ''; F.set(r.json); launcher().catch((e) => { msg.textContent = e.message; }); return; }
  $('form').hidden = s.me.guest; if (s.me.guest) { msg.replaceChildren(el('p', '', 'Launches carry your name, so you need a username first.'), btn('Join', () => join(begin), 'b main')); return; }
  const r = await post('/api/launch/state'); if (!r.ok) { msg.textContent = r.json.error; return; } msg.textContent = ''; F.set(r.json); launcher().catch((e) => { msg.textContent = e.message; });
}
begin();
