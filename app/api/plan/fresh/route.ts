import { syncSoon } from "@/src/server/google-calendar";
import { lastFreshBackup, startFresh, undoFresh, type FreshChoice } from "@/src/server/fresh";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What "undo" would restore, if anything. */
export async function GET() {
  return Response.json({ undo: lastFreshBackup() });
}

/** { work, fixed, tracking, everything } starts fresh; { undo: true } restores the last backup. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as FreshChoice & { undo?: boolean };
  if (body.undo) {
    const r = undoFresh();
    if (!r) return Response.json({ error: "Nothing to undo" }, { status: 404 });
    syncSoon(); // the Google calendar follows the restored plan
    return Response.json(r);
  }
  const r = startFresh({ work: !!body.work, fixed: !!body.fixed, tracking: !!body.tracking, everything: !!body.everything });
  syncSoon(); // the coming events leave the Google calendar
  return Response.json(r);
}
