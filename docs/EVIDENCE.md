# Evidence
Every public claim, and the proof behind it. Proofs are append-only. Claims are re-checked against live state before anything is published.

## Claims
| # | Claim (verbatim) | Appears in | Proof | Status | Checked |
|---|---|---|---|---|---|
| C-1 | Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't. | site h1, repo description, README subtitle | none yet | unverified | — |
| C-2 | On 22 Feb 2026 the pool contract `CCCCIQSD…YOGYFS` paid 1,000,196.70 USDC and 61,249,278.31 XLM to one account in two transactions, two minutes apart. | README "The problem" | E-003 | verified | 2026-12-17 |
| C-2a | The price was pushed about 100× on the Stellar DEX and the pool's only price source passed it through. | README "The problem" | Script3 post-mortem and Halborn write-up (secondary); the oracle values in the attack transaction are not yet decoded by us | qualified: cite the sources until we decode the transaction ourselves | 2026-12-17 |
| C-3 | About $98.7M in Blend's two largest listed pools is priced through an adapter with one oracle source. | not yet published | needs a re-read and capture (`blend-pools` script) | unverified | — |

## Proofs
| # | Date | Claim | Proof | Commit |
|---|---|---|---|---|
| E-001 | 2026-12-17 | CI gate green (lint, typecheck, build, secret scan of the full history) | [Actions run 49951647177](https://github.com/emmanuelist/trivet/actions/runs/49951647177) | 193c28b |
| E-002 | 2026-12-17 | Production serves the claim in server-rendered HTML | https://trivet-eight.vercel.app (curl: HTTP 200, h1 and og:image present) | d28fc49 |
| E-003 | 2026-12-17 | The two mainnet borrow transactions of 22 Feb 2026: both successful; the pool contract paid 1,000,196.70 USDC and 61,249,278.31 XLM | Horizon responses: `docs/evidence/yieldblox-ae721cac….json`, `yieldblox-3e81a3f7….json` and their `-operations.json` (asset balance changes) | 48da230 |
| E-004 | 2026-12-17 | Contract workspace: unit conversion of all three sources tested with real logged XLM readings; overflow, non-positive and millisecond cases covered | `cargo test` in `contracts/`: 5 passed; `stellar contract build`: 418-byte wasm exporting `decimals` | this commit |
| E-005 | 2026-12-17 | The aggregation rule and the contract are tested on every failure path: stale, disagreeing, silent, malformed and reverting sources, non-positive prices, unit mismatches (RedStone milliseconds), overflow, the tolerance boundary, the 100× case, unknown assets and invalid deployment config | `cargo test` in `contracts/`: 40 passed; `cargo clippy --all-targets -- -D warnings` clean. Mutation checks: an exclusive tolerance boundary fails 1 test; letting one reading price fails 5; dropping the millisecond conversion fails 6 | this commit |
| E-006 | 2026-12-17 | Trivet deployed to testnet with three sources and four feeds (XLM, BTC, ETH, USDC), configuration immutable; development instance | contract [`CBVJ2MBU…TTGEU`](https://stellar.expert/explorer/testnet/contract/CBVJ2MBUFB3OCTB6GSFOUKELKNYVBQMN2DX4LGLKNICSGBQ6YHTTTGEU), deploy tx [`12d68ce1…`](https://stellar.expert/explorer/testnet/tx/12d68ce1192f7be2b4d1a569622ccf98701e2d3f04d58a6fa77df8a7ad203b4f); capture `docs/evidence/trivet-testnet-12d68ce1.json`; config in `contracts/scripts/deploy-testnet.sh` | this commit |
| E-007 | 2026-12-17 | A live decision on chain: XLM priced at 0.11425653580939 with all three networks agreeing, emitted as a `Level` event with the three readings | `record` tx [`b7d14036…`](https://stellar.expert/explorer/testnet/tx/b7d14036d095411139193257abcb95e8d91b247c5631b9be544623cf91c9b012), ledger 6290018; captures `docs/evidence/trivet-testnet-b7d14036.json` and `-event.json`. Simulated `lastprice` at the same time also priced BTC, ETH and USDC | this commit |
| E-008 | 2026-12-17 | Resource use of one Trivet read on testnet | simulated: `lastprice(XLM)` 4,304,380 instructions, 13 read-only entries, 0 writes, min resource fee 17,233 stroops; `record(XLM)` 4,441,622 instructions | this commit |
