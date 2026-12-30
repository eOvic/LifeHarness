import { isDate } from "@/src/core/time";
import { reviewStart } from "@/src/server/insights";
import { clock } from "@/src/server/schedule";
import { listChats, newChat, type ChatKind } from "@/src/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(listChats());
}

/** `weekStart` (reviews only): first day of the week to review; without it, the same default as the
 *  review page. It's kept on the session, so every turn reads the week the person was looking at. */
export async function POST(req: Request) {
  const { kind, weekStart } = ((await req.json().catch(() => null)) ?? {}) as { kind?: ChatKind; weekStart?: unknown };
  if (!kind || !["onboarding", "review", "replan"].includes(kind)) return Response.json({ error: "kind must be onboarding | review | replan" }, { status: 400 });
  if (kind !== "review") return Response.json(newChat(kind));
  if (weekStart == null) return Response.json(newChat(kind, reviewStart()));
  if (!isDate(weekStart)) return Response.json({ error: "weekStart must be a date, YYYY-MM-DD" }, { status: 400 });
  if (weekStart > clock().today) return Response.json({ error: "That week hasn't started yet." }, { status: 400 });
  return Response.json(newChat(kind, weekStart));
}
