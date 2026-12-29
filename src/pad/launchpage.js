// Launching a coin from the page and calling it out.
import { $, el, btn, theme } from './ui.js';
import { get } from './net.js';
import { launchForm, api, launcher } from './launchform.js';
import { join } from './account.js';
theme();
const post = api(() => ''), F = launchForm({ post, base: '/api/launch', done() {} }), msg = $('msg'), want = new URLSearchParams(location.search).get('room');
async function begin() {
  const s = await get('/api/start'); if (s.error) { msg.textContent = s.error; return; } const sel = $('room'), pub = s.rooms.filter((r) => r.id !== 'launches' && r.id !== 'calls'); sel.replaceChildren(...[{ id: '', name: 'Launches only' }, ...pub.map((r) => ({ ...r, name: 'Launches and ' + r.name }))].map((r) => { const o = el('option', '', r.name); o.value = r.id; return o; })); if (pub.some((r) => r.id === want)) sel.value = want;
  $('form').hidden = s.me.guest; if (s.me.guest) { msg.replaceChildren(el('p', '', 'Launches carry your name, so you need a username first.'), btn('Join', () => join(begin), 'b main')); return; }
  const r = await post('/api/launch/state'); if (!r.ok) { msg.textContent = r.json.error; return; } msg.textContent = ''; F.set(r.json); launcher().catch((e) => { msg.textContent = e.message; });
}
begin();
