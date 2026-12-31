import { applyChange, DayChangeError, planChange, previewId, type DayAction } from "@/src/server/day-changes";
import { syncSoon } from "@/src/server/google-calendar";
import { lastUndo, undoLast } from "@/src/server/undo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const brief = () => {
  const u = lastUndo();
  return u ? { id: u.id, label: u.label, at: u.at } : null;
};

/** The change "Undo" would take back, if any. */
export async function GET() {
  return Response.json({ undo: brief() });
}

/** { action, apply? }: what a change to a day would do; with apply, do it. { undo: id }: take back the
 *  newest change, if it is still that one. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { action?: DayAction; apply?: boolean; previewId?: string; undo?: string } | null;
  if (typeof b?.undo === "string") {
    const e = undoLast(b.undo);
    if (!e) return Response.json({ error: "Nothing to undo: something else changed since." }, { status: 409 });
    syncSoon();
    return Response.json({ undone: e.label, undo: brief() });
  }
  if (!b?.action || typeof b.action !== "object") return Response.json({ error: "action required" }, { status: 400 });
  try {
    if (!b.apply) {
      const preview = planChange(b.action);
      return Response.json({ ...preview, previewId: previewId(preview), applied: false });
    }
    const done = applyChange(b.action, b.previewId);
    syncSoon(); // the phone's calendar follows
    return Response.json({ ...done, undo: brief(), applied: true });
  } catch (e) {
    if (e instanceof DayChangeError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
}
