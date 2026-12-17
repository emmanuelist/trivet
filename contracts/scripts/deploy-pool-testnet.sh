#!/usr/bin/env bash
# Adds a lending pool to this project's Blend v2 instance (contracts/scripts/blend-testnet.env),
# with the given oracle, XLM and USDC reserves, its own backstop deposit, and 10,000 USDC of
# liquidity from the admin. Appends the pool address to the env file under the given key.
#
# Usage: contracts/scripts/deploy-pool-testnet.sh <admin identity> <oracle id> <pool name> <ENV_KEY>
set -euo pipefail

ADMIN_ID="${1:?usage: deploy-pool-testnet.sh <admin> <oracle> <name> <ENV_KEY>}"
ORACLE="${2:?oracle}"; NAME="${3:?name}"; KEY="${4:?env key}"
N=(--network testnet)
ENV=contracts/scripts/blend-testnet.env
# shellcheck source=/dev/null
source "$ENV"
ADMIN=$(stellar keys address "$ADMIN_ID")
invoke() { stellar contract invoke "${N[@]}" --source "$ADMIN_ID" "$@" 2>&1 | grep -E "stellar.expert|rror" | head -2; }

echo "== 100 backstop LP shares from the comet (paid in test BLND and USDC)"
invoke --id "$BLEND_COMET" -- join_pool --pool_amount_out 1000000000 \
  --max_amounts_in '["2100000000000","131250000000"]' --user "$ADMIN"

echo "== pool '$NAME' with oracle $ORACLE"
POOL=$(stellar contract invoke "${N[@]}" --source "$ADMIN_ID" --id "$BLEND_FACTORY" -- deploy --admin "$ADMIN" --name "$NAME" \
  --salt "$(openssl rand -hex 32)" --oracle "$ORACLE" --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0 \
  2>/dev/null | tail -1 | tr -d '"')
echo "pool $POOL"

RESERVE='{"index":0,"decimals":7,"c_factor":7500000,"l_factor":9000000,"util":8000000,"max_util":9500000,"r_base":100000,"r_one":500000,"r_two":1500000,"r_three":10000000,"reactivity":1000,"supply_cap":"1000000000000000000","enabled":true}'
for T in "$XLM_SAC" "$USDC_SAC"; do
  invoke --id "$POOL" -- queue_set_reserve --asset "$T" --metadata "$RESERVE"
  invoke --id "$POOL" -- set_reserve --asset "$T"
done
invoke --id "$BLEND_BACKSTOP" -- deposit --from "$ADMIN" --pool_address "$POOL" --amount 1000000000
invoke --id "$POOL" -- set_status --pool_status 0
echo "== 10,000 USDC of liquidity"
invoke --id "$POOL" -- submit --from "$ADMIN" --spender "$ADMIN" --to "$ADMIN" \
  --requests "[{\"request_type\":0,\"address\":\"$USDC_SAC\",\"amount\":\"100000000000\"}]"
echo "$KEY=$POOL" >> "$ENV"
echo "config: $(stellar contract invoke "${N[@]}" --source "$ADMIN_ID" --send=no --id "$POOL" -- get_config 2>/dev/null | tail -1)"
