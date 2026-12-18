import Link from "next/link";
import { PRIMARY, SECONDARY } from "@/components/action";
import { AssetSwitch } from "@/components/asset-switch";
import { Level } from "@/components/level/level";
import site from "@/lib/site.json";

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
        <div className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <Level />
          <AssetSwitch current="xlm" label="Every asset" className="mx-auto mt-8 max-w-[38rem]" />
        </div>
        <p className="max-w-measure text-lede text-pretty text-text-muted lg:col-start-1 lg:row-start-3 lg:self-start">{site.lede}</p>
      </div>
    </main>
  );
}
