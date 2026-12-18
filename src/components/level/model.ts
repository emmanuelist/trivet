import { deviationBps } from "@/lib/legs";
// The level's geometry and words, derived only from Trivet's own outcome. Every surface that draws the
// level uses this, so the states mean the same thing everywhere.

import type { Leg, LegStatus, LevelRead, Verdict } from "@/lib/trivet-types";
import { NETWORK_NAME } from "@/lib/trivet-types";
import { duration, pct, priceParts } from "@/lib/format";

export type Read = Extract<LevelRead, { ok: true }> & { legNames?: Partial<Record<Leg["network"], string>> };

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
  Agrees: "Agrees",
  Overruled: "Overruled",
  Stale: "Stale",
  Silent: "Silent",
  Alone: "Fresh, alone",
};

/**
 * A leg's word in its decision. The contract marks both fresh readings of a wide refusal
 * Overruled, but nothing is overruled when no price is given: there they are "Apart".
 */
export function legWord(status: LegStatus, verdict?: Verdict): string {
  return verdict === "RefusedWide" && status === "Overruled" ? "Apart" : LEG_WORD[status];
}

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

type ReadContext = Pick<Read, "readAt" | "toleranceBps"> & {
  verdict?: Verdict;
  /** A name to show for a network's slot, when that slot holds a stand-in, such as ReplayFeed. */
  legNames?: Partial<Record<Leg["network"], string>>;
};

export function legView(read: ReadContext, leg: Leg): LegView {
  const tol = read.toleranceBps;
  const raw = leg.deviationBps === null ? null : leg.deviationBps / (tol * SPAN);
  const x = raw === null ? null : Math.max(-1, Math.min(1, raw));
  const has = leg.status !== "Silent";
  const ageS = has ? Math.max(0, read.readAt - leg.timestamp) : null;
  return {
    ...leg,
    name: read.legNames?.[leg.network] ?? NETWORK_NAME[leg.network],
    x,
    offScale: raw !== null && Math.abs(raw) > 1,
    ageS,
    used: ageS === null ? null : Math.min(1, ageS / leg.windowS),
    priceText: has ? priceParts(leg.price).full : null,
    // A stale or silent reading is not compared with anything, so it has no distance to show.
    deviationText: leg.deviationBps === null || !COMPARED.includes(leg.status) ? null : pct(leg.deviationBps),
    ageText: ageS === null ? null : duration(ageS),
    windowText: duration(leg.windowS),
    word: legWord(leg.status, read.verdict),
    tone: LEG_TONE[leg.status],
  };
}

const COMPARED: LegStatus[] = ["Agrees", "Overruled", "Alone"];

/**
 * Every leg of one decision. In a wide refusal between two fresh readings, each one's distance
 * from their midpoint says little (the honest one looks as far off as the wrong one), so both show
 * how far apart the two are instead.
 */
export function legViews(read: ReadContext, legs: Leg[]): LegView[] {
  const views = legs.map((l) => legView(read, l));
  const fresh = views.filter((l) => l.status === "Overruled");
  if (read.verdict === "RefusedWide" && fresh.length === 2) {
    const [a, b] = fresh.map((l) => Number(l.price)).sort((x, y) => x - y);
    const r = b / a;
    const apart = r >= 2 ? `×${r.toLocaleString("en-US", { maximumFractionDigits: 1 })} apart` : `${((r - 1) * 100).toFixed(2)}% apart`;
    for (const l of fresh) l.deviationText = a > 0 ? apart : null;
  }
  return views;
}

/**
 * How many readings counted, said so it fits the verdict. On a wide refusal the contract still marks the
 * median reading as within tolerance of itself, so "1 of 3 agree" would be true and misleading.
 */
export function countText(verdict: Read["verdict"], statuses: readonly string[]): string {
  if (verdict === "Agreed") return `${statuses.filter((x) => x === "Agrees").length} of 3 agree`;
  if (verdict === "RefusedWide") return "No two agree";
  return `${statuses.filter((x) => x !== "Stale" && x !== "Silent").length} of 3 fresh · needs 2`;
}

/** Where the agreed price sits on the vial, on the same scale as the legs. */
function priceX(read: Read): number {
  if (!read.reference || read.reference === "0") return 0;
  const raw = deviationBps(BigInt(read.price), BigInt(read.reference)) / (read.toleranceBps * SPAN);
  return Math.max(-1, Math.min(1, raw));
}

export function view(read: Read) {
  const legs = legViews(read, read.legs);
  const holding = legs.filter((l) => l.status === "Agrees");
  const xs = holding.map((l) => l.x ?? 0);
  const agreed = read.verdict === "Agreed";
  return {
    legs,
    /** Legs ordered by reading, low to high (silent last), so drawn legs splay and never cross. */
    byReading: [...legs].sort((a, b) => (a.x ?? 9) - (b.x ?? 9)),
    agreed,
    nAgree: holding.length,
    countText: countText(read.verdict, legs.map((l) => l.status)),
    // The bubble is centred on the agreed price (the median of the agreeing readings, not their midpoint),
    // wide enough to cover every agreeing reading.
    bubble: agreed ? { from: Math.min(...xs), to: Math.max(...xs), at: priceX(read) } : null,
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
