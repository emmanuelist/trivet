import type { Metadata } from "next";
import Link from "next/link";
import { PRIMARY, SECONDARY } from "@/components/action";
import { AssetSwitch } from "@/components/asset-switch";

export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-page px-4 py-16 outline-none sm:px-8 sm:py-24">
      <p className="font-mono text-label uppercase wdth-data text-text-muted">404 · no such page</p>
      <h1 className="mt-3 max-w-[12em] font-display text-h1 font-bold uppercase wdth-display">
        Nothing is read at this address.
      </h1>
      <p className="mt-4 max-w-measure text-body text-text-muted">
        Trivet keeps a level for XLM, BTC, ETH and USDC. Pick one, or start from the replay of 22&nbsp;Feb&nbsp;2026.
      </p>
      <AssetSwitch label="Levels" className="mt-8 max-w-[38rem]" />
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link href="/replay" className={PRIMARY}>
          Watch the 22 Feb replay →
        </Link>
        <Link href="/" className={SECONDARY}>
          Back to the start
        </Link>
      </div>
    </main>
  );
}
