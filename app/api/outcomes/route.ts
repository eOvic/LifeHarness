import { GoalUnitError } from "@/src/core/outcomes";
import { getOutcomes, logAmount, setTarget } from "@/src/server/outcomes";
import { MarkError } from "@/src/server/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const refuse = (e: unknown) => {
  if (e instanceof MarkError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof GoalUnitError) return Response.json({ error: e.message }, { status: 409 });
  throw e;
};

/** ?date=YYYY-MM-DD selects a day to edit (default: today). ?reviewStart=YYYY-MM-DD instead
 *  shows the selected week's totals and pace as of its last day, or today if still underway. */
export async function GET(req: Request) {
  try {
    const params = new URL(req.url).searchParams;
    const reviewStart = params.get("reviewStart");
    if (reviewStart !== null && params.has("date")) throw new MarkError("Choose a date or a review week, not both.");
    return Response.json(getOutcomes(reviewStart === null ? params.get("date") ?? undefined : { reviewStart }));
  } catch (e) {
    return refuse(e);
  }
}

/** { log: { goalId, date, amount, unit? } }: that day's number (null or 0 removes it).
 *  { target: { goalId, target, unit, rename? } }: what the goal counts (target null stops counting).
 *  Once numbers are logged, another unit needs rename: true (a correction: nothing is converted).
 *  Both answer like GET; a log, for the day it was logged on. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { log?: Record<string, unknown>; target?: Record<string, unknown> } | null;
  try {
    if (b?.log && typeof b.log === "object") {
      const { goalId, date, amount, unit } = b.log;
      // Only an explicit null removes: a forgotten field must not.
      if (amount === undefined) throw new MarkError("amount required");
      if (unit !== undefined && typeof unit !== "string") throw new MarkError("unit must be text");
      logAmount(goalId as string, date as string, amount as number | null, unit);
      return Response.json(getOutcomes(date as string));
    }
    if (b?.target && typeof b.target === "object") {
      const { goalId, target, unit, rename } = b.target;
      if (target === undefined) throw new MarkError("target required");
      setTarget(goalId as string, target === null ? null : { target: target as number, unit: unit as string, rename: rename === true });
      return Response.json(getOutcomes());
    }
    throw new MarkError("log or target required");
  } catch (e) {
    return refuse(e);
  }
}
