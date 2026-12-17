#!/usr/bin/env bash
# Deploys this project's own Blend v2 instance on testnet (D-002) and a lending pool whose
# oracle is Trivet. Every Blend contract is instantiated from the code Blend itself has on
# testnet (hashes from blend-capital/blend-utils testnet.contracts.json): nothing is modified.
#
# Usage: contracts/scripts/deploy-blend-testnet.sh <admin identity> <issuer identity> <trivet id>
# Writes the resulting addresses to contracts/scripts/blend-testnet.env.
set -euo pipefail

ADMIN_ID="${1:?usage: deploy-blend-testnet.sh <admin> <issuer> <trivet>}"
ISSUER_ID="${2:?issuer identity}"
TRIVET="${3:?trivet contract id}"
N=(--network testnet)
ADMIN=$(stellar keys address "$ADMIN_ID")
ISSUER=$(stellar keys address "$ISSUER_ID")
OUT=contracts/scripts/blend-testnet.env

# Blend v2 code on testnet (unmodified).
POOL_HASH=a41fc53d6753b6c04eb15b021c55052366a4c8e0e21bc72700f461264ec1350e
FACTORY_HASH=31328050548831f63d2b72e37bcfd0bb7371b7907135755dbe09ed434d755ca9
BACKSTOP_HASH=c1f4502a757e25c611f5a159bc1ab0eef64085adac6c68123dca66e87faffbc2
EMITTER_HASH=438a5528cff17ede6fe515f095c43c5f15727af17d006971485e52462e7e7b89
COMET_FACTORY=CDX2TKELFKHP2MWISDCXWWZ73CL7F57GHYRJAWJWNOTLNJNNM7XLT4JY

XLM=CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
USDC=CDEG7T3WWJNBSFUHXU7HLVGG462MFDZL5XGVXOW2FMYONPGBUM5OAHHL # test USDC, priced by Trivet

say() { printf '\n== %s\n' "$*"; }
invoke() { stellar contract invoke "${N[@]}" --source "$ADMIN_ID" "$@"; }

say "Test assets for the admin: USDC and BLND (the backstop's reward token)"
stellar tx new change-trust "${N[@]}" --source "$ADMIN_ID" --line "USDC:$ISSUER" >/dev/null
stellar tx new change-trust "${N[@]}" --source "$ADMIN_ID" --line "BLND:$ISSUER" >/dev/null
stellar tx new payment "${N[@]}" --source "$ISSUER_ID" --destination "$ADMIN" --asset "USDC:$ISSUER" --amount 10000000000000 >/dev/null # 1M
stellar tx new payment "${N[@]}" --source "$ISSUER_ID" --destination "$ADMIN" --asset "BLND:$ISSUER" --amount 10000000000000 >/dev/null # 1M
BLND=$(stellar contract asset deploy "${N[@]}" --asset "BLND:$ISSUER" --source "$ISSUER_ID" 2>/dev/null | tail -1 ||
  stellar contract id asset "${N[@]}" --asset "BLND:$ISSUER")
echo "BLND $BLND"

say "Backstop token: an 80/20 BLND:USDC Comet pool from Blend's testnet comet factory"
COMET=$(invoke --id "$COMET_FACTORY" -- new_c_pool --salt "$(openssl rand -hex 32)" --controller "$ADMIN" \
  --tokens "[\"$BLND\",\"$USDC\"]" --weights '["8000000","2000000"]' \
  --balances '["2000000000000","125000000000"]' --swap_fee 30000 2>/dev/null | tail -1 | tr -d '"')
echo "comet $COMET"

say "Emitter, pool factory and backstop (the backstop address is computed first: they reference each other)"
BSALT=$(openssl rand -hex 32)
BACKSTOP_PRE=$(stellar contract id wasm "${N[@]}" --salt "$BSALT" --source "$ADMIN_ID")
EMITTER=$(stellar contract deploy "${N[@]}" --wasm-hash "$EMITTER_HASH" --source "$ADMIN_ID" 2>/dev/null | tail -1)
invoke --id "$EMITTER" -- initialize --blnd_token "$BLND" --backstop "$BACKSTOP_PRE" --backstop_token "$COMET" >/dev/null
FACTORY=$(stellar contract deploy "${N[@]}" --wasm-hash "$FACTORY_HASH" --source "$ADMIN_ID" -- \
  --pool_init_meta "{\"backstop\":\"$BACKSTOP_PRE\",\"blnd_id\":\"$BLND\",\"pool_hash\":\"$POOL_HASH\"}" 2>/dev/null | tail -1)
BACKSTOP=$(stellar contract deploy "${N[@]}" --wasm-hash "$BACKSTOP_HASH" --salt "$BSALT" --source "$ADMIN_ID" -- \
  --backstop_token "$COMET" --emitter "$EMITTER" --blnd_token "$BLND" --usdc_token "$USDC" \
  --pool_factory "$FACTORY" --drop_list '[]' 2>/dev/null | tail -1)
[ "$BACKSTOP" = "$BACKSTOP_PRE" ] || { echo "backstop address mismatch"; exit 1; }
echo "emitter $EMITTER"; echo "factory $FACTORY"; echo "backstop $BACKSTOP"

say "The lending pool, with Trivet as its oracle"
POOL=$(invoke --id "$FACTORY" -- deploy --admin "$ADMIN" --name trivet --salt "$(openssl rand -hex 32)" \
  --oracle "$TRIVET" --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0 2>/dev/null | tail -1 | tr -d '"')
echo "pool $POOL"

say "Reserves: XLM and USDC"
RESERVE='{"index":0,"decimals":7,"c_factor":7500000,"l_factor":9000000,"util":8000000,"max_util":9500000,"r_base":100000,"r_one":500000,"r_two":1500000,"r_three":10000000,"reactivity":1000,"supply_cap":"1000000000000000000","enabled":true}'
for T in "$XLM" "$USDC"; do
  invoke --id "$POOL" -- queue_set_reserve --asset "$T" --metadata "$RESERVE" >/dev/null
  invoke --id "$POOL" -- set_reserve --asset "$T" >/dev/null
done

say "Backstop deposit, then activate the pool"
invoke --id "$BACKSTOP" -- deposit --from "$ADMIN" --pool_address "$POOL" --amount 1000000000 >/dev/null
invoke --id "$POOL" -- set_status --pool_status 0 >/dev/null
echo "status: $(invoke --send=no --id "$POOL" -- get_config 2>/dev/null | tail -1)"

cat > "$OUT" <<EOF
# Written by deploy-blend-testnet.sh on $(date -u +%Y-%m-%dT%H:%MZ)
TRIVET=$TRIVET
BLEND_POOL=$POOL
BLEND_BACKSTOP=$BACKSTOP
BLEND_FACTORY=$FACTORY
BLEND_EMITTER=$EMITTER
BLEND_COMET=$COMET
BLND_SAC=$BLND
USDC_SAC=$USDC
XLM_SAC=$XLM
EOF
echo; cat "$OUT"
