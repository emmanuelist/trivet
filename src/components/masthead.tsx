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
          {/* Under 420 px the mark alone stands for the name; screen readers still hear it. */}
          <span className="max-[419px]:sr-only">Trivet</span>
        </Link>
        {/* Under 768 px the mark is the way to the level, so its link gives way to Developers. */}
        <NavLink href="/" section="/level/" className="hidden md:flex">
          Level
        </NavLink>
        <NavLink href="/replay">Replay</NavLink>
        <NavLink href="/lab">Lab</NavLink>
        <NavLink href="/record">Record</NavLink>
        <NavLink href="/developers">
          <span aria-hidden="true" className="md:hidden">Dev</span>
          <span className="max-md:sr-only">Developers</span>
        </NavLink>
        <p className="ml-auto hidden items-center border-l border-divider pl-5 font-mono text-label uppercase wdth-data text-text-muted lg:flex">
          {net.network}
        </p>
      </nav>
    </header>
  );
}
