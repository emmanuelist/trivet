import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AssetSwitch } from "@/components/asset-switch";
import { Level } from "@/components/level/level";
import { ASSETS } from "@/lib/assets";
import { RecordStrip } from "@/components/record/record-strip";
import { duration, shortAddress, utcDateTime } from "@/lib/format";
import net from "@/lib/network.json";
import { readRecord } from "@/lib/record";
import { NETWORK_NAME, NETWORKS, readFeeds, readSources, type AssetCode } from "@/lib/trivet";

// One asset's level: Trivet's live decision for it, the rules it is decided by (read from the
// contract, which fixed them at deployment), and its last 24 hours of decisions from chain events.
// Phones read title, asset switch, level, rules, record; from 1024 px the level takes the right column.


export function generateStaticParams() {
  return Object.keys(ASSETS).map((asset) => ({ asset }));
}

export async function generateMetadata({ params }: { params: Promise<{ asset: string }> }): Promise<Metadata> {
  const a = ASSETS[(await params).asset];
  if (!a) return {};
  return {
    title: `${a.code} level`,
    description: `Trivet's live decision for ${a.code} on Stellar testnet: the three networks' readings, the rules they are held to, and every decision of the last 24 hours.`,
  };
}

// The four assets are prerendered (generateStaticParams), so their HTML is complete; the Suspense
// boundary keeps a navigation between them instant.
export default function AssetLevel({ params }: { params: Promise<{ asset: string }> }) {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-16">
      <Suspense fallback={<div className="min-h-[60rem]" aria-hidden="true" />}>
        <AssetBody params={params} />
      </Suspense>
    </main>
  );
}

async function AssetBody({ params }: { params: Promise<{ asset: string }> }) {
  const slug = (await params).asset;
  const a = ASSETS[slug];
  if (!a) notFound();

  return (
    <>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] lg:grid-rows-[auto_1fr] lg:gap-x-16">
        <div className="lg:col-start-1 lg:row-start-1">
          <p className="font-mono text-label uppercase wdth-data text-text-muted">The level, live from testnet</p>
          <h1 className="mt-3 pb-2 font-display text-display font-bold uppercase wdth-display text-balance">
            {a.name}, read by three networks.
          </h1>
          <AssetSwitch current={slug} className="mt-6" />
        </div>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Level asset={a.code} />
        </div>
        <div className="lg:col-start-1 lg:row-start-2">
          <Suspense fallback={<RulesShape />}>
            <Rules code={a.code} priced={a.priced} />
          </Suspense>
        </div>
      </div>

      <section aria-labelledby="day" className="mt-16">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="day" className="font-display text-h2 font-bold uppercase wdth-display">
            Its last 24 hours
          </h2>
          <Link
            href="/record"
            className="inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data text-text-muted underline decoration-border underline-offset-4 hover:text-text"
          >
            Every asset and deployment
          </Link>
        </div>
        <p className="mt-1 mb-5 max-w-measure text-body text-pretty text-text-muted">
          Every decision the standard deployment made for {a.code}, read back from its events. A tall mark is a refusal.
        </p>
        <Suspense fallback={<div className="h-[9rem] border border-divider" aria-hidden="true" />}>
          <Day code={a.code} />
        </Suspense>
      </section>
    </>
  );
}

/** The rules this asset is decided by, read from the contract that holds them. */
async function Rules({ code, priced }: { code: AssetCode; priced: string }) {
  let feeds, sources;
  try {
    [feeds, sources] = await Promise.all([readFeeds(net.trivet), readSources(net.trivet)]);
  } catch (e) {
    return (
      <div role="alert" className="border border-wide p-5">
        <h2 className="font-display text-h3 font-bold uppercase wdth-display text-wide">The rules could not be read</h2>
        <p className="mt-2 text-body text-text-muted">
          Testnet did not answer ({e instanceof Error ? e.message : String(e)}). They are fixed in the contract and can be
          read there.
        </p>
        <a
          className="mt-3 inline-flex min-h-11 items-center font-mono text-label uppercase wdth-data underline decoration-border underline-offset-4 hover:text-text"
          href={`${net.explorer}/contract/${net.trivet}`}
        >
          Trivet {shortAddress(net.trivet)} on the explorer
        </a>
      </div>
    );
  }
  const feed = feeds.find((f) => f.asset[1] === net.assets[code]);
  if (!feed) notFound();

  return (
    <section aria-labelledby="rules" className="border-t border-divider pt-5">
      <h2 id="rules" className="font-display text-h3 font-bold uppercase wdth-display">
        The rules it is held to
      </h2>
      <p className="mt-2 max-w-measure text-body text-pretty text-text-muted">
        Fixed when the contract was deployed: no admin key, no setter. A different rule would be a different contract.
      </p>
      <dl className="mt-4 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-6 gap-y-1 font-mono [&_dd]:min-h-11 [&_dt]:flex [&_dt]:min-h-11 [&_dt]:items-center text-small wdth-data">
        <dt className="text-text-muted">Agreement</dt>
        <dd className="flex items-center">
          within ±{(feed.tolerance_bps / 100).toFixed(2)}% of the median, two of three
        </dd>
        {NETWORKS.map((n) => (
          <div key={n} className="contents">
            <dt className="text-text-muted">{NETWORK_NAME[n]}</dt>
            <dd className="flex flex-wrap items-center gap-x-3">
              <span className="inline-flex min-h-11 items-center">fresh for {duration(Number(feed.windows[n]))}</span>
              <a
                className="inline-flex min-h-11 items-center text-text-muted underline decoration-border underline-offset-4 hover:text-text"
                href={`${net.explorer}/contract/${sources[n]}`}
              >
                {shortAddress(sources[n])}
              </a>
            </dd>
          </div>
        ))}
        <dt className="text-text-muted">Asset</dt>
        <dd className="flex items-center py-2 font-sans text-body">{priced}</dd>
      </dl>
    </section>
  );
}

function RulesShape() {
  return <div className="h-[18rem] border-t border-divider" aria-hidden="true" />;
}

/** The standard deployment's decisions for this asset over the last 24 hours. */
async function Day({ code }: { code: AssetCode }) {
  const view = await readRecord("24h");
  if (!view.ok) {
    return (
      <div role="alert" className="border border-wide p-5">
        <p className="text-body text-text-muted">
          The record could not be read: {view.error}.{" "}
          <Link className="underline decoration-border underline-offset-4 hover:text-text" href="/record">
            Open the record
          </Link>
        </p>
      </div>
    );
  }
  const inst = view.instances.find((i) => i.key === "standard");
  if (!inst) return null;
  const one = { ...inst, rows: inst.rows.filter((r) => r.asset === code) };
  return (
    <>
      <RecordStrip inst={one} name={`${code} on the standard deployment`} from={view.from} to={view.to} />
      <p className="mt-6 border-t border-divider pt-4 font-mono text-label wdth-data text-text-muted">
        Read {utcDateTime(view.to)} · ledger {view.ledger.toLocaleString("en-US")} · Level events from Soroban RPC on{" "}
        {net.network}
      </p>
    </>
  );
}
