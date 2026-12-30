import { syncSoon } from "@/src/server/google-calendar";
import { adoptQuickStart, previewQuickStart, QuickStartError } from "@/src/server/quick-start";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** { input, apply? }: the week a Quick start form gives (a dry run); with apply: true, adopt it. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { input?: unknown; apply?: unknown } | null;
  try {
    if (b?.apply !== true) return Response.json({ ...previewQuickStart(b?.input), applied: false });
    const done = adoptQuickStart(b.input);
    syncSoon(); // the Google calendar follows the new plan
    return Response.json({ ...done, applied: true });
  } catch (e) {
    if (e instanceof QuickStartError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
