"use client";

// One deployment's record as strips: a row per asset, each decision a tick at the time the rule ran,
// in its state's colour (and, above the row, its shape where a reading was overruled). Silences in
// the record are drawn as breaks and labelled, never bridged. Pointer, touch and arrow keys move a
// cursor through the decisions; the readout below shows the one under it, with its transaction.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { legViews, VERDICT_TONE, VERDICT_WORD } from "@/components/level/model";
import { FILL, LegReadout, StateMark, TEXT } from "@/components/level/parts";
import { duration, priceParts, utcDateTime } from "@/lib/format";
import net from "@/lib/network.json";
import type { Decision, InstanceRecord } from "@/lib/record";

const ROW = 44; // px per asset row
const AXIS = 28; // px for the time axis under the rows
const TICK = 3; // px, a decision

type Cursor = { row: number; i: number };

/** Position on the strip; the last 1.5% is kept clear so a decision made just now is drawn whole. */
const pctOf = (t: number, from: number, to: number) => `${(((t - from) / (to - from)) * 98.5).toFixed(3)}%`;

/** Time-axis ticks: every 3 hours on a day, every day on a week, on round UTC times. */
function axisTicks(from: number, to: number): { t: number; label: string }[] {
  const day = to - from > 2 * 86400;
  const step = day ? 86400 : 3 * 3600;
  const out: { t: number; label: string }[] = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
    const d = new Date(t * 1000);
    out.push({
      t,
      label: day
        ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(d)
        : `${d.toISOString().slice(11, 13)}:00`,
    });
  }
  return out;
}

function nearest(ds: Decision[], t: number): number {
  let lo = 0;
  let hi = ds.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ds[mid].at < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(ds[lo - 1].at - t) <= Math.abs(ds[lo].at - t)) return lo - 1;
  return lo;
}

export function RecordStrip({
  inst,
  name,
  from,
  to,
}: {
  inst: InstanceRecord;
  name: string;
  from: number;
  to: number;
}) {
  const rows = inst.rows;
  const helpId = useId();
  const svg = useRef<SVGSVGElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  function measure() {
    const el = frame.current;
    if (!el) return;
    setEdges({ before: el.scrollLeft > 4, after: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  }
  const latest = useMemo<Cursor | null>(() => {
    // Start on the most recent decision of the deployment, whichever asset it was.
    let best: Cursor | null = null;
    rows.forEach((r, row) => {
      const i = r.decisions.length - 1;
      if (i >= 0 && (!best || r.decisions[i].at > rows[best.row].decisions[best.i].at)) best = { row, i };
    });
    return best;
  }, [rows]);
  const [cursor, setCursor] = useState<Cursor | null>(latest);
  // On a narrow screen the strip scrolls in its frame. Open it once with the latest decision in view, a
  // quarter in from the right edge: a deployment that decides rarely would otherwise open on empty time.
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    if (latest) {
      const x = ((rows[latest.row].decisions[latest.i].at - from) / (to - from)) * 0.985 * el.scrollWidth;
      el.scrollLeft = x - el.clientWidth * 0.75;
    } else el.scrollLeft = el.scrollWidth;
    measure();
    // Only on mount: later scrolling belongs to the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sel = cursor ? rows[cursor.row]?.decisions[cursor.i] : undefined;
  const total = rows.reduce((n, r) => n + r.decisions.length, 0);
  const height = rows.length * ROW + AXIS;
  const ticks = axisTicks(from, to);

  function pick(clientX: number, clientY: number) {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const row = Math.min(rows.length - 1, Math.max(0, Math.floor((clientY - box.top) / ROW)));
    const ds = rows[row].decisions;
    if (!ds.length) return;
    const t = from + ((clientX - box.left) / (box.width * 0.985)) * (to - from);
    setCursor({ row, i: nearest(ds, t) });
  }

  function onKey(e: React.KeyboardEvent) {
    if (!cursor) return;
    const ds = rows[cursor.row].decisions;
    let next: Cursor | null = null;
    if (e.key === "ArrowLeft") next = { row: cursor.row, i: Math.max(0, cursor.i - 1) };
    if (e.key === "ArrowRight") next = { row: cursor.row, i: Math.min(ds.length - 1, cursor.i + 1) };
    if (e.key === "Home") next = { row: cursor.row, i: 0 };
    if (e.key === "End") next = { row: cursor.row, i: ds.length - 1 };
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const step = e.key === "ArrowUp" ? -1 : 1;
      for (let row = cursor.row + step; row >= 0 && row < rows.length; row += step) {
        if (rows[row].decisions.length) {
          next = { row, i: nearest(rows[row].decisions, ds[cursor.i].at) };
          break;
        }
      }
    }
    if (next) {
      e.preventDefault();
      setCursor(next);
      // Keep the chosen decision in view when the strip is wider than its frame.
      const el = frame.current;
      if (el && el.scrollWidth > el.clientWidth) {
        const x = ((rows[next.row].decisions[next.i].at - from) / (to - from)) * 0.985 * el.scrollWidth;
        if (x < el.scrollLeft + 16 || x > el.scrollLeft + el.clientWidth - 16) el.scrollLeft = x - el.clientWidth / 2;
      }
    }
  }

  if (total === 0) {
    return (
      <p className="border border-divider p-4 text-body text-text-muted">
        No decision from this deployment in this range.{" "}
        {inst.recorded
          ? "The recorder writes one for every asset about every 15 minutes, so this means the recorder has not run."
          : "It decides only when a replay is recorded or a pool borrows through it."}
      </p>
    );
  }

  return (
    <div>
      <div className="grid grid-cols-[3.5rem_minmax(0,1fr)]">
        <ul aria-hidden="true" className="border-r border-divider">
          {rows.map((r) => (
            <li key={r.asset} style={{ height: ROW }} className="flex items-center font-mono text-label uppercase wdth-data text-text-muted">
              {r.asset}
            </li>
          ))}
        </ul>
        <div className="relative min-w-0">
        <div
          ref={frame}
          role="group"
          tabIndex={0}
          aria-label={`${name}: ${total} decisions. Use the arrow keys to move between them.`}
          aria-describedby={helpId}
          onKeyDown={onKey}
          onScroll={measure}
          className="overflow-x-auto overscroll-x-contain outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-surface"
        >
          <svg
            ref={svg}
            role="img"
            aria-label={`Decision strips for ${rows.map((r) => r.asset).join(", ")}`}
            width="100%"
            height={height}
            className="block min-w-[36rem] touch-pan-x select-none"
            onPointerMove={(e) => e.pointerType === "mouse" && pick(e.clientX, e.clientY)}
            onPointerDown={(e) => pick(e.clientX, e.clientY)}
          >
            <defs>
              <pattern id={`${helpId}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" strokeWidth="1" className="stroke-divider" />
              </pattern>
            </defs>
            {rows.map((r, row) => (
              <line key={r.asset} x1="0" x2="100%" y1={row * ROW + ROW / 2} y2={row * ROW + ROW / 2} strokeWidth="1" className="stroke-divider" />
            ))}
            {inst.gaps.map((g) => (
              <g key={g.from}>
                <rect x={pctOf(g.from, from, to)} width={pctOf(from + (g.to - g.from), from, to)} y="0" height={rows.length * ROW} fill={`url(#${helpId}-hatch)`} className="fill-surface" />
                <rect x={pctOf(g.from, from, to)} width={pctOf(from + (g.to - g.from), from, to)} y="0" height={rows.length * ROW} fill={`url(#${helpId}-hatch)`} />
              </g>
            ))}
            {ticks.map((k) => (
              <g key={k.t}>
                <line x1={pctOf(k.t, from, to)} x2={pctOf(k.t, from, to)} y1={rows.length * ROW} y2={rows.length * ROW + 6} strokeWidth="1" className="stroke-border" />
                <text x={pctOf(k.t, from, to)} y={rows.length * ROW + 20} textAnchor="middle" className="fill-text-muted font-mono text-[12px]">
                  {k.label}
                </text>
              </g>
            ))}
            {rows.map((r, row) =>
              r.decisions.map((d, i) => {
                const tone = VERDICT_TONE[d.verdict];
                const refused = d.verdict !== "Agreed";
                const overruled = d.legs.some((l) => l.status === "Overruled");
                const h = refused ? 26 : 14;
                const y = row * ROW + (ROW - h) / 2;
                const on = cursor?.row === row && cursor.i === i;
                return (
                  <g key={`${d.tx}-${i}`}>
                    <svg x={pctOf(d.at, from, to)} y={y} width={TICK} height={h} overflow="visible">
                      <rect x={-TICK / 2} y="0" width={TICK} height={h} className={FILL[tone]} />
                      {on && <rect x={-TICK / 2 - 3} y="-3" width={TICK + 6} height={h + 6} fill="none" strokeWidth="1.5" className="stroke-text" />}
                    </svg>
                    {overruled && (
                      <svg x={pctOf(d.at, from, to)} y={row * ROW + 1} width="8" height="8" overflow="visible">
                        <path d="M0 0.5 4 7.5H-4Z" className={FILL.wide} />
                      </svg>
                    )}
                  </g>
                );
              }),
            )}
            {inst.gaps.map((g) => {
              // The strip is never narrower than 36rem, so these shares always fit their text.
              const share = (g.to - g.from) / (to - from);
              const what = g.lead ? "before the first decision" : "no record";
              const label = share > 0.36 ? `${what} · ${duration(g.to - g.from)}` : share > 0.16 ? duration(g.to - g.from) : null;
              return label ? (
                <text
                  key={`l${g.from}`}
                  x={pctOf(g.from + (g.to - g.from) / 2, from, to)}
                  y={ROW / 2 + 4}
                  textAnchor="middle"
                  className="fill-text-muted font-mono text-[12px]"
                  style={{ paintOrder: "stroke", stroke: "var(--color-surface)", strokeWidth: 6 }}
                >
                  {label}
                </text>
              ) : null;
            })}
            {sel && (
              <line x1={pctOf(sel.at, from, to)} x2={pctOf(sel.at, from, to)} y1="0" y2={rows.length * ROW} strokeWidth="1" strokeDasharray="2 3" className="stroke-text-muted" />
            )}
          </svg>
        </div>
          {/* When the strip is wider than its frame, a fade marks the edge that hides more of the record. */}
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-linear-to-r from-surface to-transparent transition-opacity duration-150 motion-reduce:transition-none ${edges.before ? "opacity-100" : "opacity-0"}`}
          />
          <div
            aria-hidden
            className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-linear-to-l from-surface to-transparent transition-opacity duration-150 motion-reduce:transition-none ${edges.after ? "opacity-100" : "opacity-0"}`}
          />
        </div>
      </div>
      {(edges.before || edges.after) && (
        <p aria-hidden className="mt-2 flex justify-between pl-14 font-mono text-label uppercase wdth-data text-text-muted">
          <span>{edges.before && "← Earlier"}</span>
          <span>{edges.after && "Later →"}</span>
        </p>
      )}
      <p id={helpId} className="sr-only">
        Left and right move to the previous or next decision for this asset; up and down change asset; Home and End go
        to the first and last.
      </p>
      {sel && cursor && <Readout d={sel} asset={rows[cursor.row].asset} />}
    </div>
  );
}

function Readout({ d, asset }: { d: Decision; asset: string }) {
  const tone = VERDICT_TONE[d.verdict];
  const legs = legViews({ readAt: d.at, toleranceBps: d.toleranceBps, verdict: d.verdict }, d.legs);
  const price = d.verdict === "Agreed" ? priceParts(d.price) : null;
  return (
    <div aria-live="polite" className="mt-4 border-t border-divider pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className={`inline-flex items-center gap-2 font-mono text-body uppercase wdth-data ${TEXT[tone]}`}>
          <StateMark tone={tone} />
          {asset} · {VERDICT_WORD[d.verdict]}
          {price && (
            <span className="text-text">
              {" "}
              · {price.full} USD
            </span>
          )}
        </p>
        <p className="font-mono text-label wdth-data text-text-muted">
          {utcDateTime(d.at)} · ledger {d.ledger.toLocaleString("en-US")} ·{" "}
          <a className="inline-flex min-h-11 items-center underline decoration-border underline-offset-4 hover:text-text" href={`${net.explorer}/tx/${d.tx}`}>
            transaction {d.tx.slice(0, 8)}…
          </a>
        </p>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 sm:gap-6">
        {legs.map((l) => (
          <LegReadout key={l.network} leg={l} />
        ))}
      </div>
    </div>
  );
}
