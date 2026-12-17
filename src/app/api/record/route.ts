// Runs the recorder (lib/recorder.ts). Vercel's scheduler calls this every 15 minutes (vercel.json)
// and sends CRON_SECRET in the Authorization header; any other caller is turned away before any
// work is done, since each run spends the recorder account's testnet fees.

import { recordAll } from "@/lib/recorder";

export const maxDuration = 180; // eight transactions, one after another

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const secret = process.env.RECORDER_SECRET;
  if (!secret) {
    return Response.json({ error: "RECORDER_SECRET is not set" }, { status: 500 });
  }
  const rows = await recordAll(secret);
  const failed = rows.filter((r) => !r.ok).length;
  for (const r of rows) {
    console.log(r.ok ? `${r.instance} ${r.asset}: ${r.verdict} at ledger ${r.ledger}, tx ${r.hash}` : `${r.instance} ${r.asset}: not recorded: ${r.error}`);
  }
  // Every call failing means the recorder is broken; that is the only run reported as a failure.
  return Response.json({ rows }, { status: failed === rows.length ? 502 : 200, headers: { "cache-control": "no-store" } });
}
