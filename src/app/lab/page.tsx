import type { Metadata } from "next";
import { Lab, type LabSeed } from "@/components/lab/lab";
import { shortAddress, utcDateTime } from "@/lib/format";
import net from "@/lib/network.json";
import { readLevel } from "@/lib/trivet";

// The Lab: scenarios run by Trivet's own rule (contracts/trivet/src/aggregate.rs, compiled to wasm)
// in the browser. The starting point is the live XLM decision, read from testnet here on the server;
// every change after that is simulated, and the page says so before anything else.

export const metadata: Metadata = {
  title: "Lab",
  description:
    "Try to tip the level: set each oracle network's price, age or silence and watch Trivet's own rule decide, beside a pool priced by one feed. Simulated in the browser.",
};

const LINK = "underline decoration-border underline-offset-4 hover:text-text";

export default async function LabPage() {
  const read = await readLevel("XLM", net.trivet);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-16">
      <p role="note" className="border border-border bg-surface-raised px-4 py-3 text-small text-pretty text-text-muted">
        <span className="mr-2 font-mono uppercase wdth-data text-text">Simulated, on purpose</span>
        The readings are yours. The rule is Trivet&rsquo;s own, compiled from the contract&rsquo;s source and run in this
        browser. Nothing is sent.
      </p>
      <div className="mt-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] lg:gap-x-16">
        <div>
          <p className="font-mono text-label uppercase wdth-data text-text-muted">The Lab</p>
          <h1 className="mt-3 pb-2 font-display text-display font-bold uppercase wdth-display text-balance">
            Can the level be tipped?
          </h1>
        </div>
        <p className="max-w-measure self-end text-lede text-pretty text-text-muted">
          Move any network&rsquo;s price, let it go stale, or silence it. Trivet answers as the deployed contract would, and a
          pool priced by one feed answers beside it.
        </p>
      </div>

      <div className="mt-10">
        {read.ok ? (
          <Lab seed={seedOf(read)} />
        ) : (
          <div role="alert" className="border border-wide p-5">
            <h2 className="font-display text-h3 font-bold uppercase wdth-display text-wide">Testnet did not answer</h2>
            <p className="mt-2 text-body text-text-muted">
              The Lab starts from Trivet&rsquo;s live XLM decision, which could not be read ({read.error}). It shows nothing
              rather than invented readings. The page tries again within a minute.
            </p>
            <a className={`mt-3 inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data ${LINK}`} href={`${net.explorer}/contract/${net.trivet}`}>
              Trivet {shortAddress(net.trivet)} on the explorer
            </a>
          </div>
        )}
      </div>

      <p className="mt-12 border-t border-divider pt-4 font-mono text-label wdth-data text-text-muted">
        The rule:{" "}
        <a className={LINK} href="https://github.com/emmanuelist/trivet/blob/main/contracts/trivet/src/aggregate.rs">
          contracts/trivet/src/aggregate.rs
        </a>
        , included unchanged in{" "}
        <a className={LINK} href="https://github.com/emmanuelist/trivet/tree/main/contracts/lab">
          contracts/lab
        </a>{" "}
        and compiled to{" "}
        <a className={LINK} href="/lab/trivet-rule.wasm">
          trivet-rule.wasm
        </a>
        ; CI rebuilds it and checks the bytes. Windows and tolerance are XLM&rsquo;s, read from Trivet {shortAddress(net.trivet)}.
      </p>
    </main>
  );
}

function seedOf(read: Extract<Awaited<ReturnType<typeof readLevel>>, { ok: true }>): LabSeed {
  const priced = read.legs.filter((l) => l.status !== "Silent");
  return {
    readAt: read.readAt,
    toleranceBps: read.toleranceBps,
    windows: read.legs.map((l) => l.windowS),
    live: read.legs.map((l) => (l.status === "Silent" ? null : { price: l.price, ageS: Math.max(0, read.readAt - l.timestamp) })),
    base: read.verdict === "Agreed" ? read.price : (read.reference ?? priced[0]?.price ?? "0"),
    readAtText: utcDateTime(read.readAt),
  };
}
