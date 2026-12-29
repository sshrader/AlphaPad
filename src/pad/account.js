// Picking a username, signing in, and linking a wallet.
import { $, el, btn, link, theme } from './ui.js';
import { post } from './net.js';
import { wallet, short } from './launchform.js';
const b64 = (u) => btoa(String.fromCharCode(...u));
export function dialog(title, ...kids) {
  const d = el('dialog', 'box'), x = btn('Close', () => d.close(), 'x'); d.setAttribute('aria-label', title); d.append(el('header', '', el('h2', '', title), x), ...kids.filter(Boolean)); document.body.append(d);
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); d.showModal(); return d;
}
export function field(label, attrs, hint) { const i = el(attrs.rows ? 'textarea' : 'input'); for (const k of Object.keys(attrs)) i.setAttribute(k, attrs[k]); const l = el('label', '', label, i, hint ? el('small', '', hint) : null); l.input = i; return l; }
export function form(fields, label, go) {
  const f = el('form', 'stack'), msg = el('p', 'msg'), b = el('button', 'b main', label); b.type = 'submit'; msg.setAttribute('role', 'alert'); f.append(...fields, msg, b); f.noValidate = true;
  f.addEventListener('submit', async (e) => { e.preventDefault(); b.disabled = true; msg.textContent = ''; const r = await go(); b.disabled = false; if (r && r.error) msg.textContent = r.error; }); return f;
}
async function sign(enter) {
  let key; try { key = await wallet.connect(); } catch (e) { return { error: e.code === 4001 ? 'You closed the wallet without connecting.' : e.message }; } const n = await post('auth/nonce'); if (n.error) return n;
  let s; try { s = await wallet.p.signMessage(new TextEncoder().encode(n.message), 'utf8'); } catch (e) { return { error: 'You closed the wallet without signing.' }; } return post('auth/wallet', { wallet: key, nonce: n.nonce, signature: b64(s.signature || s), enter: !!enter });
}
export function join(done, why, first = 'new') {
  const body = el('div', 'stack'), tabs = el('div', 'tabs'), d = dialog('Join AlphaPad', why ? el('p', 'note', why) : null, tabs, body);
  const finish = (r) => { if (r.error) return r; d.close(); done(r.me); return r; };
  const draw = (t) => {
    tabs.replaceChildren(...[['new', 'New here'], ['in', 'Sign in']].map(([k, n]) => { const b = btn(n, () => draw(k), ''); b.setAttribute('aria-pressed', k === t); return b; }));
    const n = field('Username', { type: 'text', maxlength: 16, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' }, t === 'new' ? '3 to 16 letters, numbers or underscores' : ''), p = field('Password', { type: 'password', autocomplete: t === 'new' ? 'new-password' : 'current-password' }, t === 'new' ? 'At least 8 characters. We don\u2019t ask for an email, so we can\u2019t reset it. Link a wallet later as your way back in.' : '');
    body.replaceChildren(form([n, p], t === 'new' ? 'Create account' : 'Sign in', async () => finish(await post(t === 'new' ? 'auth/register' : 'auth/login', { name: n.input.value.trim(), password: p.input.value }))));
    if (t === 'in') { const m = el('p', 'msg'), b = btn('Sign in with a linked wallet', async () => { b.disabled = true; m.textContent = ''; const r = finish(await sign(true)); b.disabled = false; if (r.error) m.textContent = r.error; }); body.append(b, m); } n.input.focus();
  }; draw(first);
}
export function account(me, { changed, record, left }) {
  const body = el('div', 'stack'), d = dialog(me.n, body);
  const draw = () => {
    const m = el('p', 'msg'), look = el('select'); m.setAttribute('role', 'alert'); [['steel', 'Dark steel'], ['blue', 'Dark blue'], ['light', 'Light'], ['auto', 'Same as my device']].forEach(([v, n]) => { const o = el('option', '', n); o.value = v; look.append(o); }); look.value = theme(); look.addEventListener('change', () => theme(look.value));
    const act = (label, f, cls) => { const b = btn(label, async () => { b.disabled = true; m.textContent = ''; const r = await f(); b.disabled = false; if (r.error) { m.textContent = r.error; return; } if (r.me) { me = r.me; changed(me); draw(); } }, cls); return b; };
    const w = me.wallet ? el('div', 'row', el('span', '', 'Wallet ' + short(me.wallet)), act('Unlink', () => post('auth/unlink'), 'b small')) : el('div', 'stack', el('p', '', 'Link a wallet and your calls and \u201cI\u2019m in\u201d votes show when you really hold the coin. It\u2019s also how you get back in if you lose your password.'), el('p', 'dim', 'You sign a free message. It can\u2019t move anything.'), act('Link a wallet', () => sign()));
    const o = field('Current password', { type: 'password', autocomplete: 'current-password' }, me.wallet ? 'Leave this empty if you signed in with your wallet' : ''), nx = field('New password', { type: 'password', autocomplete: 'new-password' }), pw = el('details', '', el('summary', '', 'Change password'), form([o, nx], 'Change password', async () => { const r = await post('auth/password', { old: o.input.value, next: nx.input.value }); if (r.error) return r; o.input.value = nx.input.value = ''; return { error: 'Password changed. Other devices are signed out.' }; }));
    body.replaceChildren(btn('See my record', () => { d.close(); record(); }), w, el('label', '', 'Appearance', look), pw, m, btn('Sign out', async () => { await post('auth/logout'); left(); }));
  }; draw();
}
export { link, $ };
