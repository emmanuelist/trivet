import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LEG_TONE, legWord, VERDICT_TONE, VERDICT_WORD } from "@/components/level/model";
import { StateMark, TEXT } from "@/components/level/parts";
import { RecordStrip } from "@/components/record/record-strip";
import { shortAddress, utcDateTime, utcTime } from "@/lib/format";
import net from "@/lib/network.json";
import { RANGES, readRecord, streaks, type InstanceKey, type Range, type Streak } from "@/lib/record";
import { NETWORK_NAME, NETWORKS } from "@/lib/trivet-types";

export const metadata: Metadata = {
  title: "Record",
  description:
    "Every decision Trivet made on Stellar testnet, refusals included, read back from the chain: each verdict with the three readings behind it and its transaction.",
};

const CLAIM = "Every price and every refusal, on chain.";

const INSTANCE: Record<InstanceKey, { name: string; note: string }> = {
  standard: {
    name: "Standard",
    note: "Prices the testnet Blend pool. Its freshness windows follow each feed's own update rate.",
  },
  strict: {
    name: "Strict",
    note: "The same sources and rule with every freshness window at 10 minutes. Two of the feeds update less often than that, so it often refuses: refusals on live data, on purpose.",
  },
  replay: {
    name: "Replay",
    note: "ReplayFeed in Reflector's slot. It decides when a replay is recorded or a pool borrows through it, not on a schedule.",
  },
  replayTwo: {
    name: "Replay, Chainlink out",
    note: "ReplayFeed in Reflector's slot, and Chainlink held to a 10-minute window it is usually older than, so only two networks count. When the replayed jump arrives the two disagree, and it refuses. It decides when a replay is recorded, not on a schedule.",
  },
};

const RANGE_WORD: Record<Range, string> = { "24h": "24 hours", "7d": "7 days" };

export default function RecordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-16">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:gap-x-16">
        <div>
          <p className="font-mono text-label uppercase wdth-data text-text-muted">The record, from testnet events</p>
          <h1 className="mt-3 max-w-[8.3em] pb-2 font-display md:max-w-[8.1em] xl:max-w-[7.7em] text-display font-bold uppercase wdth-display text-balance">
            {CLAIM}
          </h1>
          <p className="mt-6 max-w-measure text-lede text-pretty text-text-muted">
            Each time Trivet decides, it emits an event with the verdict and all three readings. A refused borrow is
            reverted with its event, so a recorder calls <code className="font-mono text-[0.9em]">record</code> for every
            asset about every 15 minutes to keep refusals on chain. This page reads every event back from Stellar
            testnet.
          </p>
        </div>
        <Suspense fallback={<div aria-hidden="true" className="h-72 border border-divider bg-surface-raised lg:self-end" />}>
          <Totals searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<RecordShape />}>
        <RecordBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function RecordBody({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const range = await rangeOf(searchParams);
  const view = await readRecord(range);

  return (
    <>
      {view.ok ? (
        <>
          <Key />
          {view.instances.map((inst) => (
            <section key={inst.key} aria-labelledby={`i-${inst.key}`} className="mt-14">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 id={`i-${inst.key}`} className="font-display text-h2 font-bold uppercase wdth-display">
                  {INSTANCE[inst.key].name}
                </h2>
                <a
                  className="inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data text-text-muted underline decoration-border underline-offset-4 hover:text-text"
                  href={`${net.explorer}/contract/${inst.contract}`}
                >
                  Trivet {shortAddress(inst.contract)}
                </a>
              </div>
              <p className="mt-1 mb-5 max-w-measure text-body text-pretty text-text-muted">{INSTANCE[inst.key].note}</p>
              <RecordStrip inst={inst} name={INSTANCE[inst.key].name} from={view.from} to={view.to} />
            </section>
          ))}
          <Log entries={streaks(view.instances)} range={range} />
          <p className="mt-12 border-t border-divider pt-4 font-mono text-label wdth-data text-text-muted">
            Read {utcDateTime(view.to)} · ledger {view.ledger.toLocaleString("en-US")} · Level events from Soroban RPC
            getEvents on {net.network}, which keeps ledgers from {view.oldestRetained.toLocaleString("en-US")} on (about
            seven days).
          </p>
        </>
      ) : (
        <div role="alert" className="mt-10 border border-wide p-5">
          <h2 className="font-display text-h3 font-bold uppercase wdth-display text-wide">Testnet did not answer</h2>
          <p className="mt-2 text-body text-text-muted">
            The record could not be read at {utcTime(view.attemptedAt)}: {view.error}. Nothing is shown in its place.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-mono text-label uppercase wdth-data">
            <Link className="inline-flex min-h-11 items-center underline decoration-border underline-offset-4 hover:text-text" href={`/record?range=${range}`}>
              Try again
            </Link>
            <a className="inline-flex min-h-11 items-center underline decoration-border underline-offset-4 hover:text-text" href={`${net.explorer}/contract/${net.trivet}`}>
              The events on the explorer
            </a>
          </p>
        </div>
      )}
    </>
  );
}

function RangeSwitch({ range }: { range: Range }) {
  return (
    <nav aria-label="Range" className="flex items-stretch">
      {(Object.keys(RANGES) as Range[]).map((r) => (
        <Link
          key={r}
          href={r === "24h" ? "/record" : `/record?range=${r}`}
          aria-current={r === range ? "page" : undefined}
          scroll={false}
          className="flex min-h-11 items-center whitespace-nowrap border-l border-divider px-3 font-mono text-small uppercase wdth-data text-text-muted hover:text-text aria-[current=page]:text-text aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)] sm:px-4"
        >
          {RANGE_WORD[r]}
        </Link>
      ))}
    </nav>
  );
}

async function rangeOf(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<Range> {
  return (await searchParams).range === "7d" ? "7d" : "24h";
}

/** The range's totals at a glance, beside the claim: what was decided, refused and overruled. */
async function Totals({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const range = await rangeOf(searchParams);
  const view = await readRecord(range);
  const all = view.ok ? view.instances.flatMap((i) => i.rows.flatMap((r) => r.decisions)) : [];
  const count = (ds: typeof all, v: string) => ds.filter((d) => d.verdict === v).length;
  const overruled = (ds: typeof all) => ds.reduce((k, d) => k + d.legs.filter((l) => l.status === "Overruled").length, 0);
  const latest = view.ok ? streaks(view.instances).find((s) => s.verdict !== "Agreed") : undefined;
  const figures = [
    { word: "Decisions", sub: "", n: all.length, tone: null },
    { word: "Refused", sub: "· stale", n: count(all, "RefusedStale"), tone: "stale" as const },
    { word: "Refused", sub: "· wide", n: count(all, "RefusedWide"), tone: "wide" as const },
    { word: "Readings", sub: "overruled", n: overruled(all), tone: "wide" as const },
  ];
  return (
    <section aria-labelledby="totals" className="border border-divider bg-surface-raised lg:self-end">
      <div className="flex items-stretch border-b border-divider">
        <h2 id="totals" className="flex items-center whitespace-nowrap px-4 font-mono text-label uppercase wdth-data text-text-muted sm:px-5">
          <span className="sr-only sm:not-sr-only">On chain,&nbsp;</span>Last
        </h2>
        <RangeSwitch range={range} />
      </div>
      {view.ok ? (
        <div className="p-5">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4">
            {figures.map((f) => (
              <div key={`${f.word}${f.sub}`}>
                <dt className={`min-h-[2lh] font-mono text-label uppercase wdth-data ${f.tone ? TEXT[f.tone] : "text-text-muted"}`}>
                  <span className="inline-flex items-center gap-1.5">
                    {f.tone && <StateMark tone={f.tone} size={8} />}
                    {f.word}
                  </span>{" "}
                  <span className="whitespace-nowrap">{f.sub}</span>
                </dt>
                <dd className={`mt-1 font-display text-h1 font-bold tabular-nums wdth-display ${f.tone && f.n > 0 ? TEXT[f.tone] : ""}`}>
                  {f.n.toLocaleString("en-US")}
                </dd>
              </div>
            ))}
          </dl>
          <table className="mt-5 w-full border-t border-divider font-mono text-label wdth-data text-text-muted tabular-nums">
            <caption className="sr-only">By deployment</caption>
            <thead>
              <tr>
                <th scope="col" className="pt-3 pb-1 text-left font-normal">
                  <span className="sr-only">Deployment</span>
                </th>
                <th scope="col" className="pt-3 pb-1 pl-4 text-right font-normal">Decided</th>
                <th scope="col" className="pt-3 pb-1 pl-4 text-right font-normal">Refused</th>
                <th scope="col" className="pt-3 pb-1 pl-4 text-right font-normal">Overruled</th>
              </tr>
            </thead>
            <tbody>
              {view.instances.map((inst) => {
                const ds = inst.rows.flatMap((r) => r.decisions);
                return (
                  <tr key={inst.key}>
                    <th scope="row" className="py-0.5 text-left font-normal text-text">
                      {INSTANCE[inst.key].name}
                    </th>
                    <td className="py-0.5 pl-4 text-right">{ds.length}</td>
                    <td className="py-0.5 pl-4 text-right">{count(ds, "RefusedStale") + count(ds, "RefusedWide")}</td>
                    <td className="py-0.5 pl-4 text-right">{overruled(ds)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {latest && (
            <p className="mt-4 font-mono text-label wdth-data">
              <span className="text-text-muted">Latest refusal </span>
              {utcTime(latest.last.at)} · {INSTANCE[latest.instance].name} · {latest.asset} ·{" "}
              <a
                className="inline-flex min-h-11 items-center underline decoration-border underline-offset-4 hover:text-text"
                href={`${net.explorer}/tx/${latest.last.tx}`}
              >
                transaction {latest.last.tx.slice(0, 8)}…
              </a>
            </p>
          )}
        </div>
      ) : (
        <p className="p-5 text-body text-text-muted">Testnet did not answer; the reason and a way to retry are below.</p>
      )}
    </section>
  );
}

const LOG_LIMIT = 40;

/** Disagreements first, all of them; refusals for stale readings, which are routine on the strict deployment, folded below. */
function Log({ entries, range }: { entries: Streak[]; range: Range }) {
  const apart = entries.filter((s) => s.verdict !== "RefusedStale");
  const stale = entries.filter((s) => s.verdict === "RefusedStale");
  const staleCount = stale.reduce((n, s) => n + s.count, 0);
  const shownStale = stale.slice(0, LOG_LIMIT);
  return (
    <section aria-labelledby="log" className="mt-16 border-t border-divider pt-8">
      <h2 id="log" className="font-display text-h2 font-bold uppercase wdth-display">
        What was refused or overruled
      </h2>
      <p className="mt-2 max-w-measure text-body text-text-muted">
        {entries.length === 0
          ? `Nothing was refused or overruled in the last ${RANGE_WORD[range]}: every decision agreed with all fresh readings.`
          : "Newest first. Decisions in a row with the same verdict and the same three readings' states, with no gap in the record between them, are one entry."}
      </p>
      {entries.length > 0 && (
        <>
          <h3 className="mt-8 font-mono text-label uppercase wdth-data text-text-muted">
            Where the networks disagreed · {apart.length} {apart.length === 1 ? "entry" : "entries"}
          </h3>
          {apart.length === 0 ? (
            <p className="mt-2 max-w-measure text-body text-text-muted">
              No disagreement in the last {RANGE_WORD[range]}: every refusal below was for readings that were too old.
            </p>
          ) : (
            <ol className="mt-3 border-t border-divider">
              {apart.map((s) => (
                <Entry key={`${s.instance}-${s.asset}-${s.last.tx}`} s={s} />
              ))}
            </ol>
          )}
        </>
      )}
      {stale.length > 0 && (
        <details className="group mt-8">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 font-mono text-label uppercase wdth-data text-text-muted hover:text-text [&::-webkit-details-marker]:hidden">
            <span aria-hidden className="inline-block transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none">▸</span>
            Refused because readings were too old · {staleCount} {staleCount === 1 ? "decision" : "decisions"} in {stale.length}{" "}
            {stale.length === 1 ? "entry" : "entries"}
          </summary>
          <p className="mt-2 max-w-measure text-body text-text-muted">
            {staleByInstance(stale)}
            {stale.length > LOG_LIMIT && ` The ${LOG_LIMIT} most recent are listed; the strips above hold every one.`}
          </p>
          <ol className="mt-3 border-t border-divider">
            {shownStale.map((s) => (
              <Entry key={`${s.instance}-${s.asset}-${s.last.tx}`} s={s} />
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

/** Who refused as stale, in words: the strict deployment's 10-minute windows make it the usual source. */
function staleByInstance(stale: Streak[]): string {
  const by = new Map<InstanceKey, number>();
  for (const s of stale) by.set(s.instance, (by.get(s.instance) ?? 0) + s.count);
  const parts = [...by.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${INSTANCE[k].name} deployment ${n}`);
  const strictNote = by.has("strict")
    ? " The strict deployment's 10-minute windows are shorter than two feeds' update rates, so it refuses this way by design."
    : "";
  return `By deployment: ${parts.join(", ")}.${strictNote}`;
}

function Entry({ s }: { s: Streak }) {
  // Colour follows the verdict alone; the overruled reading carries its own mark in the readings column.
  const tone = VERDICT_TONE[s.verdict];
  const what = s.verdict === "Agreed" ? "Agreed, one reading overruled" : VERDICT_WORD[s.verdict];
  return (
    <li
      className="grid gap-x-6 gap-y-2 border-b border-divider py-4 md:grid-cols-[9rem_minmax(0,1fr)_minmax(0,1.4fr)_auto] md:items-baseline"
    >
      <p className="font-mono text-small wdth-data">
        {utcTime(s.last.at)}
        <span className="block text-label text-text-muted">
          {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(s.last.at * 1000))}
          {s.count > 1 && ` · ${s.count} in a row since ${utcTime(s.first.at).replace(" UTC", "")}`}
        </span>
      </p>
      <p className={`inline-flex items-center gap-2 font-mono text-body uppercase wdth-data ${TEXT[tone]}`}>
        <StateMark tone={tone} />
        <span>
          {s.asset} · {what}
          <span className="block text-label normal-case text-text-muted">{INSTANCE[s.instance].name} deployment</span>
        </span>
      </p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-small wdth-data">
        {NETWORKS.map((n, i) => (
          <span key={n} className={`inline-flex items-center gap-1.5 ${TEXT[LEG_TONE[s.statuses[i]]]}`}>
            <StateMark tone={LEG_TONE[s.statuses[i]]} size={7} />
            <span className="text-text-muted">{NETWORK_NAME[n]}</span> {legWord(s.statuses[i], s.verdict).toLowerCase()}
          </span>
        ))}
      </p>
      <a
        className="inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data underline decoration-border underline-offset-4 hover:text-text"
        href={`${net.explorer}/tx/${s.last.tx}`}
        aria-label={`Transaction ${s.last.tx.slice(0, 8)}, ${s.asset}, ${utcTime(s.last.at)}`}
      >
        Transaction {s.last.tx.slice(0, 8)}…
      </a>
    </li>
  );
}

/** How to read the strips, drawn with the strips' own marks. */
function Key() {
  const item = "inline-flex items-center gap-2";
  return (
    <p className="mt-10 flex flex-wrap gap-x-6 gap-y-2 font-mono text-label wdth-data text-text-muted">
      <span className={item}>
        <svg width="3" height="14" aria-hidden="true"><rect width="3" height="14" className="fill-agreed" /></svg>
        One decision, priced
      </span>
      <span className={item}>
        <svg width="3" height="20" aria-hidden="true"><rect width="3" height="20" className="fill-stale" /></svg>
        Tall: refused, in the refusal&rsquo;s colour
      </span>
      <span className={item}>
        <StateMark tone="wide" size={8} />
        A reading overruled
      </span>
      <span className={item}>
        <svg width="18" height="12" aria-hidden="true">
          <pattern id="key-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="6" strokeWidth="1" className="stroke-divider" />
          </pattern>
          <rect width="18" height="12" fill="url(#key-hatch)" />
        </svg>
        No record for longer than 45 min
      </span>
      <span>Point at, tap or arrow through a strip to read any decision.</span>
    </p>
  );
}

function RecordShape() {
  return (
    <div aria-hidden="true" className="mt-12 space-y-14">
      <div className="h-11 border-y border-divider" />
      <div className="h-40 border-b border-divider" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-56 border-t border-divider bg-surface-raised/40" />
      ))}
    </div>
  );
}
