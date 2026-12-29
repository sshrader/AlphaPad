// Talking to the server.
const NO = 'AlphaPad didn\u2019t answer. Check your connection.';
export const get = (p) => fetch(p, { cache: 'no-store' }).then((r) => r.json().catch(() => ({})).then((j) => (r.ok ? j : { error: j.error || NO, status: r.status })), () => ({ error: NO, status: 0 }));
export const post = (p, b) => fetch('/api/' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).then((r) => r.json().catch(() => ({})).then((j) => (r.ok ? j : { ...j, error: j.error || NO, status: r.status })), () => ({ error: NO, status: 0 }));
export function listen(on) { const es = new EventSource('/api/stream'); for (const k of Object.keys(on)) es.addEventListener(k, (e) => { let d; try { d = JSON.parse(e.data); } catch (x) { return; } on[k](d); }); return es; }
