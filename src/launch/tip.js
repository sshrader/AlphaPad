// Supporting the site: one plain SOL transfer from the visitor's wallet, and nothing else in the transaction.
import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { open, signAndSend } from './common.js';
export function tipTx(user, to, sol) {
  const lamports = Math.round(Number(sol) * 1e9); if (!(lamports >= 1e7 && lamports <= 1e10)) throw new Error('Send from 0.01 to 10 SOL.');
  const from = new PublicKey(user), dest = new PublicKey(to); if (from.equals(dest)) throw new Error('That\u2019s the site\u2019s own wallet.');
  return new Transaction().add(SystemProgram.transfer({ fromPubkey: from, toPubkey: dest, lamports }));
}
export async function sendTip({ cluster, wallet, user, to, sol }, step) {
  const tx = tipTx(user, to, sol), { cfg, conn } = await open(cluster), need = Math.round(Number(sol) * 1e9) + 5000;
  if (await conn.getBalance(new PublicKey(user), 'confirmed') < need) throw new Error('There isn\u2019t enough SOL in that wallet, counting the network fee.');
  return signAndSend(step, conn, cfg, wallet, new PublicKey(user), tx, 'your support');
}
