// The replay's live state, for the page to follow without reloading. Read on every request.
import { readReplay } from "@/lib/replay";

export async function GET() {
  const view = await readReplay();
  return Response.json(view, { status: view.ok ? 200 : 502, headers: { "cache-control": "no-store" } });
}
