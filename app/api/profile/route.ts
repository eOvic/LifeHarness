// Manual edits to the life map (settings page). The interviewer uses the same merge.
import { syncSoon } from "@/src/server/google-calendar";
import { coverage, mergeProfile, type ProfilePatch } from "@/src/core/profile";
import { GoalUnitError } from "@/src/core/outcomes";
import { execUpdateProfile } from "@/src/server/tools";
import { getProfile, getTracking } from "@/src/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const profile = getProfile();
  return Response.json({ profile, coverage: coverage(profile) });
}

export async function POST(req: Request) {
  const patch = (await req.json().catch(() => null)) as ProfilePatch | null;
  if (!patch || typeof patch !== "object") return Response.json({ error: "Bad patch" }, { status: 400 });
  try {
    mergeProfile(getProfile(), patch, patch.goals ? getTracking() : undefined); // validate before doing a lookup or saving
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
  let out;
  try {
    out = await execUpdateProfile(patch);
  } catch (e) {
    if (e instanceof GoalUnitError) return Response.json({ error: e.message }, { status: 409 });
    throw e;
  }
  syncSoon(); // times can move (sleep, prayers, timezone): the Google calendar follows
  const profile = getProfile();
  return Response.json({ profile, coverage: coverage(profile), message: out.text.split("\n")[0] });
}
