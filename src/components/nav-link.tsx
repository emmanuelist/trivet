"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// A masthead link that marks the current page for screen readers and the eye alike.
// `section` marks the link current on the pages below it too (the level's per-asset pages).
export function NavLink({
  href,
  section,
  className = "flex",
  children,
}: {
  href: string;
  section?: string;
  /** Display utilities, for a link shown only from some widths. */
  className?: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const current = path === href || (!!section && path.startsWith(section));
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`${className} min-h-11 items-center border-l border-divider px-3 font-mono text-small uppercase wdth-data text-text-muted hover:text-text aria-[current=page]:text-text aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)] max-[359px]:px-2 sm:px-5`}
    >
      {children}
    </Link>
  );
}
