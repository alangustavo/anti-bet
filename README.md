# Anti-Bet ⚽

**Zero-loss crypto fantasy football on Solana.** Instead of betting, you lock savings, pick a squad of real crypto assets and play a league scored by real CoinGecko market data. The winners split the yield. **Everyone, including last place, withdraws 100% of their principal.**

**Live app:** https://antibet.jornadio.com. It is a mobile-first PWA on Solana devnet, in English and Portuguese.

**Demo video (2:19):** https://youtu.be/k0lNrAmcpDU · **50-second pitch:** https://youtu.be/unNRpDU-3y0 · **How it works / FAQ:** https://antibet.jornadio.com/#faq · **No wallet? [See a real settlement on Solana Explorer](#try-it-in-2-minutes-judges)**

Built for the **Long Tail hackathon (CoinGecko API × Superteam on Solana)**, from scratch, in December 2026.

<p align="center">
  <img src="docs/screenshots/home.jpg" width="23%" alt="Home: zero-loss pitch, live CoinGecko ticker, on-chain World Cup vault" />
  <img src="docs/screenshots/squad.jpg" width="23%" alt="Squad: 1-3-3-4 line-up of crypto assets, long or short, captain" />
  <img src="docs/screenshots/demo-onchain.jpg" width="23%" alt="Demo: season settled on Solana devnet, 100% principal returned, yield split" />
  <img src="docs/screenshots/sponsor.jpg" width="23%" alt="Sponsors: investors unlock coaches' private performance data" />
</p>

---

## Why

Sports betting and casino apps turn people's paychecks into house edge. Anti-Bet keeps the fun part: picking a team, rivalries, a league table, a final whistle. It drops the part that hurts. **Your stake is never at risk. You only compete for the yield it earns.** Along the way you learn to read markets: which sectors move, what a drawdown feels like, why diversification matters.

Football bettors spend hours studying odds, form and line-ups. For a few, that study becomes a career as a scout; for most people, it adds little to everyday life. Understanding the crypto market does:

- **Study that becomes a profession.** Reading sectors, trends, drawdowns, longs and shorts is the day-to-day work of a crypto analyst. Players build that skill season after season, and it can open income paths beyond the game.
- **A long-term view.** Following the market every day shows that results come from method and patience, not hunches. That is how long-term crypto investing reaches people who today only bet.
- **Financial education.** Understanding how an asset works is the best preparation for entering this market, and the best defence against easy promises.
- **Value for investors.** Whoever manages crypto investments gains a pool of analysts who prove their consistency over most of the year. Today that is data for decisions; tomorrow, a hire. Anti-Bet is educational for players and profitable for investors.
- **A deposit that is a ticket in, not just savings.** The principal always comes back in full, and while it is locked it gives access to sponsored leagues, their prizes and the investors watching them.

### Sponsored leagues

The sponsorship side grows into a **marketplace of leagues funded by investors**. A sponsor creates a league, picks its coins, sets how long it runs (a week, a month, a full season) and invites the coaches, choosing from invitations and applications. Leagues can be **general** or follow a **narrative**: tokenized stocks (RWA), AI, DePIN, memecoins. The format is a **return ranking**, not matches: each coach builds a portfolio from the league's coins and the highest cumulative return wins (tiebreak: smallest drawdown), which is exactly what an investor wants to know. A **Flash League** runs from 00:00 to 06:00 UTC in six one-hour rounds. The sponsor's prize is split **70% to the podium (top 3 or 4), 20% to the platform and 10% to the World Cup vault**. For example, a *Tokenized Stocks League* for one month with a **US$ 1,000 prize**. Anyone with savings in the Anti-Bet vault can apply, and their principal stays protected. Sponsors get what they pay for: a live view of who reads their sector best. The app already lets you **simulate both sides**: a player's deposit (what it unlocks) and an investor creating a league, with live CoinGecko data for the chosen coins and real last-season numbers for the applicants.

**What this is, honestly:** a hackathon MVP on **Solana devnet**. The principal is devnet SOL (mainnet would be USDC), the lender is a **simulated lending reserve** on-chain, and line-ups live in the browser. It is **not a bet**: nobody loses their deposit, there is no house and no odds, and we promise no return. Over one season the yield per player is small (about US$0.40 on US$50); the real prizes are the sponsored ones, paid by investors, and being discovered as a good analyst. See [Status](#status-and-roadmap) for the full list of what is real and what is simulated.

## Try it in 2 minutes (judges)

**Without a wallet (1 minute):** open https://antibet.jornadio.com (switch to **EN** at the top), tap **Demo** and then **Kick-off**. The app pulls 90 days of real daily candles from CoinGecko for about 50 assets (crypto, tokenized gold and 5 tokenized stocks) and plays a full season in the official format, **28 clubs, 54 home-and-away rounds and the top-4 final knockout** (58 real days), in about 15 seconds. You see the table, the knockout and the podium. **Paying out the prizes and settling on Solana need a wallet and a deposit**, so without one the season stops before the on-chain step. **How it works** (the **?** button) is also open.

**See a real settlement without a wallet (30 seconds):** a Demo run from 12 Dec 2026 on Solana devnet, on Solana Explorer:

| Step | Transaction | What to look at |
|---|---|---|
| Player's deposit (the only transaction the player signs) | [`5Exess…`](https://explorer.solana.com/tx/5ExessXabbrVMbn1bptZ9n7t9QKtH8ZrFn7TRyFvwuBbaakvtxNtM7okrdjvBxKLGS5sZ32qyACKkrj4BHhqAYFN?cluster=devnet) | 0.01 SOL (the US$10 tier) into the league vault |
| League lends the principal | [`417bZC…`](https://explorer.solana.com/tx/417bZCFjUhXwoaMDwBz7VhcwASfMuFcJrPGR2pkxvyYHz7i7vYa9aoCMxgmb8xZXC9pcc7SHoZgNb9XVsMyk4hrb?cluster=devnet) | 0.28 SOL from all 28 clubs to the simulated lending reserve |
| Repay + settle | [`8bPMTa…`](https://explorer.solana.com/tx/8bPMTadCXfuuqpXYEScmcEF4dKHmFh5i5v1AcVwpdP5YSbiWvpC49sGPKK1qK3epVAQkHtfkUbNDMD8YUQso5M6?cluster=devnet) | 0.28 SOL back plus 0.00327 SOL interest (7% APY × 2/12), split 40/22/13 to the top 3, 20% to the World Cup vault, 5% to the protocol |
| Player's payout (signed by the platform) | [`4ifLjq…`](https://explorer.solana.com/tx/4ifLjqXhbNRCbxuucwJU4zZohyxVAXHpyo7kD41W5r5UgEF5zcrpRsh2BqyHp2icTdPkFx2Yh48huU3SLANaJFsi?cluster=devnet) | 100% of the principal + the champion's 40% share, straight to the player's wallet |

**With a wallet (the full loop on Solana devnet, about 3 minutes the first time):**

1. **Install Phantom** as a browser extension from https://phantom.com/download (Chrome, Brave, Edge or Firefox). Create a new wallet: a test wallet is enough, do not use one that holds real funds. **On a phone,** open the app inside **Phantom's own browser** (the search/browser tab in the Phantom app). From Chrome on Android the app also works through the Mobile Wallet Adapter, but Phantom then warns that it could not verify the app's identity: Android wallets check a calling *app's* signing certificate, which a website opened in Chrome cannot provide.
2. **Switch Phantom to devnet:** Settings → Developer Settings → turn on **Testnet Mode** → choose **Solana Devnet**. Devnet SOL has no value.
3. **Get free devnet SOL:** copy your address in Phantom, open https://faucet.solana.com, paste it, choose **Devnet** and request **0.5 SOL** (0.05 SOL is plenty for the Demo). The faucet is rate-limited; if it refuses, wait a little or sign in with GitHub on the faucet page for a higher limit. With the Solana CLI you can also run `solana airdrop 0.5 <YOUR_ADDRESS> --url devnet`.
4. Open https://antibet.jornadio.com, tap **Select Wallet** → **Phantom** → **Sign in**: a free message signature (Sign-In With Solana style), no transaction. Choose **Player**. Squad, Friendly and Sponsors unlock.
5. Tap **Demo**. If you have no deposit yet, the deposit card opens right there: pick the **US$10** tier (0.01 devnet SOL at the demo scale of US$1 = 0.001 SOL) and sign. **That is the only transaction you sign.**
6. Tap **Kick-off**. Your deposit is one of the 28 clubs.
7. At the end, tap **Run on Solana**. Three real devnet transactions run, each linked to Solana Explorer:
   - the other **27 clubs deposit** into your league's vault (bots whose keys live on the server);
   - the league **lends the whole principal to an on-chain lending reserve** (a simulated lending protocol) and gets it back **with interest computed by the program: 7% APY × 2/12 of a year**; then `settle` splits only that interest 40/22/13 to the real top 3, 20% to the World Cup vault and 5% to the protocol;
   - `payout`: **the platform pays everyone**, 100% of the principal + any prize, straight to each owner, with no signature from the player (bots return everything to the demo sponsor).
   The demo sponsor pays for the bots and the payouts, so your wallet just receives: **principal + prize − one network fee**. The screen shows your live on-chain balance (Phantom's own balance can take a few seconds to catch up).
8. Then try the other screens:
   - **Squad**: build a 1-3-3-4 line-up, go long or short on each asset, pick a captain. Tokenized stocks and gold carry an **RWA** tag.
   - **Friendly**: a 15-minute live match driven by real-time prices, or a 2-minute replay of the real market.
   - **Sponsors**: investors sponsor good coaches to see their private data and run a one-day knockout cup.
   - **Flash League** (on Home): today's sponsored 00:00–06:00 UTC league, six one-hour rounds ranked by portfolio return on real CoinGecko prices (5-minute `market_chart` series read at each hour close), with the 70/20/10 prize (simulated on that screen, see Status). Save your 4-coin portfolio: saved after the 00:00 UTC lock, it plays tomorrow's league and shows today as an off-table preview.

If a Demo ever stops halfway, a **Recover** card on Home finds any vault where your deposit is still locked and returns it in one signature.

## How it plays

| Football | Anti-Bet |
|---|---|
| Players | Crypto assets: GK (gold / BTC), DEF, MID and FWD by market profile |
| Formation | 1-3-3-4: 11 assets, each weighted 3–20%, summing to 100% |
| Tactics | **Long or short** on each asset; the captain counts ×2 (×2.5 at home) |
| Match | Each daily round compares the two clubs' weighted returns. Every +1.0% of advantage is 1 goal; within ±0.15 pp it's a draw |
| Counter-attack | When both teams fall, every 0.5% of loss avoided scores a goal |
| Away shield | Away from home, GK and DEF losses count at 50% |
| Table | 3/1/0 points; tiebreak by wins, then by cumulative return |
| Round | Closes at **00:00 UTC**, with CoinGecko's daily candle. Change your line-up any time (up to 3 transfers); whatever is saved at 00:00 UTC is locked and plays that round. In this MVP the lock is client-side; the engine already builds a salted SHA-256 commit of the line-up (`commitLineup`), and publishing that commit on-chain is on the roadmap |
| Season | **28 clubs, 54 daily rounds**, then a **top-4 final knockout** (1st v 4th, 2nd v 3rd, final; 2-day ties on cumulative return, draws go to the better league record): 58 match days + settlement inside a 59–62-day lock window. The knockout decides the podium that shares the yield (3rd = the eliminated semi-finalist with the better record); the league table decides promotion (top 4) and relegation (bottom 5). Demo Mode plays this exact format. |

**Divisions are savings tiers.** To play in Série C, B or A you need a minimum amount locked in the vault *and* a top-3 finish in the division below. Moving up a league means saving more, and that is the habit we want to build.

**Calendar:** five seasons a year lock on the **10th of Jan, Mar, May, Jul and Sep** (away from New Year). 2027 Season 1: lock 10 Jan, last league round 4 Mar, final knockout 5–8 Mar, settlement 9 Mar. The format fills every lock window (59–62 days, leap years included), so the principal earns for the whole period and the race lasts to the end. After settlement you withdraw 100% or roll into the next season.

**World Cup:** it replaces a sixth season (10 Nov – 15 Dec). The year's **top 32** play a straight knockout, one week per stage. Qualification rewards consistency, not one lucky season: season score = points ÷ max points × division weight (D 1.0, C 1.25, B 1.5, A 2.0); year score = **sum of your best 4 of 5 seasons**; at least 3 seasons played; tiebreak by the lowest swing in points per round. It is paid from the `WorldCupVault`.

**Where the yield comes from (mainnet design):** deposits in **USDC**, so savings don't swing with a coin's price. While a season runs, the vault lends the USDC on a Solana lending protocol (Kamino / marginfi style) or, for the RWA narrative, holds tokenized US Treasury bills. At settlement it returns 100% of the principal and splits only the interest. Honest numbers: US$50 at 5% earns about US$0.40 per person over a 59-day season; a 28-player league pools about US$11 for the podium, and sponsored leagues and the World Cup add investor-funded prizes on top. "Principal protected" means the game never uses it; the lending protocol still carries its own smart-contract risk, which we disclose. On devnet a **simulated lending reserve** plays the lender on-chain: leagues lend their principal to it and get it back with 7% APY × 2/12 interest computed by the program.

**Sponsorship:** an investor pays a season contract to unlock a coach's private data: daily line-ups, which sectors they hit, drawdown, volatility, and a CSV export. The fee is split 30% to the coach (paid per delivered round), 40% to the league prize, 10% to the World Cup and 20% to the platform. Day-trader sponsors can also invite 8 coaches from any league to a **Day Cup**. It is a one-day knockout in 8-hour windows, and the sponsor puts up the prize.

## How CoinGecko API is used

The CoinGecko API is the game engine. Every goal, table and prize comes from real CoinGecko market data. All calls go through a server-side proxy ([`proxy/cg.php`](proxy/cg.php)) that holds the API key, allows only a fixed list of endpoints, validates parameters and caches responses.

| Endpoint | Used for |
|---|---|
| `/coins/markets` | The main league's asset universe: the top 100 by market cap, tokenized gold in goal, and the **5 largest tokenized stocks (RWA)**, which no top-100 list would include. Also the scouting cards (liquidity, risk profile) and sparklines |
| `/coins/markets?category=…` | **The long tail.** Narrative leagues (tokenized stocks, AI, DePIN, memecoins, gaming…) take their coins straight from the category, past the top 100, so a sponsor can run a league on assets the main table never sees. The same lists build the sector map behind the sponsor dossier's "which crypto types this coach gets right" |
| `/coins/{id}/ohlc` | 90 days of daily closes per asset. These drive every league round (54 rounds + 4 knockout days = 58 real days) |
| `/coins/{id}/market_chart` | 5-minute series for the Friendly replay, the Day Cup's three 8-hour windows and the Flash League's six hourly closes (00:00–06:00 UTC) |
| `/simple/price` | The live ticker and price updates every 15 seconds in live Friendly matches |

Each screen that shows market data carries a "Data provided by CoinGecko" link next to the data, following CoinGecko's attribution guide.

## How Solana is used

Solana holds the money and enforces the zero-loss promise. The Anchor program `antibet_vault` ([contracts/](contracts/)) keeps each player's principal in a league vault PDA. The program, not the app, guarantees that principal always comes back. Principal and prize never mix: `settle` only splits what the vault holds **above** the recorded `total_principal`, so no rule of the game can pay a prize out of anyone's deposit, and there is no slashing.

| Instruction | What it does |
|---|---|
| `initialize` | Protocol config + the `WorldCupVault` PDA |
| `create_league` | A league vault: division (0–3 = Serie D–A, 4 = sponsored), principal per player, up to 28 players, end time |
| `deposit` | A player locks the principal |
| `accrue_yield` | A sponsor's prize enters a vault (sponsored leagues) |
| `init_reserve` / `lend` / `repay` | **Simulated lending protocol** (`LendingReserve` PDA): a league lends its whole principal; `repay` returns principal + interest computed on-chain (`apy_bps` = 700, `term_months` = 2). Interest comes only from the reserve's own capital; lent principal is ring-fenced, and after the league ends anyone can call `repay`, so principal can never get stuck. Tested with [`contracts/scripts/test-lending.mjs`](contracts/scripts/test-lending.mjs) |
| `settle` | Splits **only the yield**: 40% / 22% / 13% to the top 3, 20% to `WorldCupVault`, 5% to the treasury |
| `settle_sponsored` | Sponsored leagues (division 4): the sponsor's prize (paid in via `accrue_yield`) is split **70% to the podium** (35/21/14, or 28/21/14/7 with an optional 4th place passed as a remaining account), **10% to `WorldCupVault`** and **20% to the platform**. Regular `settle` refuses sponsored leagues. Tested end to end on devnet with [`contracts/scripts/test-sponsored.mjs`](contracts/scripts/test-sponsored.mjs) |
| `payout` | **The platform pays the player**: principal + prize always go to the owner recorded in the `Player` account, never to the caller, so no player signature is needed. Unlocked after `settle` (or the grace period) |
| `withdraw` | Returns 100% of the principal plus any prize. If a league is never settled, every player can withdraw their own principal 7 days after it ends |
| `distribute_world_cup` | Pays the World Cup pot 50 / 30 / 20 |

| Account (devnet) | Address |
|---|---|
| Program | [`GqVTMD9xzsPGZvbaNckexdjq2XLgp1Xz5YxZ2xoWxQpH`](https://explorer.solana.com/address/GqVTMD9xzsPGZvbaNckexdjq2XLgp1Xz5YxZ2xoWxQpH?cluster=devnet) |
| Config | `6gP2J12cCLGkm8N3PbXnrqHhpTYMqBSWmaz36gvAgCc7` |
| WorldCupVault | [`CmcQevjXbvx6hbxxXq7n9XU14QK1SCJpj93ojnX4eFga`](https://explorer.solana.com/address/CmcQevjXbvx6hbxxXq7n9XU14QK1SCJpj93ojnX4eFga?cluster=devnet) |
| LendingReserve (simulated lender) | [`H6sYPThF41Ez4yTKn5NehPmDHbFCD2Ztq9tg9wmRHV11`](https://explorer.solana.com/address/H6sYPThF41Ez4yTKn5NehPmDHbFCD2Ztq9tg9wmRHV11?cluster=devnet) |
| 2027 Season 1 entry vault, US$10 tier | [`34vabkZyZfTxQp2FheNCJM46yzLf1UKaV4vLyCVFng5d`](https://explorer.solana.com/address/34vabkZyZfTxQp2FheNCJM46yzLf1UKaV4vLyCVFng5d?cluster=devnet) |
| 2027 Season 1 entry vault, US$50 tier | [`12gYzkDaKGuZDcBCqNr5ZXfi1m8p8KVKdQdiieMQRiCM`](https://explorer.solana.com/address/12gYzkDaKGuZDcBCqNr5ZXfi1m8p8KVKdQdiieMQRiCM?cluster=devnet) |
| 2027 Season 1 entry vault, US$200 tier | [`7jnuzCknnQwnHkhn41ypGSrFHmXD329ajWAZgC3JZDun`](https://explorer.solana.com/address/7jnuzCknnQwnHkhn41ypGSrFHmXD329ajWAZgC3JZDun?cluster=devnet) |
| 2027 Season 1 entry vault, US$1,000 tier | [`CqJo51ATEa2iSdG6Ag1hxYE545xX16biY5W3KWGxynRw`](https://explorer.solana.com/address/CqJo51ATEa2iSdG6Ag1hxYE545xX16biY5W3KWGxynRw?cluster=devnet) |

In the app:
- **Wallets:** the Solana Wallet Adapter (Wallet Standard) lets players sign with their own devnet wallet.
- **Sign-in:** wallet sign-in with a free signed message (Sign-In With Solana style), verified client-side with ed25519; the user then picks a Player or Investor role.
- **Payments:** the deposit is a real `deposit` transaction the user signs into a Season 1 entry vault; the app reads the vault's seats and the user's `Player` PDA back from the chain.
- **Mobile:** works with the Mobile Wallet Adapter on Android (transactions are sent as versioned transactions, pre-signed by any extra signers).
- **Live data:** the Home screen reads the `WorldCupVault` balance live from the chain.
- **Demo signer:** a server-side demo sponsor ([`proxy/demo.php`](proxy/demo.php)) exists only to fill the Demo's league with 27 bots and pay their fees and payouts. It signs only transactions that match a closed allow-list (this program's instructions with amount caps, plus bot→sponsor refunds), and it is rate-limited per IP. The key never reaches the browser.
- **Who can do what (trust model):** the player signs their own deposit, and `payout`/`withdraw` always pay the owner recorded in the `Player` account, so neither the sponsor nor the platform can redirect a principal. What the league authority does decide is the podium it passes to `settle`; in this MVP the score is computed by the open-source engine in the browser. On mainnet the result would be committed on-chain (line-up commits plus a verifiable score) so the authority cannot pick the winners.

## Architecture

```
Browser (React PWA)                      Hostinger (PHP)                      External
┌──────────────────────────┐   /api/cg.php    ┌──────────────┐   API key   ┌───────────┐
│ engine/ (pure TS rules)  │ ───────────────▶ │ cg.php       │ ──────────▶ │ CoinGecko │
│ leagues, matches, cups,  │                  │ cache        │             └───────────┘
│ sponsorship, divisions   │   /api/demo.php  ├──────────────┤
│ wallet adapter           │ ───────────────▶ │ demo.php     │  signs only allow-listed
└──────────┬───────────────┘   (sign tx)      │ ed25519.php  │  antibet_vault instructions
           │ sendRawTransaction               └──────────────┘
           ▼
     Solana devnet: antibet_vault program
```

- **No backend database.** All game logic runs client-side in [`engine/`](engine/), a dependency-free TypeScript package with tests. Line-ups and sponsorship contracts live in `localStorage`. This is an MVP limitation: clearing the browser clears them (the money is on-chain and is not affected).
- **Secrets never reach the browser.** The CoinGecko key and the demo sponsor key live in a config file outside the web root.

## Setup

Requirements: Node 24+, a CoinGecko API key, and PHP 8.1+ (only for on-chain settlement in dev).

```bash
git clone https://github.com/alangustavo/anti-bet && cd anti-bet
npm install
cp .env.example .env                 # set COINGECKO_API_KEY (used by the Vite dev proxy, never bundled)
cp web/.env.example web/.env.local   # optional: DEMO_SPONSOR_SEED for the local demo signer
npm test                             # engine tests (node --test)
cd web && npm run dev                # http://localhost:5173
```

To run the demo settlement locally, start the PHP signer with a devnet keypair seed (64 hex chars) that holds some devnet SOL. Vite proxies `/api/demo.php` to it:

```bash
DEMO_SPONSOR_SEED=<hex> php -S 127.0.0.1:8787 -t proxy
```

- **Contract:** build with `cd contracts && anchor build && anchor deploy`. Then `contracts/scripts/init.mjs` initializes the config and the World Cup vault.
- **Production:** copy [`proxy/antibet-config.example.php`](proxy/antibet-config.example.php) to `antibet-config.php` *outside* the web root. [`deploy.sh`](deploy.sh) builds the app and uploads it with the PHP proxy.

## Repository layout

```
engine/     game rules: lineup, match, league, friendly, daycup, sponsorship, divisions, calendar
web/        React 19 + Vite PWA (screens, Solana client, i18n EN/PT)
contracts/  Anchor program antibet_vault + devnet addresses
proxy/      cg.php (CoinGecko proxy), demo.php + ed25519.php (demo signer)
docs/       IDEIAS.md (product decisions and backlog), screenshots
deploy.sh   build + upload to Hostinger
```

## Status and roadmap

This is a hackathon MVP on **devnet**. The principal is in devnet SOL and the lender is a simulated on-chain lending reserve. Everything else is real: the market data, the matches and the on-chain vault logic.

Next steps:
- **USDC vaults** (SPL token), so savings are in dollars, with real yield from lending or liquid staking.
- Persistent leagues with real players running the 28-club / 54-round season, the World Cup ranking and the calendar on-chain.
- Blinks for friendly invites, and a Seeker build (the Mobile Wallet Adapter already works on Android).
- On-chain sponsorship contracts.
- Wire the app's sponsored leagues and Flash League to `settle_sponsored`. The program already pays 70/20/10 on devnet (tested end to end with `contracts/scripts/test-sponsored.mjs`); in the app those two screens still show the prize as a simulation, and the on-chain settlement you can run from the app today is the Demo season.
- Publish the line-up commit on-chain at each 00:00 UTC lock.
- **Trading-hours leagues** for tokenized stocks: rounds that open and close inside the US stock-market session, to find the coaches who read that market best (the overnight Flash League is the wrong clock for stocks).

## License

[MIT](LICENSE)
