// Trivet's record, rebuilt from the chain: every `Level` event the three testnet deployments emitted,
// read back with Soroban RPC's getEvents. Each event carries the verdict and the three readings
// behind it (contracts/trivet/src/lib.rs), so nothing here is inferred.
//
// Public RPC keeps about seven days of events. Ledgers are read in aligned blocks of BLOCK ledgers;
// a block that has closed never changes, so it is cached for as long as the cache keeps it, and
// only the block still being written is re-read.

import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import net from "./network.json";
import { legsOf, readFeeds, type RawFeed, type RawLeg } from "./trivet";
import type { AssetCode, Leg, LegStatus, Verdict } from "./trivet-types";

const BLOCK = 10_000; // the most ledgers one getEvents call scans
const LEDGER_S = 5; // testnet closes a ledger about every 5 seconds
const LEVEL_TOPIC = xdr.ScVal.scvSymbol("level").toXdr("base64");

/** Runs closer together than this are one cadence; a longer silence is shown as a gap. */
export const GAP_S = 45 * 60;

export const RANGES = { "24h": 24 * 3600, "7d": 7 * 24 * 3600 } as const;
export type Range = keyof typeof RANGES;

export type InstanceKey = "standard" | "strict" | "replay" | "replayTwo";
export const INSTANCES: { key: InstanceKey; contract: string; recorded: boolean }[] = [
  { key: "standard", contract: net.trivet, recorded: true },
  { key: "strict", contract: net.trivetStrict, recorded: true },
  { key: "replay", contract: net.replay.trivet, recorded: false },
  { key: "replayTwo", contract: net.replay.trivetTwo, recorded: false },
];

export type Decision = {
  /** Ledger close time the rule ran at (unix seconds). */
  at: number;
  ledger: number;
  tx: string;
  verdict: Verdict;
  /** The agreed price (14 decimals); "0" on a refusal. */
  price: string;
  toleranceBps: number;
  legs: Leg[];
};

export type AssetRow = { asset: AssetCode; decisions: Decision[] };
export type InstanceRecord = {
  key: InstanceKey;
  contract: string;
  recorded: boolean;
  rows: AssetRow[];
  /** Silences longer than GAP_S in the instance's whole record, inside the range; `lead` is the stretch before its first decision. */
  gaps: { from: number; to: number; lead?: boolean }[];
};

export type RecordView =
  | { ok: true; range: Range; from: number; to: number; ledger: number; oldestRetained: number; instances: InstanceRecord[] }
  | { ok: false; range: Range; error: string; attemptedAt: number };

type RpcEvent = { contractId: string; ledger: number; id: string; txHash: string; topic: string[]; value: string };
type RawLevel = { price: bigint; timestamp: bigint; read_at: bigint; reflector: RawLeg; redstone: RawLeg; chainlink: RawLeg };

const rpcUrl = () => process.env.STELLAR_RPC_URL || net.defaultRpcUrl;

async function call<T>(method: string, params?: object): Promise<T> {
  const res = await fetch(rpcUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${method}: the RPC answered ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}

/** Every Level event of the three deployments in ledgers [start, end), paging if a block is busy. */
async function readEvents(start: number, end: number): Promise<RpcEvent[]> {
  const filters = [{ type: "contract", contractIds: INSTANCES.map((i) => i.contract), topics: [[LEVEL_TOPIC, "**"]] }];
  const out: RpcEvent[] = [];
  let cursor: string | undefined;
  for (;;) {
    const r = await call<{ events: RpcEvent[]; cursor: string }>(
      "getEvents",
      cursor ? { filters, pagination: { cursor, limit: 1000 } } : { startLedger: start, endLedger: end, filters, pagination: { limit: 1000 } },
    );
    out.push(...r.events.filter((e) => e.ledger < end));
    if (r.events.length < 1000) return out;
    cursor = r.cursor;
  }
}

/** A block that has closed: its events are final. */
async function readClosedBlock(start: number): Promise<RpcEvent[]> {
  "use cache";
  cacheLife("max");
  return readEvents(start, start + BLOCK);
}

const tokenToAsset = new Map(Object.entries(net.assets).map(([code, token]) => [token, code as AssetCode]));

function decode(e: RpcEvent, feeds: Map<string, RawFeed[]>): { contract: string; asset: AssetCode; d: Decision } | null {
  const topic = e.topic.map((t) => scValToNative(xdr.ScVal.fromXdr(t, "base64")) as unknown);
  const assetTopic = topic[1] as [string, string];
  const asset = assetTopic[0] === "Stellar" ? tokenToAsset.get(assetTopic[1]) : undefined;
  const feed = feeds.get(e.contractId)?.find((f) => f.asset[1] === assetTopic[1]);
  if (!asset || !feed) return null;
  const v = scValToNative(xdr.ScVal.fromXdr(e.value, "base64")) as RawLevel;
  const at = Number(v.read_at);
  return {
    contract: e.contractId,
    asset,
    d: {
      at,
      ledger: e.ledger,
      tx: e.txHash,
      verdict: (topic[2] as [Verdict])[0],
      price: v.price.toString(),
      toleranceBps: feed.tolerance_bps,
      legs: legsOf(v, feed).legs,
    },
  };
}

function gapsOf(times: number[], from: number, to: number): { from: number; to: number; lead?: boolean }[] {
  const gaps: { from: number; to: number; lead?: boolean }[] = [];
  let last = from;
  for (const [n, t] of times.entries()) {
    if (t - last > GAP_S) gaps.push({ from: last, to: t, lead: n === 0 });
    last = t;
  }
  if (to - last > GAP_S) gaps.push({ from: last, to });
  return gaps;
}

/** The record for the last `range`, re-read about once a minute. A failed read is returned as such. */
export async function readRecord(range: Range): Promise<RecordView> {
  "use cache";
  cacheLife("minutes");
  try {
    const health = await call<{ latestLedger: number; oldestLedger: number; latestLedgerCloseTime: string }>("getHealth");
    const to = Number(health.latestLedgerCloseTime);
    const from = to - RANGES[range];
    const firstLedger = Math.max(health.oldestLedger + 1, health.latestLedger - Math.ceil((RANGES[range] / LEDGER_S) * 1.15));
    const blocks: Promise<RpcEvent[]>[] = [];
    for (let b = Math.floor(firstLedger / BLOCK) * BLOCK; b <= health.latestLedger; b += BLOCK) {
      const closed = b + BLOCK <= health.latestLedger && b > health.oldestLedger;
      blocks.push(closed ? readClosedBlock(b) : readEvents(Math.max(b, health.oldestLedger + 1), b + BLOCK));
    }
    const [events, feedLists] = await Promise.all([
      Promise.all(blocks).then((bs) => bs.flat()),
      Promise.all(INSTANCES.map((i) => readFeeds(i.contract))),
    ]);
    const feeds = new Map(INSTANCES.map((i, n) => [i.contract, feedLists[n]]));

    const byKey = new Map<string, Decision[]>();
    for (const e of events) {
      const r = decode(e, feeds);
      if (!r || r.d.at < from) continue;
      const k = `${r.contract}:${r.asset}`;
      byKey.set(k, [...(byKey.get(k) ?? []), r.d]);
    }

    const instances = INSTANCES.map((inst, n): InstanceRecord => {
      const assets = feedLists[n].map((f) => tokenToAsset.get(f.asset[1])).filter((a): a is AssetCode => !!a);
      const rows = assets.map((asset) => ({
        asset,
        decisions: (byKey.get(`${inst.contract}:${asset}`) ?? []).sort((a, b) => a.at - b.at || a.ledger - b.ledger),
      }));
      const times = [...new Set(rows.flatMap((r) => r.decisions.map((d) => d.at)))].sort((a, b) => a - b);
      return { ...inst, rows, gaps: inst.recorded ? gapsOf(times, from, to) : [] };
    });

    return { ok: true, range, from, to, ledger: health.latestLedger, oldestRetained: health.oldestLedger, instances };
  } catch (e) {
    return { ok: false, range, error: e instanceof Error ? e.message : String(e), attemptedAt: Math.floor(Date.now() / 1000) };
  }
}

/** A run of identical notable decisions: the same verdict and the same three leg states, unbroken. */
export type Streak = {
  instance: InstanceKey;
  asset: AssetCode;
  verdict: Verdict;
  statuses: LegStatus[];
  count: number;
  first: Decision;
  last: Decision;
};

/**
 * Refusals, and prices kept by overruling a reading, newest first. Consecutive decisions with the
 * same verdict and leg states, with no silence in the record between them, are one entry, so a
 * deployment that refuses for an hour reads as one line with its count, not four.
 */
export function streaks(instances: InstanceRecord[]): Streak[] {
  const out: Streak[] = [];
  for (const inst of instances) {
    for (const row of inst.rows) {
      let cur: Streak | null = null;
      for (const d of row.decisions) {
        const statuses = d.legs.map((l) => l.status);
        const notable = d.verdict !== "Agreed" || statuses.includes("Overruled");
        // A silence in the record ends a run: what happened in between is not known.
        const same =
          cur && cur.verdict === d.verdict && cur.statuses.join() === statuses.join() && d.at - cur.last.at <= GAP_S;
        if (!notable) {
          cur = null;
        } else if (cur && same) {
          cur.count++;
          cur.last = d;
        } else {
          cur = { instance: inst.key, asset: row.asset, verdict: d.verdict, statuses, count: 1, first: d, last: d };
          out.push(cur);
        }
      }
    }
  }
  return out.sort((a, b) => b.last.at - a.last.at);
}
