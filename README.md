# Anti-Bet ⚽

**Zero-loss crypto fantasy football on Solana.** You don't bet: you lock savings, pick a squad of real crypto assets, and play a 38-round league scored by real CoinGecko market data. Winners split the yield. **Everyone, including last place, withdraws 100% of their principal.**

**Live app:** https://antibet.jornadio.com (PWA, mobile-first, Solana devnet; PT/EN)

Built for the **Long Tail hackathon (CoinGecko API × Superteam on Solana)**.

---

## Why

Sports betting and casino apps turn people's paychecks into house edge. Anti-Bet keeps the part that's fun (picking a team, rivalries, a league table, a final whistle) and removes the part that hurts. Your stake is never at risk. You only compete for the *yield* it earns. Along the way you learn to read markets: which sectors move, what drawdown feels like, why diversification matters.

## Try it in 2 minutes (judges)

1. Open https://antibet.jornadio.com and tap **Demo**.
2. Tap **Apito inicial** (kick-off). The app pulls 90 days of real daily candles from CoinGecko for 45 assets and plays a full 20-club, 38-round season (home and away) in about 15 seconds.
3. At the end, tap **Executar na Solana**. Three real devnet transactions run:
   - create a league vault and deposit, then accrue yield (~7% APY over 38 days);
   - `settle`, which splits the yield 40/22/13 to the top 3, 20% to the World Cup vault and 5% to the protocol;
   - `withdraw`, which gives everyone 100% of their principal back.

   Each step links to Solana Explorer.
4. Also try:
   - **Elenco** (Squad): build a 1-3-3-4 line-up, go long or short on each asset, pick a captain.
   - **Amistoso** (Friendly): a 15-minute live match (or 2-minute turbo) driven by real-time prices.
   - **Patrocínio** (Sponsorship): investors sponsor good coaches to see their private data, and run a one-day knockout cup.

No wallet is needed. A server-side demo sponsor pays devnet fees. Connect a devnet wallet (Phantom, Solflare…) to sign yourself.

## How it plays

| Football | Anti-Bet |
|---|---|
| Players | Crypto assets: GK (gold / BTC), DEF, MID, FWD by market profile |
| Formation | 1-3-3-4, 11 assets, each weighted 3–20% (sum 100%) |
| Tactics | **Long or short** per asset; captain counts ×2 (×2.5 at home) |
| Match | Each daily round, both clubs' weighted returns are compared: every +1.0% of advantage = 1 goal; within ±0.15 pp = draw |
| Counter-attack | When both teams fall, every 0.5% of loss avoided scores a goal |
| Away shield | Away from home, GK and DEF losses count 50% |
| Table | 3/1/0 points, tiebreak by wins, then cumulative return |
| Season | 20 clubs, 38 rounds. Top 3 promoted and share the yield, bottom 4 relegated |

**Divisions are savings tiers.** To play Série C, B or A you need a minimum amount locked in the vault, *and* a top-3 finish in the division below. Moving up a league means saving more. That's the habit we want to build.

**Calendar (design):** bimonthly seasons that lock on the 1st of Jan/Mar/May/Jul/Sep/Nov. At year end, a **World Cup** with a group stage and knockout for the top 32 of the general ranking, paid from the `WorldCupVault`.

**Sponsorship:** an investor pays a season contract to unlock a coach's private data: daily line-ups, which sectors they hit, drawdown, volatility, CSV export. The fee splits 30% to the coach (paid per delivered round), 40% to the league prize, 10% to the World Cup and 20% to the platform. Day-trader sponsors can also invite 8 coaches from any league to a **Day Cup**: a one-day knockout in 8-hour windows, with the prize put up by the sponsor.

## CoinGecko API usage

All calls go through a server-side proxy (`proxy/cg.php`) that holds the key and caches responses.

| Endpoint | Used for |
|---|---|
| `/coins/markets` | Asset universe (top 100 + defensive assets), scouting cards, sparklines |
| `/coins/markets?category=…` | Sector map (AI, DePIN, RWA, meme, L1, L2, DeFi, gaming…) for the sponsor dossier |
| `/coins/{id}/ohlc` | 90 days of daily closes, which drive the league rounds |
| `/coins/{id}/market_chart` | 5-minute series for live / turbo friendlies and the Day Cup |
| `/simple/price` | Live ticker and in-match price updates |

## On-chain (Solana devnet)

Anchor program `antibet_vault` ([contracts/](contracts/)):

| Instruction | What it does |
|---|---|
| `initialize` | Protocol config + `WorldCupVault` PDA |
| `create_league` | League vault: division, principal per player, max 20 players, end time |
| `deposit` | Player locks the principal |
| `accrue_yield` | Yield enters the vault (simulated on devnet; lending / LST on mainnet) |
| `settle` | Splits **only the yield**: 40% / 22% / 13% to the top 3, 20% to `WorldCupVault`, 5% to treasury |
| `withdraw` | Returns 100% principal + any prize. If a league is never settled, anyone can withdraw their principal alone 7 days after the end |
| `distribute_world_cup` | Pays the World Cup pot 50 / 30 / 20 |

| Account | Address |
|---|---|
| Program | `GqVTMD9xzsPGZvbaNckexdjq2XLgp1Xz5YxZ2xoWxQpH` |
| Config | `6gP2J12cCLGkm8N3PbXnrqHhpTYMqBSWmaz36gvAgCc7` |
| WorldCupVault | `CmcQevjXbvx6hbxxXq7n9XU14QK1SCJpj93ojnX4eFga` |

## Architecture

```
Browser (React PWA)                      Hostinger (PHP)                      External
┌──────────────────────────┐   /api/cg.php    ┌──────────────┐   API key   ┌───────────┐
│ engine/ (pure TS rules)  │ ───────────────▶ │ cg.php       │ ──────────▶ │ CoinGecko │
│ leagues, matches, cups,  │                  │ cache        │             └───────────┘
│ sponsorship, divisions   │   /api/demo.php  ├──────────────┤
│ wallet adapter           │ ───────────────▶ │ demo.php     │  signs only allow-listed
└──────────┬───────────────┘   (sign tx)      │ ed25519.php  │  anti_bet instructions
           │ sendRawTransaction               └──────────────┘
           ▼
     Solana devnet: antibet_vault program
```

- **No backend database.** All game logic runs client-side in [`engine/`](engine/), a dependency-free TypeScript package with tests. Line-ups and sponsorship contracts live in `localStorage`.
- **Secrets never reach the browser.** The CoinGecko key and the demo sponsor key live in a config file outside the web root. The demo signer only signs transactions that match a closed allow-list (the program's own instructions with amount caps, bot→sponsor refunds), and it is rate-limited per IP.

## Run locally

Requirements: Node 24+, PHP 8.1+ (for the demo signer), a CoinGecko API key.

```bash
npm install
echo "COINGECKO_API_KEY=your-key" > .env      # repo root; used by the Vite dev proxy
npm test                                        # engine tests
cd web && npm run dev                           # http://localhost:5173
```

On-chain settlement in dev also needs the PHP signer, with a devnet keypair seed (64 hex chars) that has some devnet SOL:

```bash
DEMO_SPONSOR_SEED=<hex> php -S 127.0.0.1:8787 -t proxy   # Vite proxies /api/demo.php here
```

The contract is built with Anchor (`cd contracts && anchor build && anchor deploy`). `contracts/scripts/init.mjs` initializes config and the World Cup vault.

## Repository layout

```
engine/     game rules: lineup, match, league, friendly, daycup, sponsorship, divisions, calendar
web/        React 19 + Vite PWA (screens, Solana client, i18n PT/EN)
contracts/  Anchor program antibet_vault + devnet addresses
proxy/      cg.php (CoinGecko proxy), demo.php + ed25519.php (demo signer)
docs/       IDEIAS.md: product decisions and backlog
deploy.sh   build + upload to Hostinger
```

## Status and roadmap

This is a hackathon MVP on **devnet**: principal is in devnet SOL and yield is simulated.

Next steps:
- **USDC vaults** (SPL token) so savings are dollar-denominated, with real yield from lending or liquid staking.
- Persistent leagues with real players, a general ranking and the bimonthly calendar on-chain.
- Solana Mobile Wallet Adapter / Seeker, and Blinks for friendly invites.
- On-chain sponsorship contracts.

## License

All rights reserved (hackathon submission).
