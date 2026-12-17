#!/usr/bin/env bash
# Deploys Trivet to Stellar testnet with its full, immutable configuration.
#
# Usage: contracts/scripts/deploy-testnet.sh <stellar-cli identity> [strict | replay <ReplayFeed id> | replay-two <ReplayFeed id>]
#   strict: every freshness window set to 10 minutes. Same sources, same rule; used to show a
#   refusal on live data, because RedStone and Chainlink publish only when prices move and are
#   usually older than that (docs/DECISIONS.md D-007).
#   replay: the standard configuration with ReplayFeed in Reflector's slot, to replay the
#   recorded 22 Feb 2026 jump against Trivet (D-007, D-010).
#   replay-two: as replay, but Chainlink held to the strict 10-minute window. Chainlink publishes
#   on deviation and is usually older than that, so in most reads only the ReplayFeed slot and
#   RedStone are fresh: the case of one network out and one passing the jump (D-014).
# Requires: Stellar CLI 30, run from the repository root after `stellar contract build`.
#
# Every value below is frozen at deployment; there is no admin and no setter.
#   Sources (docs/CONTEXT.md): Reflector external CEX/DEX feed, RedStone multi-feed adapter,
#   Chainlink Data Feeds proxy.
#   Windows and tolerances: docs/DECISIONS.md D-003 (from a 48 h log of all three sources).
#   Assets: native XLM, and test USDC, BTC and ETH issued for this project's Blend pools.
set -euo pipefail

SOURCE="${1:?usage: deploy-testnet.sh <identity> [strict | replay <ReplayFeed id> | replay-two <ReplayFeed id>]}"
MODE="${2:-standard}"
WASM=contracts/target/wasm32v1-none/release/trivet_oracle.wasm

REFLECTOR=CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63
REDSTONE=CBIHT4HVRIT5OMVLSXZ44J2ZAXYBDDGOSCN3LTN2DOC6SWHDS5IP6BK3
CHAINLINK=CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4

# Asset contracts (SACs) the pools use. XLM is the native asset's contract; the others are test
# assets issued by GDYIXV5UIZYVXWVGWWXQMKJQUFDFKT6XYD43DWI6NO65XW7LNLD7336E.
XLM_SAC=CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
USDC_SAC=CDEG7T3WWJNBSFUHXU7HLVGG462MFDZL5XGVXOW2FMYONPGBUM5OAHHL
BTC_SAC=CCC7RC2HOWAHUN7YLBA5MMQISVI776EKD24QOF2UPR7RZNF65XA7UGBC
ETH_SAC=CB2TRCJR6QFQOUWQGP34SZWNNN7PWNV7MF5UFUPLMZ6FYXHTHJHDUA5W

ZEROS=000000000000000000000000000000000000000000000000 # Chainlink ids are right-padded to 32 bytes

feed() { # token symbol chainlink_id reflector_window redstone_window chainlink_window tolerance_bps
  printf '{"asset":{"Stellar":"%s"},"reflector":{"Other":"%s"},"redstone":"%s","chainlink":"%s%s","windows":{"reflector":%s,"redstone":%s,"chainlink":%s},"tolerance_bps":%s}' \
    "$1" "$2" "$2" "$3" "$ZEROS" "$4" "$5" "$6" "$7"
}

H=3600
if [ "$MODE" = strict ]; then
  S=600
  FEEDS="[$(feed "$XLM_SAC" XLM 017be2f55a000332 $S $S $S 50),$(feed "$BTC_SAC" BTC 01a0b4d920000332 $S $S $S 50),$(feed "$ETH_SAC" ETH 01d585327c000332 $S $S $S 50),$(feed "$USDC_SAC" USDC 01a80ff216000332 $S $S $S 25)]"
elif [ "$MODE" = replay-two ]; then
  S=600
  FEEDS="[$(feed "$XLM_SAC" XLM 017be2f55a000332 900 $((5 * H)) $S 50),$(feed "$BTC_SAC" BTC 01a0b4d920000332 900 $((5 * H)) $S 50),$(feed "$ETH_SAC" ETH 01d585327c000332 900 $((8 * H)) $S 50),$(feed "$USDC_SAC" USDC 01a80ff216000332 900 $((15 * H)) $S 25)]"
else
FEEDS="[$(feed "$XLM_SAC" XLM 017be2f55a000332 900 $((5 * H)) $((6 * H)) 50),$(feed "$BTC_SAC" BTC 01a0b4d920000332 900 $((5 * H)) $((8 * H)) 50),$(feed "$ETH_SAC" ETH 01d585327c000332 900 $((8 * H)) $((8 * H)) 50),$(feed "$USDC_SAC" USDC 01a80ff216000332 900 $((15 * H)) $((24 * H)) 25)]"
fi
if [ "$MODE" = replay ] || [ "$MODE" = replay-two ]; then
  REFLECTOR="${3:?replay mode needs the ReplayFeed contract id}"
fi
SOURCES="{\"reflector\":\"$REFLECTOR\",\"redstone\":\"$REDSTONE\",\"chainlink\":\"$CHAINLINK\"}"

stellar contract deploy --wasm "$WASM" --source "$SOURCE" --network testnet \
  -- --sources "$SOURCES" --feeds "$FEEDS"
