import Link from "next/link";
import net from "@/lib/network.json";
import { Mark } from "./mark";
import { NavLink } from "./nav-link";

// The ruled strip on every page: the name, the pages, and the network every value comes from.
export function Masthead() {
  return (
    <header className="border-b border-divider">
      <nav aria-label="Main" className="mx-auto flex max-w-page items-stretch px-4 sm:px-8">
        <Link
          href="/"
          className="flex min-h-11 min-w-11 items-center gap-2 pr-3 font-display text-h3 font-bold uppercase wdth-display sm:pr-5"
        >
          <Mark className="size-6 shrink-0" />
          {/* Under 360 px the mark alone stands for the name; screen readers still hear it. */}
          <span className="max-[419px]:sr-only">Trivet</span>
        </Link>
        <NavLink href="/" section="/level/">Level</NavLink>
        <NavLink href="/replay">Replay</NavLink>
        <NavLink href="/lab">Lab</NavLink>
        <NavLink href="/record">Record</NavLink>
        {/* No room on a phone: there the footer carries it. */}
        <NavLink href="/developers" className="hidden md:flex">
          Developers
        </NavLink>
        <p className="ml-auto hidden items-center border-l border-divider pl-5 font-mono text-label uppercase wdth-data text-text-muted lg:flex">
          {net.network}
        </p>
      </nav>
    </header>
  );
}
