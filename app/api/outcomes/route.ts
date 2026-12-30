import { getOutcomes, logAmount, setTarget } from "@/src/server/outcomes";
import { MarkError } from "@/src/server/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (e: unknown) => {
  if (e instanceof MarkError) return Response.json({ error: e.message }, { status: e.status });
  throw e;
};

/** ?date=YYYY-MM-DD: every measured goal as it stands, with that day's numbers (default: today). */
export async function GET(req: Request) {
  try {
    return Response.json(getOutcomes(new URL(req.url).searchParams.get("date") ?? undefined));
  } catch (e) {
    return refuse(e);
  }
}

/** { log: { goalId, date, amount } }: that day's number (null or 0 removes it).
 *  { target: { goalId, target, unit } }: what the goal counts (target null stops counting).
 *  Both answer like GET; a log, for the day it was logged on. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { log?: Record<string, unknown>; target?: Record<string, unknown> } | null;
  try {
    if (b?.log && typeof b.log === "object") {
      const { goalId, date, amount } = b.log;
      // Only an explicit null removes: a forgotten field must not.
      if (amount === undefined) throw new MarkError("amount required");
      logAmount(goalId as string, date as string, amount as number | null);
      return Response.json(getOutcomes(date as string));
    }
    if (b?.target && typeof b.target === "object") {
      const { goalId, target, unit } = b.target;
      if (target === undefined) throw new MarkError("target required");
      setTarget(goalId as string, target === null ? null : { target: target as number, unit: unit as string });
      return Response.json(getOutcomes());
    }
    throw new MarkError("log or target required");
  } catch (e) {
    return refuse(e);
  }
}
