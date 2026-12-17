#!/usr/bin/env bash
# Borrows from the Trivet-priced Blend pool on testnet, as a fresh account would.
#
# Usage: contracts/scripts/borrow-testnet.sh <borrower identity> <issuer identity> [usdc to borrow] [pool env key]
#   pool env key: BLEND_POOL (default, priced by Trivet) or BLEND_POOL_STRICT (strict instance)
# Needs contracts/scripts/blend-testnet.env (written by deploy-blend-testnet.sh) and a pool
# with USDC liquidity. The borrower is created and funded by friendbot if it does not exist,
# posts 2,000 XLM as collateral (once), then borrows. Blend asks Trivet for both prices; if
# Trivet refuses, the borrow reverts and the error is printed.
set -uo pipefail

BORROWER_ID="${1:?usage: borrow-testnet.sh <borrower> <issuer> [usdc]}"
ISSUER_ID="${2:?issuer identity}"
AMOUNT_USDC="${3:-100}"
POOL_KEY="${4:-BLEND_POOL}"
N=(--network testnet)
# shellcheck source=/dev/null
source contracts/scripts/blend-testnet.env
POOL="${!POOL_KEY:?unknown pool key $POOL_KEY}"

if ! stellar keys address "$BORROWER_ID" >/dev/null 2>&1; then
  stellar keys generate "$BORROWER_ID" "${N[@]}" --fund >/dev/null
fi
B=$(stellar keys address "$BORROWER_ID")
I=$(stellar keys address "$ISSUER_ID")
echo "borrower $B · pool $POOL ($POOL_KEY)"

stellar tx new change-trust "${N[@]}" --source "$BORROWER_ID" --line "USDC:$I" >/dev/null 2>&1 || true

pos() { stellar contract invoke "${N[@]}" --source "$BORROWER_ID" --send=no --id "$POOL" -- get_positions --address "$B" 2>/dev/null | tail -1; }
if ! pos | grep -q '"collateral":{"0'; then
  echo "-- post 2,000 XLM as collateral"
  stellar contract invoke "${N[@]}" --source "$BORROWER_ID" --id "$POOL" -- submit --from "$B" --spender "$B" --to "$B" \
    --requests "[{\"request_type\":2,\"address\":\"$XLM_SAC\",\"amount\":\"20000000000\"}]" 2>&1 | grep -E "stellar.expert|rror" | head -2
fi

echo "-- borrow $AMOUNT_USDC USDC (Blend reads XLM and USDC prices from Trivet)"
STROOPS=$((AMOUNT_USDC * 10000000))
stellar contract invoke "${N[@]}" --source "$BORROWER_ID" --id "$POOL" -- submit --from "$B" --spender "$B" --to "$B" \
  --requests "[{\"request_type\":4,\"address\":\"$USDC_SAC\",\"amount\":\"$STROOPS\"}]" 2>&1 | grep -E "stellar.expert|rror|Error\(" | head -3
echo "positions: $(pos)"
