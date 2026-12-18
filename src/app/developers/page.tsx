import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Command } from "@/components/command";
import { readDeveloperView, type Answer } from "@/lib/developers";
import { priceParts, shortAddress, utcDateTime } from "@/lib/format";
import net from "@/lib/network.json";
import { NETWORK_NAME, NETWORKS, readSources } from "@/lib/trivet";

// For a developer deciding whether to price a pool with Trivet: the one value to change, the two
// calls a Blend pool makes (answered live by both deployments), a read anyone can run without
// keys, the event every decision leaves, what it costs, and every contract address.
// Phones read it top to bottom; from 1024 px an index of the sections stays beside it.

export const metadata: Metadata = {
  title: "Developers",
  description:
    "Price a Blend pool with Trivet: one address as the pool's oracle. The SEP-40 calls it answers, read live on Stellar testnet, a keyless read to run yourself, its events, its cost, and every contract address.",
};

const REPO = "https://github.com/emmanuelist/trivet";
const LINK = "underline decoration-border underline-offset-4 hover:text-text";
const TAP = `${LINK} inline-flex min-h-11 items-center`;
const SECTIONS = [
  ["plug", "Point a pool at it"],
  ["calls", "The calls it answers"],
  ["check", "Check it, no keys"],
  ["events", "Every decision is an event"],
  ["cost", "What it costs"],
  ["contracts", "Contracts"],
  ["limits", "Limits"],
] as const;

const ZERO_KEY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const DEPLOY = `stellar contract invoke --network testnet --source-account <your identity> \\
  --id ${net.blend.factory} \\
  -- deploy --admin <your address> --name <pool name> --salt <32 random bytes, hex> \\
  --oracle ${net.trivet} \\
  --backstop_take_rate 1000000 --max_positions 4 --min_collateral 0`;

const READ = `stellar contract invoke --network testnet --send=no \\
  --source-account ${ZERO_KEY} \\
  --id ${net.trivet} \\
  -- lastprice --asset '{"Stellar":"${net.assets.XLM}"}'`;

const UNPRICED = `stellar contract invoke --network testnet --send=no \\
  --source-account ${ZERO_KEY} \\
  --id ${net.trivet} \\
  -- lastprice --asset '{"Other":"USTRY"}'`;

const MEASURE = `git clone ${REPO} && cd trivet && pnpm install && node scripts/measure.mjs`;

export default function Developers() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page outline-none px-4 py-10 sm:px-8 sm:py-16">
      <p className="font-mono text-label uppercase wdth-data text-text-muted">For developers</p>
      <h1 className="mt-3 max-w-[8.3em] pb-2 font-display md:max-w-[8.1em] xl:max-w-[7.7em] text-display font-bold uppercase wdth-display text-balance">
        One address in a pool&rsquo;s oracle slot.
      </h1>
      <p className="mt-4 max-w-measure text-lede text-pretty text-text-muted">
        Trivet answers the two calls a Blend pool makes of its oracle. It returns a price only when at least two of
        Reflector, RedStone and Chainlink are fresh and agree; otherwise it returns nothing, and the pool reverts the
        borrow.
      </p>
      <div className="mt-6 max-w-[44rem]">
        <Command label="Trivet on testnet, the address to pass as --oracle">{net.trivet}</Command>
      </div>

      <div className="mt-12 grid gap-16 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <ol className="sticky top-8 border-t border-divider pt-3 font-mono text-label uppercase wdth-data">
            {SECTIONS.map(([id, name], i) => (
              <li key={id}>
                <a href={`#${id}`} className="flex min-h-11 items-center gap-3 text-text-muted hover:text-text">
                  <span aria-hidden="true" className="w-5 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                  {name}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid min-w-0 gap-16">
          <Section id="plug" n={1} title="Point a pool at it">
            <Prose>
              A Blend pool takes its oracle once, when the pool factory deploys it, and never changes it. Pass
              Trivet&rsquo;s address as <Code>--oracle</Code>; nothing else differs from any Blend pool. Then add
              reserves and a backstop deposit as usual:{" "}
              <a className={LINK} href={`${REPO}/blob/main/contracts/scripts/deploy-pool-testnet.sh`}>
                deploy-pool-testnet.sh
              </a>{" "}
              runs the whole sequence.
            </Prose>
            <Command label="Deploy a pool priced by Trivet">{DEPLOY}</Command>
            <Suspense fallback={<Shape h="h-[11rem]" />}>
              <Pools />
            </Suspense>
          </Section>

          <Section id="calls" n={2} title="The calls it answers">
            <Prose>
              A pool calls only these two, as SEP-40 defines them. <Code>None</Code> is the refusal: Blend panics on it,
              so the pool action that asked for the price reverts. On 17 Dec 2026 that{" "}
              <a className={LINK} href={`${net.explorer}/tx/34c4588b0f80dc78081668b5f9338c79fc9a995c88d613ed6daa26cdb86283c8`}>
                reverted a borrow
              </a>{" "}
              through the strict pool.
            </Prose>
            <dl className="grid gap-px border border-divider bg-divider font-mono text-small wdth-data">
              <Signature sig="decimals() → u32" note="Every price is an integer with this many decimal places." />
              <Signature
                sig="lastprice(Asset::Stellar(token)) → Option<PriceData { price: i128, timestamp: u64 }>"
                note="The agreed price and the time of the reading it came from, or None."
              />
            </dl>
            <Suspense fallback={<Shape h="h-[22rem]" />}>
              <Answers />
            </Suspense>
            <div>
              <h3 className="font-mono text-label uppercase wdth-data text-text-muted">Also on the contract</h3>
              <dl className="mt-2 grid gap-px border border-divider bg-divider font-mono text-small wdth-data">
                <Signature
                  sig="record(asset) → Outcome"
                  note="The same decision, returned whole with the three readings and never failing. Anyone can call it; a recorder does every 15 minutes."
                />
                <Signature sig="feeds() → Vec<Feed>" note="Each asset's tolerance and the three freshness windows." />
                <Signature sig="sources() → Sources" note="The three oracle contracts it reads." />
              </dl>
            </div>
          </Section>

          <Section id="check" n={3} title="Check it, no keys">
            <Prose>
              A read is a simulation: no signature, no funded account, nothing submitted. Any public key will do as the
              source; this one is all zeros. The answer is <Code>{`{"price":"…","timestamp":…}`}</Code> when the
              networks agree and <Code>null</Code> when they don&rsquo;t.
            </Prose>
            <Command label="Read XLM with the Stellar CLI">{READ}</Command>
            <Prose>
              An asset Trivet was not deployed with gets <Code>null</Code> too, so a pool cannot lend against it. USTRY,
              the asset attacked on 22 Feb 2026, is one: Trivet can price an asset only if at least two of its three networks publish it.
            </Prose>
            <Command label="Read USTRY, which Trivet does not price">{UNPRICED}</Command>
            <Prose>
              To measure the claim instead of reading one answer: the replay&rsquo;s two borrows, and how often each
              deployment priced or refused over the last seven days, from the chain. It also needs no keys.
            </Prose>
            <Command label="Measure it from the chain">{MEASURE}</Command>
          </Section>

          <Section id="events" n={4} title="Every decision is an event">
            <Prose>
              <Code>lastprice</Code> and <Code>record</Code> both emit a <Code>Level</Code> event with the three
              readings, so the whole history can be rebuilt from the chain. A refusal inside a reverted borrow is rolled
              back with it, which is why <Code>record</Code> exists and why the{" "}
              <Link className={LINK} href="/record">
                record
              </Link>{" "}
              is read from its events.
            </Prose>
            <dl className="grid gap-px border border-divider bg-divider font-mono text-small wdth-data">
              <Signature sig="topics: level, asset, verdict" note="verdict is Agreed, RefusedWide or RefusedStale." />
              <Signature
                sig="data: price, timestamp, read_at, reflector, redstone, chainlink"
                note="Each network is { price, status, timestamp }, in Trivet's 14 decimals and seconds; status is Agrees, Overruled, Stale, Silent or Alone. In a wide refusal with two fresh readings, both are Overruled: neither was within tolerance of the other."
              />
            </dl>
          </Section>

          <Section id="cost" n={5} title="What it costs">
            <Prose>
              Trivet calls all three networks on every read. Simulated on testnet on 17 Dec 2026, a whole borrow through
              a Trivet-priced pool, two reserves priced, used 2.8% of a transaction&rsquo;s instruction limit.
            </Prose>
            <dl className="grid gap-px border border-divider bg-divider sm:grid-cols-2">
              <Figure value="4,304,380" unit="instructions" what="lastprice, one asset, three network calls" />
              <Figure value="11,378,751" unit="instructions" what="a Blend borrow through Trivet, of 400,000,000 allowed" />
            </dl>
          </Section>

          <Section id="contracts" n={6} title="Contracts">
            <Prose>
              All on {net.network}. Each Trivet deployment&rsquo;s rules were fixed at construction: no admin key, no
              upgrade. ReplayFeed is a stand-in feed, used only to replay the 22 Feb 2026 price move, and labelled
              wherever it appears.
            </Prose>
            <Suspense fallback={<Shape h="h-[40rem]" />}>
              <Contracts />
            </Suspense>
          </Section>

          <Section id="limits" n={7} title="Limits">
            <ul className="grid max-w-measure list-disc gap-2 pl-5 text-body text-pretty text-text-muted marker:text-text-muted">
              <li>Testnet only, and not audited.</li>
              <li>
                Four assets: XLM, BTC, ETH and USDC. A new asset, window or tolerance means a new deployment, and a pool
                deployed with it.
              </li>
              <li>
                Blend&rsquo;s own checks still apply on top: it refuses a price more than 24 hours old, or zero or below.
              </li>
              <li>
                Trivet adds about 4.3 million instructions to every priced call, against roughly 0.8 million for one
                network read directly.
              </li>
            </ul>
            <p className="font-mono text-label wdth-data text-text-muted">
              Source:{" "}
              <a className={LINK} href={`${REPO}/blob/main/contracts/trivet/src/lib.rs`}>
                lib.rs
              </a>{" "}
              (the interface) ·{" "}
              <a className={LINK} href={`${REPO}/blob/main/contracts/trivet/src/aggregate.rs`}>
                aggregate.rs
              </a>{" "}
              (the rule) ·{" "}
              <a className={LINK} href={`${REPO}/blob/main/docs/EVIDENCE.md`}>
                EVIDENCE.md
              </a>{" "}
              (every claim&rsquo;s proof)
            </p>
          </Section>
        </div>
      </div>
    </main>
  );
}

function Section({ id, n, title, children }: { id: string; n: number; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-8 gap-5 border-t border-divider pt-5">
      <h2 id={`${id}-h`} className="flex items-baseline gap-4 font-display text-h2 font-bold uppercase wdth-display">
        <span aria-hidden="true" className="font-mono text-label wdth-data text-text-muted tabular-nums">
          {String(n).padStart(2, "0")}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Prose({ children }: { children: React.ReactNode }) {
  return <p className="max-w-measure text-body text-pretty text-text-muted">{children}</p>;
}

function Code({ children }: { children: string }) {
  return <code className="font-mono text-[0.875em] text-text wdth-data">{children}</code>;
}

function Signature({ sig, note }: { sig: string; note: string }) {
  return (
    <div className="grid gap-1 bg-surface p-4">
      <dt className="text-text [overflow-wrap:anywhere]">{sig}</dt>
      <dd className="font-sans text-body text-pretty text-text-muted">{note}</dd>
    </div>
  );
}

function Figure({ value, unit, what }: { value: string; unit: string; what: string }) {
  return (
    <div className="grid content-start gap-1 bg-surface p-4">
      <dt className="order-2 text-small text-pretty text-text-muted">{what}</dt>
      <dd className="order-1 flex flex-wrap items-baseline gap-x-2 font-mono wdth-data">
        <span className="text-h2 tabular-nums">{value}</span>
        <span className="text-label uppercase text-text-muted">{unit}</span>
      </dd>
    </div>
  );
}

function Shape({ h }: { h: string }) {
  return <div className={`${h} border border-divider`} aria-hidden="true" />;
}

function ReadFailed({ what, error }: { what: string; error: string }) {
  return (
    <div role="alert" className="border border-wide p-5">
      <p className="text-body text-text-muted">
        {what} could not be read from testnet ({error}). Every value here is on chain and can be read with the command
        under &ldquo;Check it, no keys&rdquo;.
      </p>
    </div>
  );
}

/** Our two Trivet-priced pools, with the oracle each reports now. */
async function Pools() {
  const view = await readDeveloperView();
  if (!view.ok) return <ReadFailed what="The pools' configuration" error={view.error} />;
  return (
    <div className="grid min-w-0 gap-3">
      <h3 className="font-mono text-label uppercase wdth-data text-text-muted">
        Our two pools&rsquo; <span className="normal-case">get_config().oracle</span>, read now
      </h3>
      <ul className="grid gap-px border border-divider bg-divider">
        {view.pools.map((p) => {
          const which = p.expected === net.trivetStrict ? "strict" : "standard";
          const match = p.oracle === p.expected;
          return (
            <li key={p.pool} className="bg-surface px-4 py-1">
              <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 font-mono text-small wdth-data [&_dd]:flex [&_dd]:min-h-11 [&_dd]:flex-wrap [&_dd]:items-center [&_dd]:gap-x-3 [&_dt]:flex [&_dt]:min-h-11 [&_dt]:items-center [&_dt]:text-text-muted">
                <dt>Pool</dt>
                <dd>
                  <a className={TAP} href={`${net.explorer}/contract/${p.pool}`}>
                    {shortAddress(p.pool)}
                  </a>
                  <span className="text-text-muted">{p.status === 0 ? "active" : `status ${p.status}`}</span>
                </dd>
                <dt>Oracle</dt>
                <dd className={match ? "text-text" : "text-wide"}>
                  <a className={TAP} href={`${net.explorer}/contract/${p.oracle}`}>
                    {shortAddress(p.oracle)}
                  </a>
                  <span>{match ? `Trivet, ${which}` : `not the ${which} Trivet deployment`}</span>
                </dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AnswerCell({ a }: { a: Answer }) {
  if (!a) {
    return (
      <span className="text-stale">
        None<span className="text-text-muted"> · refused</span>
      </span>
    );
  }
  return (
    <span className="grid">
      <span className="break-all text-text tabular-nums">{a.price}</span>
      <span className="text-label text-text-muted">= ${priceParts(a.price).full}</span>
    </span>
  );
}

/** `lastprice` for every asset, from both deployments, read now. */
async function Answers() {
  const view = await readDeveloperView();
  if (!view.ok) return <ReadFailed what="lastprice" error={view.error} />;
  return (
    <div className="grid min-w-0 gap-3">
      <h3 className="font-mono text-label uppercase wdth-data text-text-muted">
        <span className="normal-case">lastprice</span>, as both deployments answer now ·{" "}
        <span className="normal-case">decimals()</span> = {view.decimals.standard}
      </h3>
      {/* A list, not a table: on a phone each asset stacks its two answers, so the strict column,
          the contrast this exists to show, is never scrolled out of view. */}
      <div className="border border-divider font-mono text-small wdth-data">
        <div
          aria-hidden="true"
          className="hidden border-b border-divider p-3 text-label uppercase text-text-muted sm:grid sm:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-4"
        >
          <span>Asset</span>
          <span>Standard</span>
          <span>Strict · 10-min windows</span>
        </div>
        <ul>
          {view.lastprice.map((r) => (
            <li
              key={r.asset}
              className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 gap-y-3 border-b border-divider p-3 last:border-b-0 sm:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)]"
            >
              <Link className={`${TAP} row-span-2 -my-3 self-start text-text sm:row-span-1`} href={`/level/${r.asset.toLowerCase()}`}>
                {r.asset}
              </Link>
              <span className="grid gap-1">
                <span className="text-label uppercase text-text-muted sm:sr-only">Standard</span>
                <AnswerCell a={r.standard} />
              </span>
              <span className="col-start-2 grid gap-1 sm:col-start-auto">
                <span className="text-label uppercase text-text-muted sm:sr-only">Strict · 10-min windows</span>
                <AnswerCell a={r.strict} />
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="font-mono text-label wdth-data text-text-muted">
        Read {utcDateTime(view.readAt)} · ledger {view.ledger.toLocaleString("en-US")} · simulated on {net.network},
        nothing submitted
      </p>
    </div>
  );
}

/** Every contract the app and its proofs use; the three networks are read from Trivet itself. */
async function Contracts() {
  let sources: Record<(typeof NETWORKS)[number], string> | null = null;
  try {
    sources = await readSources(net.trivet);
  } catch {
    sources = null;
  }
  const rows: [string, string, string][] = [
    ["Trivet, standard", "Live decisions for four assets", net.trivet],
    ["Trivet, strict", "The same rule with every window 10 minutes", net.trivetStrict],
    ["Blend pool", "Priced by Trivet, standard", net.blend.pool],
    ["Blend pool", "Priced by Trivet, strict", net.blend.poolStrict],
    ["Blend pool factory", "Our Blend v2 deployment, from Blend's own code", net.blend.factory],
    ["Trivet, replay", "ReplayFeed in Reflector's place", net.replay.trivet],
    ["Trivet, replay, Chainlink out", "As above, Chainlink held to 10 minutes", net.replay.trivetTwo],
    ["ReplayFeed", "Stand-in feed for the 22 Feb 2026 replay", net.replay.feed],
    ["Blend pool, replay", "Priced by ReplayFeed alone", net.replay.poolSingle],
    ["Blend pool, replay", "Priced by Trivet, replay", net.replay.poolTrivet],
    ...(sources
      ? NETWORKS.map((n): [string, string, string] => [NETWORK_NAME[n], "One of the three networks Trivet reads", sources[n]])
      : []),
  ];
  return (
    <div className="grid min-w-0 gap-3">
      <ul className="grid gap-px border border-divider bg-divider">
        {rows.map(([name, what, id]) => (
          <li key={id} className="grid gap-x-6 bg-surface px-4 pt-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:py-0">
            <span className="text-body">
              <span className="text-text">{name}</span>
              <span className="text-text-muted"> · {what}</span>
            </span>
            <a className={`${TAP} justify-self-start font-mono text-small wdth-data text-text-muted`} href={`${net.explorer}/contract/${id}`}>
              <span className="xl:hidden">{shortAddress(id)}</span>
              <span className="hidden xl:inline">{id}</span>
            </a>
          </li>
        ))}
      </ul>
      {!sources && (
        <p className="text-small text-text-muted">
          The three networks&rsquo; addresses could not be read from Trivet just now; they are listed by its{" "}
          <Code>sources()</Code>.
        </p>
      )}
    </div>
  );
}
