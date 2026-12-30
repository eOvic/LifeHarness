// Measured goals, server side: the count for the pages, logging a day's number, and setting what a goal
// counts. The rules are in src/core/outcomes.ts. Logs live in tracking.json, so "Start fresh" and its
// backup handle them with the marks.
import { AMOUNT_MAX, cleanTarget, cleanUnit, goalProgress, isAmount, LOG_DAYS_BACK, progressKey, shortDate, UNIT_MAX, type GoalProgress } from "../core/outcomes";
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
  goals: GoalProgress[];
  /** Active goals that don't count anything yet. */
  choices: { id: string; title: string; horizon: Horizon; unit?: string }[];
}

const isOpen = (date: string, today: string) => date <= today && date >= addDays(today, -LOG_DAYS_BACK);

export function getOutcomes(date?: string): Outcomes {
  const profile = getProfile();
  const { today, weekStart } = clock(profile);
  const day = date ?? today;
  if (!isDate(day)) throw new MarkError("The date must be a real day, as YYYY-MM-DD.");
  const goals = goalProgress(profile.goals, getTracking(), today, weekStart, day);
  const counted = new Set(goals.map((g) => g.id));
  const choices = (profile.goals ?? []).filter((g) => (g.status ?? "active") === "active" && !counted.has(g.id)).map(({ id, title, horizon, unit }) => ({ id, title, horizon, ...(unit ? { unit } : {}) }));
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
export function logAmount(goalId: string, date: string, amount: number | null): Mark | null {
  const goal = activeGoal(goalId);
  if (cleanTarget(goal.target) === undefined) throw new MarkError("That goal doesn't count a number yet.");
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

/** What a goal counts ("10 pages"), or null to stop counting. What was logged stays either way. */
export function setTarget(goalId: string, t: { target: number; unit: string } | null): void {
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
  if (!unit) throw new MarkError("Say what you're counting, like pages, km or hours.");
  if (t.unit.trim().length > UNIT_MAX) throw new MarkError(`Keep what you're counting under ${UNIT_MAX} characters.`);
  saveProfile(mergeProfile(profile, { goals: [{ ...goal, target: t.target, unit }] }).profile);
}
