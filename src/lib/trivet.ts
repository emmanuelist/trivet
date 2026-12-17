// Reads Trivet's live decision from Stellar testnet, on the server.
//
// `record(asset)` is simulated, never submitted: the simulation runs the contract's real rule on
// the three networks' current readings and returns the full outcome (verdict, price and each
// leg). `feeds()` returns the deployment's frozen tolerances and freshness windows.
// Interfaces: contracts/trivet/src/lib.rs and aggregate.rs; recorded in docs/CONTEXT.md.

import {
  Account,
  Address,
  Contract,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import net from "./network.json";

export * from "./trivet-types";
import { NETWORKS, type AssetCode, type Leg, type LegStatus, type LevelRead, type Network, type Verdict } from "./trivet-types";

export type RawLeg = { status: [LegStatus]; price: bigint; timestamp: bigint };
export type RawOutcome = {
  verdict: [Verdict];
  price: bigint;
  timestamp: bigint;
  read_at: bigint;
  reflector: RawLeg;
  redstone: RawLeg;
  chainlink: RawLeg;
};
export type RawFeed = {
  asset: ["Stellar", string];
  tolerance_bps: number;
  windows: Record<Network, bigint>;
};

/** The all-zero public key: valid, unfunded, never used to sign. */
const SIMULATION_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

const rpcUrl = () => process.env.STELLAR_RPC_URL || net.defaultRpcUrl;

export async function simulate(contractId: string, method: string, ...args: xdr.ScVal[]) {
  const server = new rpc.Server(rpcUrl());
  // Simulation needs a source account but never a signature or an existing account: a fixed,
  // valid public key keeps every read deterministic (and prerenderable).
  const source = new Account(SIMULATION_SOURCE, "0");
  const tx = new TransactionBuilder(source, { fee: "100", networkPassphrase: net.passphrase })
    .addOperation(new Contract(contractId).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  if (!sim.result) throw new Error(`${method} returned no result`);
  return { value: scValToNative(sim.result.retval) as unknown, ledger: sim.latestLedger };
}

function median(values: bigint[]): bigint | null {
  const v = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (v.length === 2) return (v[0] + v[1]) / 2n; // floor for positive values, as the contract
  if (v.length === 3) return v[1];
  return null;
}

const FRESH: LegStatus[] = ["Agrees", "Overruled", "Alone"];

/** Basis points with two decimals, computed in integers before the final division. */
function deviationBps(price: bigint, ref: bigint): number {
  return Number(((price - ref) * 1_000_000n) / ref) / 100;
}

export async function readFeeds(contractId: string): Promise<RawFeed[]> {
  "use cache";
  cacheLife("hours"); // the configuration is immutable; this only bounds a cold start
  return (await simulate(contractId, "feeds")).value as RawFeed[];
}

export type RawSources = Record<Network, string>;

/** The three oracle contracts a deployment reads, as set at its construction. */
export async function readSources(contractId: string): Promise<RawSources> {
  "use cache";
  cacheLife("hours"); // immutable, like the feeds
  return (await simulate(contractId, "sources")).value as RawSources;
}

/** The decision as of the latest ledger, uncached: for pages that follow a replay live. */
export async function readLevelNow(contractId: string, asset: AssetCode): Promise<Extract<LevelRead, { ok: true }>> {
  return readOutcome(contractId, asset);
}

export function assetArg(asset: AssetCode) {
  return xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Stellar"), new Address(net.assets[asset]).toScVal()]);
}

/**
 * The three legs of a decision, as Trivet returned or emitted them, with each one's distance from
 * the reference: the median of the fresh readings, computed as the contract does.
 */
export function legsOf(o: Pick<RawOutcome, Network>, feed: RawFeed): { legs: Leg[]; ref: bigint | null } {
  const fresh = NETWORKS.filter((n) => FRESH.includes(o[n].status[0])).map((n) => o[n].price);
  const ref = median(fresh);
  const legs: Leg[] = NETWORKS.map((n) => ({
    network: n,
    status: o[n].status[0],
    price: o[n].price.toString(),
    timestamp: Number(o[n].timestamp),
    windowS: Number(feed.windows[n]),
    deviationBps: ref && o[n].price > 0n ? deviationBps(o[n].price, ref) : null,
  }));
  return { legs, ref };
}

async function readOutcome(contractId: string, asset: AssetCode) {
  const token = net.assets[asset];
  const [{ value, ledger }, feeds] = await Promise.all([
    simulate(contractId, "record", assetArg(asset)),
    readFeeds(contractId),
  ]);
  const feed = feeds.find((f) => f.asset[1] === token);
  if (!feed) throw new Error(`${asset} is not configured on this deployment`);
  const o = value as RawOutcome;
  const { legs, ref } = legsOf(o, feed);

  return {
    ok: true as const,
    asset,
    contract: contractId,
    verdict: o.verdict[0],
    price: o.price.toString(),
    priceTimestamp: Number(o.timestamp),
    readAt: Number(o.read_at),
    ledger,
    toleranceBps: feed.tolerance_bps,
    reference: ref?.toString() ?? null,
    legs,
  };
}

/**
 * Trivet's decision for one asset, re-read about once a minute. The cached result is part of the
 * prerendered page, so the level is filled in the first HTML response. A failed read is returned
 * as such, with when it was attempted; no value is ever invented in its place.
 */
export async function readLevel(
  asset: AssetCode = "XLM",
  contractId: string = net.trivet,
): Promise<LevelRead> {
  "use cache";
  cacheLife("minutes");
  try {
    return await readOutcome(contractId, asset);
  } catch (e) {
    return {
      ok: false,
      asset,
      contract: contractId,
      error: e instanceof Error ? e.message : String(e),
      attemptedAt: new Date().toISOString(),
    };
  }
}
