import { Level } from "@/components/level/level";
import site from "@/lib/site.json";

// Home: the claim as the h1, and Trivet's live decision for XLM in the first HTML response.
// Phones read claim, level, description; from 1024 px the level takes the right column.
// The decision is re-read from testnet about once a minute (see readLevel).
export default function Home() {
  return (
    <main className="mx-auto max-w-page px-4 py-10 sm:px-8 sm:py-20">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,38rem)] lg:gap-x-16 lg:gap-y-8">
        <h1 className="font-display text-display font-bold uppercase wdth-display pb-2 text-balance lg:self-end">
          {site.thesis}
        </h1>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Level />
        </div>
        <p className="max-w-[65ch] text-lede text-pretty text-text-muted lg:col-start-1">{site.lede}</p>
      </div>
    </main>
  );
}
