// The level, server-rendered from Trivet's live decision, so it is in the first HTML response.
// If testnet cannot be read, it says so, when, and where to check, and invents nothing.

import net from "@/lib/network.json";
import { readLevel, type AssetCode } from "@/lib/trivet";
import { shortAddress } from "@/lib/format";
import { LevelElevation } from "./level-elevation";

export async function Level({ asset = "XLM", contract = net.trivet }: { asset?: AssetCode; contract?: string }) {
  const read = await readLevel(asset, contract);
  if (read.ok) return <LevelElevation read={read} />;
  const at = new Date(read.attemptedAt).toISOString().slice(11, 16);
  return (
    <section
      aria-labelledby="level-unavailable"
      className="mx-auto w-full max-w-[38rem] border-t-2 border-silent pt-4"
    >
      <h2 id="level-unavailable" className="font-display text-h2 font-bold uppercase wdth-display">
        Testnet did not answer
      </h2>
      <p className="mt-3 max-w-measure text-body text-text-muted">
        Trivet&rsquo;s decision for {read.asset} could not be read at {at} UTC, so no level is drawn rather than an old
        one. The page tries again within a minute. The contract&rsquo;s own record is on the explorer.
      </p>
      <p className="mt-2 font-mono text-label wdth-data text-text-muted">{read.error}</p>
      <a
        className="mt-4 inline-flex min-h-11 items-center border border-border px-4 font-mono text-small uppercase wdth-data hover:border-text"
        href={`${net.explorer}/contract/${read.contract}`}
      >
        Open Trivet {shortAddress(read.contract)} on the explorer
      </a>
    </section>
  );
}
