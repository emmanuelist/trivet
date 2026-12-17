// Submits a Blend borrow on testnet even when its simulation fails, so the pool's refusal is
// recorded on chain as a failed transaction instead of stopping at the simulator.
//
// The Stellar CLI and SDK simulate first and will not send a call that the simulation rejects.
// This script simulates the same borrow for 1 USDC, takes its footprint and resources (the
// same ledger entries are read), doubles the CPU budget and fee for margin, sets the real
// amount in the call and in its authorisation entry, signs and sends. The network then runs
// the real borrow and the pool rejects it on chain.
//
// Usage: node contracts/scripts/borrow-anyway.mjs <pool env key> <borrower identity> <usdc>
// Reads contract ids from contracts/scripts/blend-testnet.env and the borrower's key from the
// Stellar CLI (`stellar keys show`).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Address, Contract, Keypair, nativeToScVal, Networks, rpc, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

const [poolKey, borrowerId, usdcArg] = process.argv.slice(2);
if (!poolKey || !borrowerId || !/^\d+$/.test(usdcArg ?? "")) {
  console.error("usage: node contracts/scripts/borrow-anyway.mjs <pool env key> <borrower identity> <usdc>");
  process.exit(2);
}
const env = Object.fromEntries(
  readFileSync(new URL("./blend-testnet.env", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => l.split("=")),
);
const pool = env[poolKey];
if (!pool) throw new Error(`no ${poolKey} in blend-testnet.env`);
const kp = Keypair.fromSecret(execFileSync("stellar", ["keys", "show", borrowerId]).toString().trim());
const server = new rpc.Server(process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org");
const me = new Address(kp.publicKey()).toScVal();

/** Blend `submit` requests: one borrow (request_type 4) of `stroops` USDC. */
const borrow = (stroops) =>
  xdr.ScVal.scvVec([
    xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("address"), val: new Address(env.USDC_SAC).toScVal() }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("amount"), val: nativeToScVal(stroops, { type: "i128" }) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("request_type"), val: xdr.ScVal.scvU32(4) }),
    ]),
  ]);
const build = (account, stroops) =>
  new TransactionBuilder(account, { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(pool).call("submit", me, me, me, borrow(stroops)))
    .setTimeout(120)
    .build();

const amount = BigInt(usdcArg) * 10_000_000n;
const account = await server.getAccount(kp.publicKey());
const real = build(account, amount);
const sim = await server.simulateTransaction(real);
let tx;
if (!rpc.Api.isSimulationError(sim)) {
  console.log(`simulation accepts the borrow of ${usdcArg} USDC; sending it as simulated`);
  tx = rpc.assembleTransaction(real, sim).build();
} else {
  console.log(`simulation rejects the borrow of ${usdcArg} USDC: ${sim.error.split("\n")[0]}`);
  const probe = await server.simulateTransaction(build(account, 10_000_000n));
  if (rpc.Api.isSimulationError(probe)) throw new Error(`the 1 USDC probe fails too: ${probe.error}`);
  // Authorise the real amount: the entry signs the call's arguments, amount included.
  for (const entry of probe.result.auth) {
    entry.rootInvocation.function.contractFn.args[3] = borrow(amount);
  }
  const data = probe.transactionData.build();
  const r = data.resources;
  probe.transactionData.setResources(r.instructions * 2, r.diskReadBytes ?? r.readBytes, r.writeBytes);
  probe.transactionData.setResourceFee(BigInt(data.resourceFee) * 2n);
  probe.minResourceFee = String(BigInt(probe.minResourceFee) * 2n);
  tx = rpc.assembleTransaction(real, probe).build();
}
tx.sign(kp);
const sent = await server.sendTransaction(tx);
if (sent.status === "ERROR") throw new Error(`rejected before execution: ${JSON.stringify(sent.errorResult)}`);
const done = await server.pollTransaction(sent.hash, { attempts: 30 });
console.log(`${done.status} at ledger ${done.ledger}: https://stellar.expert/explorer/testnet/tx/${sent.hash}`);
