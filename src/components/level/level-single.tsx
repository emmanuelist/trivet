// The one-feed pool drawn on the level's own scale: a single leg, nothing to check it against.
// The vial is centred on Trivet's agreed price with the same span, so the two drawings compare
// directly. The bubble sits wherever the one reading lands; past the scale it is pinned to the
// end and says by how much.

import { toNumber } from "@/lib/format";
import { CX, FOOT_Y, HALF, legPath, VB, VH, VY, vx, W } from "./level-elevation";
import { SPAN } from "./model";
import { FILL, STROKE } from "./parts";

export function LevelSingle({
  price,
  reference,
  toleranceBps,
  label,
}: {
  /** The one feed's price (14 decimals), or null if it returned nothing. */
  price: string | null;
  /** Trivet's agreed price, the centre of the scale; null if Trivet gave none. */
  reference: string | null;
  toleranceBps: number;
  label: string;
}) {
  const dev = price && reference ? (toNumber(price) / toNumber(reference) - 1) * 10_000 : null;
  const raw = dev === null ? 0 : dev / (toleranceBps * SPAN);
  const off = Math.abs(raw) > 1;
  const x = Math.max(-1, Math.min(1, raw));
  const tx = vx(x);
  const times = price && reference ? toNumber(price) / toNumber(reference) : null;
  const tone = off ? "wide" : "leg";

  return (
    <svg viewBox={`0 0 ${W} ${FOOT_Y + 14}`} className="block h-auto w-full" role="img" aria-label={label}>
      <defs>
        <linearGradient id="s-gloss" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="white" stopOpacity="0.5" />
          <stop offset="0.45" stopColor="white" stopOpacity="0" />
        </linearGradient>
      </defs>
      <text x={CX} y={VY - 18} textAnchor="middle" className="fill-leg font-mono text-[22px]">
        no tolerance · one reading
      </text>
      <rect x={CX - HALF} y={VY} width={HALF * 2} height={VH} rx={VH / 2} className="fill-surface-raised" />
      <line x1={CX} x2={CX} y1={VY + 8} y2={VB - 8} strokeWidth="2" strokeDasharray="4 4" className="stroke-divider" />
      <rect x={CX - HALF} y={VY} width={HALF * 2} height={VH} rx={VH / 2} fill="none" strokeWidth="5" className={STROKE.leg} />
      {price && (
        <g>
          <rect x={tx - 32} y={VY + 11} width={64} height={VH - 22} rx={(VH - 22) / 2} className={FILL[tone]} />
          <rect x={tx - 32} y={VY + 11} width={64} height={VH - 22} rx={(VH - 22) / 2} fill="url(#s-gloss)" />
        </g>
      )}
      {off && times !== null && (
        <text
          x={x > 0 ? tx - 26 : tx + 26}
          y={VB + 40}
          textAnchor={x > 0 ? "end" : "start"}
          className={`font-mono text-[24px] ${FILL.wide}`}
        >
          {times.toFixed(2)}× off scale
        </text>
      )}
      <line x1={40} x2={W - 40} y1={FOOT_Y} y2={FOOT_Y} strokeWidth="2" className="stroke-divider" />
      <path d={legPath(CX, tx, VB, 18, 8)} className={FILL[tone]} />
    </svg>
  );
}
