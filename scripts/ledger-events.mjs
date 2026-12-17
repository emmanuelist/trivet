// Prints the oracle calls a mainnet transaction made, decoded from the ledger's full close meta.
//
// Public RPC keeps about 7 days of history and Horizon no longer serves transaction meta, so this
// reads the ledger from the AWS Open Data copy of Stellar's ledger metadata (Galexie format, one
// zstd-compressed LedgerCloseMetaBatch per ledger), which keeps diagnostic events.
//
// Usage: node scripts/ledger-events.mjs <ledger> <tx hash> [--all]
// Example (the 22 Feb 2026 USDC borrow):
//   node scripts/ledger-events.mjs 61340384 ae721cacee382bdecac8d2c47286ecd42cb4711f658bb2aec7cba60dc64a31ff

import { zstdDecompressSync } from "node:zlib";
import { xdr } from "@stellar/stellar-sdk";

const [ledgerArg, hash, flag] = process.argv.slice(2);
const ledger = Number(ledgerArg);
if (!Number.isInteger(ledger) || !/^[0-9a-f]{64}$/.test(hash ?? "")) {
  console.error("usage: node scripts/ledger-events.mjs <ledger> <tx hash> [--all]");
  process.exit(2);
}

const BUCKET = "https://aws-public-blockchain.s3.us-east-2.amazonaws.com/v1.1/stellar/ledgers/pubnet";
const PER_PARTITION = 64000; // from the dataset's .config.json
const hex = (n) => (0xffffffff - n).toString(16).toUpperCase().padStart(8, "0");
const start = Math.floor(ledger / PER_PARTITION) * PER_PARTITION;
const key = `${hex(start)}--${start}-${start + PER_PARTITION - 1}/${hex(ledger)}--${ledger}.xdr.zst`;

const res = await fetch(`${BUCKET}/${key}`);
if (!res.ok) {
  console.error(`ledger ${ledger}: HTTP ${res.status} for ${key}`);
  process.exit(1);
}
const batch = xdr.LedgerCloseMetaBatch.fromXdr(zstdDecompressSync(Buffer.from(await res.arrayBuffer())));
const lcm = batch.ledgerCloseMetas[0];
const body = lcm[lcm.type];
const json = (o) =>
  JSON.stringify(o, (_, x) =>
    typeof x === "bigint" ? x.toString() : x instanceof Uint8Array ? Buffer.from(x).toString("hex") : x,
  );

const tp = body.txProcessing.find((t) => json(t.result.transactionHash).includes(hash));
if (!tp) {
  console.error(`transaction ${hash} is not in ledger ${ledger}`);
  process.exit(1);
}
const meta = tp.txApplyProcessing[tp.txApplyProcessing.type];
// XDR values serialise through toJSON; work on that plain form (symbols as strings, bytes as hex).
const events = JSON.parse(json(meta.diagnosticEvents ?? meta.sorobanMeta?.diagnosticEvents ?? []));

const ORACLE_FNS = new Set(["lastprice", "prices", "price", "decimals"]);
const out = [];
for (const d of events) {
  const e = d.event;
  const topics = e.body.v0.topics;
  const fn = topics.map((t) => t.symbol).find((s) => s && ORACLE_FNS.has(s));
  if (!fn && flag !== "--all") continue;
  out.push({ contract: e.contract_id, topics, data: e.body.v0.data });
}
console.log(json({ source: `${BUCKET}/${key}`, ledger, hash, events: out }));
