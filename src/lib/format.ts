// Display formatting for Trivet's fixed-point values. Every number on screen goes through here.

import { PRICE_DECIMALS } from "./trivet-types";

/** A 14-decimal integer string as an exact decimal string ("11425849987580" -> "0.11425849987580"). */
export function toDecimal(raw: string, decimals = PRICE_DECIMALS): string {
  const neg = raw.startsWith("-");
  const digits = (neg ? raw.slice(1) : raw).padStart(decimals + 1, "0");
  const int = digits.slice(0, -decimals);
  const frac = digits.slice(-decimals);
  return `${neg ? "-" : ""}${int}.${frac}`;
}

/** A 14-decimal integer string as a number, for display arithmetic only. */
export function toNumber(raw: string): number {
  return Number(toDecimal(raw));
}

/**
 * A USD price split for display: the first four significant digits bright, the rest dimmed.
 * Under 1,000 it shows six significant digits; from 1,000 up, whole dollars and cents.
 */
export function priceParts(raw: string): { head: string; tail: string; full: string } {
  const n = Number(toDecimal(raw));
  const full =
    n >= 1000
      ? new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)
      : new Intl.NumberFormat("en-US", { minimumSignificantDigits: 6, maximumSignificantDigits: 6 }).format(n);
  let seen = 0;
  let started = false;
  let cut = full.length;
  for (let i = 0; i < full.length; i++) {
    const c = full[i];
    if (c >= "0" && c <= "9") {
      if (c !== "0") started = true;
      if (started) seen++;
      if (seen === 4) {
        cut = i + 1;
        break;
      }
    }
  }
  return { head: full.slice(0, cut), tail: full.slice(cut), full };
}

/** Basis points as a signed percentage: +0.04%, −0.19%, 0.00%. The minus sign is U+2212. */
export function pct(bps: number): string {
  const v = bps / 100;
  const s = Math.abs(v).toFixed(2);
  if (s === "0.00") return "0.00%";
  return `${v > 0 ? "+" : "−"}${s}%`;
}

/** A duration in seconds, compact: "42 s", "14 min", "1 h 18 min", "1 d 2 h". */
export function duration(s: number): string {
  s = Math.max(0, Math.round(s));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

/** UTC time of day for the "as of" labels: "03:41 UTC". */
export function utcTime(unixS: number): string {
  return `${new Date(unixS * 1000).toISOString().slice(11, 16)} UTC`;
}

/** UTC date and time: "17 Dec 2026, 03:41 UTC". */
export function utcDateTime(unixS: number): string {
  const d = new Date(unixS * 1000);
  const date = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(d);
  return `${date}, ${utcTime(unixS)}`;
}

/** Short form of a contract or account address: CBVJ…TGEU. */
export function shortAddress(a: string): string {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}
