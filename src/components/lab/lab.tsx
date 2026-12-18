"use client";

// The Lab: Trivet's real rule (aggregate.rs compiled to wasm) run in the browser on readings the
// visitor sets. It starts from the live XLM decision, read from testnet on the server, and changes
// only what the visitor changes. Nothing here is sent anywhere.

import { useEffect, useMemo, useState } from "react";
import { LevelElevation } from "@/components/level/level-elevation";
import { countText, VERDICT_TONE, VERDICT_WORD, type Read } from "@/components/level/model";
import { TEXT } from "@/components/level/parts";
import { deviationBps, FRESH, median } from "@/lib/legs";
import { duration, priceParts, toNumber } from "@/lib/format";
import { loadRule, type RuleOutput } from "@/lib/lab-rule";
import { NETWORK_NAME, NETWORKS, type Leg } from "@/lib/trivet-types";

/** Price multipliers in units of 1/100,000: the tolerance edges, larger moves, and 22 Feb's 100.94×. */
const FACTORS = [50_000, 90_000, 98_000, 99_000, 99_600, 99_800, 100_000, 100_200, 100_400, 101_000, 102_000, 110_000, 200_000, 1_000_000, 10_094_000];
const ONE = FACTORS.indexOf(100_000);
const AGES = [10, 60, 300, 600, 900, 1_800, 3_600, 3 * 3_600, 5 * 3_600, 6 * 3_600, 8 * 3_600, 12 * 3_600, 24 * 3_600, 36 * 3_600];
/** Blend rejects a price older than 24 hours; a pool priced by one feed has no other check. */
const BLEND_MAX_AGE = 24 * 3_600;
const COLLATERAL_XLM = 2_000;

type Net = { factor: number; age: number; silent: boolean };
type State = [Net, Net, Net];

export type LabSeed = {
  readAt: number;
  toleranceBps: number;
  windows: number[];
  /** Each network's live reading (price as a decimal string of the 14-decimal integer), or null if silent. */
  live: ({ price: string; ageS: number } | null)[];
  /** The live agreed price, used as the base for a network that was silent. */
  base: string;
  readAtText: string;
};

const nearest = (list: number[], v: number) => list.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(list[best] - v) ? i : best), 0);
const factorText = (f: number) => {
  const pctv = (f - 100_000) / 1_000;
  const x = f / 100_000;
  if (f === 100_000) return "as read";
  return Math.abs(pctv) < 100 ? `${pctv > 0 ? "+" : "−"}${Math.abs(pctv).toFixed(Math.abs(pctv) < 1 ? 1 : 0)}%` : `×${x.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
};

function presets(seed: LabSeed): { id: string; name: string; note: string; state: State }[] {
  const live = seed.live.map((l) => ({ factor: 100_000, age: l?.ageS ?? 60, silent: !l })) as State;
  const fresh = (i: number, factor = 100_000): Net => ({ factor, age: Math.min(live[i].age, 60), silent: false });
  const stale = (i: number): Net => ({ factor: 100_000, age: AGES.find((a) => a > seed.windows[i] * 1.5) ?? 36 * 3_600, silent: false });
  const JUMP = 10_094_000;
  return [
    { id: "live", name: "As read on testnet", note: "The three networks as testnet returned them.", state: live },
    { id: "jump", name: "One network jumps 100×", note: "Reflector passes 22 Feb's 100.94× price; the other two are fresh.", state: [fresh(0, JUMP), fresh(1), fresh(2)] },
    { id: "quiet", name: "One goes quiet", note: "Chainlink returns nothing; the other two still agree.", state: [fresh(0), fresh(1), { factor: 100_000, age: 60, silent: true }] },
    { id: "stale", name: "Two go stale", note: "RedStone and Chainlink stop publishing past their windows.", state: [fresh(0), stale(1), stale(2)] },
    { id: "out-jump", name: "One out, one jumps", note: "Chainlink is stale and Reflector jumps 100×: two fresh readings, far apart.", state: [fresh(0, JUMP), fresh(1), stale(2)] },
    { id: "apart", name: "All three apart", note: "Each network 2% from the next: no two within the tolerance.", state: [fresh(0, 98_000), fresh(1), fresh(2, 102_000)] },
  ];
}

export function Lab({ seed }: { seed: LabSeed }) {
  const all = useMemo(() => presets(seed), [seed]);
  const [state, setState] = useState<State>(all[0].state);
  const [rule, setRule] = useState<((i: Parameters<Awaited<ReturnType<typeof loadRule>>>[0]) => RuleOutput) | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadRule()
      .then((r) => setRule(() => r))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  const inputs = state.map((n, i) => {
    if (n.silent) return null;
    const base = BigInt(seed.live[i]?.price ?? seed.base);
    return { price: (base * BigInt(FACTORS.includes(n.factor) ? n.factor : 100_000)) / 100_000n, timestamp: seed.readAt - Math.round(n.age) };
  });
  const out = rule ? rule({ now: seed.readAt, toleranceBps: seed.toleranceBps, legs: inputs, windows: seed.windows }) : null;
  const read = out ? toRead(seed, out) : null;
  const active = all.find((p) => JSON.stringify(p.state) === JSON.stringify(state))?.id;

  const single = state[0].silent || state[0].age > BLEND_MAX_AGE ? null : inputs[0]!.price;
  const set = (i: number, patch: Partial<Net>) => setState((s) => s.map((n, k) => (k === i ? { ...n, ...patch } : n)) as State);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] lg:grid-rows-[auto_1fr] lg:gap-x-16">
      <section aria-labelledby="scenarios" className="lg:col-start-1 lg:row-start-1">
        <h2 id="scenarios" className="font-mono text-label uppercase wdth-data text-text-muted">
          As read, and five ways a network can fail
        </h2>
        <div role="group" aria-label="Scenarios" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {all.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={active === p.id}
              onClick={() => setState(p.state)}
              className="min-h-11 border border-border px-3 py-2 text-left font-mono text-small uppercase wdth-data text-text-muted hover:border-text hover:text-text aria-pressed:border-accent aria-pressed:text-text"
            >
              {p.name}
            </button>
          ))}
        </div>
        <p className="mt-3 min-h-[3lh] max-w-measure text-body text-pretty text-text-muted sm:min-h-[2lh]" aria-live="polite">
          {all.find((p) => p.id === active)?.note ?? "Your own readings: change any network below."}
        </p>
      </section>

      {/* From 1024 px the level stays in view while the readings below are changed. */}
      <div className="lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        {error ? (
          <div role="alert" className="border border-wide p-5">
            <h2 className="font-display text-h3 font-bold uppercase wdth-display text-wide">The rule did not load</h2>
            <p className="mt-2 text-body text-text-muted">
              The Lab runs Trivet&rsquo;s rule in this browser and shows nothing without it. Reload the page to try again;
              the same rule decides on chain on the{" "}
              <a className="underline decoration-border underline-offset-4 hover:text-text" href="/record">
                record
              </a>
              .
            </p>
            <details className="mt-3 font-mono text-label wdth-data text-text-muted">
              <summary className="inline-flex min-h-11 cursor-pointer items-center">What the browser reported</summary>
              <p className="mt-1 [overflow-wrap:anywhere]">{error}</p>
            </details>
          </div>
        ) : read && out ? (
          <LevelElevation
            read={read}
            tag="Simulated"
            footer={
              <p className="font-mono text-label wdth-data text-text-muted">
                Simulated in this browser by Trivet&rsquo;s rule · starting point read from testnet {seed.readAtText} · no
                transaction
              </p>
            }
          />
        ) : (
          <div className="mx-auto h-[44rem] max-w-[38rem] border-t border-divider pt-4 font-mono text-label wdth-data text-text-muted" aria-busy="true">
            Loading Trivet&rsquo;s rule…
          </div>
        )}
        {out ? <Compare trivet={out} single={single} /> : null}
        <Announce out={out} />
      </div>

      <section aria-labelledby="readings" className="lg:col-start-1 lg:row-start-2">
        <h2 id="readings" className="font-display text-h3 font-bold uppercase wdth-display">
          Set each network&rsquo;s reading
        </h2>
        {out ? (
          <p className="sticky top-0 z-10 -mx-4 mt-3 border-y border-divider bg-surface px-4 py-2 font-mono text-small uppercase wdth-data lg:hidden" aria-hidden="true">
            Trivet: <span className={TEXT[VERDICT_TONE[out.verdict]]}>{VERDICT_WORD[out.verdict]}</span>
            {out.verdict === "Agreed" ? ` · ${priceParts(out.price.toString()).full}` : " · no price"}
          </p>
        ) : null}
        <div className="mt-4 grid gap-6">
          {NETWORKS.map((n, i) => (
            <fieldset key={n} className="border-t border-divider pt-4" disabled={!rule}>
              <legend className="float-left w-full font-sans text-body font-semibold">
                {NETWORK_NAME[n]}{" "}
                <span className="font-mono text-label font-normal uppercase wdth-data text-text-muted">
                  fresh for {duration(seed.windows[i])}
                </span>
              </legend>
              <div className="clear-both grid gap-4 pt-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  <span className="flex justify-between font-mono text-label uppercase wdth-data text-text-muted">
                    Price <output className="text-text">{factorText(state[i].factor)}</output>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={FACTORS.length - 1}
                    value={FACTORS.includes(state[i].factor) ? FACTORS.indexOf(state[i].factor) : ONE}
                    aria-label={`${NETWORK_NAME[n]} price`}
                    aria-valuetext={factorText(state[i].factor)}
                    disabled={state[i].silent}
                    onChange={(e) => set(i, { factor: FACTORS[Number(e.target.value)] })}
                    className="h-11 w-full accent-[var(--color-text)] disabled:opacity-40"
                  />
                </label>
                <label className="grid gap-1">
                  <span className="flex justify-between font-mono text-label uppercase wdth-data text-text-muted">
                    Age <output className={state[i].age > seed.windows[i] ? "text-stale" : "text-text"}>{duration(state[i].age)}</output>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={AGES.length - 1}
                    value={nearest(AGES, state[i].age)}
                    aria-label={`${NETWORK_NAME[n]} age`}
                    aria-valuetext={`${duration(state[i].age)}${state[i].age > seed.windows[i] ? ", past its window" : ""}`}
                    disabled={state[i].silent}
                    onChange={(e) => set(i, { age: AGES[Number(e.target.value)] })}
                    className="h-11 w-full accent-[var(--color-text)] disabled:opacity-40"
                  />
                </label>
              </div>
              <label className="mt-2 inline-flex min-h-11 items-center gap-3 font-mono text-small uppercase wdth-data text-text-muted">
                <input
                  type="checkbox"
                  aria-label={`${NETWORK_NAME[n]} returns nothing`}
                  checked={state[i].silent}
                  onChange={(e) => set(i, { silent: e.target.checked })}
                  // Drawn with the level's own SILENT mark, a dashed circle, so the box reads as part of the instrument.
                  className="grid size-6 shrink-0 cursor-pointer appearance-none place-content-center border border-border bg-surface transition-colors duration-150 before:size-3 before:rounded-full before:border-[1.5px] before:border-dashed before:border-silent before:opacity-0 before:content-[''] checked:border-silent checked:bg-surface-raised checked:before:opacity-100 motion-reduce:transition-none"
                />
                Returns nothing
              </label>
            </fieldset>
          ))}
        </div>
      </section>
    </div>
  );
}

/** What the same readings would do: Trivet's answer beside a pool priced by Reflector alone. */
function Compare({ trivet, single }: { trivet: RuleOutput; single: bigint | null }) {
  const rows = [
    { who: "Trivet", note: "two of three, fresh, within the tolerance", price: trivet.verdict === "Agreed" ? trivet.price : null },
    { who: "One feed", note: "Reflector alone, as a pool with a single source reads it", price: single },
  ];
  return (
    <section aria-labelledby="compare" className="mx-auto mt-10 max-w-[38rem] border-t border-divider pt-5">
      <h2 id="compare" className="font-display text-h3 font-bold uppercase wdth-display">
        {COLLATERAL_XLM.toLocaleString("en-US")} XLM of collateral is worth
      </h2>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.who} className="border-t-2 border-border pt-3">
            <dt className="font-sans text-body font-semibold">
              {r.who} <span className="block font-mono text-label font-normal wdth-data text-text-muted">{r.note}</span>
            </dt>
            <dd className={`mt-2 font-display text-h2 font-bold uppercase wdth-display ${r.price === null ? "text-wide" : ""}`}>
              {r.price === null
                ? "No price"
                : `$${(toNumber(r.price.toString()) * COLLATERAL_XLM).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-measure text-body text-pretty text-text-muted">
        A pool lends against this figure. With no price, Blend reverts the borrow.
      </p>
    </section>
  );
}

/** The rule's output in the shape the level draws, with each leg's distance from the median of the fresh readings. */
function toRead(seed: LabSeed, out: RuleOutput): Read {
  const fresh = out.legs.filter((l) => FRESH.includes(l.status)).map((l) => l.price);
  const ref = median(fresh);
  const legs: Leg[] = NETWORKS.map((n, i) => ({
    network: n,
    status: out.legs[i].status,
    price: out.legs[i].price.toString(),
    timestamp: out.legs[i].timestamp,
    windowS: seed.windows[i],
    deviationBps: ref && out.legs[i].price > 0n ? deviationBps(out.legs[i].price, ref) : null,
  }));
  return {
    ok: true,
    asset: "XLM",
    contract: "",
    verdict: out.verdict,
    price: out.price.toString(),
    priceTimestamp: out.timestamp,
    readAt: seed.readAt,
    ledger: 0,
    toleranceBps: seed.toleranceBps,
    reference: ref?.toString() ?? null,
    legs,
  };
}

/**
 * The verdict for screen readers, said once the readings settle: the visible bar and the drawing
 * change on every slider step, so this waits 400 ms after the last change.
 */
function Announce({ out }: { out: RuleOutput | null }) {
  const text = out
    ? `Trivet: ${VERDICT_WORD[out.verdict]}${out.verdict === "Agreed" ? `, ${priceParts(out.price.toString()).full}` : ", no price"}. ${countText(out.verdict, out.legs.map((l) => l.status))}.`
    : "";
  const [said, setSaid] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSaid(text), 400);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <p className="sr-only" aria-live="polite">
      {said}
    </p>
  );
}
