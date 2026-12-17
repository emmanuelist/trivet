// Trivet's mark: the level reduced to its parts. A vial with its bubble at rest, standing on three
// legs. Drawn on a 32-unit grid so it holds at 16 px in a browser tab. The same geometry is used by
// the masthead, the tab icon (app/icon.svg), the home-screen icon and the link preview.

export const MARK_COLOURS = {
  ground: "#1a1b16", // --color-surface
  metal: "#bebeb6", // --color-leg
  bubble: "#cdf450", // --color-agreed
};

/** The mark's paths on a 32×32 grid, without a ground. */
export function MarkPaths({ metal, bubble }: { metal: string; bubble: string }) {
  return (
    <>
      <rect x="4.5" y="6.5" width="23" height="8" rx="4" fill="none" stroke={metal} strokeWidth="2" />
      <rect x="12" y="8.75" width="8" height="3.5" rx="1.75" fill={bubble} />
      <path d="M12.5 15.5 7.5 27M16 15.5V27M19.5 15.5 24.5 27" fill="none" stroke={metal} strokeWidth="2" strokeLinecap="round" />
    </>
  );
}

/** The mark as an SVG data URI, for generated images (their renderer takes no components inside <svg>). */
export function markDataUri(ground?: string): string {
  const { metal, bubble } = MARK_COLOURS;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">${ground ? `<rect width="32" height="32" fill="${ground}"/>` : ""}<rect x="4.5" y="6.5" width="23" height="8" rx="4" fill="none" stroke="${metal}" stroke-width="2"/><rect x="12" y="8.75" width="8" height="3.5" rx="1.75" fill="${bubble}"/><path d="M12.5 15.5 7.5 27M16 15.5V27M19.5 15.5 24.5 27" fill="none" stroke="${metal}" stroke-width="2" stroke-linecap="round"/></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

/** The mark for the page: inherits size; colours from the theme tokens. */
export function Mark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <MarkPaths metal="var(--color-leg)" bubble="var(--color-agreed)" />
    </svg>
  );
}
