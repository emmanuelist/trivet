// Trivet's aggregation rule in the browser: contracts/trivet/src/aggregate.rs, included unchanged in
// contracts/lab and compiled to public/lab/trivet-rule.wasm (CI checks the committed bytes). The
// byte layout is documented in contracts/lab/src/lib.rs.

import type { LegStatus, Verdict } from "./trivet-types";

export type RuleInput = {
  now: number;
  toleranceBps: number;
  /** Reflector, RedStone, Chainlink. `null` is a network that returned nothing. */
  legs: ({ price: bigint; timestamp: number } | null)[];
  windows: number[];
};
export type RuleOutput = {
  verdict: Verdict;
  price: bigint;
  timestamp: number;
  legs: { status: LegStatus; price: bigint; timestamp: number }[];
};

const VERDICTS: Verdict[] = ["Agreed", "RefusedWide", "RefusedStale"];
const STATUSES: LegStatus[] = ["Agrees", "Overruled", "Stale", "Silent", "Alone"];
const MASK = (1n << 64n) - 1n;

type Exports = { memory: WebAssembly.Memory; buf: () => number; run: () => void };

/** Loads the rule once; returns a function that runs it. */
export async function loadRule(url = "/lab/trivet-rule.wasm"): Promise<(input: RuleInput) => RuleOutput> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`the rule (${url}) answered HTTP ${res.status}`);
  const { instance } = await WebAssembly.instantiate(await res.arrayBuffer());
  const x = instance.exports as unknown as Exports;

  return (input) => {
    const w = new DataView(x.memory.buffer, x.buf(), 135);
    w.setBigUint64(0, BigInt(input.now), true);
    w.setUint32(8, input.toleranceBps, true);
    input.legs.forEach((leg, i) => {
      const o = 12 + i * 41;
      w.setUint8(o, leg ? 1 : 0);
      const p = leg?.price ?? 0n;
      w.setBigUint64(o + 1, p & MASK, true);
      w.setBigInt64(o + 9, p >> 64n, true);
      w.setBigUint64(o + 17, BigInt(leg?.timestamp ?? 0), true);
      w.setBigUint64(o + 25, BigInt(input.windows[i]), true);
    });
    x.run();
    const r = new DataView(x.memory.buffer, x.buf(), 100);
    const i128 = (o: number) => (r.getBigInt64(o + 8, true) << 64n) | r.getBigUint64(o, true);
    return {
      verdict: VERDICTS[r.getUint8(0)],
      price: i128(1),
      timestamp: Number(r.getBigUint64(17, true)),
      legs: [0, 1, 2].map((i) => {
        const o = 25 + i * 25;
        return { status: STATUSES[r.getUint8(o)], price: i128(o + 1), timestamp: Number(r.getBigUint64(o + 17, true)) };
      }),
    };
  };
}
