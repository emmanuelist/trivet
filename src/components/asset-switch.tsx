import Link from "next/link";
import { ASSETS } from "@/lib/assets";

/** The four priced assets as tabs, each to its level page; `current` is marked for the eye and screen readers. */
export function AssetSwitch({ current, label = "Asset", className = "" }: { current?: string; label?: string; className?: string }) {
  return (
    <nav aria-label={label} className={`flex items-stretch border-y border-divider ${className}`}>
      {Object.entries(ASSETS).map(([slug, a]) => (
        <Link
          key={slug}
          href={`/level/${slug}`}
          aria-current={slug === current ? "page" : undefined}
          className="flex min-h-11 flex-1 items-center justify-center border-l border-divider font-mono text-small uppercase wdth-data text-text-muted first:border-l-0 hover:text-text aria-[current=page]:text-text aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)]"
        >
          {a.code}
        </Link>
      ))}
    </nav>
  );
}
