# Trivet

**Trivet prices a Stellar lending pool only when two of three oracle networks agree, and refuses when they don't.**

Status: in development on Stellar testnet (December 2026).

Trivet is a Soroban contract with the SEP-40 `lastprice` interface that Blend v2 pools already call. It reads Reflector, RedStone and Chainlink, normalises their units, and returns the median only when at least two readings are fresh and agree within a public, immutable tolerance. Otherwise it returns no price, and the pool's borrow reverts.

## Run the app locally

Requires Node 26 and pnpm 12.

```bash
pnpm install
pnpm dev
```

The project's current state, plan and decisions are in [`docs/`](docs/).
