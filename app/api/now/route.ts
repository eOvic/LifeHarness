import { letGo, nowState } from "@/src/server/focus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The block under way, the next one, the focus session and the unmarked blocks of the last 7 days. */
export async function GET() {
  return Response.json(nowState());
}

/** { letGo: true }: stop asking about the blocks that have ended so far (they stay unmarked). */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { letGo?: boolean };
  if (!b.letGo) return Response.json({ error: "letGo required" }, { status: 400 });
  letGo();
  return Response.json(nowState());
}
