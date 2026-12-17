"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// A masthead link that marks the current page for screen readers and the eye alike.
export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const current = usePathname() === href;
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className="flex min-h-11 items-center border-l border-divider px-3 font-mono text-small uppercase wdth-data text-text-muted hover:text-text aria-[current=page]:text-text aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)] sm:px-5"
    >
      {children}
    </Link>
  );
}
