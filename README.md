# AlphaPad

One place to talk about Solana coins: live rooms, instant coin lookups, calls with a public record, and a launcher.

## What people can do

- **Talk** in live rooms, as a guest or with a username. Members can open up to two rooms of their own, run them, and mute people there.
- **`/ca <address>`** posts a coin's market cap, volume, liquidity, price changes, age and safety checks. Pasting an address works too.
- **`/call <address> why`** stamps the market cap and follows the coin for two weeks. Calls can't be edited or deleted by anybody. Members only.
- **I'm in, Watching, Passing** on every coin. A linked wallet that holds the coin is shown as holding it.
- **`/launch`** launches a coin on pump.fun or Raydium LaunchLab from the person's own wallet and calls it out in the chat, always marked as theirs.
- **`/top`** shows the best callers, by the middle result of their calls. **`/hot`** shows the most traded coins of the last hour.

## Put it on Railway

1. New Project, Deploy from GitHub repo, choose `AlphaPad`.
2. Add a **Volume** to the service, mounted at `/data`. Without it, accounts and chats are lost on every deploy.
3. Under Variables, set `ADMIN_TOKEN` to a long random password. It opens `/admin`.
4. Under Settings, Networking, Generate Domain.

Run **one** replica. Live messages are passed around in memory, so two copies wouldn't hear each other.

| Variable | What it does |
| --- | --- |
| `ADMIN_TOKEN` | Password for `/admin` |
| `CLUSTER` | `mainnet` launches real coins. Anything else launches on devnet with test SOL. Coin lookups always use mainnet |
| `RPC_URL` | A mainnet Solana RPC (Helius, for example). Needed for dependable safety checks, "holds it" checks and mainnet launches |
| `DEVNET_RPC_URL` | Optional, for devnet launches |
| `PLATFORM_WALLET`, `PUMP_PLATFORM_BPS` | Your wallet. It turns on the **Support AlphaPad** button, which sends SOL there. It also gets the site's share of creator fees on pump.fun launches, and `PUMP_PLATFORM_BPS` says how much: 100 is 1%, the default |
| `PLATFORM_ID` | Your own Raydium LaunchLab platform. Without it, Raydium's is used and the site earns nothing from LaunchLab |
| `PINATA_JWT`, `PINATA_GATEWAY` | Keep coin pictures and details on IPFS |
| `PUBLIC_LAUNCH` | `off` stops launches |
| `PUBLIC_URL` | Your address, if previews show the wrong one |
| `DEMO` | `1` fills the chat with marked examples, for trying it out. Ignored on mainnet |

## Looking after it

`/admin` has reports, moderators, bans, notices, official rooms and launches. A message reported by four people is hidden until somebody looks. Mods can remove messages and mute people anywhere, but nobody can remove a call.

The chat stops recovery phrases, private keys, invite links to other chats, and (for guests) links outside known sites. There are no private messages, because that's where most scams happen.

## Working on it

```
npm install
npm run dev      # http://localhost:3000 with example talk
npm test
```

Prices and volume come from DexScreener. The top list takes GeckoTerminal's busiest Solana pools of the last hour and ranks them by DexScreener's one hour volume. Both are free and need no key. Data is JSON files in `DATA_DIR` (`/data` on Railway). Each room keeps its last 400 messages.
