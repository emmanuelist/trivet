"use server";

// Starts a replay on testnet for a visitor, who needs no wallet: the server signs ReplayFeed's
// permissionless play() with its own testnet account. Anyone may call play() directly too; the
// contract allows one replay at a time, so this action checks first and says why it did nothing.

import { Contract, Keypair, rpc, TransactionBuilder } from "@stellar/stellar-sdk";
import net from "@/lib/network.json";
import { simulate } from "@/lib/trivet";

export type PlayResult =
  | { ok: true; hash: string; ledger: number }
  | { ok: false; reason: "running" | "unconfigured" | "failed"; message: string };

export async function startReplay(): Promise<PlayResult> {
  const secret = process.env.REPLAY_SECRET;
  if (!secret) {
    return {
      ok: false,
      reason: "unconfigured",
      message: "This deployment has no testnet account to start a replay with. Call play() on ReplayFeed directly.",
    };
  }
  try {
    const state = (await simulate(net.replay.feed, "replay")).value as { round?: number | null };
    if (state.round != null) {
      return { ok: false, reason: "running", message: "A replay is already running. This page follows it." };
    }
    const signer = Keypair.fromSecret(secret);
    const server = new rpc.Server(process.env.STELLAR_RPC_URL || net.defaultRpcUrl);
    const account = await server.getAccount(signer.publicKey());
    const built = new TransactionBuilder(account, { fee: "1000000", networkPassphrase: net.passphrase })
      .addOperation(new Contract(net.replay.feed).call("play"))
      .setTimeout(60)
      .build();
    const tx = await server.prepareTransaction(built);
    tx.sign(signer);
    const sent = await server.sendTransaction(tx);
    if (sent.status === "ERROR") throw new Error("the network rejected the transaction");
    const done = await server.pollTransaction(sent.hash, { attempts: 20 });
    if (done.status !== "SUCCESS") throw new Error(`the transaction ${done.status.toLowerCase()}`);
    return { ok: true, hash: sent.hash, ledger: done.ledger };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.includes("Error(Contract, #4)")) {
      return { ok: false, reason: "running", message: "A replay is already running. This page follows it." };
    }
    return { ok: false, reason: "failed", message: `The replay did not start: ${message}. Try again in a minute.` };
  }
}
