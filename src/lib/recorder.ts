// The recorder: calls Trivet's `record(asset)` on testnet for every configured asset on the standard
// and strict deployments, so each decision, refusals included, is written on chain as a `Level`
// event. A refused borrow reverts and its events are dropped (docs/DECISIONS.md D-006); these calls
// are how the record of refusals is kept. Run on a Vercel schedule by app/api/record/route.ts.

import { Contract, Keypair, rpc, scValToNative, TransactionBuilder } from "@stellar/stellar-sdk";
import net from "./network.json";
import { assetArg } from "./trivet";
import type { AssetCode, Verdict } from "./trivet-types";

export type RecordRow =
  | { instance: string; asset: AssetCode; ok: true; verdict: Verdict; ledger: number; hash: string }
  | { instance: string; asset: AssetCode; ok: false; error: string };

const INSTANCES = [
  ["standard", net.trivet],
  ["strict", net.trivetStrict],
] as const;

/**
 * One `record` call per asset per deployment, one after another: every call is signed by the same
 * account, so each needs the sequence number the previous one used. A failed call is reported and
 * the run goes on; one source or one call failing is part of the record.
 */
export async function recordAll(secret: string): Promise<RecordRow[]> {
  const signer = Keypair.fromSecret(secret);
  const server = new rpc.Server(process.env.STELLAR_RPC_URL || net.defaultRpcUrl);
  const rows: RecordRow[] = [];
  for (const [instance, contractId] of INSTANCES) {
    for (const asset of Object.keys(net.assets) as AssetCode[]) {
      try {
        const account = await server.getAccount(signer.publicKey());
        const built = new TransactionBuilder(account, { fee: "1000000", networkPassphrase: net.passphrase })
          .addOperation(new Contract(contractId).call("record", assetArg(asset)))
          .setTimeout(60)
          .build();
        const tx = await server.prepareTransaction(built); // simulates, then sets resources and fee
        tx.sign(signer);
        const sent = await server.sendTransaction(tx);
        if (sent.status === "ERROR") throw new Error("the network rejected the transaction");
        const done = await server.pollTransaction(sent.hash, { attempts: 30 });
        if (done.status !== "SUCCESS") throw new Error(`transaction ${sent.hash} ${done.status.toLowerCase()}`);
        const o = scValToNative(done.returnValue!) as { verdict: [Verdict] };
        rows.push({ instance, asset, ok: true, verdict: o.verdict[0], ledger: done.ledger, hash: sent.hash });
      } catch (e) {
        rows.push({ instance, asset, ok: false, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return rows;
}
