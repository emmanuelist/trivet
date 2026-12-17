# Evidence
Every public claim, and the proof behind it. Proofs are append-only. Claims are re-checked against live state before anything is published.

## Claims
| # | Claim (verbatim) | Appears in | Proof | Status | Checked |
|---|---|---|---|---|---|
| C-1 | Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't. | site h1, repo description, README subtitle | none yet | unverified | — |
| C-2 | On 22 Feb 2026 a Blend v2 pool (YieldBlox) lost about $10.86M after one asset's price was pushed about 100× and its single price source passed it through (mainnet txs `ae721cac…31ff`, `3e81a3f7…4657`). | not yet published | needs a durable Horizon capture in docs/evidence/ | unverified | — |
| C-3 | About $98.7M in Blend's two largest listed pools is priced through an adapter with one oracle source. | not yet published | needs a re-read and capture (`blend-pools` script) | unverified | — |

## Proofs
| # | Date | Claim | Proof | Commit |
|---|---|---|---|---|
