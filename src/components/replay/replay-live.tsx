"use client";

// The replay, followed live: the four recorded rounds, the button that starts them, and the two
// pools side by side with the XLM price each one's oracle gives right now. The server renders
// the first state; this component re-reads /api/replay every 5 s while a replay runs, and every
// 30 s otherwise. A failed read keeps the last good state on screen, labelled with its time.

import { useEffect, useRef, useState, useTransition } from "react";
import { startReplay, type PlayResult } from "@/app/replay/actions";
import { PRIMARY } from "@/components/action";
import { LevelElevation } from "@/components/level/level-elevation";
import { LevelSingle } from "@/components/level/level-single";
import { VERDICT_TONE } from "@/components/level/model";
import { PriceFigure, StateMark } from "@/components/level/parts";
import { duration, priceParts, toNumber, utcDateTime, utcTime } from "@/lib/format";
import { deviationBps, FRESH, median } from "@/lib/legs";
import net from "@/lib/network.json";
import type { FeedPrice, ReplayView } from "@/lib/replay";
import record from "@/lib/replay-record.json";
import { NETWORKS, type LegStatus } from "@/lib/trivet-types";

type Ok = Extract<ReplayView, { ok: true }>;

const COLLATERAL_XLM = 2000;
/** When the recorded rounds were published on mainnet (Reflector timestamps, E-016). */
const RECORDED_AT = [1771718700, 1771719000, 1771719300, 1771719600];

const usd = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function limit(v: Ok, xlm: string | null | undefined, usdc: string | null | undefined) {
  if (!xlm || !usdc || xlm === "0" || usdc === "0") return null;
  return (COLLATERAL_XLM * toNumber(xlm) * v.cXlm * v.lUsdc) / toNumber(usdc);
}

function ratio(round: string, first: string) {
  return Number(BigInt(round) * 1_000_000n / BigInt(first)) / 1_000_000;
}

/**
 * The decision Trivet emitted at the 100.94× round of the 17 Dec replay (E-018), as a level read.
 * The event carries the readings and the verdict; the windows and tolerance are the deployment's,
 * fixed at construction, so they are taken from the live read of the same contract.
 */
function recordedRound(live: Ok["trivet"]["xlm"]): { trivet: Ok["trivet"]["xlm"]; single: FeedPrice } {
  const r = record.round;
  const raw = NETWORKS.map((n) => ({ n, ...r.legs[n], status: r.legs[n].status as LegStatus }));
  const ref = median(raw.filter((l) => FRESH.includes(l.status)).map((l) => BigInt(l.price)));
  return {
    trivet: {
      ...live,
      verdict: "Agreed",
      price: r.price,
      priceTimestamp: r.priceTimestamp,
      readAt: r.readAt,
      ledger: r.ledger,
      reference: ref?.toString() ?? null,
      legs: raw.map((l) => ({
        network: l.n,
        status: l.status,
        price: l.price,
        timestamp: l.timestamp,
        windowS: live.legs.find((x) => x.network === l.n)?.windowS ?? 0,
        deviationBps: ref ? deviationBps(BigInt(l.price), ref) : null,
      })),
    },
    single: { price: r.legs.reflector.price, timestamp: r.legs.reflector.timestamp },
  };
}

export function ReplayLive({ initial }: { initial: ReplayView }) {
  const [view, setView] = useState<Ok | null>(initial.ok ? initial : null);
  const [failedAt, setFailedAt] = useState<string | null>(initial.ok ? null : initial.attemptedAt);
  const skew = useRef<number | null>(null); // local clock minus ledger time, measured at each read
  const [now, setNow] = useState(() => (initial.ok ? initial.readAt : 0));
  const [play, setPlay] = useState<PlayResult | null>(null);
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const running = view?.replay.round != null;

  async function refresh() {
    try {
      const res = await fetch("/api/replay", { cache: "no-store" });
      const next = (await res.json()) as ReplayView;
      if (next.ok) {
        setView(next);
        setFailedAt(null);
        skew.current = Date.now() / 1000 - next.readAt;
      } else {
        setFailedAt(next.attemptedAt);
      }
    } catch {
      setFailedAt(new Date().toISOString());
    }
  }

  // Poll: every 5 s while a replay runs, every 30 s otherwise.
  useEffect(() => {
    timer.current = setTimeout(refresh, running ? 5_000 : 30_000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [view, failedAt, running]);

  // A one-second clock in ledger time, for the countdown.
  useEffect(() => {
    if (!view) return;
    const id = setInterval(() => {
      skew.current ??= Date.now() / 1000 - view.readAt;
      setNow(Math.floor(Date.now() / 1000 - skew.current));
    }, 1_000);
    return () => clearInterval(id);
  }, [view]);

  function onPlay() {
    startTransition(async () => {
      const r = await startReplay();
      setPlay(r);
      await refresh();
    });
  }

  if (!view) {
    return (
      <section aria-labelledby="replay-down" className="border-t-2 border-silent pt-4">
        <h2 id="replay-down" className="font-display text-h2 font-bold uppercase wdth-display">
          Testnet did not answer
        </h2>
        <p className="mt-3 max-w-measure text-body text-text-muted">
          The replay could not be read at {failedAt?.slice(11, 16)} UTC. This page tries again every 30 seconds; the
          contracts are on the explorer meanwhile.
        </p>
        <a
          className="mt-4 inline-flex min-h-11 items-center border border-border px-4 font-mono text-small uppercase wdth-data hover:border-text"
          href={`${net.explorer}/contract/${net.replay.feed}`}
        >
          Open ReplayFeed on the explorer
        </a>
      </section>
    );
  }

  const v = view;
  const first = v.rounds[0];
  const round = v.replay.round;
  const ends = v.replay.ends;
  const holdFrom = v.replay.started != null ? v.replay.started + v.step * (v.rounds.length - 1) : null;
  const left = running && ends ? Math.max(0, ends - now) : 0;

  // While a replay runs the pools show the live reads; otherwise they show the recorded 100.94× round,
  // where the two pools differ, and the live prices follow in one line below.
  const rec = running ? null : recordedRound(v.trivet.xlm);
  const single = rec ? rec.single : v.single.xlm;
  const trivet = rec ? rec.trivet : v.trivet.xlm;
  const shownAt = rec ? record.round.readAt : v.readAt;
  const singleLimit = rec ? null : limit(v, single?.price, v.single.usdc?.price);
  const trivetLimit = rec
    ? null
    : limit(v, trivet.verdict === "Agreed" ? trivet.price : null, v.trivet.usdc.verdict === "Agreed" ? v.trivet.usdc.price : null);
  const tol = 1 + trivet.toleranceBps / 10_000;
  const poisoned =
    single && trivet.verdict === "Agreed" && toNumber(single.price) > toNumber(trivet.price) * tol;
  const times = singleLimit && trivetLimit ? singleLimit / trivetLimit : null;

  return (
    <div className="space-y-12">
      {/* ------------------------------------------------ the console */}
      <section aria-labelledby="console" className="border border-divider bg-surface-raised p-4 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div aria-live="polite">
            <h2 id="console" className="font-display text-h3 font-bold uppercase wdth-display">
              {running
                ? round != null && round >= 2
                  ? `Replaying round ${round + 1} of 4: the 100.94× round`
                  : `Replaying round ${(round ?? 0) + 1} of 4`
                : "No replay running"}
            </h2>
            <p className="mt-1 max-w-measure text-small text-text-muted">
              {running
                ? `Held until ${utcTime(ends ?? 0)} (${duration(left)} left). Anyone can watch; only one replay runs at a time.`
                : `ReplayFeed is passing Reflector's XLM price through unchanged. Starting the replay sends one testnet transaction: the four recorded rounds follow ${duration(v.step)} apart, so the 100.94× round arrives ${duration(v.step * 2)} in, and the feed then holds it for ${duration(v.hold)}, for everyone.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onPlay}
            disabled={running || pending}
            className={PRIMARY}
          >
            {pending ? "Signing on testnet…" : running ? "Replay running" : "Replay 22 Feb 2026"}
          </button>
        </div>

        {play && (
          <p role="status" className={`mt-3 font-mono text-label wdth-data ${play.ok ? "text-text" : "text-danger"}`}>
            {play.ok ? (
              <>
                Started in ledger {play.ledger.toLocaleString("en-US")} ·{" "}
                <a className="underline underline-offset-4" href={`${net.explorer}/tx/${play.hash}`}>
                  transaction {play.hash.slice(0, 8)}…
                </a>
              </>
            ) : (
              <>Not started: {play.message}</>
            )}
          </p>
        )}

        <ol className="mt-6 grid grid-cols-2 gap-px bg-divider sm:grid-cols-5" aria-label="The recorded rounds">
          {v.rounds.map((r, i) => {
            const x = ratio(r, first);
            const bad = x > 2;
            const state = !running ? "idle" : round === i ? "now" : round != null && i < round ? "done" : "next";
            return (
              <li
                key={i}
                aria-current={state === "now" ? "step" : undefined}
                className={`bg-surface-raised p-3 ${state === "now" ? (bad ? "outline-2 -outline-offset-2 outline-wide" : "outline-2 -outline-offset-2 outline-accent") : ""}`}
              >
                <p className="font-mono text-label uppercase wdth-data text-text-muted">
                  Round {i + 1} · {utcTime(RECORDED_AT[i])}
                </p>
                <p className={`mt-1 font-display text-h3 font-bold wdth-display ${bad ? "text-wide" : "text-text"}`}>
                  ×{x >= 10 ? x.toFixed(2) : x.toFixed(4)}
                </p>
                <p className={`font-mono text-label wdth-data ${bad ? "text-wide" : "text-text-muted"}`}>
                  {bad ? "poisoned" : "normal"}
                  {state === "now" ? " · now" : state === "done" ? " · done" : ""}
                </p>
              </li>
            );
          })}
          <li className="col-span-2 bg-surface-raised p-3 sm:col-span-1">
            <p className="font-mono text-label uppercase wdth-data text-text-muted">Then held</p>
            <p className="mt-1 font-display text-h3 font-bold wdth-display">{duration(v.hold)}</p>
            <p className="font-mono text-label wdth-data text-text-muted">
              {running && holdFrom && now >= holdFrom ? `${duration(left)} left` : "at the last round"}
            </p>
          </li>
        </ol>
        <p className="mt-3 font-mono text-label wdth-data text-text-muted">
          Ratios of Reflector&rsquo;s four USTRY rounds on 22 Feb 2026 (mainnet ledger 61,340,384), applied to the live
          XLM price. Recorded five minutes apart; replayed one a minute.
        </p>
      </section>

      {/* ------------------------------------------------ the two pools */}
      <section aria-labelledby="pools">
        <h2 id="pools" className={rec ? "font-display text-h2 font-bold uppercase wdth-display" : "sr-only"}>
          {rec ? "The two pools at the 100.94× round" : "The two pools, now"}
        </h2>
        {rec && (
          <p className="mt-2 mb-8 font-mono text-label wdth-data text-text-muted">
            Recorded {utcDateTime(record.round.readAt)} · ledger {record.round.ledger.toLocaleString("en-US")} ·{" "}
            <a className="underline decoration-border underline-offset-4 hover:text-text" href={`${net.explorer}/tx/${record.round.tx}`}>
              decision {record.round.tx.slice(0, 8)}…
            </a>{" "}
            · drawn from the event Trivet emitted. Start a replay to watch it happen live.
          </p>
        )}
        {rec && single && (
          <p className="-mt-4 mb-8 max-w-measure text-body text-pretty text-text-muted">
            At this round ReplayFeed multiplies Reflector&rsquo;s live XLM price by 100.94, the jump Reflector&rsquo;s USTRY price
            made on 22 Feb. Reflector&rsquo;s own price sat slightly apart from the price the other two agreed on, so the one
            feed&rsquo;s reading came to {(toNumber(single.price) / toNumber(trivet.price)).toFixed(2)}× Trivet&rsquo;s price.
          </p>
        )}
        {/* Under 1024 px the two pools stack far apart; this pair keeps them side by side. */}
        <dl className="mb-10 grid grid-cols-2 gap-px border border-divider bg-divider lg:hidden" aria-label="The two pools side by side">
          {[
            { name: "One feed", price: single?.price ?? null, tone: poisoned ? "wide" : "leg" },
            { name: "Trivet", price: trivet.verdict === "Agreed" ? trivet.price : null, tone: VERDICT_TONE[trivet.verdict] },
          ].map((p) => (
            <div key={p.name} className="bg-surface p-3">
              <dt className="font-mono text-label uppercase wdth-data text-text-muted">{p.name}</dt>
              <dd className={`mt-1 inline-flex items-center gap-1.5 font-mono text-body wdth-data ${p.tone === "wide" ? "text-wide" : "text-text"}`}>
                <StateMark tone={p.tone as "wide" | "leg" | "agreed" | "stale"} size={8} />
                {p.price ? priceParts(p.price).full : "no price"}
              </dd>
              <dd className="mt-1 font-mono text-label wdth-data text-text-muted">
                {p.price ? `2,000 XLM = ${usd.format(COLLATERAL_XLM * toNumber(p.price))} USD` : "the borrow reverts"}
              </dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <article aria-labelledby="pool-single" className="min-w-0">
            <header className="border-b border-divider pb-3">
              <h3 id="pool-single" className="font-display text-h2 font-bold uppercase wdth-display">
                One feed
              </h3>
              <p className="mt-1 text-body text-text-muted">
                A Blend pool priced by ReplayFeed alone: one source, passed through, as on 22 Feb.
              </p>
            </header>
            <p
              className={`mt-6 inline-flex items-center gap-2 border px-3 py-1.5 font-mono text-small uppercase wdth-data ${poisoned ? "border-wide text-wide" : "border-leg text-leg"}`}
            >
              <StateMark tone={poisoned ? "wide" : "leg"} />
              {poisoned ? `${(toNumber(single!.price) / toNumber(trivet.price)).toFixed(2)}× Trivet’s price` : "passing Reflector through"}
            </p>
            <PriceFigure
              price={single ? priceParts(single.price) : null}
              asset="XLM"
              className={`mt-4 text-[clamp(3.5rem,2.4rem+4.5vw,6.5rem)] ${poisoned ? "text-wide" : ""}`}
            />
            {rec ? (
              <Worth price={single?.price ?? null} tone={poisoned ? "wide" : "leg"} />
            ) : (
              <Limit value={singleLimit} tone={poisoned ? "wide" : "leg"} cXlm={v.cXlm} lUsdc={v.lUsdc} />
            )}
            <div className="mt-6">
              <LevelSingle
                price={single?.price ?? null}
                reference={trivet.verdict === "Agreed" ? trivet.price : null}
                toleranceBps={trivet.toleranceBps}
                label={
                  single
                    ? `One reading, ${priceParts(single.price).full} USD${poisoned ? `, ${(toNumber(single.price) / toNumber(trivet.price)).toFixed(2)} times Trivet's price` : ""}, and nothing to check it against.`
                    : "The one feed returned no price."
                }
              />
            </div>
            <div className={`mt-2 border-t-2 pt-3 ${poisoned ? "border-wide" : "border-leg"}`}>
              <h4 className="font-sans text-body font-semibold">ReplayFeed</h4>
              <p className="mt-1 font-mono text-small wdth-data">
                {single ? priceParts(single.price).full : "no reading"}
                <span className="ml-2 text-text-muted">
                  {single ? `${duration(Math.max(0, shownAt - single.timestamp))} old` : ""}
                </span>
              </p>
              <p className="mt-1.5 font-mono text-label wdth-data text-text-muted">
                The pool takes this reading as the price. Nothing else is read.
              </p>
            </div>
          </article>

          <article aria-labelledby="pool-trivet" className="min-w-0">
            <header className="border-b border-divider pb-3">
              <h3 id="pool-trivet" className="font-display text-h2 font-bold uppercase wdth-display">
                Trivet
              </h3>
              <p className="mt-1 text-body text-text-muted">
                A Blend pool priced by Trivet, with ReplayFeed in Reflector&rsquo;s slot beside RedStone and Chainlink.
              </p>
            </header>
            <div className="mt-6">
              <LevelElevation
                read={{ ...trivet, legNames: { reflector: "ReplayFeed (Reflector’s slot)" } }}
                afterPrice={
                  rec ? (
                    <Worth price={trivet.price} tone="agreed" />
                  ) : (
                    <Limit value={trivetLimit} tone="agreed" cXlm={v.cXlm} lUsdc={v.lUsdc} />
                  )
                }
              />
            </div>
          </article>
        </div>

        <p className="mt-10 border-t-2 border-divider pt-4 font-display text-h3 font-bold uppercase wdth-display" aria-live="polite">
          {rec && single
            ? `At that round the one-feed pool valued the same 2,000 XLM at ${(toNumber(single.price) / toNumber(trivet.price)).toFixed(2)}× Trivet's price.`
            : times && times > 1.5
              ? `The one-feed pool would lend ${times.toFixed(1)}× as much against the same 2,000 XLM.`
              : "Both pools value 2,000 XLM the same way right now."}
        </p>
        {rec && (
          <p className="mt-3 font-mono text-small wdth-data">
            <span className="text-text-muted">Now, live · </span>
            one feed {v.single.xlm ? priceParts(v.single.xlm.price).full : "no reading"}
            <span className="text-text-muted"> · </span>
            Trivet {v.trivet.xlm.verdict === "Agreed" ? priceParts(v.trivet.xlm.price).full : "no price"} USD
          </p>
        )}
        <p className="mt-2 font-mono text-label wdth-data text-text-muted">
          Live read {utcTime(v.readAt)} · ledger {v.ledger.toLocaleString("en-US")}
          {failedAt ? ` · testnet did not answer at ${failedAt.slice(11, 16)} UTC; showing the last read` : ""}
          {" · "}
          {running ? "re-read every 5 s while the replay runs" : "re-read every 30 s"}
        </p>
      </section>
    </div>
  );
}

/** What the collateral is worth at a given XLM price: for the recorded round, which has no USDC read. */
function Worth({ price, tone }: { price: string | null; tone: "wide" | "agreed" | "leg" }) {
  return (
    <dl className="mt-6 border-t border-divider pt-3">
      <dt className="font-mono text-label uppercase wdth-data text-text-muted">
        {COLLATERAL_XLM.toLocaleString("en-US")} XLM valued at
      </dt>
      <dd className={`mt-1 font-display text-h1 font-bold wdth-display ${tone === "wide" ? "text-wide" : "text-text"}`}>
        {price ? `${usd.format(COLLATERAL_XLM * toNumber(price))} USD` : "No price"}
      </dd>
    </dl>
  );
}

function Limit({ value, tone, cXlm, lUsdc }: { value: number | null; tone: "wide" | "agreed" | "leg"; cXlm: number; lUsdc: number }) {
  return (
    <dl className="mt-6 border-t border-divider pt-3">
      <dt className="font-mono text-label uppercase wdth-data text-text-muted">
        Borrow limit for {COLLATERAL_XLM.toLocaleString("en-US")} XLM · computed
      </dt>
      <dd className={`mt-1 font-display text-h1 font-bold wdth-display ${tone === "wide" ? "text-wide" : "text-text"}`}>
        {value === null ? "No price: the borrow reverts" : `${usd.format(value)} USDC`}
      </dd>
      <dd className="mt-1 font-mono text-label wdth-data text-text-muted">
        XLM × price × {cXlm} collateral factor × {lUsdc} liability factor ÷ USDC price, from the pool&rsquo;s own
        factors
      </dd>
    </dl>
  );
}
