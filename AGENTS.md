# Trivet: build rules and pinned context

Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't.

**Read `docs/STATE.md` first.** It is the current truth: what works, what is deployed, what is next.

## Repo layout

```
contracts/      Soroban contracts (Rust workspace): the Trivet oracle, the disclosed ReplayFeed stand-in
src/            Next.js app: every route server-rendered from real reads
docs/           STATE, PLAN, DECISIONS, EVIDENCE, CONTEXT
internal/       local notes and research, gitignored, never committed
```

One command per job from the root: `pnpm dev` · `pnpm lint` · `pnpm typecheck` · `pnpm build` · `cargo test` (in `contracts/`).

## Pinned versions

Looked up on 2026-12-17, never from memory. Re-check before any upgrade.

| | Pinned |
|---|---|
| Node | 26 (current LTS line; `engines` >=26) · pnpm 12.29.0 |
| Next.js / React | 16.5.2 / 19.3.1 |
| TypeScript | 6.0.3. **7.x must not appear**: eslint-config-next and typescript-eslint accept only `<6.1.0` |
| ESLint | 9.39.5. **10.x must not appear** until eslint-plugin-import, -react and -jsx-a11y accept it |
| Rust / target | rustc 1.100.1 (soroban-sdk needs >=1.91) · `wasm32v1-none` |
| soroban-sdk | 30.0.0. The `sep-40-oracle` crate needs SDK ^25, so it must not appear: SEP-40 types are defined locally |
| Stellar CLI | 30.0.1 installed (30.1.0 published; upgrade only on purpose) |
| @stellar/stellar-sdk | 17.5.0 (when the app first needs it) |

## Rules

1. **No mocks, no fake data, no demo mode.** Every rendered value comes from a real source: the chain (testnet contracts, mainnet reads by simulation) or our own indexer of on-chain events. Two disclosed exceptions, labelled on screen wherever they appear: `ReplayFeed`, an open-source stand-in feed that replays the recorded 22 Feb 2026 price move on testnet; and the Lab, which runs Trivet's real aggregation logic on scenario inputs under a "Simulated, on purpose" banner.
2. **Verify every SDK and contract call before writing it:** the installed crate source, the contract's on-chain interface (`stellar contract info interface`), the installed `.d.ts` types. If a call cannot be verified, stop and say so.
3. **Phase-gated.** Build the current phase only, then stop for confirmation. Phases are in `docs/PLAN.md`; the current one is in `docs/STATE.md`.
4. **Tests cover failure paths:** stale, wide, silent, malformed and reverting sources, unit mismatches, and the refusal reaching Blend as a reverted borrow. The core claim has tests that fail if it stops being true.
5. **Nothing private is ever committed.** The repo is public, so files, commit messages and branch names are written for the public from the first commit (conventional prefixes: `feat:`, `fix:`, `test:`, `docs:`, `chore:`). Secrets live in env vars only, with blank keys in `.env.example`; notes live in the gitignored `internal/`. Stage files by name and read `git status` before every commit. The `.githooks/pre-commit` guard blocks private paths and secrets; never bypass it.
6. **Never cut scope silently.** Cuts are the owner's decision, presented on technical merit and recorded in `docs/DECISIONS.md`.
7. **Complete, not just working.** Every button does something real or isn't there. No TODO stubs, placeholder text or "coming soon" paths on any public route. Every failure has a message and a way out. A clean clone runs from the README alone.
8. **Verify, never assume.** Facts, APIs, data shapes and versions are checked at their source; UI is rendered and measured before it is called done. Anything not yet checked is marked `unknown` and not built on.

## Contract rules

- **Fixed-point only.** Prices are integers end to end; never a float on-chain. Each source is normalised to one decimal scale: Reflector 14 dp, seconds; RedStone adapter 8 dp, U256, **milliseconds**; Chainlink I256 at the requested decimals, seconds. Every conversion is checked (no silent overflow or truncation) and tested.
- **Every source is called with `try_`.** A source that errors, returns nothing or is past its freshness window counts as absent; it never aborts the call.
- **Immutable configuration.** Sources, per-asset freshness windows and tolerances are set at construction and cannot change. No admin key. A new configuration is a new contract with a new address.
- **SEP-40 surface as Blend calls it:** `decimals()` and `lastprice(Asset::Stellar(token)) -> Option<PriceData>`. Returning `None` is the refusal; Blend reverts the action.
- **Every price and every refusal emits an event** carrying the three readings, so the record is rebuilt from the chain alone.
- **The resource budget is measured, not estimated:** a borrow through a Trivet-priced pool is simulated end to end before a phase closes.

## Gate before any phase closes

`pnpm lint` (zero warnings) · `pnpm typecheck` · `pnpm build` · in `contracts/`: `cargo fmt --check` · `cargo clippy --all-targets -- -D warnings` · `cargo test` · `stellar contract build`. CI runs the same on every push.

## Where things live
| Concern | File |
|---|---|
| Current truth: what works, what's deployed, what's next | docs/STATE.md (read it first) |
| Time left and current phase | the clock line printed at session start (local hook) |
| Milestones, the build window, work items | docs/PLAN.md |
| Why we chose what we chose | docs/DECISIONS.md (append-only) |
| Proof that things work, and every public claim it backs | docs/EVIDENCE.md (raw captures in docs/evidence/) |
| Verified facts about dependencies, and traps | docs/CONTEXT.md. Read it before touching any integration. |
| Notes and research | internal/ (gitignored) |

## Operating protocol
- **Start:** read docs/STATE.md and the clock line, then the open work items for the current milestone and the last 3 entries of docs/DECISIONS.md. Say the next action back before starting.
- **Work:** one item at a time: a small commit to `main` that passes the gate, with the evidence in the message.
- **Parallel agents** only on independent items with their own acceptance criteria, each in its own git worktree, merged only when its gate is green. Never two agents on the demo path at once.
- **Before publishing** a post, README change or video: every factual sentence in it has a `verified` row in the claims table in docs/EVIDENCE.md, re-checked against live state that day.
- **Finish:** append EVIDENCE and DECISIONS, update CONTEXT and the claims table, tick work items with evidence, rewrite docs/STATE.md, commit.
- **Truth rule:** never write a claim into STATE, README, an issue or a PR that wasn't verified this session. Write "unverified" instead.
- **Decisions:** never relitigate an accepted decision without new evidence; supersede it with a new entry.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Design rules

Read `internal/DESIGN-RULES.md` (local, not published) before any UI work. It's the authority for layout, type, spacing, colour, touch and states: skills and tools, impeccable included, work inside it, and it wins any conflict. Build mobile-first at 375 px, with sizes and colours from the tokens in `src/app/globals.css`, and screenshot 375 and 1440 before committing a UI change.
