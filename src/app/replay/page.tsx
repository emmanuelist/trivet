import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PRIMARY } from "@/components/action";
import { StateMark, TEXT } from "@/components/level/parts";
import { ReplayLive } from "@/components/replay/replay-live";
import net from "@/lib/network.json";
import { readReplay } from "@/lib/replay";
import record from "@/lib/replay-record.json";

export const metadata: Metadata = {
  title: "Replay",
  description:
    "The 22 Feb 2026 oracle jump, replayed on Stellar testnet: a pool priced by one feed lends against a 100× price; a pool priced by Trivet keeps the price two networks agree on.",
};

const CLAIM = "One feed passed a 100× price. Trivet overruled it.";

async function Live() {
  await connection(); // the replay moves every minute: read it for each request
  const view = await readReplay();
  return <ReplayLive initial={view} />;
}

/** The result, as written to testnet: what each pool did with the same borrow at 100.94× the price. */
function Outcome() {
  const [, decided, lent, failed] = record.steps;
  const c = record.collateral;
  const usd = (price: string) =>
    new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(c.xlm * Number(price));
  const link = "inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data underline decoration-border underline-offset-4 hover:text-text";
  return (
    <section aria-labelledby="outcome" className="border border-divider bg-surface-raised p-5 sm:p-6">
      <h2 id="outcome" className="font-mono text-label uppercase wdth-data text-balance text-text-muted">
        On chain, {record.date} · the same 5,000 USDC borrow against 2,000 XLM
      </h2>
      <div className="mt-5 grid grid-cols-2 gap-4 sm:gap-6">
        {/* Outcomes are plain numbers named in words: lime and pink stay Trivet's verdicts. */}
        <div className="border-t-2 border-border pt-3">
          <p className="font-mono text-label uppercase wdth-data text-text-muted">One feed</p>
          <p className="mt-2 font-display text-h2 font-bold uppercase wdth-display sm:text-h1">5,000 USDC</p>
          <p className="font-mono text-small uppercase wdth-data">lent</p>
          <p className="mt-2 font-mono text-label uppercase wdth-data text-text-muted">
            on {c.xlm.toLocaleString("en-US")} XLM worth {usd(c.agreedUsd)} USD
          </p>
          <p className="mt-2 hidden text-small text-pretty text-text-muted sm:block">
            ReplayFeed alone valued the collateral at {usd(c.oneFeedUsd)} USD, at {c.oneFeedUsd} USD an XLM.
          </p>
          <a className={link} href={`${net.explorer}/tx/${lent.tx}`}>
            Transaction {lent.tx.slice(0, 8)}…
          </a>
        </div>
        <div className="border-t-2 border-border pt-3">
          <p className="font-mono text-label uppercase wdth-data text-text-muted">Trivet</p>
          <p className="mt-2 font-display text-h2 font-bold uppercase wdth-display sm:text-h1">0 USDC</p>
          <p className="font-mono text-small uppercase wdth-data">lent: the borrow reverted</p>
          <p className="mt-2 inline-flex items-center gap-2 font-mono text-label uppercase wdth-data text-agreed">
            <StateMark tone="agreed" size={8} />
            Agreed at {c.agreedUsd} · jump overruled
          </p>
          <p className="mt-2 hidden text-small text-pretty text-text-muted sm:block">
            RedStone and Chainlink agreed and Reflector&rsquo;s slot was overruled; on that price Blend&rsquo;s health check
            rejected the borrow (InvalidHf).
          </p>
          <span className="flex flex-wrap gap-x-4">
            <a className={link} href={`${net.explorer}/tx/${failed.tx}`}>
              Failed borrow {failed.tx.slice(0, 8)}…
            </a>
            <a className={link} href={`${net.explorer}/tx/${decided.tx}`}>
              Decision {decided.tx.slice(0, 8)}…
            </a>
          </span>
        </div>
      </div>
    </section>
  );
}

function LiveShape() {
  return (
    <div aria-hidden="true" className="space-y-12">
      <div className="h-64 border border-divider bg-surface-raised" />
      <div className="grid gap-12 lg:grid-cols-2">
        <div className="h-96 border-t border-divider" />
        <div className="h-96 border-t border-divider" />
      </div>
    </div>
  );
}

export default function ReplayPage() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-16">
      {/* Phones read the claim, then the result, then the story; from 1024 px the result sits beside them. */}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,36rem)] lg:gap-x-16 lg:gap-y-6">
        <div className="lg:col-start-1 lg:row-start-1">
          <p className="font-mono text-label uppercase wdth-data text-text-muted">22 Feb 2026, replayed on testnet</p>
          <h1 className="mt-3 max-w-[8.3em] pb-2 font-display md:max-w-[8.1em] xl:max-w-[7.7em] text-display font-bold uppercase wdth-display text-balance">
            {CLAIM}
          </h1>
        </div>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-end">
          <Outcome />
          <a href="#live" className={`${PRIMARY} mt-4 w-full lg:hidden`}>
            Run it yourself <span aria-hidden="true">↓</span>
          </a>
        </div>
        <div className="lg:col-start-1 lg:row-start-2">
          <p className="max-w-measure text-lede text-pretty text-text-muted">
            On 22 Feb 2026 a Blend pool on mainnet priced its collateral with one feed. Reflector reported USTRY at 106.74
            USD, about 100.94 times its price ten minutes earlier, and the pool paid out 1,000,196.70 USDC and
            61,249,278.31 XLM against it in two transactions.
          </p>
        </div>
      </div>

      <p className="mt-10 max-w-measure border-l-2 border-border pl-4 text-body text-pretty text-text-muted">
        <strong className="font-semibold text-text">ReplayFeed is a stand-in feed we deployed on testnet.</strong> It
        passes Reflector&rsquo;s prices through, and when the replay is started it applies those four recorded rounds to
        XLM. Two pools read it: one directly, and one through Trivet, where it takes Reflector&rsquo;s place beside
        RedStone and Chainlink.{" "}
        <a
          className="underline decoration-border underline-offset-4 hover:text-text"
          href={`${net.explorer}/contract/${net.replay.feed}`}
        >
          ReplayFeed on the explorer
        </a>
      </p>

      <div id="live" className="mt-12 scroll-mt-4">
        <Suspense fallback={<LiveShape />}>
          <Live />
        </Suspense>
      </div>

      <section aria-labelledby="recorded" className="mt-16 border-t border-divider pt-8">
        <h2 id="recorded" className="font-display text-h2 font-bold uppercase wdth-display">
          Four transactions, in order
        </h2>
        <p className="mt-2 max-w-measure text-body text-text-muted">
          The replay as it was run and written to testnet on {record.date}, from the first round to the refused borrow.
        </p>
        <ol className="mt-6 grid gap-px bg-divider sm:grid-cols-2 lg:grid-cols-4">
          {record.steps.map((s, i) => (
            <li key={s.tx} className="flex flex-col bg-surface p-4">
              <p className="font-mono text-label uppercase wdth-data text-text-muted">
                {String(i + 1).padStart(2, "0")} · ledger {s.ledger.toLocaleString("en-US")}
              </p>
              {/* Only a step that is Trivet's own decision carries a state mark. */}
              <h3
                className={`mt-2 flex items-start gap-2 font-sans text-body font-semibold ${s.tone === "agreed" ? TEXT.agreed : ""}`}
              >
                {s.tone === "agreed" && <StateMark tone="agreed" className="mt-1.5" />}
                {s.what}
              </h3>
              <p className="mt-1 text-small text-text-muted">{s.detail}</p>
              <a
                className="mt-auto inline-flex min-h-11 items-center pt-3 font-mono text-label uppercase wdth-data underline decoration-border underline-offset-4 hover:text-text"
                href={`${net.explorer}/tx/${s.tx}`}
              >
                Transaction {s.tx.slice(0, 8)}…
              </a>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
