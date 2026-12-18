import Link from "next/link";
import { PRIMARY, SECONDARY } from "@/components/action";
import { AssetSwitch } from "@/components/asset-switch";
import { Level } from "@/components/level/level";
import net from "@/lib/network.json";
import record from "@/lib/replay-record.json";
import site from "@/lib/site.json";

const REPO = "https://github.com/emmanuelist/trivet";

// Home: the claim as the h1, and Trivet's live decision for XLM in the first HTML response.
// Phones read claim, the way to the replay, level, description; from 1024 px the level takes the
// right column and the claim, the action and the description stack on the left. The decision is
// re-read from testnet about once a minute (see readLevel).

/** The claim, verbatim, with its two outcomes in their state colours: "agree" and "refuses". */
function Claim({ text }: { text: string }) {
  const parts = text.split(/\b(agree|refuses)\b/);
  return (
    <>
      {parts.map((p, i) =>
        p === "agree" ? (
          <span key={i} className="text-agreed">
            {p}
          </span>
        ) : p === "refuses" ? (
          <span key={i} className="text-wide">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </>
  );
}

/**
 * The other half of the claim, on the first screen: the recorded replay of 22 Feb 2026 on testnet,
 * where one feed's 100.94× price was lent against and Trivet's pool refused the same borrow. Every
 * figure links to its transaction (replay-record.json, E-018).
 */
function Refused() {
  const [, , lent, failed] = record.steps;
  const link = "underline decoration-border underline-offset-4 hover:text-text";
  return (
    <section aria-labelledby="refused" className="border-l-2 border-wide pl-4">
      <h2 id="refused" className="font-mono text-label uppercase wdth-data text-text-muted">
        22 Feb 2026, a Blend pool exploit, replayed on testnet
      </h2>
      <p className="mt-2 max-w-measure text-body text-pretty">
        One feed passed a 100.94× XLM price, and the pool it priced{" "}
        <a className={link} href={`${net.explorer}/tx/${lent.tx}`}>
          lent 5,000&nbsp;USDC
        </a>{" "}
        against 2,000 XLM worth 229 USD. The pool priced by Trivet{" "}
        <a className={`${link} text-wide`} href={`${net.explorer}/tx/${failed.tx}`}>
          refused the same borrow
        </a>
        : RedStone and Chainlink agreed, and the jump was overruled.
      </p>
      <p className="mt-3 max-w-measure font-mono text-label wdth-data text-text-muted">
        Today about 95M USD in Blend&rsquo;s two largest pools is priced through one source.{" "}
        <a className={link} href={`${REPO}/blob/main/docs/evidence/blend-mainnet-oracles-2026-12-18.txt`}>
          Mainnet ledger 66,062,675
        </a>
      </p>
    </section>
  );
}

export default function Home() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-20">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] lg:gap-x-16 lg:gap-y-8">
        <h1 className="font-display text-display font-bold uppercase wdth-display pb-2 text-balance lg:col-start-1 lg:row-start-1 lg:self-end">
          <Claim text={site.thesis} />
        </h1>
        <nav
          aria-label="See it work"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:col-start-1 lg:row-start-2"
        >
          <Link href="/replay" className={PRIMARY}>
            Watch the 22 Feb replay <span aria-hidden="true">→</span>
          </Link>
          <Link href="/record" className={SECONDARY}>
            Every decision on chain
          </Link>
        </nav>
        <div className="lg:col-start-1 lg:row-start-3">
          <Refused />
        </div>
        <div className="lg:col-start-2 lg:row-span-4 lg:row-start-1">
          <Level />
          <AssetSwitch current="xlm" label="Every asset" className="mx-auto mt-8 max-w-[38rem]" />
        </div>
        <p className="max-w-measure text-lede text-pretty text-text-muted lg:col-start-1 lg:row-start-4 lg:self-start">{site.lede}</p>
      </div>
    </main>
  );
}
