#!/usr/bin/env bash
# Deploys ReplayFeed on testnet: Reflector passed through for XLM, BTC, ETH and USDC, and on
# play() the four Reflector rounds of mainnet ledger 61,340,384 (docs/EVIDENCE.md E-016)
# replayed on XLM as ratios of the first. Then deploys a Trivet instance with ReplayFeed in
# Reflector's slot. Appends both addresses to contracts/scripts/blend-testnet.env.
#
# Usage: contracts/scripts/deploy-replay-testnet.sh <stellar-cli identity>
# Requires: Stellar CLI 30, run from the repository root after `stellar contract build`.
set -euo pipefail

SOURCE="${1:?usage: deploy-replay-testnet.sh <identity>}"
N=(--network testnet)
ENV=contracts/scripts/blend-testnet.env
WASM=contracts/target/wasm32v1-none/release/replay_feed.wasm
REFLECTOR=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
# shellcheck source=/dev/null
source "$ENV"

# The recorded rounds were five minutes apart; the replay takes one minute per round and then
# holds the poisoned level for 30 minutes, long enough to borrow against it (D-010).
STEP=60
HOLD=1800
ROUNDS='["105742642288368","105742379403813","10673728301028137","10673728301028137"]'
LISTINGS="[{\"token\":\"$XLM_SAC\",\"code\":\"XLM\"},{\"token\":\"$USDC_SAC\",\"code\":\"USDC\"},{\"token\":\"$BTC_SAC\",\"code\":\"BTC\"},{\"token\":\"$ETH_SAC\",\"code\":\"ETH\"}]"

REPLAY=$(stellar contract deploy "${N[@]}" --wasm "$WASM" --source "$SOURCE" \
  -- --source "$REFLECTOR" --listings "$LISTINGS" --target XLM --rounds "$ROUNDS" --step "$STEP" --hold "$HOLD" | tail -1)
echo "REPLAY_FEED=$REPLAY" >> "$ENV"
echo "ReplayFeed $REPLAY"

TRIVET_REPLAY=$(contracts/scripts/deploy-testnet.sh "$SOURCE" replay "$REPLAY" | tail -1)
echo "TRIVET_REPLAY=$TRIVET_REPLAY" >> "$ENV"
echo "Trivet (replay) $TRIVET_REPLAY"
