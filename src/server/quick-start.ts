// Quick start, saved: a preview that writes nothing, and adopting it as a normal plan version, the
// same shape the coach's plans have (src/server/plans.ts). The rules are in src/core/quick-start.ts.
import { snapshotOf } from "../core/profile";
import { loggedGoalIds } from "../core/outcomes";
import { quickPlan, QuickStartError, readQuickStart, type QuickPlan } from "../core/quick-start";
import type { Plan } from "../core/types";
import { planChanged } from "./day-changes";
import { currentPlan, getPlans, getProfile, getTracking, savePlans, saveProfile } from "./store";

export { QuickStartError };

function prepare(raw: unknown): QuickPlan {
  // An empty week from Start fresh is no plan to protect; any other one is.
  const plan = currentPlan();
  if (plan && !plan.cleared) throw new QuickStartError("You already have a plan. Change it with the coach, or use Start fresh on the Week page first.", 409);
  const have = getProfile();
  return quickPlan(readQuickStart(raw, have), have, new Date(), loggedGoalIds(getTracking()));
}

/** The week this form gives, and what doesn't fit. Saves nothing. */
export function previewQuickStart(raw: unknown): Omit<QuickPlan, "profile"> {
  const { profile: _p, ...shown } = prepare(raw);
  return shown;
}

/** Adopt it. No await between the check and the save: a double click finds the first one's plan and is
 *  refused, so there is never a second version. */
export function adoptQuickStart(raw: unknown, now = new Date()): { plan: Plan; lookUp: QuickPlan["lookUp"] } {
  const q = prepare(raw);
  saveProfile(q.profile);
  const plans = getPlans();
  const at = now.toISOString();
  const plan: Plan = {
    version: (plans[plans.length - 1]?.version ?? 0) + 1,
    createdAt: at,
    adoptedAt: at,
    approach: q.approach,
    goals: q.goals,
    blocks: q.blocks,
    snapshot: snapshotOf(q.profile),
  };
  savePlans([...plans, plan]);
  planChanged(); // one-day moves made on an older plan go; appointments stay
  return { plan, lookUp: q.lookUp };
}
