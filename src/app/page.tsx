import { Signature } from "@/components/signature";
import site from "@/lib/site.json";

// Home: the claim as the h1, and the level's last on-chain state in the first HTML response.
// The source is re-read about once a minute (see readLastState).
export default function Home() {
  return (
    <main className="mx-auto max-w-page px-4 py-12 sm:px-8 sm:py-20">
      <h1 className="text-display font-semibold tracking-tight text-balance">{site.thesis}</h1>
      <p className="mt-6 max-w-[65ch] text-lede text-pretty text-text-muted">{site.lede}</p>
      <Signature />
    </main>
  );
}
