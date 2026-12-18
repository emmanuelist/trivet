# Trivet

**Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't.**

Live app: <https://trivet-eight.vercel.app> · Network: Stellar testnet · Status: contract, Blend pools, recorder and app live on testnet (home, a level for each of four assets, Replay, Lab, Record, Developers), see [Status](#status)

![Trivet's home page: the claim, and the live XLM level with Reflector, RedStone and Chainlink agreeing within the ±0.50% marks](docs/images/home.png)

_The home page on 18 Dec 2026, read live from testnet._

**Check it in a minute:** at the replayed 100.94× price, the pool priced by one feed [lent 5,000 USDC](https://stellar.expert/explorer/testnet/tx/662c114110afee07ee26ab3ab1dcb05a4388adabac1e2ffac7ac78e3500a6d24); the same borrow from the pool priced by Trivet [failed](https://stellar.expert/explorer/testnet/tx/ff8683c9e798fc592dc8c763839845ea7f45b9199fe7d0c9775c66c7c18b96d7), because [Trivet overruled the jump](https://stellar.expert/explorer/testnet/tx/151e82d571d24b2b89299ca386fb196abd60856dcf08ca0e65918e45c923d702). Raw captures of each are in [`docs/evidence/`](docs/evidence/), so they outlast a testnet reset.

**Scope:** Trivet prices only the assets it was deployed with, each read from all three networks: here XLM, BTC, ETH and USDC. For any other asset it returns no price, so a pool cannot lend against it: `lastprice` for USTRY returns `null` ([E-028](docs/EVIDENCE.md)). The 22 Feb attack was on USTRY, a thinly traded asset; the replay applies its recorded move to XLM, which all three networks quote. See [Limits](#limits).

## The problem

A Blend v2 lending pool takes its prices from a single oracle contract. If that one source is wrong, the pool lends against the wrong number.

On 22 February 2026 that happened to the YieldBlox pool on Blend, on Stellar mainnet. According to [Script3's post-mortem](https://x.com/script3official/status/2029289721114051073) and [Halborn's analysis](https://www.halborn.com/blog/post/explained-the-yieldblox-hack-february-2026), an attacker pushed the price of a thinly traded asset about 100× on the Stellar DEX, the pool's only price source passed the move through, and the attacker borrowed against the inflated collateral. In two transactions, two minutes apart, the pool contract `CCCCIQSD…YOGYFS` paid out:

| Transaction | Ledger | Time (UTC) | Paid out |
|---|---|---|---|
| [`ae721cac…4a31ff`](https://stellar.expert/explorer/public/tx/ae721cacee382bdecac8d2c47286ecd42cb4711f658bb2aec7cba60dc64a31ff) | 61,340,384 | 2026-02-22 00:22:09 | 1,000,196.70 USDC |
| [`3e81a3f7…2d4657`](https://stellar.expert/explorer/public/tx/3e81a3f7b6e17cc22d0a1f33e9dcf90e5664b125b9e61f108b8d2f082f2d4657) | 61,340,408 | 2026-02-22 00:24:27 | 61,249,278.31 XLM |

Both read from Horizon; the raw responses are saved in [`docs/evidence/`](docs/evidence/).

## Who it's for

Blend pool creators, and the lenders who supply those pools. Today the two largest pools listed in the Blend app hold about **95 million USD** (12.97M and 82.19M at their own prices), and both take every price, for XLM, USDC and EURC, from an oracle adapter that reads **exactly one source**: Reflector's CEX/DEX feed. That feed is an aggregate of external exchanges and far harder to move than the thin DEX market behind 22 Feb, but it is still one network: if it stalls or misreports, nothing in the pool checks it. A pool priced by Trivet needs a second, separately operated network to agree before it lends. Read it yourself, no keys: `node scripts/blend-mainnet.mjs` ([E-029](docs/EVIDENCE.md)).

Blend fixes a pool's oracle when the pool is deployed, so Trivet is for new pools, or for a pool migrating its lenders to a new deployment.

## How Trivet works

Trivet is one Soroban contract that a Blend pool uses as its oracle, through the same SEP-40 `lastprice` call the pool already makes.

1. For each request it reads three separately operated oracle networks on Stellar: **Reflector**, **RedStone** and **Chainlink**.
2. It converts their different units to one scale (14, 8 and 18 decimals; timestamps in seconds or milliseconds).
3. It drops any reading older than that source's freshness window for that asset.
4. It returns the median only when at least two fresh readings agree within a public tolerance of it (±0.5% for XLM, ETH and BTC; ±0.25% for USDC).
5. Otherwise it returns no price. Blend treats a missing price as an error, so the borrow reverts.

The sources, windows and tolerances are fixed when the contract is deployed. There is no admin key; a different configuration is a different contract at a different address. Every price and every refusal is emitted as an event with all three readings.

The windows and tolerances come from five days of logged readings of the three testnet feeds. The reasoning and the numbers are in [`docs/DECISIONS.md`](docs/DECISIONS.md) (D-003).

### Why not Blend's oracle aggregator

Blend publishes an [oracle aggregator](https://github.com/blend-capital/oracle-aggregator) for pools. It reads one source per asset, and its optional `max_dev` check [compares the latest round with the round before it](https://github.com/blend-capital/oracle-aggregator/blob/b97e0a83283e585ca92016c9388320f210268cf1/src/price_data.rs#L24-L49) from that same source. On 22 Feb the source's two latest rounds were both 100.94× the earlier ones ([E-016](docs/EVIDENCE.md)), so they differed from each other by nothing and that check would have passed the jump ([E-028](docs/EVIDENCE.md)). Trivet compares three separately operated networks at the same moment, so a jump held for any number of rounds is still one reading against two; on testnet the replay holds it for 30 minutes and Trivet [overruled it](https://stellar.expert/explorer/testnet/tx/151e82d571d24b2b89299ca386fb196abd60856dcf08ca0e65918e45c923d702).

## Status

| Part | State | Proof |
|---|---|---|
| Web app: the level, server-rendered from Trivet's live testnet decision (re-read about once a minute) | live | <https://trivet-eight.vercel.app> |
| Level pages: one per asset (XLM, BTC, ETH, USDC) | live; each shows Trivet's decision for the asset, the tolerance, freshness windows and source contracts read from the contract itself, and its last 24 hours of decisions from chain events | [`/level/btc`](https://trivet-eight.vercel.app/level/btc) |
| Lab: try to tip the level (simulated, labelled) | live; set each network's price, age or silence, or pick one of six scenarios, and Trivet's own rule, `aggregate.rs` compiled to wasm, decides in the browser beside a pool priced by one feed. Starts from the live XLM decision; CI rebuilds the wasm and checks its bytes | [`/lab`](https://trivet-eight.vercel.app/lab) · [`contracts/lab`](contracts/lab) |
| Developers: plug Trivet into a Blend pool | live; the pool factory call with Trivet as `--oracle`, `decimals` and `lastprice` answered now by both deployments for every asset, our two pools' oracles read from `get_config()`, a keyless CLI read, the `Level` event, the cost and every contract address | [E-026](docs/EVIDENCE.md), [D-017](docs/DECISIONS.md) |
| CI: lint, typecheck, build, secret scan of the full history | green | [Actions](https://github.com/emmanuelist/trivet/actions) |
| Trivet contract | on testnet (development instance): reads Reflector, RedStone and Chainlink, prices only when two agree within tolerance and are fresh, emits every outcome; 41 contract tests, plus 16 for ReplayFeed, run in CI | [contract](https://stellar.expert/explorer/testnet/contract/CBVJ2MBUFB3OCTB6GSFOUKELKNYVBQMN2DX4LGLKNICSGBQ6YHTTTGEU) · [live decision tx](https://stellar.expert/explorer/testnet/tx/b7d14036d095411139193257abcb95e8d91b247c5631b9be544623cf91c9b012) · `cargo test` |
| Blend pool priced by Trivet, on testnet | active; a borrow priced by Trivet succeeded (11.4M instructions end to end) | [pool](https://stellar.expert/explorer/testnet/contract/CACB3HBYYTBGG233MDEXRUYU344CV6UA44KNINW5VRDA6O44TDJLEOY4) · [borrow tx](https://stellar.expert/explorer/testnet/tx/7d9a82a255c57bace2a9fdb8cca6af4ea3bb2e44d10502b87ed3b6d7a03cac9d) |
| A borrow refused by Trivet, on testnet | shown on live data by the strict instance (10-minute windows): fewer than two fresh readings, no price, the borrow reverted | [failed borrow tx](https://stellar.expert/explorer/testnet/tx/34c4588b0f80dc78081668b5f9338c79fc9a995c88d613ed6daa26cdb86283c8) · [refusal event](https://stellar.expert/explorer/testnet/tx/b4ef3c48566aa7192fbed66964676264138a1fcc2886c67dc1413db73dbda7fb) |
| Recorder: every decision written on chain, refusals included | about every 15 minutes on a Vercel schedule, for 4 assets on both deployments | [route](src/app/api/record/route.ts) · [schedule](vercel.json) · [scheduled runs](docs/evidence/recorder-schedule-2026-12-17.txt) |
| Record page: every decision of the last 7 days read back from the chain | live; each decision with its verdict, three readings and transaction, gaps in the record shown as gaps | [`/record`](https://trivet-eight.vercel.app/record) |
| Replay page: start the 22 Feb replay with one button and watch both pools from the chain | live; the button sends ReplayFeed's `play()` from the server, and the page re-reads both pools every 5 s while the replay runs | [`/replay`](https://trivet-eight.vercel.app/replay) · [play tx from the button](https://stellar.expert/explorer/testnet/tx/549ece5dbfdc17b947e2b06aadce1680eb0352102f893975842d6ce222c2d4ca) |
| The 22 Feb 2026 jump, replayed on testnet | ReplayFeed, a disclosed stand-in feed, replays the four Reflector rounds decoded from the mainnet ledger. At 100.94× the XLM price, a pool priced by that one feed lent 5,000 USDC against 2,000 XLM; the same borrow from a pool priced by Trivet failed: Trivet overruled the jump and kept the price RedStone and Chainlink agreed on | [replay](https://stellar.expert/explorer/testnet/tx/3e2d6c87a13d1026d71a19f76aeb65da623fa52082551e180af721991301d5c2) · [single feed lends](https://stellar.expert/explorer/testnet/tx/662c114110afee07ee26ab3ab1dcb05a4388adabac1e2ffac7ac78e3500a6d24) · [Trivet pool refuses](https://stellar.expert/explorer/testnet/tx/ff8683c9e798fc592dc8c763839845ea7f45b9199fe7d0c9775c66c7c18b96d7) · [Trivet's decision](https://stellar.expert/explorer/testnet/tx/151e82d571d24b2b89299ca386fb196abd60856dcf08ca0e65918e45c923d702) |
| A refusal because the networks disagreed, on testnet | with Chainlink outside its window (a disclosed setting of this replay instance, standing in for a network that has stopped publishing), the replayed jump and RedStone were the only fresh readings and were 100× apart: Trivet gave no price. In the same round, with all three networks fresh, the replay instance overruled the jump | [refusal](https://stellar.expert/explorer/testnet/tx/b0f83d45431cf219defbbb5594ace94815728ed1e2d9cb39051e81a15995a2f1) · [overruled, same round](https://stellar.expert/explorer/testnet/tx/ffc703f9c3a7898d086d3996adeeaa4166a627eeb7bfc86604fbd539456cfd98) · [`/record`](https://trivet-eight.vercel.app/record) |
| A real network overruled on live data, on testnet | no replay involved: on 18 Dec 2026 at 14:48 UTC the testnet Reflector feed, 3 minutes old during a fast move, read 1.32% (XLM), 1.47% (BTC) and 1.87% (ETH) below the price RedStone and Chainlink agreed on. The tolerance is 0.50%, so Trivet left Reflector out and priced from the two that agreed. A gap this size is ordinary lag, not an attack; it shows the rule acting on real prices | [XLM](https://stellar.expert/explorer/testnet/tx/cada51abf486d0ce14e6b3648a3c4c9e63b7ebc0abad03b879af5926d1448dc7) · [BTC](https://stellar.expert/explorer/testnet/tx/53f2011b24b78c011a97d7ce72cfd37e7beefcf47bc20280e016b75a83688b00) · [ETH](https://stellar.expert/explorer/testnet/tx/8128c6d935d9d32dd954d7d4f391a625d98b3b08d92da9b3ee0ca9aa6e2d9e6d) · [E-030](docs/EVIDENCE.md) |
| Measured: loss on the replay and cost in availability | on the replayed jump the single-feed pool paid out 5,000 USDC and the Trivet pool nothing; over 7 days of on-chain decisions the standard instance priced 79 of 79, as often as one feed alone would have, while the strict instance priced 13 of 77. Re-run it with one command, no keys | `node scripts/measure.mjs` · [output](docs/evidence/measure-2026-12-17.txt) |

This table is updated as each part ships, with a transaction hash or a CI run for every row. Nothing here is a mockup: until a part has proof, it is listed as not done.

## Run it locally

Requires Node 26 and pnpm 12.

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm lint && pnpm typecheck && pnpm build
```

Every page reads the chain with no keys set. Two actions sign transactions and need a funded testnet account in the environment (blank keys in [`.env.example`](.env.example)): the replay page's button (`REPLAY_SECRET`) and the recorder route (`RECORDER_SECRET`, called with `CRON_SECRET`). Without them, pressing the button explains that this deployment has no account to sign with, and the pages still show the live state.

Contracts (Rust toolchain pinned in `contracts/rust-toolchain.toml`; Stellar CLI 30):

```bash
cd contracts
cargo test
stellar contract build
```

The deployed contract is this code. With the pinned toolchain (Rust 1.100.1, Stellar CLI 30.0.1), `stellar contract build` prints `Wasm Hash: 64634c2fe4a995a3d90b6aebaaa7a4d06ea44ba3f02beefcd3869d35e6e074b7`, and the wasm on testnet hashes the same ([E-031](docs/EVIDENCE.md)):

```bash
stellar contract fetch --network testnet --id CBVJ2MBUFB3OCTB6GSFOUKELKNYVBQMN2DX4LGLKNICSGBQ6YHTTTGEU -o deployed.wasm
shasum -a 256 deployed.wasm
```

## What's real and what isn't

- **Real:** the three oracle networks' testnet contracts (Reflector, RedStone, Chainlink), read live on every decision; Trivet's contract; the Blend v2 pools, deployed by us from Blend's own unmodified testnet code; every transaction and event linked here; every value the app shows.
- **Stand-in, disclosed:** ReplayFeed, our open-source contract that passes Reflector through and, when started, replays the four Reflector rounds of 22 Feb 2026 decoded from the mainnet ledger ([E-016](docs/EVIDENCE.md)). It is used only by the replay instances and pools, and labelled wherever it appears.
- **Simulated, labelled:** the Lab's readings, which the visitor sets. The decision on them is Trivet's own rule compiled from the contract's source; the page says "Simulated" before anything else and sends nothing.
- **Test assets:** the pools lend test USDC, BTC and ETH issued for this project on testnet, priced with the real XLM, USDC, BTC and ETH feeds.
- **Disclosed settings:** the strict instance (every freshness window 10 minutes) and the "Chainlink out" replay instance (Chainlink's window 10 minutes) exist to show refusals on live data; their settings are in [`docs/DECISIONS.md`](docs/DECISIONS.md) (D-007, D-014).

## Built by

[emmanuelist](https://github.com/emmanuelist), solo, for Stellar Hacks: Full Orbit (December 2026).

All code here was written in the submission period: the first commit is 17 Dec 2026, and every contract was deployed on or after it. Before the period opened, I read the public interfaces of Reflector, RedStone, Chainlink and Blend and measured their costs on testnet, and a throwaway spike deployed a Blend pool to check that one could be activated ([D-002](docs/DECISIONS.md)). Those reads are kept in [`docs/CONTEXT.md`](docs/CONTEXT.md) under their own dates. No code or contract from that research is in this repository or in use.

## Licence

MIT, in [`LICENSE`](LICENSE).

## Project documents

| File | What it holds |
|---|---|
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Design decisions, with the alternatives rejected |
| [`docs/CONTEXT.md`](docs/CONTEXT.md) | Verified interfaces of every contract Trivet calls |
| [`docs/EVIDENCE.md`](docs/EVIDENCE.md) | Every public claim and the proof behind it |

## Limits

- Testnet only. Not audited.
- Trivet can price an asset only if at least two of its three networks publish it. A long-tail asset like USTRY, the one attacked on 22 Feb, needs a second independent network beside Reflector before Trivet can price it; until then Trivet returns no price for it, which keeps it out of a Trivet-priced pool rather than pricing it safely.
- Freshness windows are hours on the standard deployment (for XLM: Reflector 15 min, RedStone 5 h, Chainlink 6 h; each asset's are on its level page), because on testnet RedStone and Chainlink publish when the price moves rather than on a clock. Blend's aggregator allows 6 to 60 minutes. Two readings hours old can still agree and set the price. The strict deployment holds every window to 10 minutes and refuses far more often: it priced 13 of 77 decisions in the measured week against 79 of 79 for the standard one ([E-024](docs/EVIDENCE.md)).
- The contract's storage lives about 120 days from its last extension. Every `record` call extends it; the recorder calls `record` every 15 minutes, and anyone can call it. `lastprice`, the call a borrow makes, does not extend it.
- Agreement is not truth. The three networks are separately operated, but they can draw on the same exchanges.
- A refused price blocks new liquidations as well as borrows. Blend reads every price with `lastprice(..).unwrap_optimized()` ([pool.rs#L125](https://github.com/blend-capital/blend-contracts-v2/blob/0bf9b74d22affa230554c0422d29936011c61e75/pool/src/pool/pool.rs#L125)), so when Trivet returns nothing, starting a liquidation auction reverts, because it values the user's positions first ([user_liquidation_auction.rs#L47](https://github.com/blend-capital/blend-contracts-v2/blob/0bf9b74d22affa230554c0422d29936011c61e75/pool/src/auctions/user_liquidation_auction.rs#L47)). An auction already running can still be filled: the fill reads no price, though a filler who holds debt is health-checked, which does ([submit.rs#L188](https://github.com/blend-capital/blend-contracts-v2/blob/0bf9b74d22affa230554c0422d29936011c61e75/pool/src/pool/submit.rs#L188)). Any SEP-40 oracle that returns `None` does the same. Two of three, not three of three, keeps a price available when one network stalls: the standard deployment has priced every decision it has recorded ([E-024](docs/EVIDENCE.md)). The cost falls when two networks disagree, the moment a single feed would have been wrong.
