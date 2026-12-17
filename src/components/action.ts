// The one filled control on a page: the vial-fluid fill is reserved for the action that matters
// most there, so it is the brightest block on the screen. Shared by links and buttons alike.
export const PRIMARY =
  "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 bg-accent px-5 font-mono text-small font-semibold uppercase wdth-data text-on-accent transition-[transform,background-color] duration-150 hover:bg-text active:scale-[0.98] motion-reduce:transition-none disabled:cursor-not-allowed disabled:bg-divider disabled:text-text-muted";

/** A secondary route: text with an underline and an arrow, never a second filled block. */
export const SECONDARY =
  "inline-flex min-h-11 items-center gap-2 font-mono text-small uppercase wdth-data text-text-muted underline decoration-border underline-offset-4 hover:text-text";
