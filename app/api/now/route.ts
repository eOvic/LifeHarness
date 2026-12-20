import { nowState } from "@/src/server/focus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The block under way, the next one, the focus session and the unmarked blocks of the last 7 days. */
export async function GET() {
  return Response.json(nowState());
}
