// The level's geometry and words, derived only from Trivet's own outcome. Every surface that draws the
// level uses this, so the states mean the same thing everywhere.

import type { Leg, LegStatus, LevelRead, Verdict } from "@/lib/trivet-types";
import { NETWORK_NAME } from "@/lib/trivet-types";
import { duration, pct, priceParts } from "@/lib/format";

export type Read = Extract<LevelRead, { ok: true }>;

/** The vial shows ±SPAN tolerances; the marks sit at ±1 tolerance, i.e. at ±1/SPAN of the half-width. */
export const SPAN = 2.5;

export const VERDICT_WORD: Record<Verdict, string> = {
  Agreed: "Agreed",
  RefusedWide: "Refused · wide",
  RefusedStale: "Refused · stale",
};

export const VERDICT_TONE: Record<Verdict, "agreed" | "wide" | "stale"> = {
  Agreed: "agreed",
  RefusedWide: "wide",
  RefusedStale: "stale",
};

export const LEG_WORD: Record<LegStatus, string> = {
  Agrees: "Holds",
  Overruled: "Overruled",
  Stale: "Stale",
  Silent: "Silent",
  Alone: "Fresh, alone",
};

export type LegTone = "agreed" | "wide" | "stale" | "silent" | "leg";
export const LEG_TONE: Record<LegStatus, LegTone> = {
  Agrees: "agreed",
  Overruled: "wide",
  Stale: "stale",
  Silent: "silent",
  Alone: "leg",
};

export type LegView = Leg & {
  name: string;
  /** Position on the vial, −1…1 of its half-width; null when the leg has no reading to place. */
  x: number | null;
  offScale: boolean;
  ageS: number | null;
  /** Share of the freshness window used, 0…1 (capped). */
  used: number | null;
  priceText: string | null;
  deviationText: string | null;
  ageText: string | null;
  windowText: string;
  word: string;
  tone: LegTone;
};

export function legView(read: Pick<Read, "readAt" | "toleranceBps">, leg: Leg): LegView {
  const tol = read.toleranceBps;
  const raw = leg.deviationBps === null ? null : leg.deviationBps / (tol * SPAN);
  const x = raw === null ? null : Math.max(-1, Math.min(1, raw));
  const has = leg.status !== "Silent";
  const ageS = has ? Math.max(0, read.readAt - leg.timestamp) : null;
  return {
    ...leg,
    name: NETWORK_NAME[leg.network],
    x,
    offScale: raw !== null && Math.abs(raw) > 1,
    ageS,
    used: ageS === null ? null : Math.min(1, ageS / leg.windowS),
    priceText: has ? priceParts(leg.price).full : null,
    deviationText: leg.deviationBps === null ? null : pct(leg.deviationBps),
    ageText: ageS === null ? null : duration(ageS),
    windowText: duration(leg.windowS),
    word: LEG_WORD[leg.status],
    tone: LEG_TONE[leg.status],
  };
}

export function view(read: Read) {
  const legs = read.legs.map((l) => legView(read, l));
  const holding = legs.filter((l) => l.status === "Agrees");
  const xs = holding.map((l) => l.x ?? 0);
  const agreed = read.verdict === "Agreed";
  return {
    legs,
    /** Legs ordered by reading, low to high (silent last), so drawn legs splay and never cross. */
    byReading: [...legs].sort((a, b) => (a.x ?? 9) - (b.x ?? 9)),
    agreed,
    nAgree: holding.length,
    bubble: agreed ? { from: Math.min(...xs), to: Math.max(...xs) } : null,
    price: agreed ? priceParts(read.price) : null,
    verdictWord: VERDICT_WORD[read.verdict],
    tone: VERDICT_TONE[read.verdict],
    tolText: `±${(read.toleranceBps / 100).toFixed(2)}%`,
    summary: summary(read, legs),
  };
}

/** One sentence a screen reader or a crawler gets instead of the drawing. */
function summary(read: Read, legs: LegView[]): string {
  const parts = legs.map((l) =>
    l.status === "Silent"
      ? `${l.name} returned nothing`
      : `${l.name} ${l.priceText} (${l.deviationText ?? "not compared"}, ${l.ageText} old): ${l.word.toLowerCase()}`,
  );
  const head =
    read.verdict === "Agreed"
      ? `${read.asset} priced at ${priceParts(read.price).full} USD: ${legs.filter((l) => l.status === "Agrees").length} of 3 networks agree within ±${(read.toleranceBps / 100).toFixed(2)}%.`
      : read.verdict === "RefusedWide"
        ? `No price for ${read.asset}: fewer than two networks agree within ±${(read.toleranceBps / 100).toFixed(2)}%, so a borrow would revert.`
        : `No price for ${read.asset}: fewer than two networks are fresh, so a borrow would revert.`;
  return `${head} ${parts.join("; ")}.`;
}
