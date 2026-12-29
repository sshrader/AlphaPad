'use strict';
// What may be said, and the traps that empty people's wallets.
const { B58_RE, b58decode, BAD_NAME } = require('./core');
const SLUR = BAD_NAME;
// Links that open. Anything else is shown as plain text, and guests cannot post links at all.
const HOSTS = ['dexscreener.com', 'pump.fun', 'gmgn.ai', 'birdeye.so', 'solscan.io', 'explorer.solana.com', 'solana.fm', 'raydium.io', 'jup.ag', 'x.com', 'twitter.com', 'geckoterminal.com', 'coingecko.com', 'rugcheck.xyz', 'bubblemaps.io', 'youtube.com', 'youtu.be', 'github.com'];
const LINK = /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|io|xyz|app|fun|net|org|gg|me|co|link|site|online|top|vip|club|finance|exchange|ai|so|sol|ly|cc|ru|live|shop|pro|info|dev)\b(?:\/[^\s<>"']*)?/gi;
const hostOk = (u) => { try { const h = new URL(/^https?:/i.test(u) ? u : 'https://' + u).hostname.toLowerCase(); return HOSTS.some((x) => h === x || h.endsWith('.' + x)); } catch (e) { return false; } };
const mintOk = (s) => { if (!B58_RE.test(s)) return false; try { return b58decode(s).length === 32; } catch (e) { return false; } };
// The first coin address in some text, also inside a link.
function findMint(t) { for (const m of String(t).matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)) if (mintOk(m[0])) return m[0]; return null; }
function clean(v, max = 500) {
  const t = String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[\u0300-\u036f]{3,}/g, '').trim();
  if (!t) return { error: 'Write something first.' }; if (t.length > max) return { error: 'Keep it to ' + max + ' characters.' };
  return { text: t };
}
function check(t, { guest } = {}) {
  if (SLUR.test(t)) return 'That word isn\u2019t allowed here.';
  // A wallet's secret, pasted by mistake or because somebody asked for it.
  const w = t.trim().split(/\s+/); if ((w.length === 12 || w.length === 24) && w.every((x) => /^[a-z]{3,8}$/.test(x))) return 'That looks like a wallet recovery phrase, so it wasn\u2019t posted. Never share it with anybody. If you typed it anywhere else, move your coins to a new wallet now.';
  if (/(?:^|[^1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{86,88}(?:$|[^1-9A-HJ-NP-Za-km-z])/.test(t) && !/solscan|explorer|solana\.fm|\/tx\//i.test(t)) { const k = /[1-9A-HJ-NP-Za-km-z]{86,88}/.exec(t)[0]; let n = 0; try { n = b58decode(k).length; } catch (e) { /* no */ } if (n === 64) return 'That could be a wallet\u2019s private key, so it wasn\u2019t posted. If it\u2019s a transaction, post its Solscan link instead.'; }
  const links = t.match(LINK) || []; if (guest && links.some((l) => !hostOk(l))) return 'Guests can only post links to chart sites and explorers. Pick a username to post others.';
  if (/(?:t\.me\/|discord\.gg|discord\.com\/invite|chat\.whatsapp|wa\.me)/i.test(t)) return 'Invite links to other chats aren\u2019t allowed. You can open a room here instead.';
  if (/\b(?:validate|synchroni[sz]e|rectify|connect)\s+(?:your\s+)?wallet\b.*(?:https?:|www\.|\.\w{2,})/i.test(t)) return 'That reads like a wallet scam, so it wasn\u2019t posted.';
  return null;
}
module.exports = { clean, check, findMint, mintOk, hostOk, HOSTS, SLUR };
