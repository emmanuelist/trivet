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
  Keypair,
  rpc,
  scValToNative,
  TransactionBuilder,
  xdr,
} from "@stellar/stellar-sdk";
import { cacheLife } from "next/cache";
import net from "./network.json";

export const NETWORKS = ["reflector", "redstone", "chainlink"] as const;
export type Network = (typeof NETWORKS)[number];
export type LegStatus = "Agrees" | "Overruled" | "Stale" | "Silent" | "Alone";
export type Verdict = "Agreed" | "RefusedWide" | "RefusedStale";
export type AssetCode = keyof typeof net.assets;

export const NETWORK_NAME: Record<Network, string> = {
  reflector: "Reflector",
  redstone: "RedStone",
  chainlink: "Chainlink",
};

/** Prices are fixed-point integers with this many decimals, as Trivet's `decimals()` returns. */
export const PRICE_DECIMALS = 14;

export type Leg = {
  network: Network;
  status: LegStatus;
  /** 14-decimal integer as a string; "0" when the network returned nothing usable. */
  price: string;
  /** Unix seconds of the reading; 0 when silent. */
  timestamp: number;
  /** This network's freshness window for the asset, in seconds. */
  windowS: number;
  /** Distance from the reference (the median of the fresh readings), in basis points. */
  deviationBps: number | null;
};

export type LevelRead =
  | {
      ok: true;
      asset: AssetCode;
      contract: string;
      verdict: Verdict;
      /** The agreed price (14 decimals); "0" on a refusal. */
      price: string;
      /** Timestamp of the oldest agreeing reading; 0 on a refusal. */
      priceTimestamp: number;
      /** Ledger close time the rule ran at (unix seconds). */
      readAt: number;
      ledger: number;
      toleranceBps: number;
      /** Median of the fresh readings, which the tolerance is measured from; null under two fresh. */
      reference: string | null;
      legs: Leg[];
    }
  | { ok: false; asset: AssetCode; contract: string; error: string; attemptedAt: string };

type RawLeg = { status: [LegStatus]; price: bigint; timestamp: bigint };
type RawOutcome = {
  verdict: [Verdict];
  price: bigint;
  timestamp: bigint;
  read_at: bigint;
  reflector: RawLeg;
  redstone: RawLeg;
  chainlink: RawLeg;
};
type RawFeed = {
  asset: ["Stellar", string];
  tolerance_bps: number;
  windows: Record<Network, bigint>;
};

const rpcUrl = () => process.env.STELLAR_RPC_URL || net.defaultRpcUrl;

async function simulate(contractId: string, method: string, ...args: xdr.ScVal[]) {
  const server = new rpc.Server(rpcUrl());
  // Simulation needs a source account but never a signature or an existing account.
  const source = new Account(Keypair.random().publicKey(), "0");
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

async function readFeeds(contractId: string): Promise<RawFeed[]> {
  "use cache";
  cacheLife("hours"); // the configuration is immutable; this only bounds a cold start
  return (await simulate(contractId, "feeds")).value as RawFeed[];
}

async function readOutcome(contractId: string, asset: AssetCode) {
  const token = net.assets[asset];
  const arg = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Stellar"), new Address(token).toScVal()]);
  const [{ value, ledger }, feeds] = await Promise.all([
    simulate(contractId, "record", arg),
    readFeeds(contractId),
  ]);
  const feed = feeds.find((f) => f.asset[1] === token);
  if (!feed) throw new Error(`${asset} is not configured on this deployment`);
  const o = value as RawOutcome;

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
