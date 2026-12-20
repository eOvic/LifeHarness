import type { MarkStatus } from "@/src/core/types";
import { MarkError, markBlock } from "@/src/server/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Marks a plan block (done / half / skip), or ticks a daily task ("task:<id>", done only).
// status null removes the mark. { marks: [...] } marks several at once (the catch-up sheet).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { date?: string; key?: string; status?: MarkStatus | null; marks?: { date: string; key: string; status: MarkStatus | null }[] };
  try {
    if (Array.isArray(body.marks)) {
      for (const m of body.marks) markBlock(m.date, m.key, m.status);
      return Response.json({ ok: true, count: body.marks.length });
    }
    return Response.json({ ok: true, marks: markBlock(body.date ?? "", body.key ?? "", body.status ?? null) });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: e instanceof MarkError ? e.status : 500 });
  }
}
