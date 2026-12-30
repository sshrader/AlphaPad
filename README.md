<img src="public/logo.svg" alt="AlphaPad logo" width="96">

# AlphaPad

One place to talk about Solana coins: live rooms, instant coin lookups, calls with a public record, and a launcher.

## What people can do

- **Talk** in live rooms, as a guest or with a username. Members can open up to two rooms of their own, run them, and mute people there.
- **`/ca <address>`** posts a coin's market cap, volume, liquidity, price changes, age and safety checks. Pasting an address works too.
- **`/call <address> why`** stamps the market cap and follows the coin for two weeks. Calls can't be edited or deleted by anybody. Members only.
- **I'm in, Watching, Passing** on every coin. A linked wallet that holds the coin is shown as holding it.
- **Trading floor** is one live voice room. Anybody can listen, members can talk, everybody joins muted, and calls made in the chat pop up for people in it. Hidden until it's set up.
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

## Turn on voice

1. Make a free project at [LiveKit Cloud](https://livekit.com).
2. In its settings, make an API key.
3. In Railway, add `LIVEKIT_URL` (starts with `wss://`), `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Keep the secret out of the repo and out of chats.

LiveKit's free plan counts one person connected for a minute as one minute, listeners included, and gave 5,000 a month in December 2026. AlphaPad stops at `VOICE_MINUTES` (4,500 unless you change it) and opens again on the 1st. The count is AlphaPad's own estimate, so check LiveKit's dashboard now and then. To save minutes, voice also closes when one person has been alone for 5 minutes or every mic has been off for 10, and people who haven't touched the page for an hour drop out (three hours with the mic on). At most 50 people fit.

`/admin` shows the minutes used and can close voice. Nothing is recorded.

## Looking after it

`/admin` has reports, moderators, bans, notices, official rooms and launches. A message reported by four people is hidden until somebody looks. Mods can remove messages and mute people anywhere, but nobody can remove a call.

The chat stops recovery phrases, private keys, invite links to other chats, and (for guests) links outside known sites. There are no private messages, because that's where most scams happen.

## Pictures

Off until you turn them on in `/admin`. Members can post pictures once their account is a day old (mods straight away), up to 20 a day. Pictures from newer members are covered until tapped. Two reports hide one until you look. Location and camera details are stripped, pictures are shrunk, and they're erased after 30 days or when the volume holds 400 MB of them.

In `/admin` you can delete a picture, delete it and ban its poster along with all their pictures, or lock it away. **Lock it away** is only for child abuse material: nobody can open it in AlphaPad any more, but the file is kept in `/data/media/locked`, because US law says providers must report it to [NCMEC's CyberTipline](https://report.cybertip.org) and keep what they report for a year. Talk to a lawyer about how that applies to you.

## Claim fees

In `/admin`, under **Fees**, connect your `PLATFORM_WALLET` to see and claim: creator fees on coins that wallet launched, the site's share of members' pump.fun coins, and LaunchLab site fees if `PLATFORM_ID` is set. Members' fees wait on each coin until somebody pays them out, which sends the creator and the site their parts at once. Members claim their own fees on pump.fun or Raydium.

## Launch the site's own coin

Open `/admin` and use **Launch the official coin**. Members can't use the tickers ALPHAPAD, ALPHA or PAD, but the admin can. It's posted by AlphaPad and marked as the official coin. Launch from `PLATFORM_WALLET` and there's no fee split.

## Working on it

```
npm install
npm run dev      # http://localhost:3000 with example talk
npm test
```

Prices and volume come from DexScreener. The top list takes GeckoTerminal's busiest Solana pools of the last hour and ranks them by DexScreener's one hour volume. Both are free and need no key. Data is JSON files in `DATA_DIR` (`/data` on Railway). Each room keeps its last 400 messages.
