// Trivet's outcome types and constants, with no dependencies, so client components can use them
// without pulling the Stellar SDK into the browser.

import type net from "./network.json";

export const NETWORKS = ["reflector", "redstone", "chainlink"] as const;
export type Network = (typeof NETWORKS)[number];
export type LegStatus = "Agrees" | "Overruled" | "Stale" | "Silent" | "Alone";
export type Verdict = "Agreed" | "RefusedWide" | "RefusedStale";
export type AssetCode = keyof typeof net.assets;

export const NETWORK_NAME: Record<Network, string> = {
  reflector: "Reflector",
  redstone: "RedStone",
  chainlink: "Chainlink",
};

/** Prices are fixed-point integers with this many decimals, as Trivet's `decimals()` returns. */
export const PRICE_DECIMALS = 14;

export type Leg = {
  network: Network;
  status: LegStatus;
  /** 14-decimal integer as a string; "0" when the network returned nothing usable. */
  price: string;
  /** Unix seconds of the reading; 0 when silent. */
  timestamp: number;
  /** This network's freshness window for the asset, in seconds. */
  windowS: number;
  /** Distance from the reference (the median of the fresh readings), in basis points. */
  deviationBps: number | null;
};

export type LevelRead =
  | {
      ok: true;
      asset: AssetCode;
      contract: string;
      verdict: Verdict;
      /** The agreed price (14 decimals); "0" on a refusal. */
      price: string;
      /** Timestamp of the oldest agreeing reading; 0 on a refusal. */
      priceTimestamp: number;
      /** Ledger close time the rule ran at (unix seconds). */
      readAt: number;
      ledger: number;
      toleranceBps: number;
      /** Median of the fresh readings, which the tolerance is measured from; null under two fresh. */
      reference: string | null;
      legs: Leg[];
    }
  | { ok: false; asset: AssetCode; contract: string; error: string; attemptedAt: string };

