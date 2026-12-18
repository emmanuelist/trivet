import Link from "next/link";
import net from "@/lib/network.json";

const REPO = "https://github.com/emmanuelist/trivet";
const ITEM =
  "flex min-h-11 items-center font-mono text-label uppercase wdth-data text-text-muted underline decoration-border underline-offset-4 hover:text-text";

// The ruled strip that closes every page: where to build on it, the source and its proofs, and the
// limits, said once. On a phone it is the way to the developers page, which the masthead has no
// room for.
export function SiteFooter() {
  return (
    <footer className="border-t border-divider">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-6 sm:px-8">
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6">
            <li>
              <Link className={ITEM} href="/developers">
                Developers
              </Link>
            </li>
            <li>
              <a className={ITEM} href={REPO}>
                Source
              </a>
            </li>
            <li>
              <a className={ITEM} href={`${REPO}/blob/main/docs/EVIDENCE.md`}>
                Evidence
              </a>
            </li>
          </ul>
        </nav>
        <p className="font-mono text-label uppercase wdth-data text-text-muted">{net.network} · not audited</p>
      </div>
    </footer>
  );
}
