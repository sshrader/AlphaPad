// The support window. Sends SOL to the site's wallet, from a connected wallet or by hand.
import { el, btn, link } from './ui.js';
import { dialog, field, form } from './account.js';
import { wallet, launcher, stepper } from './launchform.js';
export function support({ to, cluster, devnetProxy }) {
  const main = cluster === 'mainnet', amount = field('Amount in SOL', { type: 'text', inputmode: 'decimal', value: '0.1' }), steps = el('div', 'steps'), picks = el('div', 'acts', ...['0.05', '0.1', '0.5', '1'].map((v) => btn(v + ' SOL', () => { amount.input.value = v; hand(); }, 'b small'))), pay = link('Open in a wallet app', '#');
  const sol = () => amount.input.value.trim().replace(',', '.').replace(/^\./, '0.'), ok = () => /^\d{1,2}(\.\d{1,4})?$/.test(sol()) && +sol() >= 0.01 && +sol() <= 10, hand = () => { pay.href = 'solana:' + to + '?' + (ok() ? 'amount=' + sol() + '&' : '') + 'label=AlphaPad'; }; amount.input.addEventListener('input', hand); hand();
  const f = form([amount, picks], 'Send from my wallet', async () => {
    if (!ok()) return { error: 'Send from 0.01 to 10 SOL.' }; const v = sol(); steps.replaceChildren(); try { await wallet.connect(); } catch (e) { return { error: e.code === 4001 ? 'You closed the wallet without connecting.' : wallet.p ? e.message : 'There\u2019s no wallet in this browser. Copy the address below, or open it in a wallet app.' }; }
    window.PAD_DEVNET_PROXY = !!devnetProxy; let note = null; try { const L = await launcher(); await L.sendTip({ cluster, wallet: wallet.p, user: wallet.key, to, sol: v }, stepper(steps)); note = el('p', '', el('b', '', 'Thank you. ' + v + (main ? ' SOL' : ' test SOL') + ' reached AlphaPad.')); } catch (e) { return steps.querySelector('.err') ? null : { error: e.message }; } f.replaceWith(note);
  });
  const code = el('p', 'addr', to), copy = btn('Copy address', async () => { try { await navigator.clipboard.writeText(to); copy.textContent = 'Copied'; } catch (e) { getSelection().selectAllChildren(code); } });
  dialog('Support AlphaPad', el('div', 'stack', el('p', '', 'AlphaPad is free to use. If it helps you, you can chip in for the servers.'), main ? null : el('p', 'warn', 'The wallet button is in test mode and sends devnet SOL, which isn\u2019t worth anything. To send real SOL, use the address below.'), f, steps, el('div', 'stack', el('b', '', 'Or send SOL to this address'), code, el('div', 'acts', copy, pay), el('p', 'dim', 'Solana network only. Check the first and last few characters after you paste it.')), el('p', 'dim', 'It\u2019s a gift. It can\u2019t be refunded, and it doesn\u2019t buy ranking, a badge or anything else. We\u2019ll never message you asking for it.')));
}
