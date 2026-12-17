import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { StateMark, TEXT } from "@/components/level/parts";
import { ReplayLive } from "@/components/replay/replay-live";
import net from "@/lib/network.json";
import { readReplay } from "@/lib/replay";
import record from "@/lib/replay-record.json";

export const metadata: Metadata = {
  title: "Replay · Trivet",
  description:
    "The 22 Feb 2026 oracle jump, replayed on Stellar testnet: a pool priced by one feed lends against a 100× price; a pool priced by Trivet keeps the price two networks agree on.",
};

const CLAIM = "One feed passed a 100× price. Trivet overruled it.";

async function Live() {
  await connection(); // the replay moves every minute: read it for each request
  const view = await readReplay();
  return <ReplayLive initial={view} />;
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
    <main className="mx-auto max-w-page px-4 py-10 sm:px-8 sm:py-16">
      <p className="font-mono text-label uppercase wdth-data text-text-muted">22 Feb 2026, replayed on testnet</p>
      <h1 className="mt-3 max-w-[18ch] pb-2 font-display text-display font-bold uppercase wdth-display text-balance">
        {CLAIM}
      </h1>

      <div className="mt-8 grid gap-6 lg:grid-cols-2 lg:gap-16">
        <p className="max-w-[65ch] text-lede text-pretty text-text-muted">
          On 22 Feb 2026 a Blend pool on mainnet priced its collateral with one feed. Reflector reported USTRY at 106.74
          USD, about 100.94 times its price ten minutes earlier, and the pool paid out 1,000,196.70 USDC and
          61,249,278.31 XLM against it in two transactions.
        </p>
        <p className="max-w-[65ch] text-body text-pretty text-text-muted">
          <strong className="font-semibold text-text">ReplayFeed is a stand-in feed we deployed on testnet.</strong> It
          passes Reflector&rsquo;s prices through, and when the replay is started it applies those four recorded rounds
          to XLM. Two pools read it: one directly, and one through Trivet, where it takes Reflector&rsquo;s place beside
          RedStone and Chainlink.{" "}
          <a
            className="underline decoration-border underline-offset-4 hover:text-text"
            href={`${net.explorer}/contract/${net.replay.feed}`}
          >
            ReplayFeed on the explorer
          </a>
        </p>
      </div>

      <div className="mt-12">
        <Suspense fallback={<LiveShape />}>
          <Live />
        </Suspense>
      </div>

      <section aria-labelledby="recorded" className="mt-16 border-t border-divider pt-8">
        <h2 id="recorded" className="font-display text-h2 font-bold uppercase wdth-display">
          On chain, {record.date}
        </h2>
        <p className="mt-2 max-w-[65ch] text-body text-text-muted">
          The replay, run once and written to testnet: the same 5,000 USDC borrow, from the same 2,000 XLM of collateral,
          against both pools.
        </p>
        <ol className="mt-6 grid gap-px bg-divider sm:grid-cols-2 lg:grid-cols-4">
          {record.steps.map((s, i) => (
            <li key={s.tx} className="flex flex-col bg-surface p-4">
              <p className="font-mono text-label uppercase wdth-data text-text-muted">
                {String(i + 1).padStart(2, "0")} · ledger {s.ledger.toLocaleString("en-US")}
              </p>
              <h3 className={`mt-2 flex items-start gap-2 font-sans text-body font-semibold ${TEXT[s.tone as "leg" | "agreed" | "wide"]}`}>
                <StateMark tone={s.tone as "leg" | "agreed" | "wide"} className="mt-1.5" />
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
