import Link from "next/link";
import net from "@/lib/network.json";
import { NavLink } from "./nav-link";

// The ruled strip on every page: the name, the pages, and the network every value comes from.
export function Masthead() {
  return (
    <header className="border-b border-divider">
      <nav aria-label="Main" className="mx-auto flex max-w-page items-stretch px-4 sm:px-8">
        <Link
          href="/"
          className="flex min-h-11 items-center pr-3 font-display text-h3 font-bold uppercase wdth-display sm:pr-5"
        >
          Trivet
        </Link>
        <NavLink href="/">Level</NavLink>
        <NavLink href="/replay">Replay</NavLink>
        <p className="ml-auto flex items-center border-l border-divider pl-3 font-mono text-label uppercase wdth-data text-text-muted sm:pl-5">
          {net.network}
        </p>
      </nav>
    </header>
  );
}
