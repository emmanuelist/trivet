// The recorder: calls Trivet's `record(asset)` on testnet for every configured asset on both
// deployments, so each decision, refusals included, is written on chain as a `Level` event.
//
// A refused borrow reverts and its events are dropped (docs/DECISIONS.md D-006); these calls
// are how the record of refusals is kept. The scheduled recorder is the app's /api/record route
// (src/lib/recorder.ts, on a Vercel schedule); this script runs the same calls by hand.
//
// Usage: RECORDER_SECRET=S... node scripts/record.mjs
// Env:   RECORDER_SECRET (required, a funded testnet account), STELLAR_RPC_URL (optional)

import { readFileSync, appendFileSync } from "node:fs";
import { Address, Contract, Keypair, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";

const net = JSON.parse(readFileSync(new URL("../src/lib/network.json", import.meta.url), "utf8"));
const secret = process.env.RECORDER_SECRET;
if (!secret) {
  console.error("RECORDER_SECRET is not set: give a funded Stellar testnet secret key.");
  process.exit(2);
}
const signer = Keypair.fromSecret(secret);
const server = new rpc.Server(process.env.STELLAR_RPC_URL || net.defaultRpcUrl);
const instances = [
  ["standard", net.trivet],
  ["strict", net.trivetStrict],
];

async function record(contractId, asset) {
  const token = net.assets[asset];
  const arg = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Stellar"), new Address(token).toScVal()]);
  const account = await server.getAccount(signer.publicKey());
  const built = new TransactionBuilder(account, { fee: "1000000", networkPassphrase: net.passphrase })
    .addOperation(new Contract(contractId).call("record", arg))
    .setTimeout(60)
    .build();
  const tx = await server.prepareTransaction(built); // simulates, then sets resources and fee
  tx.sign(signer);
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR") throw new Error(`rejected: ${sent.errorResult?.result().switch().name ?? "unknown"}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") throw new Error(`${done.status} ${sent.hash}`);
  const o = scValToNative(done.returnValue);
  return { hash: sent.hash, ledger: done.ledger, verdict: o.verdict[0] };
}

const rows = [];
let failures = 0;
for (const [name, id] of instances) {
  for (const asset of Object.keys(net.assets)) {
    try {
      const r = await record(id, asset);
      rows.push(`| ${name} | ${asset} | ${r.verdict} | ${r.ledger} | [${r.hash.slice(0, 8)}](${net.explorer}/tx/${r.hash}) |`);
      console.log(`${name} ${asset}: ${r.verdict} at ledger ${r.ledger}, tx ${r.hash}`);
    } catch (e) {
      failures++;
      rows.push(`| ${name} | ${asset} | not recorded | | ${String(e.message ?? e).slice(0, 80)} |`);
      console.error(`${name} ${asset}: not recorded: ${e.message ?? e}`);
    }
  }
}

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    ["| Instance | Asset | Verdict | Ledger | Transaction |", "|---|---|---|---|---|", ...rows, ""].join("\n"),
  );
}
// One source or one call failing is part of the record; every call failing means the recorder is broken.
process.exit(failures === rows.length ? 1 : 0);
