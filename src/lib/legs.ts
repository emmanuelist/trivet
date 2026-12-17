// Pure helpers shared by the server reads and the Lab: how the contract finds its reference (the
// median of the fresh readings) and how far a reading sits from it. No network access here.

import type { LegStatus } from "./trivet-types";

/** Statuses that mean the reading was inside its freshness window. */
export const FRESH: LegStatus[] = ["Agrees", "Overruled", "Alone"];

/** Median of two or three readings, as the contract computes it (floor of the mean of two). */
export function median(values: bigint[]): bigint | null {
  const v = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (v.length === 2) return (v[0] + v[1]) / 2n; // floor for positive values, as the contract
  if (v.length === 3) return v[1];
  return null;
}

/** Basis points with two decimals, computed in integers before the final division. */
export function deviationBps(price: bigint, ref: bigint): number {
  return Number(((price - ref) * 1_000_000n) / ref) / 100;
}
