// The level in elevation (D-008): the trivet seen from the side. Three machined legs rise from their feet to
// the vial; each lands where its network reads against the median, and the bubble is the price.

import { FILL, LegReadout, LevelKey, PriceFigure, Provenance, STROKE, VerdictChip } from "./parts";
import { SPAN, view, type LegView, type Read } from "./model";

export const W = 600;
export const CX = W / 2;
export const HALF = 252; // vial half-width
export const VY = 56; // vial top
export const VH = 60; // vial height
export const VB = VY + VH; // vial bottom
export const FOOT_Y = 470;
const FEET = [110, 300, 490];
export const INNER = HALF - VH / 2; // furthest a contact point can sit inside the rounded ends

export const vx = (x: number) => CX + x * INNER;

/** A tapered bar from (fx, FOOT_Y) to (tx, ty), bending once like an extruded profile. */
export function legPath(fx: number, tx: number, ty: number, wFoot = 16, wTop = 7) {
  const midY = (FOOT_Y + ty) / 2;
  const l = (dx: number) => `M${fx - wFoot / 2},${FOOT_Y} C${fx - wFoot / 2},${midY} ${tx - wTop / 2 + dx},${midY} ${tx - wTop / 2},${ty}`;
  return `${l(0)} L${tx + wTop / 2},${ty} C${tx + wTop / 2},${midY} ${fx + wFoot / 2},${midY} ${fx + wFoot / 2},${FOOT_Y} Z`;
}

function Leg({ leg, foot }: { leg: LegView; foot: number }) {
  if (leg.status === "Silent")
    return (
      <g>
        <path d={legPath(foot, foot, FOOT_Y - 70, 16, 12)} fill="none" strokeWidth="2" strokeDasharray="5 5" className={STROKE.silent} />
      </g>
    );
  const tx = vx(leg.x ?? 0);
  if (leg.status === "Stale") {
    // A stale leg is not counted: drawn short of the vial, hanging.
    const ty = VB + 150;
    const hx = foot + (tx - foot) * 0.55;
    return (
      <g>
        <path d={legPath(foot, hx, ty)} className="fill-stale/15 stroke-stale" strokeWidth="2" strokeDasharray="6 4" />
        <rect x={hx - 7} y={ty - 14} width="14" height="14" className={FILL.stale} />
      </g>
    );
  }
  const fill = leg.status === "Overruled" ? FILL.wide : FILL.leg;
  return (
    <g>
      <path d={legPath(foot, tx, VB)} className={fill} />
      {leg.status === "Overruled" ? (
        <path d={`M${tx},${VB + 4} l9,16 h-18 Z`} className={FILL.wide} />
      ) : leg.status === "Agrees" ? (
        <circle cx={tx} cy={VB + 12} r="7" className={FILL.agreed} />
      ) : (
        <circle cx={tx} cy={VB + 12} r="6" fill="none" strokeWidth="2" className={STROKE.leg} />
      )}
      {leg.offScale && (
        <text
          x={tx > CX ? tx - 22 : tx + 22}
          y={VB + 40}
          textAnchor={tx > CX ? "end" : "start"}
          className={`font-mono text-[22px] ${FILL.wide}`}
        >
          off scale
        </text>
      )}
    </g>
  );
}

/** `footer` replaces the provenance line: the Lab passes its "simulated" line, since its reads have no ledger. */
export function LevelElevation({
  read,
  afterPrice,
  footer,
  tag,
}: {
  read: Read;
  afterPrice?: React.ReactNode;
  footer?: React.ReactNode;
  /** A word set beside the verdict, such as the Lab's "Simulated", so a computed level never passes for a read one. */
  tag?: string;
}) {
  const v = view(read);
  const mark = INNER / SPAN;
  return (
    <section aria-labelledby="level-a" className="mx-auto w-full max-w-[38rem]">
      <h2 id="level-a" className="sr-only">
        The level for {read.asset}
      </h2>
      <div className="flex flex-col items-start gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {tag && (
            <span className="border border-dashed border-border px-3 py-1.5 font-mono text-small uppercase wdth-data tracking-wide text-text-muted">
              {tag}
            </span>
          )}
          <VerdictChip tone={v.tone} word={v.verdictWord} count={v.countText} />
        </div>
        <PriceFigure price={v.price} asset={read.asset} className="text-[clamp(3.5rem,2.4rem+4.5vw,6.5rem)]" />
      </div>
      {afterPrice}

      <figure className="mt-6">
        <svg viewBox={`0 0 ${W} ${FOOT_Y + 14}`} className="block h-auto w-full" role="img" aria-label={v.summary}>
          <defs>
            <pattern id="a-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="9" strokeWidth="2" className="stroke-divider" />
            </pattern>
            <linearGradient id="a-gloss" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="white" stopOpacity="0.55" />
              <stop offset="0.45" stopColor="white" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* tolerance marks and their labels */}
          {[-1, 1].map((s) => (
            <g key={s}>
              <text x={CX + s * mark} y={VY - 18} textAnchor="middle" className={`font-mono text-[22px] ${FILL.leg}`}>
                {s < 0 ? "−" : "+"}
                {(read.toleranceBps / 100).toFixed(2)}%
              </text>
            </g>
          ))}

          {/* the vial: hatched outside the marks, clear between them */}
          <rect x={CX - HALF} y={VY} width={HALF * 2} height={VH} rx={VH / 2} className="fill-surface-raised" />
          <clipPath id="a-vial">
            <rect x={CX - HALF} y={VY} width={HALF * 2} height={VH} rx={VH / 2} />
          </clipPath>
          <g clipPath="url(#a-vial)">
            <rect x={CX - HALF} y={VY} width={HALF - mark} height={VH} fill="url(#a-hatch)" />
            <rect x={CX + mark} y={VY} width={HALF - mark} height={VH} fill="url(#a-hatch)" />
          </g>
          {[-1, 1].map((s) => (
            <line key={s} x1={CX + s * mark} x2={CX + s * mark} y1={VY - 6} y2={VB + 6} strokeWidth="2.5" className={STROKE.leg} />
          ))}
          <rect x={CX - HALF} y={VY} width={HALF * 2} height={VH} rx={VH / 2} fill="none" strokeWidth="5" className={STROKE.leg} />

          {/* the bubble: spans the agreeing readings. It settles in on first paint, glides when the readings
              move (the Lab), and drains away on a refusal; see .level-bubble in globals.css. */}
          {(() => {
            const mid = v.bubble ? vx(v.bubble.at) : CX;
            const reach = v.bubble ? Math.max(mid - vx(v.bubble.from), vx(v.bubble.to) - mid) : 0;
            const w = Math.max(64, reach * 2 + 40);
            return (
              <g className="level-bubble" data-on={v.bubble ? "" : undefined} style={{ transform: `translateX(${mid - CX}px)` }}>
                <g className="level-bubble-body">
                  <rect x={CX - w / 2} y={VY + 11} width={w} height={VH - 22} rx={(VH - 22) / 2} className={FILL.agreed} />
                  <rect x={CX - w / 2} y={VY + 11} width={w} height={VH - 22} rx={(VH - 22) / 2} fill="url(#a-gloss)" />
                </g>
              </g>
            );
          })()}
          {!v.bubble && (
            <g className="level-empty">
              <rect x={CX - 150} y={VY + 12} width="300" height={VH - 24} className="fill-surface-raised" />
              <text x={CX} y={VY + VH / 2 + 8} textAnchor="middle" className={`font-mono text-[22px] uppercase ${FILL[v.tone]}`}>
                no level · no price
              </text>
            </g>
          )}

          {/* ground and legs, ordered by reading so they never cross */}
          <line x1={40} x2={W - 40} y1={FOOT_Y} y2={FOOT_Y} strokeWidth="2" className="stroke-divider" />
          {v.byReading.map((leg, i) => (
            <Leg key={leg.network} leg={leg} foot={FEET[i]} />
          ))}
        </svg>
        <LevelKey />
      </figure>

      <div className="mt-2 grid grid-cols-3 gap-3 sm:gap-6">
        {v.byReading.map((leg) => (
          <LegReadout key={leg.network} leg={leg} />
        ))}
      </div>
      <div className="mt-6">
        {footer ?? <Provenance read={read} />}
      </div>
    </section>
  );
}
