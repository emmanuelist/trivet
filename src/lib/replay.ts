// The replay of 22 Feb 2026, read live from testnet (D-007, D-010).
//
// ReplayFeed is a disclosed stand-in feed: it passes Reflector through and, while a replay runs,
// multiplies XLM by the recorded rounds' ratios. Two Blend pools read it: one directly (the
// 22 Feb shape), one through a Trivet instance with ReplayFeed in Reflector's slot. Everything
// here is simulated on the latest ledger; nothing is cached, because a replay moves each minute.

import { Address } from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import net from "./network.json";
import { toNumber } from "./format";
import { assetArg, readLevelNow, simulate, type LevelRead } from "./trivet";

/** The collateral the comparison is made with: the same 2,000 XLM each test borrower posted. */
export const COLLATERAL_XLM = 2000;

type Ok = Extract<LevelRead, { ok: true }>;
export type FeedPrice = { price: string; timestamp: number } | null;

export type ReplayView =
  | {
      ok: true;
      /** Ledger close time the reads ran at (unix seconds) and the ledger. */
      readAt: number;
      ledger: number;
      replay: { started: number | null; ends: number | null; round: number | null };
      rounds: string[];
      step: number;
      hold: number;
      /** The pools' factors, read from the chain: XLM collateral factor, USDC liability factor. */
      cXlm: number;
      lUsdc: number;
      single: { xlm: FeedPrice; usdc: FeedPrice };
      trivet: { xlm: Ok; usdc: Ok };
    }
  | { ok: false; error: string; attemptedAt: string };

type RawReplay = { started?: bigint; ends?: bigint; round?: number };
type RawConfig = { rounds: bigint[]; step: bigint; hold: bigint };
type RawReserve = { config: { c_factor: number; l_factor: number } };

/** ReplayFeed's frozen rounds and timing, and the pools' reserve factors. Immutable or admin-set. */
async function readStatic() {
  "use cache";
  cacheLife("hours");
  const reserve = (pool: string, token: string) =>
    simulate(pool, "get_reserve", new Address(token).toScVal()).then((r) => r.value as RawReserve);
  const [config, xlmReserve, usdcReserve] = await Promise.all([
    simulate(net.replay.feed, "config").then((r) => r.value as RawConfig),
    reserve(net.replay.poolTrivet, net.assets.XLM),
    reserve(net.replay.poolTrivet, net.assets.USDC),
  ]);
  return {
    rounds: config.rounds.map(String),
    step: Number(config.step),
    hold: Number(config.hold),
    cXlm: xlmReserve.config.c_factor / 1e7,
    lUsdc: usdcReserve.config.l_factor / 1e7,
  };
}

async function feedPrice(asset: "XLM" | "USDC"): Promise<FeedPrice> {
  const { value } = await simulate(net.replay.feed, "lastprice", assetArg(asset));
  const p = value as { price: bigint; timestamp: bigint } | undefined;
  return p ? { price: p.price.toString(), timestamp: Number(p.timestamp) } : null;
}

export async function readReplay(): Promise<ReplayView> {
  try {
    const [stat, state, xlm, usdc, tXlm, tUsdc] = await Promise.all([
      readStatic(),
      simulate(net.replay.feed, "replay").then((r) => r.value as RawReplay),
      feedPrice("XLM"),
      feedPrice("USDC"),
      readLevelNow(net.replay.trivet, "XLM"),
      readLevelNow(net.replay.trivet, "USDC"),
    ]);
    return {
      ok: true,
      readAt: tXlm.readAt,
      ledger: tXlm.ledger,
      replay: {
        started: state.started == null ? null : Number(state.started),
        ends: state.ends == null ? null : Number(state.ends),
        round: state.round ?? null,
      },
      ...stat,
      single: { xlm, usdc },
      trivet: { xlm: tXlm, usdc: tUsdc },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), attemptedAt: new Date().toISOString() };
  }
}

/**
 * What 2,000 XLM of collateral lets a borrower take in USDC under the given prices, by Blend's
 * health rule: XLM × price × collateral factor ≥ USDC × price ÷ liability factor. Computed by us
 * from on-chain prices and factors; null when either price is missing (the borrow reverts).
 */
export function borrowLimit(view: Extract<ReplayView, { ok: true }>, xlm: string | null, usdc: string | null) {
  if (!xlm || !usdc || xlm === "0" || usdc === "0") return null;
  return (COLLATERAL_XLM * toNumber(xlm) * view.cXlm * view.lUsdc) / toNumber(usdc);
}

