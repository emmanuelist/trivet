// How Blend's two largest listed pools on Stellar mainnet are priced, read-only.
//
// For each pool: its oracle (get_config().oracle), the sources that oracle reads (an
// oracle-aggregator adapter lists them in oracles()), which source each asset uses
// (asset_configs()), and the pool's holdings valued at its own oracle's prices.
// Every value is a simulated call on mainnet: no keys, nothing submitted.
//
//   node scripts/blend-mainnet.mjs          # report
//   node scripts/blend-mainnet.mjs --json   # the same, as JSON
//
// RPC: MAINNET_RPC_URL, or https://mainnet.sorobanrpc.com.

import { Account, Address, BASE_FEE, Networks, Operation, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

const RPC = process.env.MAINNET_RPC_URL || "https://mainnet.sorobanrpc.com";
const server = new rpc.Server(RPC);
// Any account works as the source of a simulation; this one is never charged.
const SOURCE = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");

/** The two largest pools the Blend app lists (backstop reward zones), by holdings. */
const POOLS = [
  "CAJJZSGMMM3PD7N33TAPHGBUGTB43OC73HVIK2L2G6BNGGGYOSSYBXBD",
  "CBAKAZUEJBAFA2DCGBRS2WKJT3FNIMJBHTFL76AY7XMAVEINQNNIQWAO",
];

/** Oracle networks' mainnet contracts, as listed on developers.stellar.org (oracle providers). */
const KNOWN = {
  CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN: "Reflector (CEX/DEX)",
  CALI2BYU2JE6WVRUFYTS6MSBNEHGJ35P4AVCZYF3B6QOE3QKOB2PLE6M: "Reflector (Stellar DEX)",
  CBKGPWGKSKZF52CFHMTRR23TBWTPMRDIYZ4O2P5VS65BMHYH4DXMCJZC: "Reflector (FX)",
};

async function call(contract, fn, args = []) {
  const tx = new TransactionBuilder(SOURCE, { fee: BASE_FEE, networkPassphrase: Networks.PUBLIC })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(60)
    .build();
  const r = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(r)) throw new Error(`${fn} on ${contract}: ${String(r.error).slice(0, 160)}`);
  return scValToNative(r.result.retval);
}

const stellarAsset = (a) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Stellar"), new Address(a).toScVal()]);
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

async function readPool(pool) {
  const cfg = await call(pool, "get_config");
  const oracle = cfg.oracle;
  const decimals = Number(await call(oracle, "decimals"));
  // An oracle-aggregator adapter lists its sources; a direct SEP-40 oracle has no oracles().
  let sources = null;
  let perAsset = {};
  try {
    sources = (await call(oracle, "oracles")).map((o) => o.address);
    const configs = await call(oracle, "asset_configs");
    for (const [k, v] of configs instanceof Map ? configs : Object.entries(configs)) perAsset[JSON.stringify(k)] = Number(v.oracle_index);
  } catch {
    sources = null;
  }
  const reserves = await call(pool, "get_reserve_list");
  const holdings = [];
  for (const token of reserves) {
    const symbol = await call(token, "symbol").catch(() => short(token));
    const tokenDecimals = Number(await call(token, "decimals").catch(() => 7));
    const balance = BigInt(await call(token, "balance", [new Address(pool).toScVal()]).catch(() => 0n));
    const pd = await call(oracle, "lastprice", [stellarAsset(token)]).catch(() => null);
    const price = pd ? Number(pd.price) / 10 ** decimals : null;
    const usd = price === null ? null : (Number(balance) / 10 ** tokenDecimals) * price;
    holdings.push({ asset: token, symbol: symbol === "native" ? "XLM" : symbol, usd });
  }
  const usd = holdings.reduce((n, h) => n + (h.usd ?? 0), 0);
  return { pool, oracle, sources, perAsset, holdings, usd };
}

const { sequence } = await server.getLatestLedger();
const pools = [];
for (const p of POOLS) pools.push(await readPool(p));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ ledger: sequence, rpc: RPC, pools }, null, 2));
} else {
  const usd = (n) => `${Math.round(n).toLocaleString("en-US")} USD`;
  console.log(`Blend mainnet, read at ledger ${sequence.toLocaleString("en-US")} via ${RPC}\n`);
  for (const p of pools) {
    console.log(`Pool ${p.pool}`);
    console.log(`  oracle   ${p.oracle}`);
    if (p.sources) {
      console.log(`  sources  ${p.sources.length}: ${p.sources.map((s) => `${KNOWN[s] ?? "unlisted"} ${s}`).join("; ")}`);
      const indexes = [...new Set(Object.values(p.perAsset))];
      console.log(`  assets   ${Object.keys(p.perAsset).length}, reading source index ${indexes.join(", ")}`);
    } else {
      console.log("  sources  the oracle is called directly (no oracles() list)");
    }
    console.log(`  holdings ${p.holdings.map((h) => `${h.symbol} ${h.usd === null ? "no price" : usd(h.usd)}`).join(" · ")}`);
    console.log(`  total    ${usd(p.usd)}, valued at the pool's own oracle prices\n`);
  }
  const total = pools.reduce((n, p) => n + p.usd, 0);
  const single = pools.filter((p) => p.sources && p.sources.length === 1).reduce((n, p) => n + p.usd, 0);
  console.log(`Priced through an oracle with exactly one source: ${usd(single)} of ${usd(total)} in these pools.`);
}
