// What the developers page shows live: the two calls a Blend pool makes, answered by the standard
// and strict deployments for every asset, and the oracle each of our Trivet-priced pools was
// deployed with. Every value is a simulated read on testnet; nothing is submitted.

import { cacheLife } from "next/cache";
import net from "./network.json";
import { assetArg, simulate } from "./trivet";
import type { AssetCode } from "./trivet-types";

const ASSET_CODES = Object.keys(net.assets) as AssetCode[];

type RawPriceData = { price: bigint; timestamp: bigint } | null;
type RawPoolConfig = { oracle: string; status: number };

export type Answer = { price: string; timestamp: number } | null;

export type DeveloperView =
  | {
      ok: true;
      readAt: number;
      ledger: number;
      decimals: { standard: number; strict: number };
      /** `lastprice(Asset::Stellar(token))` per asset: `null` is the refusal. */
      lastprice: { asset: AssetCode; standard: Answer; strict: Answer }[];
      pools: { pool: string; oracle: string; expected: string; status: number }[];
    }
  | { ok: false; error: string; attemptedAt: number };

async function lastprice(contractId: string, asset: AssetCode) {
  const { value, ledger } = await simulate(contractId, "lastprice", assetArg(asset));
  const v = value as RawPriceData;
  return { answer: v && { price: v.price.toString(), timestamp: Number(v.timestamp) }, ledger };
}

/** Re-read about once a minute, like the level; a failed read is returned as such. */
export async function readDeveloperView(): Promise<DeveloperView> {
  "use cache";
  cacheLife("minutes");
  try {
    const [decStandard, decStrict, prices, pools] = await Promise.all([
      simulate(net.trivet, "decimals"),
      simulate(net.trivetStrict, "decimals"),
      Promise.all(
        ASSET_CODES.map(async (asset) => {
          const [s, t] = await Promise.all([lastprice(net.trivet, asset), lastprice(net.trivetStrict, asset)]);
          return { asset, standard: s.answer, strict: t.answer, ledger: Math.max(s.ledger, t.ledger) };
        }),
      ),
      Promise.all(
        [
          { pool: net.blend.pool, expected: net.trivet },
          { pool: net.blend.poolStrict, expected: net.trivetStrict },
        ].map(async ({ pool, expected }) => {
          const c = (await simulate(pool, "get_config")).value as RawPoolConfig;
          return { pool, oracle: c.oracle, expected, status: Number(c.status) };
        }),
      ),
    ]);
    return {
      ok: true,
      readAt: Math.floor(Date.now() / 1000),
      ledger: Math.max(...prices.map((p) => p.ledger)),
      decimals: { standard: Number(decStandard.value), strict: Number(decStrict.value) },
      lastprice: prices.map(({ asset, standard, strict }) => ({ asset, standard, strict })),
      pools,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), attemptedAt: Math.floor(Date.now() / 1000) };
  }
}
