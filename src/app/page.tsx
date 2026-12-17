import { Signature } from "@/components/signature";
import site from "@/lib/site.json";

// PLACEHOLDER LAYOUT. A centred headline, lede and card is a scaffold to prove the floor, not a
// design: replace the composition in the direction step (internal design rules, section 6). Keep what
// matters: the thesis as the h1, and the signature component's last state in the first HTML.
// Its source is re-read about once a minute (see readLastState).
export default function Home() {
  return (
    <main className="mx-auto max-w-page px-4 py-12 sm:px-8 sm:py-20">
      <h1 className="text-display font-semibold tracking-tight text-balance">{site.thesis}</h1>
      <p className="mt-6 max-w-[65ch] text-lede text-pretty text-text-muted">{site.lede}</p>
      <Signature />
    </main>
  );
}
