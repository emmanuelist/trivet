# Context
Verified facts about everything this project depends on. Each entry says how it was verified, so no session has to re-derive it or trust training data. Read before touching an integration.

Dates are when each fact was read. Facts dated before 14 Dec 2026, when the submission period opened, are research into public interfaces; the code in this repository starts on 17 Dec 2026.

## Platforms and environments
| Name | Kind | ID | Endpoint | Explorer | Verified |
|---|---|---|---|---|---|
| Stellar testnet | chain | `Test SDF Network ; September 2015` | Soroban RPC (env `STELLAR_RPC_URL`) | stellar.expert/explorer/testnet | Reads and deploys on 2026-12-11 |
| Stellar mainnet | chain (read-only, by simulation) | `Public Global Stellar Network ; September 2015` | env `STELLAR_MAINNET_RPC_URL` | stellar.expert/explorer/public | Simulated reads 2026-12-11 and 2026-12-13 |

Network limits per transaction (testnet = mainnet): 400M instructions · 40 MiB memory · 400 footprint entries · 200 disk-read entries · 200 KB disk read · 200 write entries · 132 KB transaction size.

## SDKs and APIs
| Package | Pinned | What we rely on | Verified in |
|---|---|---|---|
| soroban-sdk | 30.0.0 | `I256::to_i128() -> Option<i128>`, `U256::to_u128() -> Option<u128>`; generated clients have `try_*` methods returning `Result` instead of panicking | crate source (num.rs:515, num.rs:255, lib.rs:261-299) |
| sep-40-oracle | **not used** | 1.4.0 requires soroban-sdk ^25 | crate metadata |
| Stellar CLI | 30.0.1 | `stellar contract info interface --output json` reads a contract's on-chain spec | local install |

## Contracts we call (testnet)
| Name | Address | Interface | Verified how |
|---|---|---|---|
| Reflector, External CEXs & DEXs (SEP-40) | `CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63` | `lastprice(Asset) -> Option<PriceData{price: i128, timestamp: u64}>`, `decimals() -> 14`, `prices(asset, n)`; assets as `Other(Symbol)`; **timestamp in seconds** | on-chain spec + simulated reads, 2026-12-11 |
| RedStone multi-feed adapter | `CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3` | `read_price_data(feed_ids: Vec<String>) -> Result<Vec<PriceData{package_timestamp: u64, price: U256, write_timestamp: u64}>>`; feeds "XLM", "USDC", "ETH", "BTC"; **8 decimals, timestamps in milliseconds** | on-chain spec + simulated reads, 2026-12-11 |
| Chainlink Data Feeds proxy (DataFeedsProxy 1.0.0) | `CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4` | `latest_round(data_id: BytesN<32>, decimals: u32) -> Result<Round{answer: I256, round_id: u64, timestamp: u64}, ProxyReadError>`; `decimals` rescales `answer` (pass 18); data_ids zero-padded to 32 bytes: XLM `017be2f55a000332`, BTC `01a0b4d920000332`, ETH `01d585327c000332`, USDC `01a80ff216000332`; **timestamp in seconds**; errors NoDataPresent 50, InvalidDecimals 51, RoundsToZero 52 | on-chain spec + simulated reads, 2026-12-11 |

## Our contracts and assets (testnet)
| Name | Address | Verified how |
|---|---|---|
| Trivet (development instance, D-006 rule, D-003 config) | `CBVJ2MBUFB3OCTB6GSFOUKELKNYVBQMN2DX4LGLKNICSGBQ6YHTTTGEU` | deployed 2026-12-17 (E-006); live `record` and `lastprice` (E-007) |
| XLM (native asset contract) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` | `stellar contract id asset --asset native` |
| Test USDC / BTC / ETH, issuer `GDYIXV5U…7336E` | `CDEG7T3W…OAHHL` / `CCC7RC2H…7UGBC` / `CB2TRCJR…UA5W` | `stellar contract asset deploy`, 2026-12-17 |
| Trivet strict instance (every window 10 min, D-007) | `CDUDJHCUM7JS2YAVG2QZQG7TARVFXCWIPCDKTTLVXEWDMJOPRJNX6POP` | deployed 2026-12-17 with `deploy-testnet.sh <id> strict` |
| Our Blend v2 instance: pool (oracle = Trivet), backstop, factory, emitter, comet, test BLND | `contracts/scripts/blend-testnet.env` | deployed 2026-12-17 from Blend's testnet code hashes (E-009) |
| ReplayFeed (disclosed stand-in, D-007, D-010) | `CBSBWVOPIPJWFICVI6CPHLSVGQSAZGEN6GRAVVEW4O6N3CCFIIFUFWCB` | deployed 2026-12-17 with `deploy-replay-testnet.sh`; passthrough equals Reflector (E-017) |
| Trivet replay instance (D-003 config, ReplayFeed in Reflector's slot) | `CCOBZHGRO5F3KU7PATAZ4XJB5HLEYJXBWVXY2DFUYVYQNWIUNFL6425G` | deployed 2026-12-17 with `deploy-testnet.sh <id> replay <ReplayFeed>` |
| Trivet replay instance, Chainlink out (ReplayFeed in Reflector's slot, Chainlink window 600 s, D-014) | `CCIMMWMHMJADUVWLLYJFVCR56LHY4RHDVVURVX5DVBKYGXSFAAIK4EBG` | deployed 2026-12-17 with `deploy-testnet.sh <id> replay-two <ReplayFeed>` (E-023) |
| Replay pools: single feed (oracle = ReplayFeed) / Trivet (oracle = replay instance) | `CACVPMUB…AZPE` / `CAUX5ITK…X5C7` (full ids in `blend-testnet.env`) | deployed 2026-12-17 with `deploy-pool-testnet.sh` |
Blend's testnet comet factory `CDX2TKEL…T4JY`: `new_c_pool(salt, controller, tokens, weights, balances, swap_fee)`; Blend's own comet uses 80/20 weights and a 0.3% fee (`30000`). Source of hashes and factory: blend-capital/blend-utils `testnet.contracts.json` (read 2026-12-17).
Reflector's testnet feed takes `Other("XLM")`, `Other("BTC")`, `Other("ETH")`, `Other("USDC")` (simulated 2026-12-17).

## Contracts we read (mainnet, by simulation)
| Name | Address | Note |
|---|---|---|
| Reflector, External CEXs & DEXs | `CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN` | the only source behind the oracle adapter of Blend's two largest listed pools (read 2026-12-13) |

## Blend v2 (what a pool expects from its oracle)
Source: blend-contracts-v2 @0bf9b74, `pool/src/pool/pool.rs:102-130`, `status.rs`.
- A pool calls only `decimals()` and `lastprice(Asset::Stellar(token_address))`. Trivet maps each token address to each source's own asset id.
- `lastprice` returning `None` panics in the pool, so the action reverts: that is Trivet's refusal path.
- `InvalidPrice` (#1210) when `timestamp + 86400 < ledger timestamp` or `price <= 0`.
- Borrowing needs pool status 0 or 1; `set_status 0` needs the backstop threshold (`blnd⁴·usdc ≥ 100k⁵` in backstop underlying).
- Pool deploy through the factory is permissionless with any oracle address.
- All six Blend v2 code hashes (pool, backstop, factory, emitter, comet, comet factory) exist on testnet; pool code hash `a41fc53d…`.

## Resource budget (simulated on testnet, 2026-12-11)
| Call | Instructions | Footprint (ro/rw) |
|---|---|---|
| Reflector `lastprice(XLM)` | 832,446 | 2 / 0 |
| RedStone `read_price_data(["XLM"])` | 667,398 | 3 / 0 |
| Chainlink `latest_round(XLM, 18)` | 1,960,790 | 6 / 0 |
| Blend `submit` borrow (2 positions, test oracle) | 4,029,627 | 14 / 4 |
| Trivet `lastprice(XLM)` (three source calls) | 4,304,380 | 13 / 0 |
| Trivet `record(XLM)` | 4,441,622 | 13 / 0 |
| Blend `submit` borrow through Trivet (2 reserves, 2 Trivet reads) | 11,378,751 | 25 / 4 |
Measured 2026-12-17 (E-011): 2.8% of the instruction limit.

## Traps
- RedStone's per-asset feed contracts (e.g. BTC `CA4ANRUJ…`) have their code **archived on testnet**: every call needs a restore (~1.88 XLM). Use the adapter. (simulation, 2026-12-11)
- Units differ per source: 14 dp / seconds, 8 dp / milliseconds, I256 rescaled / seconds. A test that uses one unit everywhere hides the mismatch.
- Chainlink and RedStone on testnet update on deviation, so stable assets go quiet for hours: Chainlink USDC reached 24.0 h between updates (feed log, 11–16 Dec 2026). Freshness windows are per source and per asset (D-003).
- soroban-sdk 30 refuses to build a contract to wasm with plain `cargo build` ("soroban-sdk requires stellar-cli v30.0.0+ to build a contract"): build with `stellar contract build`. Native `cargo test` is unaffected. (local build, 2026-12-17)
- The Stellar CLI simulates before sending and will not submit a transaction whose simulation fails. To record a failure on chain, build the transaction while it succeeds (`--build-only`, then `stellar tx simulate` and `stellar tx sign`; built transactions carry no time bound) and send it with `stellar tx send` once the failing condition holds.
- A Blend pool's oracle is fixed at deployment: `update_pool` takes no oracle. Each oracle needs its own pool, and each pool its own backstop deposit to activate.
- Soroban drops the contract events of a failed transaction, so a refusal inside a reverted borrow leaves no event: Trivet's `record` exists for this (D-006).
- soroban-sdk 30: `Vec::get` panics if an element has the wrong type; use `try_get` on anything a source returned. A generated `try_x` returns `Result<Result<T, ConversionError>, Result<E, InvokeError>>`: only `Ok(Ok(_))` is a reading. `#[contracttype(export = ...)]` is removed; the spec is pruned automatically. Host 30 places no restriction on event topic types. (crate source, 2026-12-17)
- Soroban RPC `getEvents` (testnet, 2026-12-17): one call scans at most 10,000 ledgers and returns an empty page with a cursor when it finds nothing, so a range is read in blocks; `endLedger` is exclusive; `getHealth` reports the retention window (120,960 ledgers, about 7 days at 5 s a ledger). Trivet's `Level` event topics are `["level", Asset, Verdict]`, filtered with the base64 of `ScVal::Symbol("level")` and `"**"`. Responses carry no `inSuccessfulContractCall` field: only successful contract calls' events are returned.
- Vercel Schedules on Hobby (docs read 2026-12-17): at most every 15 minutes, a fixed 15-minute jitter window, 5,000 runs a billing period. A Next.js route is scheduled as a `path` target; Vercel sends `CRON_SECRET` as a bearer token.
- Mainnet history past about 7 days is not on public RPC, and Horizon no longer returns transaction meta. The AWS Open Data copy of Stellar's ledgers (`aws-public-blockchain`, `v1.1/stellar/ledgers/pubnet/`, one zstd `LedgerCloseMetaBatch` per ledger, 64,000 per folder, names from `0xFFFFFFFF - ledger` in hex) keeps full meta with diagnostic events: `scripts/ledger-events.mjs`. (2026-12-17)
- `@stellar/stellar-sdk` 17.5 decodes XDR to class instances that serialise through `toJSON` (symbols as strings, bytes as hex); `fromXDR` is deprecated for `fromXdr`. An auth entry's `rootInvocation.function.contractFn.args` can be edited before `rpc.assembleTransaction`. (2026-12-17)
- Stellar CLI 30.0.1 `contract invoke --send=no` reads with only a public key as `--source-account`, even one that was never funded (Horizon 404): no secret, no signature. Blend's `get_config()` returns `PoolConfig { bstop_rate, max_positions, min_collateral, oracle, status }`. (2026-12-18)
- Blend pool error 1205 is `InvalidHf`: the health factor after the request is too low (`stellar contract info interface`). (2026-12-17)
- Blend's testnet faucet gives 5,000 BLND once per address; a second call returns a 0-op transaction.
- The app reads Trivet by simulating `record(asset)` with `@stellar/stellar-sdk` 17.5.0 (`rpc.Server.simulateTransaction`). The source account may be a random keypair that does not exist on chain, with sequence 0: simulation needs no signature and no funded account. `scValToNative` returns enum variants as one-element arrays (`["Agreed"]`) and `i128`/`u64` as `bigint`. About 1.4 s per read from the public testnet RPC. (local run, 2026-12-17)

## Environment
| Var | Purpose | Where to get it |
|---|---|---|
| `STELLAR_RPC_URL` | testnet Soroban RPC for the app's reads; optional, the public SDF endpoint is the default | Stellar docs, RPC providers |
| `RECORDER_SECRET` | testnet secret key of the recorder account `GDT4FCMIYJUDNBJVAZSMVP2AFYSP7RV4WRRGCRMZIEKMN3Q6CL47VQNZ` (a Vercel environment variable for `/api/record`, and a GitHub Actions secret for the manual workflow; never in the repo) | `stellar keys generate --fund`, then `vercel env add` and `gh secret set` |
| `CRON_SECRET` | random string the Vercel scheduler sends to `/api/record` as `Authorization: Bearer …`; any other caller gets 401 | `openssl rand -hex 24`, then `vercel env add` |
| `REPLAY_SECRET` | testnet secret key of the relayer account `GCDFCUGY7WRRKJJ5DME5I53IPJGO366XU3OOAAO5YRTOXUXU4P6GEJV5`, which signs ReplayFeed's `play()` for the replay page's button (a Vercel environment variable; never in the repo) | `stellar keys generate --fund`, then `vercel env add` |
| `STELLAR_MAINNET_RPC_URL` | mainnet reads by simulation | Stellar docs, RPC providers |
