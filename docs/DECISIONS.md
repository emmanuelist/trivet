# Decisions
Append-only. To change a decision, add a new entry that supersedes it.

## D-001 · Build Trivet: a SEP-40 meta-oracle for Stellar lending · 2026-12-17 · accepted
**Context:** Blend v2 pools take their prices from one oracle contract. On 22 Feb 2026 a Blend v2 pool (YieldBlox) lost about $10.86M after one thinly traded asset's price was pushed about 100× on the Stellar DEX and its single price source passed the move through.
**Decision:** One Soroban contract that reads three separately operated oracle networks (Reflector, RedStone, Chainlink), normalises their units, and returns a price only when at least two are fresh and agree within a public tolerance; otherwise it returns nothing, and the borrow reverts. It exposes the SEP-40 `lastprice` interface Blend already calls, so a pool can use it without code changes.
**Alternatives:** A jump check against a feed's own earlier rounds (rejected as the main defence: a manipulated price held for two rounds passes it). A single-source adapter with tighter limits (same weakness).
**Consequences:** Testnet only. Correctness rests on the three sources being separately operated, not on their data being independent; this is stated in the README's limits.
**Evidence:** Source interfaces and units in docs/CONTEXT.md.

## D-002 · Demo on our own Blend v2 instance, deployed from Blend's unmodified testnet code · 2026-12-17 · accepted
**Context:** Activating a pool on Blend's shared testnet deployment needs about 168.6k BLND in the backstop; the faucet gives 5k once per address.
**Decision:** Deploy our own Blend v2 instance (backstop, emitter, pool factory, comet) from the code hashes Blend already has on testnet, with our own test tokens, and point its pools at Trivet.
**Alternatives:** Our own minimal lending vault (weaker: not the protocol people actually use). Funding the shared backstop from many faucet accounts (rejected: faucet farming).
**Consequences:** Pools run Blend's real pool code; we disclose that the instance is ours. A spike on 2026-12-11 activated a pool this way, borrowed, and saw a stale price refused (#1210); nothing from the spike is reused.
**Evidence:** docs/CONTEXT.md → Blend.

## D-003 · Freshness windows per source and per asset; tolerance ±0.5% (XLM, ETH, BTC) and ±0.25% (USDC) · 2026-12-17 · accepted
**Context:** A 48-hour-plus read-only log of the three testnet sources (306 reads, 11–16 Dec 2026) showed very different update rhythms: Reflector every 5 minutes; RedStone and Chainlink on deviation, with Chainlink USDC reaching 24 hours between updates.
**Decision:** Windows (about 1.25× the oldest age observed, capped at Blend's 24 h): Reflector 15 min for all assets; RedStone XLM 5 h, BTC 5 h, ETH 8 h, USDC 15 h; Chainlink XLM 6 h, BTC 8 h, ETH 8 h, USDC 24 h. Tolerance from the median: ±0.5% for XLM, ETH and BTC; ±0.25% for USDC.
**Alternatives:** ±0.25% for every asset overruled 20–28% of honest volatile readings. One 6 h window for all deviation-based feeds lost USDC prices on about 11% of reads.
**Consequences:** With these values every logged read with network data produced a price, and about 1% of volatile readings were overruled. The log has gaps (the logging machine slept), so the observed ages are a lower bound; the windows are re-checked against live data before deploy, and are immutable after it.
**Evidence:** the feed log and its analysis script are to be published in docs/evidence/ with the contract.

## D-004 · Stack: Next.js 16 server-rendered app, Soroban contracts on soroban-sdk 30 · 2026-12-17 · accepted
**Context:** Every route has to show the last real on-chain state in its first HTML, with no wallet needed to read.
**Decision:** Next.js 16.5.2 (App Router, cached server reads) at the repo root; Rust contracts in `contracts/` on soroban-sdk 30.0.0. SEP-40 types are defined locally because the `sep-40-oracle` crate needs SDK ^25. Pins and reasons in AGENTS.md.
**Alternatives:** A client-only app (the first screen would be empty until JavaScript loads).
**Consequences:** The indexer for refusal and price events runs server-side.
