# Trivet: engineering guide

Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't.

This file is for anyone working on the code, human or AI agent. Start with [`docs/STATE.md`](docs/STATE.md): it says what works today, how that was checked, and what comes next.

## Layout

```text
contracts/   Soroban contracts (Rust workspace): the Trivet oracle, and ReplayFeed, a disclosed
             stand-in feed used only to replay a recorded price move on testnet
src/         Next.js app: every page server-rendered from on-chain reads
docs/        STATE, PLAN, DECISIONS, CONTEXT, EVIDENCE (and raw captures in docs/evidence/)
```

## Commands

| Job | Command |
|---|---|
| Run the app | `pnpm dev` |
| Check the app | `pnpm lint` (zero warnings) · `pnpm typecheck` · `pnpm build` |
| Check the contracts | in `contracts/`: `cargo fmt --check` · `cargo clippy --all-targets -- -D warnings` · `cargo test` · `stellar contract build` |

All of these pass before any change lands on `main`; CI runs the same on every push.

## Pinned toolchain

Looked up on 2026-12-17. Re-check at the source before any upgrade.

| | Version | Note |
|---|---|---|
| Node / pnpm | 26 / 12.29.0 | |
| Next.js / React | 16.5.2 / 19.3.1 | |
| TypeScript | 6.0.3 | 7.x is excluded: eslint-config-next and typescript-eslint accept only `<6.1.0` |
| ESLint | 9.39.5 | 10.x is excluded until eslint-plugin-import, -react and -jsx-a11y accept it |
| Rust / target | 1.100.1 / `wasm32v1-none` | soroban-sdk 30 needs Rust 1.91 or newer |
| soroban-sdk | 30.0.0 | The `sep-40-oracle` crate needs SDK ^25, so SEP-40 types are defined locally |
| Stellar CLI | 30.0.1 | |
| @stellar/stellar-sdk | 17.5.0 | |

## Engineering rules

1. **Real data only.** Every value the app shows comes from the chain (testnet contracts, or mainnet read by simulation) or from our indexer of on-chain events. Two exceptions exist, and both are labelled wherever they appear: `ReplayFeed`, an open-source stand-in feed that replays the recorded 22 Feb 2026 price move on testnet; and the Lab, which runs Trivet's real aggregation logic on scenario inputs under a "Simulated" banner.
2. **Check every external call before writing it** against its source: the crate source, the contract's on-chain interface (`stellar contract info interface`), or the installed type definitions. Verified interfaces are recorded in [`docs/CONTEXT.md`](docs/CONTEXT.md).
3. **Test the failure paths:** stale, disagreeing, silent, malformed and reverting sources; unit mismatches; and a refusal reaching Blend as a reverted borrow. The core claim has tests that fail if it stops being true.
4. **Finish what is visible.** Every control does something real or is not there. No placeholder text, TODO stubs or "coming soon" pages. Every failure shows a message and a way forward. A clean clone runs from the README alone.
5. **Record decisions.** Choices of design, scope or dependency are appended to [`docs/DECISIONS.md`](docs/DECISIONS.md) with the alternatives considered. Entries are never edited, only superseded.
6. **Claims need proof.** A sentence about what Trivet does reaches the README or the app only when [`docs/EVIDENCE.md`](docs/EVIDENCE.md) holds a verified proof for it: a transaction, a CI run, or a command with its output.
7. **The repository is public.** Commit messages use conventional prefixes (`feat:`, `fix:`, `test:`, `docs:`, `chore:`) and say what changed and why. Secrets live in environment variables, with blank keys in `.env.example`. Stage files by name. The `.githooks/pre-commit` hook (enable it with `git config core.hooksPath .githooks`) rejects secrets and local-only paths.

## Contract rules

- **Integers only.** Prices are fixed-point integers end to end. Each source is normalised to one scale: Reflector 14 decimals, seconds; RedStone adapter 8 decimals, `U256`, **milliseconds**; Chainlink `I256` at the requested decimals, seconds. Every conversion is checked for overflow and truncation, and tested.
- **Sources fail soft.** Each source is called with its generated `try_` method. A source that errors, returns nothing or is past its freshness window counts as absent; it never aborts the call.
- **Configuration is immutable.** Sources, per-asset freshness windows and tolerances are set at construction. No admin key, no upgrade path.
- **SEP-40, as Blend calls it:** `decimals()` and `lastprice(Asset::Stellar(token)) -> Option<PriceData>`. `None` is the refusal.
- **Every outcome is an event.** Each price and each refusal emits the three readings, so the full record can be rebuilt from the chain.
- **Resource use is measured.** A borrow through a Trivet-priced pool is simulated end to end on testnet, and the instruction count recorded.

## Interface rules

- Mobile-first: designed at 375 px, checked at 375 and 1440 px before a change lands.
- Sizes and colours come from the tokens in `src/app/globals.css`. Type sizes use `clamp()` with rem bounds.
- Accessibility target: WCAG 2.2 AA, with AAA contrast for text. Keyboard and screen-reader paths work on every page.
- Every animation respects `prefers-reduced-motion`.

## Working on the code

- Read `docs/STATE.md`, the current milestone in `docs/PLAN.md`, and the latest entries in `docs/DECISIONS.md` before starting.
- One change at a time: a small commit to `main` that passes every check above.
- When a piece of work is done: add its proof to `docs/EVIDENCE.md`, record any decision, add newly verified interface facts to `docs/CONTEXT.md`, tick the item in `docs/PLAN.md`, and rewrite `docs/STATE.md`. Nothing goes into STATE that was not checked in that session; anything unchecked is written `unverified`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
