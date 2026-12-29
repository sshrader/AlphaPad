// The trading floor, as people see it: who is there, who is talking, and the buttons.
import { $, el, btn, num, cash } from './ui.js';
import { post } from './net.js';
import { D, act, face } from './coins.js';
import { dialog } from './account.js';
let state = null, room = null, L = null, joining = false, talk = false, build = '', speaking = new Set(), popT, leftBy = '';
const lib = () => new Promise((ok, no) => { if (window.PadVoice) return ok(window.PadVoice); const s = document.createElement('script'); s.src = '/voice.js?b=' + build; s.onload = () => (window.PadVoice ? ok(window.PadVoice) : no(new Error('Voice didn\u2019t load. Try again.'))); s.onerror = () => { s.remove(); no(new Error('Voice didn\u2019t load. Try again.')); }; document.head.append(s); });
const micOn = () => !!(room && room.localParticipant.isMicrophoneEnabled), sound = $('vsound'), others = () => (state ? state.people : []);
const list = () => { // connected people see it live, everybody else sees what the server last saw
  if (!room) return others(); const known = new Map(others().map((p) => [p.id, p])); return [room.localParticipant, ...room.remoteParticipants.values()].map((p) => ({ ...(known.get(p.identity) || {}), id: p.identity, n: p.name || (known.get(p.identity) || {}).n || 'guest', mic: p.isMicrophoneEnabled }));
};
function chip(p) {
  const c = btn('', () => who(p), 'vp' + (speaking.has(p.id) ? ' talking' : '') + (p.mic ? ' mic' : '')); c.append(face(p.n), el('span', '', p.id === (D.me || {}).id ? 'You' : p.n)); c.setAttribute('aria-label', p.n + (p.mic ? ', mic on' : ', listening')); return c;
}
function draw() {
  const box = $('voice'), bar = $('vbar'), l = list(), n = l.length; if (!state) { box.hidden = bar.hidden = true; return; } box.hidden = false;
  const sub = room ? (micOn() ? 'Your mic is on' : 'You\u2019re listening') : !state.open ? (state.why === 'full' ? 'Closed until the 1st' : 'Closed right now') : n ? num(n) + (n === 1 ? ' person' : ' people') + ' talking coins' : 'Live voice. Nobody\u2019s here yet';
  $('vsub').textContent = joining ? 'Connecting\u2026' : sub; $('vfaces').replaceChildren(...l.slice(0, 6).map((p) => { const f = face(p.n); if (speaking.has(p.id)) f.classList.add('talking'); return f; }), ...(n > 6 ? [el('span', 'dim', '+' + (n - 6))] : [])); const j = $('vjoin'); j.textContent = room ? 'Leave' : 'Join voice'; j.disabled = joining; j.hidden = !room && !state.open; j.onclick = room ? () => leave() : enter;
  bar.hidden = !room && !(n && state.open); if (bar.hidden) return; bar.classList.toggle('in', !!room);
  const mic = btn(micOn() ? 'Mute' : 'Turn mic on', flip, 'b small' + (micOn() ? '' : ' main')); $('vbtns').replaceChildren(...(room ? [talk ? mic : D.me.guest ? btn('Join to talk', () => act.join('Listening is open to everybody. Talking needs a username.'), 'b small') : el('span', 'dim', 'Mic off'), btn('Leave', () => leave(), 'b small')] : [btn(joining ? 'Connecting\u2026' : 'Join voice', enter, 'b small main')]));
  $('vpeople').replaceChildren(...(room ? l.map(chip) : [el('span', '', el('b', '', 'Trading floor'), '  ' + l.slice(0, 3).map((p) => p.n).join(', ') + (n > 3 ? ' and ' + (n - 3) + ' more' : ''))]));
}
function who(p) {
  const b = el('div', 'stack'), me = p.id === D.me.id, d = dialog(me ? 'You' : p.n, b), go = (n, what) => btn(n, async () => { const r = await post('voicemod', { uid: p.id, what }); d.close(); act.toast(r.error || 'Done, for an hour'); }); b.append(el('p', '', p.mic ? 'Their mic is on.'.replace('Their', me ? 'Your' : 'Their') : (me ? 'You\u2019re' : 'They\u2019re') + ' listening.')); if (!/^guest-/.test(p.n)) b.append(btn('See ' + (me ? 'your' : 'their') + ' record', () => { d.close(); act.who(p.n); }));
  if (!me && room) { const r = room.remoteParticipants.get(p.id); if (r && !r.isLocal) { const q = r.getVolume() === 0; b.append(btn(q ? 'Hear them again' : 'Mute them for me', () => { r.setVolume(q ? 1 : 0); d.close(); act.toast(q ? 'You can hear them again' : 'Only you stopped hearing them')}, '')); } }
  if (D.me.mod && !me) b.append(go('Turn off their mic', 'mic'), go('Take them out of voice', 'kick'));
}
async function enter() {
  if (joining || room) return; joining = true; draw();
  try {
    const [r, lib2] = await Promise.all([post('voicejoin'), lib()]); L = lib2; if (r.error) { if (r.join) act.join(r.error); else act.toast(r.error); return; }
    const x = new L.Room({ adaptiveStream: false, dynacast: false, stopLocalTrackOnUnpublish: true, audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), E = L.RoomEvent; leftBy = '';
    const redraw = () => { if (room === x) draw(); };
    x.on(E.TrackSubscribed, (t) => { if (t.kind === 'audio') sound.append(t.attach()); }).on(E.TrackUnsubscribed, (t) => t.detach().forEach((e) => e.remove()));
    x.on(E.ActiveSpeakersChanged, (l) => { speaking = new Set(l.map((p) => p.identity)); redraw(); }); for (const e of [E.ParticipantConnected, E.ParticipantDisconnected, E.TrackMuted, E.TrackUnmuted, E.TrackPublished, E.TrackUnpublished, E.LocalTrackPublished, E.LocalTrackUnpublished]) x.on(e, redraw);
    x.on(E.ParticipantPermissionsChanged, (o, p) => { if (p === x.localParticipant && talk && p.permissions && !p.permissions.canPublish) { talk = false; act.toast('A moderator turned your mic off for an hour.'); redraw(); } });
    x.on(E.AudioPlaybackStatusChanged, () => { $('vtap').hidden = x.canPlaybackAudio; }); x.on(E.Reconnecting, () => act.toast('Voice is reconnecting\u2026'));
    x.on(E.Disconnected, (why) => { if (room !== x) return; ended(); const W = L.DisconnectReason, s = leftBy || (why === W.PARTICIPANT_REMOVED ? 'A moderator took you out of voice.' : why === W.ROOM_DELETED ? 'Voice closed, because it went quiet or its minutes ran out.' : why === W.DUPLICATE_IDENTITY ? 'You joined voice in another window.' : 'Voice disconnected.'); if (s !== 'me') act.toast(s); });
    await x.connect(r.url, r.token); room = x; talk = r.talk; x.startAudio().catch(() => {}); $('vtap').hidden = x.canPlaybackAudio; post('voiceping'); act.toast(talk ? 'You\u2019re in, with your mic off.' : 'You\u2019re listening.');
  } catch (e) { act.toast('Couldn\u2019t connect to voice. Try again in a moment.'); } finally { joining = false; draw(); }
}
async function flip() {
  if (!room) return; const on = !micOn(); try { await room.localParticipant.setMicrophoneEnabled(on); post('voiceping'); } catch (e) { act.toast(/permission|notallowed|denied/i.test(e.name + e.message) ? 'Your browser blocked the mic. Allow it for this site in your browser settings.' : /notfound/i.test(e.name) ? 'No microphone found.' : 'The mic didn\u2019t start. Try again.'); } draw();
}
function ended() { room = null; talk = false; speaking = new Set(); sound.replaceChildren(); $('vtap').hidden = true; $('vpop').hidden = true; draw(); }
async function leave(say) { const x = room; if (!x) return; leftBy = say || 'me'; ended(); if (say) act.toast(say); await x.disconnect().catch(() => {}); post('voiceping'); }
$('vtap').addEventListener('click', () => room && room.startAudio().then(() => { $('vtap').hidden = true; }, () => {}));
addEventListener('pagehide', () => { if (room) { navigator.sendBeacon('/api/voiceping', new Blob(['{}'], { type: 'application/json' })); room.disconnect(); } });
// Left running and forgotten is what eats the minutes, so not touching the page ends it: an hour for listeners, three with the mic on.
let touched = Date.now(); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { touched = Date.now(); }, { passive: true }); setInterval(() => { if (room && Date.now() - touched > (micOn() ? 3 : 1) * 3600000) leave('You left voice because the page hadn\u2019t been touched in a while. Join again any time.'); }, 60000);

export const voice = {
  start(s, b) { state = s; build = b; draw(); }, state(s) { state = s; draw(); }, me() { if (room) leave('You\u2019re signed in now. Join voice again to talk.'); else draw(); },
  // Somebody made a call while you are on the floor.
  called(m) { const c = D.calls[m.call]; if (!room || !c) return; const p = $('vpop'); p.replaceChildren(el('span', '', el('b', '', c.n + ' called $' + c.s), ' at ' + cash(c.mc0)), btn('Open', () => { p.hidden = true; act.coin(c.mint); }, 'b small')); p.hidden = false; clearTimeout(popT); popT = setTimeout(() => { p.hidden = true; }, 20000); },
};
