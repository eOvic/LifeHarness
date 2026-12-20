import type { MarkStatus } from "@/src/core/types";
import { extendFocus, getFocus, startFocus, stopFocus } from "@/src/server/focus";
import { MarkError } from "@/src/server/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({ focus: getFocus() });
}

/** { action: "start", date, key } | { action: "extend", min } | { action: "stop", status: done|half|skip|"suggested"|null } */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { action?: string; date?: string; key?: string; min?: number; status?: MarkStatus | "suggested" | null };
  try {
    if (b.action === "start") return Response.json({ focus: startFocus(b.date ?? "", b.key ?? "") });
    if (b.action === "extend") return Response.json({ focus: extendFocus(Math.min(120, Math.max(1, Number(b.min) || 5))) });
    if (b.action === "stop") {
      const s = b.status ?? null;
      if (s !== null && !["done", "half", "skip", "suggested"].includes(s)) return Response.json({ error: "bad status" }, { status: 400 });
      return Response.json(stopFocus(s));
    }
    return Response.json({ error: "action must be start, extend or stop" }, { status: 400 });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: e instanceof MarkError ? e.status : 500 });
  }
}
