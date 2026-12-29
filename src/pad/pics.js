// Adding a picture to a message, and showing the ones people post.
import { $, el, btn } from './ui.js';
import { D, act } from './coins.js';
let on = false, blob = null, url = '';
const SIDE = 1600, MAX = 1.4 * 1024 * 1024;
export const picState = (v) => { on = !!v; $('addpic').hidden = !on; if (!on) dropPic(); };
export function dropPic() { blob = null; if (url) URL.revokeObjectURL(url); url = ''; $('picbar').hidden = true; $('picprev').removeAttribute('src'); }
export const hasPic = () => !!blob;
// Redrawn here first, which makes it small and leaves out where and with what it was taken. The server does it again.
async function shrink(f) {
  const u = URL.createObjectURL(f), i = new Image(); try { i.src = u; await i.decode(); } catch (e) { throw new Error('That file isn\u2019t a picture this browser can open.'); } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
  let side = SIDE; for (const q of [0.86, 0.75, 0.6, 0.6, 0.5]) { const k = Math.min(1, side / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (b && b.size <= MAX) return b; side = Math.round(side * 0.85); }
  throw new Error('That picture is too big.');
}
export async function addPic(f) { if (!f || !on) return; if (D.me.guest) return act.join('Pick a username to post pictures.'); if (!/^image\//.test(f.type || 'image/')) return act.toast('Only pictures can be added.'); try { const b = await shrink(f); dropPic(); blob = b; url = URL.createObjectURL(b); $('picprev').src = url; $('picbar').hidden = false; $('say').focus(); } catch (e) { act.toast(e.message); } }
export async function sendPic() { try { const r = await fetch('/api/pic', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }), j = await r.json().catch(() => ({})); return r.ok ? j : { error: j.error || 'The picture didn\u2019t upload. Try again.' }; } catch (e) { return { error: 'The picture didn\u2019t upload. Check your connection.' }; } }
$('addpic').addEventListener('click', () => (D.me.guest ? act.join('Pick a username to post pictures.') : $('picfile').click())); $('picfile').addEventListener('change', () => { addPic($('picfile').files[0]); $('picfile').value = ''; }); $('picoff').addEventListener('click', dropPic);
$('say').addEventListener('paste', (e) => { const f = [...((e.clipboardData || {}).files || [])].find((x) => /^image\//.test(x.type)); if (f && on) { e.preventDefault(); addPic(f); } });
$('chat').addEventListener('dragover', (e) => { if (on && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); }); $('chat').addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (on && f) { e.preventDefault(); addPic(f); } });

const shown = new Set(); // covered ones this person already uncovered
export function picture(p, who) {
  const box = el('div', 'pic'), k = Math.min(1, 340 / p.w, 320 / p.h); box.style.width = Math.max(140, Math.round(p.w * k)) + 'px'; box.style.aspectRatio = p.w + ' / ' + p.h;
  const open = () => { const i = new Image(); i.alt = 'Picture from ' + who; i.onerror = () => box.replaceChildren(el('p', 'dim', 'This picture is gone.')); i.src = '/pic/' + p.id + '.jpg'; const b = btn('', () => full(i.src, i.alt), ''); b.setAttribute('aria-label', 'Open picture from ' + who); b.append(i); box.replaceChildren(b); };
  if (p.cover && !shown.has(p.id)) box.replaceChildren(btn('Picture from a newer member. Tap to show it.', () => { shown.add(p.id); open(); }, 'cover')); else open(); return box;
}
function full(src, alt) { const d = el('dialog', 'full'), i = new Image(), x = btn('Close', () => d.close(), 'x'); i.src = src; i.alt = alt; d.append(x, i); d.addEventListener('click', () => d.close()); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); }
