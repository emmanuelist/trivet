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

## D-005 · Design direction "Extrusion": graphite, vial-fluid chartreuse, Bricolage Grotesque and Martian Mono · 2026-12-17 · accepted
**Context:** The interface draws Trivet as a spirit level: three legs, one per oracle network, carrying a vial whose two engraved marks are the tolerance; the bubble is the agreed price. The type and colour had to be chosen for every route and state, not one page.
**Decision:** Three directions were rendered on the level component and on a system sheet (replay, record table, borrow form, lab banner, code block; empty, error, stale and loading states) at 375 and 1440 px, from the same real testnet feed-log reads, and chosen by screenshot:
- **Ground:** graphite, the body of a level (`oklch(0.22 0.01 120)`), one dark theme for the product rather than following the system setting.
- **Palette, on an OKLCH wheel:** base hue 122 is the vial's fluid and means AGREED (`oklch(0.91 0.19 122)`, brightest on purpose: it is the bubble). REFUSED · WIDE at 340 (`oklch(0.79 0.15 340)`) and REFUSED · STALE at 225 (`oklch(0.82 0.11 225)`) complete a triad, matched in lightness and chroma; SILENT is a neutral at the base hue (`oklch(0.77 0.015 120)`). Neutrals are tinted toward hue 120. Every state also has its own shape (circle, triangle, square, dashed circle) and refusals are hatched, so meaning survives colour blindness and greyscale.
- **Type:** Bricolage Grotesque, condensed (width axis 75) in capitals for display and the price, normal width for text; Martian Mono (width 87.5) for readings, hashes, labels and controls. Both OFL-1.1, self-hosted by `next/font`. Tabular figures everywhere.
- **Contrast:** every text and state token is at least 7:1 on both surfaces (WCAG AAA for text); borders are at least 3:1. Values are in `src/app/globals.css`.
**Alternatives:** "Observatory": a night ground with the legs drawn as light, Bodoni Moda with Geist and Geist Mono (the most refined, but dark-with-mint is the oracle category's usual look). "Field book": surveyor's grid paper with the legs in ink, Newsreader with IBM Plex Mono (the calmest to read, but quieter at link-preview size). The condensed display was the most legible at thumbnail size, and the vial colour is drawn from the instrument itself.
**Consequences:** One theme to design and measure. The verbatim claim runs to six lines on a 375 px phone at the display size; the home layout must still show the level on the first screen.

## D-006 · The decision rule, and a `record` call that keeps refusals on chain · 2026-12-17 · accepted
**Context:** A Blend pool reverts the whole action when `lastprice` returns `None`, and Soroban does not keep the contract events of a failed transaction. A refusal emitted only inside a stopped borrow would never reach the chain.
**Decision:**
- **Rule:** take the median of the fresh readings (the mean of two, or the middle of three); a reading agrees when it is within the asset's tolerance of that median (boundary inclusive, cross-multiplied in integers). With two or more agreeing, the price is the median of the agreeing readings and its timestamp is the oldest agreeing reading's. Fewer than two fresh: refused, stale. Two or more fresh but fewer than two agreeing: refused, wide.
- **Fail safe:** any arithmetic overflow counts as "does not agree", so it can only lead to a refusal. A timestamp more than 60 seconds ahead of the ledger is not fresh. A source that reverts, errors, returns nothing, a malformed value or a non-positive price is silent.
- **`record(asset)`:** a permissionless call that takes the same decision without failing, emits it as a `Level` event (topics: asset and verdict; data: price, timestamps and the three readings) and returns it. A recorder calls it on a schedule; the record page reads these events. `lastprice` emits the same event, which persists when the borrow succeeds.
- **Deployment bounds:** at least one feed, no duplicate assets, tolerance 1–1,000 bps, windows 1 s–24 h (Blend's own limit). Instance storage is extended by `record`.
**Alternatives:** Writing refusals to storage inside `lastprice` (rolled back with the borrow, same problem). An off-chain log of refused borrows (not rebuildable from the chain).
**Consequences:** The record shows refusals at the recorder's cadence, plus the failed borrow transactions themselves, which stay on chain as failed transactions. Two compromised networks that agree with each other still set the price: this is the limit of two of three, stated in the README.

## D-007 · Two testnet proofs: the 22 Feb replay, and a strict instance that refuses on live data · 2026-12-17 · accepted
**Context:** With one bad network Trivet overrules it and the other two keep pricing (D-006), so replaying the 22 Feb 2026 move in one network's slot yields the honest price, not a refusal. A refusal needs two of three networks out of line or out of date at once, and the live testnet networks agree and cannot be pushed apart.
**Decision:** Show both behaviours on testnet, each labelled for what it is:
- **The replay:** ReplayFeed, the disclosed stand-in feed, takes Reflector's place in a replay instance of Trivet and replays the recorded jump. A pool priced by ReplayFeed alone lends against it; the pool priced by the replay instance overrules it, sees the honest price, and the same borrow reverts.
- **A strict instance:** a second Trivet deployment with the same sources and rule and every freshness window at 10 minutes (`deploy-testnet.sh <identity> strict`), with its own Blend pool. RedStone and Chainlink publish on price movement, so they are often older than 10 minutes; whenever fewer than two readings are that fresh, the strict instance refuses on real data and a borrow from its pool reverts because of Trivet.
**Alternatives:** A replay with a second stand-in feed going silent (one decisive moment, but two stand-ins). The replay alone (no refused-borrow transaction behind the headline).
**Consequences:** The strict instance refuses only some of the time, depending on when RedStone last published; the refused borrow is submitted at such a moment and its failure is recorded on chain. The standard instance keeps the D-003 windows.

## D-008 · The level is drawn in elevation: three legs rising to a vial · 2026-12-17 · accepted
**Context:** The home page needs one object that shows Trivet's decision as it stands on testnet, readable on a 375 px phone and present in the server-rendered HTML.
**Decision:** The trivet seen from the side. Three tapered aluminium legs, one per network, rise from their feet to a spirit-level vial; each lands where its reading sits against the median of the fresh readings, on a scale of ±2.5 tolerances with the marks at ±1. Legs are ordered by reading, so they splay and never cross. The bubble spans the agreeing readings. A stale leg hangs short of the vial, a silent one is a dashed stub, an overruled one lands outside the marks in the refusal colour; with fewer than two agreeing, the vial reads "no level · no price". The data is a simulation of `record(asset)`, cached for about a minute, so the page is prerendered with a live decision and its ledger and read time.
**Alternatives:** Rendered on the same live reads at 375 and 1440 px and chosen by screenshot. Three vials (one per network on a shared scale, with Trivet's own below): the most exact to read, but an instrument panel rather than the product's object. Plan view (three legs at 120° around a round level): striking, but close readings crowd under the bubble and a radius cannot show whether a reading is above or below the median.
**Consequences:** When the networks agree closely the legs converge near the centre, which is the true picture at this scale; each leg's readout below gives the exact distance. A failed read shows that testnet did not answer and when, with a link to the contract, and draws no level.

## D-009 · A recorder writes every decision on chain about every 10 minutes · 2026-12-17 · accepted
**Context:** A refused borrow reverts and takes its events with it (D-006), so without a regular `record` call the chain holds a refusal only as a failed transaction. The record of decisions should be rebuildable from the chain alone.
**Decision:** A GitHub Actions workflow (`record.yml`) runs `scripts/record.mjs` about every 10 minutes: one `record(asset)` transaction per asset on both deployments, signed by a dedicated testnet account whose key is an Actions secret. A run fails only if every call fails; a single failed call is reported in the run summary. Runs never overlap, so the account's sequence number is never contested.
**Alternatives:** A Vercel scheduled function (the signing key would sit beside the web app; the run log would be private). A long-running worker (another service to keep alive). Recording only when a borrow is attempted (refusals between borrows would go unrecorded).
**Consequences:** The record has a point about every 10 minutes per asset and deployment; GitHub may start scheduled runs late or skip them under load, which shows as gaps, not invented points. Each run costs testnet XLM only. The run logs are public, so anyone can match a run to its transactions.

## D-010 · How the 22 Feb jump is replayed on testnet · 2026-12-17 · accepted
**Context:** D-007 calls for replaying the recorded jump against Trivet. The rounds are now decoded from the mainnet ledger itself (E-016). They were USTRY rounds; our testnet pools lend USDC against XLM.
**Decision:**
- **What is replayed:** the four rounds as ratios of the first (1, 0.9999975, 100.94, 100.94), applied to the live Reflector price of XLM, our pools' collateral. Every other asset, and XLM outside a replay, passes through unchanged.
- **Pace:** the recorded rounds were five minutes apart; the replay takes one minute per round and then holds the last round for 30 minutes, so a borrow can be made against it while someone watches. Labels say so.
- **Who can start it:** anyone, with `play()`; one replay at a time. ReplayFeed has no admin, and its rounds, step and hold are fixed at deployment.
- **Pools:** one priced by ReplayFeed alone (the 22 Feb shape: one source passed through) and one priced by a Trivet instance with ReplayFeed in Reflector's slot, each with its own backstop and 10,000 USDC of liquidity.
- **Recording a rejected borrow:** the CLI and SDK will not send a call their simulation rejects, so `borrow-anyway.mjs` takes the footprint and resources from the same borrow for 1 USDC, sets the real amount in the call and its authorisation, and sends it, so the pool's own check rejects it on chain.
**Alternatives:** Replaying at the recorded five-minute pace (a 15-minute wait before the jump). A replay on a USTRY-like test asset (a third collateral reserve for no difference in the mechanism). Showing the rejection only as a failed simulation (not on chain).
**Consequences:** On the Trivet pool the borrow fails because Blend's health check runs on the honest price, not because Trivet refused: one bad network out of three is overruled, as designed (D-006). A refusal needs two networks out of line, which the strict instance shows for staleness (E-012).

## D-011 · The replay page's play button is signed on the server by a relayer account · 2026-12-17 · accepted
**Context:** ReplayFeed's `play()` is open to anyone (D-010), but sending it needs a funded account and a signature. A visitor should be able to start the replay without a wallet or an account.
**Decision:** The button calls a server action that signs `play()` with a dedicated testnet account (`REPLAY_SECRET`) and waits for the ledger. Before sending, it reads `replay()`; while a replay runs, the button says so and the page shows the running one instead. The page reads both pools from the chain every 5 seconds during a replay and every 30 seconds otherwise.
**Alternatives:** A wallet connection (Freighter) so the visitor signs: a wallet and testnet funds are a barrier before the one thing the page exists to show. A scheduled replay on a timer: a visitor would usually arrive between replays and wait up to half an hour.
**Consequences:** The relayer key holds only testnet funds and can only call `play()`, which ReplayFeed already allows anyone to call; the contract enforces one replay at a time, so repeated presses cannot do more than start the next one. Without the key set, the page still shows the live state and the button explains why it cannot start one.

## D-012 · The recorder runs on a Vercel schedule; the record page reads the chain's events directly · 2026-12-17 · accepted
**Context:** D-009 scheduled the recorder with GitHub Actions every 10 minutes. In its first 15 hours GitHub started two scheduled runs (E-020): its schedule is best effort, and the record had gaps of six to eight hours. The record page needs a steady cadence, and its data has to come from the chain.
**Decision:**
- **Recorder:** `/api/record` runs the same `record` calls (`src/lib/recorder.ts`) on a Vercel schedule every 15 minutes (`vercel.json`), the shortest interval on the project's plan, with Vercel's 15-minute jitter. The route answers only Vercel's scheduler, which sends `CRON_SECRET`. The GitHub workflow stays, run by hand only. This supersedes D-009's cadence.
- **Record page:** `/record` reads every `Level` event of the three deployments with Soroban RPC `getEvents`, in aligned blocks of 10,000 ledgers. A closed block never changes and is cached; only the open block is re-read. Silences longer than 45 minutes are drawn as breaks and labelled, never bridged. The log groups consecutive identical refusals, and a silence ends a group.
**Alternatives:** Keeping GitHub's schedule (the gaps above). An outside cron service calling the route (another account holding a secret). Our own indexer, writing events to a database as they land (keeps more than the RPC's seven days, but adds a store to run; the configuration is fixed, so seven days shows the same rule as a longer history would).
**Consequences:** The page shows what public RPC still holds: about seven days. Runs are about 15 minutes apart, up to 30 with jitter, so a 45-minute silence means a missed run. About 2,900 runs a month, inside the plan's 5,000.

## D-013 · Each page leads with its result and one filled action; a mark drawn from the level · 2026-12-17 · accepted
**Context:** Checked by blurring the first screen, reducing it to two values and mapping what stands out, every page shared one template: a headline, paragraphs, then the evidence below the fold. Home had no action; the replay's result (5,000 USDC lent against a reverted borrow) was the last section; the record's strips started off screen. The tab and link preview still carried the framework's defaults.
**Decision:**
- **One filled control per screen.** The vial-fluid fill is reserved for the page's main action (`src/components/action.ts`): on home, the way to the replay; on the replay, starting it. Secondary routes are underlined text.
- **Result first.** The replay shows its on-chain outcome beside the headline, the two loans as large figures with their transactions; the record shows its totals for the range beside the headline, with the strips directly after. On phones the result follows the headline before any paragraph.
- **The claim carries its outcomes.** In the home headline and the link preview, "agree" and "refuses" take their state colours; the sentence itself is unchanged.
- **A mark from the level:** the vial with its bubble on three legs (`src/components/mark.tsx`), in the masthead, the tab icon, the home-screen icon and the link preview.
**Alternatives:** A hero illustration (decoration that proves nothing). A filled button for every route (several equal blocks, so none leads). Keeping the shared template and enlarging type (the same order, louder). A wordmark only (nothing that holds at 16 px).
**Consequences:** Under 360 px the masthead shows the mark without the word, which stays as the link's accessible name. The replay's per-pool detail sentences show from 640 px; on phones the four-step timeline below carries them.

## D-014 · A replay instance with Chainlink held to the strict window, to show a refusal on disagreement · 2026-12-17 · accepted
**Context:** The claim has two refusals: too few fresh readings, and fresh readings that disagree. The first is on chain (E-012, and every strict run since). The second was shown only in tests: with three fresh networks, one bad network is overruled by the other two (D-006, E-018), and on live data the networks have not disagreed. A claim about what the contract does on chain needs a transaction that shows it.
**Decision:** Deploy one more instance from the same wasm: ReplayFeed in Reflector's slot, the standard windows, and Chainlink held to the strict instance's 10-minute window (`deploy-testnet.sh <id> replay-two <ReplayFeed>`). Chainlink publishes on deviation and is usually older than that, so in most reads two networks count; when the replayed jump arrives they disagree and the rule refuses. Record it with `record`, beside the replay instance's decision in the same round, and list it on the record page as "Replay, Chainlink out".
**Alternatives:** Waiting for the live networks to disagree (no date; it has not happened in the recorded week). The strict instance with ReplayFeed (RedStone is usually outside 10 minutes too, so it refuses as stale, not wide). A second replay feed in another slot (two stand-in feeds would make the refusal ours rather than the rule's). A Blend pool on this instance with a reverted borrow (another pool, backstop and liquidity for what E-012 already shows: Blend reverts on no price).
**Consequences:** The window that leaves Chainlink out is a disclosed setting of this instance, labelled on the record page and in E-023; it stands for a network that has stopped publishing. The decision is real: the same rule, on the live Reflector-derived replay and live RedStone and Chainlink readings.


## D-015 · Both typefaces load with font-display: block · 2026-12-17 · accepted
**Context:** On first load the fonts finished about 300 ms after first paint. Until then the condensed display headline was set in next/font's fallback, which is sized for Bricolage's normal width, so it wrapped to more lines; when Bricolage arrived the headline shortened and everything below it moved up (CLS 0.235 at 768 px on the home page).
**Decision:** `display: "block"` for Bricolage Grotesque and Martian Mono (`src/app/layout.tsx`). Both are preloaded and arrive with the stylesheet, so text is normally drawn once, in its own face.
**Alternatives:** Fallback faces scaled to the condensed width (measured with the font delayed 2 s: wraps still differed by a line and the shift was no smaller). `display: "optional"` (no shift, but a slow first visit would keep the fallback face for the whole view). Keeping `swap` (text visible at once, and the shift on first loads).
**Consequences:** On a slow connection, text is invisible until the fonts arrive, for at most 3 seconds, then falls back.
