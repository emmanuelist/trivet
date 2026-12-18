// Pieces every level variant shares: the verdict chip, the state marks, the price figure, each
// network's readout and the provenance line. One word, one colour and one shape per state.

import net from "@/lib/network.json";
import { shortAddress, utcDateTime } from "@/lib/format";
import type { LegTone, LegView, Read } from "./model";

export const TEXT: Record<LegTone, string> = {
  agreed: "text-agreed",
  wide: "text-wide",
  stale: "text-stale",
  silent: "text-silent",
  leg: "text-leg",
};
export const FILL: Record<LegTone, string> = {
  agreed: "fill-agreed",
  wide: "fill-wide",
  stale: "fill-stale",
  silent: "fill-silent",
  leg: "fill-leg",
};
export const STROKE: Record<LegTone, string> = {
  agreed: "stroke-agreed",
  wide: "stroke-wide",
  stale: "stroke-stale",
  silent: "stroke-silent",
  leg: "stroke-leg",
};
export const BORDER: Record<LegTone, string> = {
  agreed: "border-agreed",
  wide: "border-wide",
  stale: "border-stale",
  silent: "border-silent",
  leg: "border-leg",
};

/** The state's shape: circle agreed, triangle wide, square stale, dashed circle silent. */
export function StateMark({ tone, size = 10, className = "" }: { tone: LegTone; size?: number; className?: string }) {
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden="true" className={`shrink-0 ${className}`}>
      {tone === "agreed" && <circle cx="5" cy="5" r="4.5" className={FILL.agreed} />}
      {tone === "wide" && <path d="M5 0.6 9.6 9.4H0.4Z" className={FILL.wide} />}
      {tone === "stale" && <rect x="0.8" y="0.8" width="8.4" height="8.4" className={FILL.stale} />}
      {tone === "silent" && (
        <circle cx="5" cy="5" r="4" fill="none" strokeWidth="1.4" strokeDasharray="2 1.6" className={STROKE.silent} />
      )}
      {tone === "leg" && <circle cx="5" cy="5" r="4" fill="none" strokeWidth="1.6" className={STROKE.leg} />}
    </svg>
  );
}

export function VerdictChip({ tone, word, count }: { tone: "agreed" | "wide" | "stale"; word: string; count: string }) {
  return (
    <p
      className={`inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-small uppercase wdth-data tracking-wide ${TEXT[tone]} ${BORDER[tone]}`}
    >
      <StateMark tone={tone} />
      <span>{word}</span>
      <span aria-hidden="true">·</span>
      <span>{count}</span>
    </p>
  );
}

/** The agreed price, four significant digits bright and the tail dimmed; or the refusal. */
export function PriceFigure({
  price,
  asset,
  className = "",
}: {
  price: { head: string; tail: string } | null;
  asset: string;
  className?: string;
}) {
  if (!price)
    return (
      <p className={`font-display font-bold uppercase wdth-display leading-[0.9] ${className}`}>
        No price
        <span className="mt-2 block font-mono text-small font-normal normal-case tracking-normal wdth-data text-text-muted">
          {asset} / USD · the borrow reverts
        </span>
      </p>
    );
  return (
    <p className={`font-display font-bold wdth-display leading-[0.9] tracking-tight ${className}`}>
      <span>{price.head}</span>
      <span className="text-text-muted">{price.tail}</span>
      <span className="ml-2 align-baseline font-mono text-small font-normal tracking-normal wdth-data text-text-muted">
        {asset} / USD
      </span>
    </p>
  );
}

/** Freshness: 24 ticks, the used share of the window drawn as spent. */
export function FreshnessTicks({ used, tone }: { used: number | null; tone: LegTone }) {
  const spent = used === null ? 24 : Math.round(used * 24);
  return (
    <svg viewBox="0 0 96 6" preserveAspectRatio="none" className="block h-1.5 w-full" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => (
        <rect
          key={i}
          x={i * 4}
          y="0"
          width="3"
          height="6"
          className={i < spent ? "fill-divider" : FILL[tone === "silent" ? "silent" : tone]}
        />
      ))}
    </svg>
  );
}

/** One network's reading: name, state, price, distance from the median and age. */
export function LegReadout({ leg }: { leg: LegView }) {
  return (
    <div className={`@container border-t-2 pt-3 ${BORDER[leg.tone]}`}>
      <div className="flex flex-col gap-0.5 @[14rem]:flex-row @[14rem]:items-baseline @[14rem]:justify-between @[14rem]:gap-2">
        <h3 className="font-sans text-body font-semibold">{leg.name}</h3>
        <span className={`inline-flex items-center gap-1.5 font-mono text-label uppercase wdth-data ${TEXT[leg.tone]}`}>
          <StateMark tone={leg.tone} size={8} />
          {leg.word}
        </span>
      </div>
      {leg.priceText ? (
        <p className="mt-1 font-mono text-small wdth-data">
          {leg.priceText}
          {leg.deviationText && (
            <span className="block text-text-muted @[14rem]:ml-2 @[14rem]:inline">{leg.deviationText}</span>
          )}
        </p>
      ) : (
        <p className="mt-1 font-mono text-small wdth-data text-text-muted">no reading</p>
      )}
      <div className="mt-2">
        <FreshnessTicks used={leg.used} tone={leg.tone} />
      </div>
      <p className="mt-1.5 font-mono text-label wdth-data text-text-muted">
        {leg.ageText ? `${leg.ageText} of ${leg.windowText}` : `window ${leg.windowText}`}
      </p>
    </div>
  );
}

/** How to read the level, drawn with the level's own marks. */
export function LevelKey() {
  const item = "inline-flex items-center gap-2";
  return (
    <figcaption className="mt-4 flex flex-wrap gap-x-5 gap-y-2 font-mono text-label wdth-data text-text-muted">
      <span className={item}>
        <svg viewBox="0 0 22 10" className="h-2.5 w-5.5" aria-hidden="true">
          <rect x="0" y="0" width="22" height="10" rx="5" className={FILL.agreed} />
        </svg>
        the agreed price
      </span>
      <span className={item}>
        <svg viewBox="0 0 22 12" className="h-3 w-5.5" aria-hidden="true">
          <line x1="3" x2="3" y1="0" y2="12" strokeWidth="2" className={STROKE.leg} />
          <line x1="19" x2="19" y1="0" y2="12" strokeWidth="2" className={STROKE.leg} />
        </svg>
        the tolerance: readings inside it agree
      </span>
      <span className={item}>
        <svg viewBox="0 0 22 6" className="h-1.5 w-5.5" aria-hidden="true">
          {[0, 4, 8, 12, 16, 20].map((x, i) => (
            <rect key={x} x={x} y="0" width="2.5" height="6" className={i < 2 ? "fill-divider" : FILL.agreed} />
          ))}
        </svg>
        freshness left
      </span>
    </figcaption>
  );
}

/** Where and when the level was read, linked to the contract. */
export function Provenance({ read }: { read: Read }) {
  return (
    <p className="font-mono text-label wdth-data text-text-muted">
      Read {utcDateTime(read.readAt)} · ledger {read.ledger.toLocaleString("en-US")} ·{" "}
      <a
        className="underline decoration-border underline-offset-4 hover:text-text"
        href={`${net.explorer}/contract/${read.contract}`}
      >
        Trivet {shortAddress(read.contract)}
      </a>{" "}
      on&nbsp;{net.network.replaceAll(" ", "\u00a0")}
    </p>
  );
}
