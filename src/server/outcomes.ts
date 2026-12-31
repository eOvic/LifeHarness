// Measured goals, server side: the count for the pages, logging a day's number, and setting what a goal
// counts. The rules are in src/core/outcomes.ts. Logs live in tracking.json, so "Start fresh" and its
// backup handle them with the marks.
import { AMOUNT_MAX, cleanTarget, cleanUnit, goalProgress, isAmount, LOG_DAYS_BACK, loggedGoalIds, progressKey, reviewPeriod, sameUnit, shortDate, UNIT_MAX, type GoalProgress } from "../core/outcomes";
import { mergeProfile } from "../core/profile";
import { addDays, isDate } from "../core/time";
import type { Goal, Horizon, Mark } from "../core/types";
import { clock } from "./schedule";
import { getProfile, getTracking, saveProfile, saveTracking } from "./store";
import { MarkError } from "./track";

export interface Outcomes {
  /** The day shown, and the real today. */
  date: string;
  today: string;
  /** Can a number be logged on this day? (Not in the future, not too long ago.) */
  open: boolean;
  goals: (GoalProgress & { unitLocked: boolean })[];
  /** Active goals that don't count anything yet. */
  choices: { id: string; title: string; horizon: Horizon; unit?: string; unitLocked: boolean }[];
}

const isOpen = (date: string, today: string) => date <= today && date >= addDays(today, -LOG_DAYS_BACK);

export function getOutcomes(view?: string | { reviewStart: string }): Outcomes {
  const profile = getProfile();
  const { today, weekStart } = clock(profile);
  const requested = typeof view === "object" ? view.reviewStart : view ?? today;
  if (!isDate(requested)) throw new MarkError("The date must be a real day, as YYYY-MM-DD.");
  if (typeof view === "object" && requested > today) throw new MarkError("That week hasn't started yet.");
  const period = typeof view === "object" ? reviewPeriod(requested, today) : undefined;
  const day = period?.date ?? requested;
  const tracking = getTracking();
  const logged = loggedGoalIds(tracking);
  const goals = goalProgress(profile.goals, tracking, today, weekStart, period ?? day).map((g) => ({ ...g, unitLocked: logged.has(g.id) }));
  const counted = new Set(goals.map((g) => g.id));
  const choices = (profile.goals ?? [])
    .filter((g) => (g.status ?? "active") === "active" && !counted.has(g.id))
    .map(({ id, title, horizon, unit }) => ({ id, title, horizon, ...(unit ? { unit } : {}), unitLocked: logged.has(id) }));
  return { date: day, today, open: isOpen(day, today), goals, choices };
}

/** The goals a number can be logged on today: those the page has an input for. */
export function measuredGoals(): { id: string; title: string; unit: string }[] {
  return getOutcomes()
    .goals.filter((g) => g.loggable)
    .map(({ id, title, unit }) => ({ id, title, unit }));
}

function activeGoal(goalId: unknown): Goal {
  const goal = getProfile().goals?.find((g) => g.id === goalId);
  if (!goal) throw new MarkError("No such goal.", 404);
  if ((goal.status ?? "active") !== "active") throw new MarkError("That goal isn't active.");
  return goal;
}

/** Sets a goal's number for a day (the day's total, replacing what was there); null or 0 removes it.
 *  Returns the mark that was there, or null. */
export function logAmount(goalId: string, date: string, amount: number | null, expectedUnit?: string): Mark | null {
  const goal = activeGoal(goalId);
  if (cleanTarget(goal.target) === undefined) throw new MarkError("That goal doesn't count a number yet.");
  // A draft can outlive a change in another tab, even before the first log locks the unit.
  if (expectedUnit !== undefined) {
    const matches = expectedUnit === "" ? !cleanUnit(goal.unit) : sameUnit(goal.unit, expectedUnit);
    if (!matches) throw new MarkError("The unit for this goal changed. Refresh before logging a number.", 409);
  }
  if (!isDate(date)) throw new MarkError("The date must be a real day, as YYYY-MM-DD.");
  const { today } = clock();
  if (date > today) throw new MarkError("That day hasn't come yet.");
  if (!isOpen(date, today)) throw new MarkError(`Only the last ${LOG_DAYS_BACK} days can be changed.`);
  if (amount !== null && !isAmount(amount)) throw new MarkError(`The number must be from 0 to ${AMOUNT_MAX.toLocaleString("en-GB")}, with at most 2 decimals.`);
  // Saved, it would never show in the count; better to say so. (A goal for the week counts its whole week.)
  if (amount && goal.horizon !== "week" && isDate(goal.progressFrom) && date < goal.progressFrom) throw new MarkError(`“${goal.title}” counts from ${shortDate(goal.progressFrom)} on. Log it on that day or later.`);

  const tracking = getTracking();
  const key = progressKey(goal.id);
  const before = tracking[date]?.[key] ?? null;
  if (!amount && !before) return null;
  const day = { ...(tracking[date] ?? {}) };
  if (amount) day[key] = { status: "done", at: new Date().toISOString(), title: goal.title, core: false, category: "routine", amount };
  else delete day[key];
  if (Object.keys(day).length) tracking[date] = day;
  else delete tracking[date]; // a day with nothing on it is a day nothing was tracked
  saveTracking(tracking);
  return before;
}

/** What a goal counts ("10 pages"), or null to stop counting. What was logged stays either way. `rename`:
 *  the person says the unit was only written wrong; logged numbers keep their value under the new word. */
export function setTarget(goalId: string, t: { target: number; unit: string; rename?: boolean } | null): void {
  const goal = activeGoal(goalId);
  const profile = getProfile();
  if (t === null) {
    if (goal.target === undefined && goal.progressFrom === undefined) return;
    // The unit stays: it says what the logged numbers are, and the goals above still count them.
    const goals = profile.goals!.map((g) => {
      if (g.id !== goal.id) return g;
      const { target: _t, progressFrom: _p, ...rest } = g;
      return rest;
    });
    saveProfile({ ...profile, goals, updatedAt: new Date().toISOString() });
    return;
  }
  if (!isAmount(t.target) || t.target === 0) throw new MarkError(`The number to reach must be more than 0 and at most ${AMOUNT_MAX.toLocaleString("en-GB")}, with at most 2 decimals.`);
  const unit = cleanUnit(t.unit);
  const tracking = getTracking();
  // A unitless goal with logs can still change its number, but must stay unitless.
  const keepUnitless = t.unit === "" && !cleanUnit(goal.unit) && loggedGoalIds(tracking).has(goalId);
  if (!unit && !keepUnitless) throw new MarkError("Say what you're counting, like pages, km or hours.");
  if (t.unit.trim().length > UNIT_MAX) throw new MarkError(`Keep what you're counting under ${UNIT_MAX} characters.`);
  const from = t.rename === true && unit ? { ...profile, goals: profile.goals!.map((g) => (g.id === goal.id ? { ...g, unit } : g)) } : profile;
  saveProfile(mergeProfile(from, { goals: [{ ...goal, target: t.target, unit }] }, tracking).profile);
}
