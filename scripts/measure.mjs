// What Trivet changes, measured from the chain. Read-only: no keys, no transactions.
//
// 1. Loss on the replayed 22 Feb jump: what each replay pool paid out on the same borrow, read from
//    Horizon (the borrow transactions are listed in docs/EVIDENCE.md, E-018).
// 2. Cost in availability: every decision each Trivet deployment emitted in the events public RPC
//    still holds (about seven days), by verdict, and how often each network's reading was overruled.
//    The baseline is the 22 Feb shape, a pool priced by one feed: the reading in Reflector's slot, used
//    whenever it is fresh. It never refuses a fresh reading and never overrules one.
//
// Usage: node scripts/measure.mjs            (prints a report; run `pnpm install` first)
//        node scripts/measure.mjs --json     (prints the same numbers as JSON)
// Env:   STELLAR_RPC_URL, HORIZON_URL (optional; public testnet endpoints by default)

import { readFileSync } from "node:fs";
import { scValToNative, xdr } from "@stellar/stellar-sdk";

const net = JSON.parse(readFileSync(new URL("../src/lib/network.json", import.meta.url), "utf8"));
const RPC = process.env.STELLAR_RPC_URL || net.defaultRpcUrl;
const HORIZON = process.env.HORIZON_URL || "https://horizon-testnet.stellar.org";
const BLOCK = 10_000; // the most ledgers one getEvents call scans
const LEVEL = xdr.ScVal.scvSymbol("level").toXdr("base64");

// The same borrow (5,000 USDC against 2,000 XLM, during the replayed jump) sent to each replay pool.
const BORROWS = [
  { pool: "single feed", contract: net.replay.poolSingle, tx: "662c114110afee07ee26ab3ab1dcb05a4388adabac1e2ffac7ac78e3500a6d24" },
  { pool: "Trivet", contract: net.replay.poolTrivet, tx: "ff8683c9e798fc592dc8c763839845ea7f45b9199fe7d0c9775c66c7c18b96d7" },
];
const INSTANCES = [
  ["standard", net.trivet],
  ["strict", net.trivetStrict],
  ["replay", net.replay.trivet],
  ["replay, Chainlink out", net.replay.trivetTwo],
];
const NETWORKS = ["reflector", "redstone", "chainlink"];
const assetOf = new Map(Object.entries(net.assets).map(([code, token]) => [token, code]));

async function json(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

async function rpc(method, params) {
  const r = await json(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (r.error) throw new Error(`${method}: ${r.error.message}`);
  return r.result;
}

async function paidOut({ pool, contract, tx }) {
  const t = await json(`${HORIZON}/transactions/${tx}`);
  const ops = await json(`${HORIZON}/transactions/${tx}/operations`);
  const out = {};
  for (const op of ops._embedded.records)
    for (const c of op.asset_balance_changes ?? [])
      if (c.type === "transfer" && c.from === contract) out[c.asset_code ?? "XLM"] = (out[c.asset_code ?? "XLM"] ?? 0) + Number(c.amount);
  return { pool, tx, ledger: t.ledger, successful: t.successful, paidOut: out };
}

async function events() {
  const health = await rpc("getHealth");
  const filters = [{ type: "contract", contractIds: INSTANCES.map(([, c]) => c), topics: [[LEVEL, "**"]] }];
  const all = [];
  for (let start = health.oldestLedger + 1; start <= health.latestLedger; start += BLOCK) {
    const end = Math.min(start + BLOCK, health.latestLedger + 1);
    let r = await rpc("getEvents", { startLedger: start, endLedger: end, filters, pagination: { limit: 1000 } });
    all.push(...r.events);
    while (r.events.length === 1000) {
      r = await rpc("getEvents", { filters, pagination: { cursor: r.cursor, limit: 1000 } });
      all.push(...r.events.filter((e) => e.ledger < end));
    }
  }
  return { health, events: all };
}

const tag = (v) => (Array.isArray(v) ? v[0] : v); // contract enums decode as [name]

function tally(evs) {
  const by = new Map(INSTANCES.map(([name, c]) => [c, { name, contract: c, decisions: 0, singleFeedFresh: 0, Agreed: 0, RefusedStale: 0, RefusedWide: 0, overruled: { reflector: 0, redstone: 0, chainlink: 0 }, assets: {} }]));
  for (const e of evs) {
    const s = by.get(e.contractId);
    if (!s) continue;
    const topic = e.topic.map((t) => scValToNative(xdr.ScVal.fromXdr(t, "base64")));
    const verdict = tag(topic[2]);
    const asset = assetOf.get(topic[1][1]) ?? topic[1][1];
    const v = scValToNative(xdr.ScVal.fromXdr(e.value, "base64"));
    s.decisions++;
    s[verdict]++;
    s.assets[asset] = (s.assets[asset] ?? 0) + 1;
    for (const n of NETWORKS) if (tag(v[n].status) === "Overruled") s.overruled[n]++;
    if (!["Stale", "Silent"].includes(tag(v.reflector.status))) s.singleFeedFresh++;
  }
  return [...by.values()];
}

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : "—");

const [borrows, { health, events: evs }] = await Promise.all([Promise.all(BORROWS.map(paidOut)), events()]);
const deployments = tally(evs);
const span = { oldestLedger: health.oldestLedger + 1, latestLedger: health.latestLedger, ledgers: health.latestLedger - health.oldestLedger };

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ measuredAt: new Date().toISOString(), rpc: RPC, horizon: HORIZON, borrows, span, deployments }, null, 2));
} else {
  console.log(`Measured ${new Date().toISOString()} from ${HORIZON} and ${RPC}\n`);
  console.log("1. The replayed 22 Feb jump: the same borrow sent to both replay pools");
  for (const b of borrows) {
    const paid = Object.entries(b.paidOut).map(([a, n]) => `${n.toLocaleString("en-US")} ${a}`).join(", ") || "nothing";
    console.log(`   ${b.pool.padEnd(12)} ${b.successful ? "succeeded" : "failed   "}  paid out ${paid}  (ledger ${b.ledger}, tx ${b.tx.slice(0, 8)}…)`);
  }
  console.log(`\n2. Every decision in the retained events (ledgers ${span.oldestLedger.toLocaleString("en-US")}–${span.latestLedger.toLocaleString("en-US")}, about ${Math.round((span.ledgers * 5) / 86400)} days)`);
  console.log("   deployment              decisions   priced   refused stale   refused wide   overruled (Reflector / RedStone / Chainlink)   one feed would price");
  for (const d of deployments) {
    const o = d.overruled;
    console.log(
      `   ${d.name.padEnd(22)} ${String(d.decisions).padStart(10)} ${pct(d.Agreed, d.decisions).padStart(8)} ${`${d.RefusedStale} (${pct(d.RefusedStale, d.decisions)})`.padStart(15)} ${`${d.RefusedWide} (${pct(d.RefusedWide, d.decisions)})`.padStart(14)}   ${`${o.reflector} / ${o.redstone} / ${o.chainlink}`.padEnd(45)} ${pct(d.singleFeedFresh, d.decisions)}`,
    );
  }
  console.log("\n   One feed: the reading in Reflector's slot alone, priced whenever it was fresh (the 22 Feb shape).");
}
