import { isDate } from "@/src/core/time";
import { reviewFor } from "@/src/server/insights";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const start = new URL(req.url).searchParams.get("start") ?? undefined;
  if (start && !isDate(start)) return Response.json({ error: "start must be YYYY-MM-DD" }, { status: 400 });
  return Response.json(reviewFor(start || undefined));
}
