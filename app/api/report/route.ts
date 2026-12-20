import { weekReportFor } from "@/src/server/schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const start = new URL(req.url).searchParams.get("start") ?? undefined;
  if (start && !/^\d{4}-\d{2}-\d{2}$/.test(start)) return Response.json({ error: "start must be YYYY-MM-DD" }, { status: 400 });
  const { schedule: _s, ...report } = weekReportFor(start);
  return Response.json(report);
}
