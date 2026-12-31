// Measurable goals: "6 of 10 pages, on pace". Pure rules (no clock, no server), tested in
// tests/outcomes.test.ts.
//   What was done is typed in, one number per goal per day, and kept as a tracking mark under
//   "goal:<id>" with its amount. It is never guessed from ✓: a finished reading block doesn't say how
//   many pages. It isn't part of the block score either.
//   An amount is stored once, where it was logged, and counts for the goals above it in the same unit:
//   this week's pages also move the month and the year.
import { addDays, daysBetween, isDate, weekStartOf } from "./time";
import { PROGRESS_PREFIX, type Day, type Goal, type Horizon, type Tracking } from "./types";

/** The largest amount and target. */
export const AMOUNT_MAX = 1_000_000;
/** How far back a number can be logged or corrected, in days. */
export const LOG_DAYS_BACK = 60;
export const UNIT_MAX = 30;

export const progressKey = (goalId: string) => `${PROGRESS_PREFIX}${goalId}`;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 0 to a million, at most 2 decimals. */
export const isAmount = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= AMOUNT_MAX && round2(n) === n;

/** A typed number: "2.5", "2,5" and "1,000" (a comma before three digits is a thousands mark); nothing is
 *  0. null when it isn't an amount. */
export function parseAmount(text: string): number | null {
  const t = text.trim();
  if (!t) return 0;
  const plain = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replaceAll(",", "") : t.replace(",", ".");
  const n = /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : NaN;
  return isAmount(n) ? n : null;
}

/** A target worth keeping, rounded to 2 decimals (42.195 km from the coach shouldn't be lost), or undefined. */
export const cleanTarget = (n: unknown): number | undefined => (typeof n === "number" && n > 0 && n <= AMOUNT_MAX ? round2(n) || undefined : undefined);

/** One short line, or undefined. */
export const cleanUnit = (u: unknown): string | undefined =>
  (typeof u === "string" &&
    u
      .replace(/[\s\u0000-\u001f\u007f]+/g, " ")
      .trim()
      .slice(0, UNIT_MAX)
      .trim()) ||
  undefined;

const isActive = (g: Goal) => (g.status ?? "active") === "active";
export const isMeasured = (g: Goal) => isActive(g) && cleanTarget(g.target) !== undefined;

/** A unit belongs to the goal's own logs, even outside the displayed week or after stopping counting.
 *  Marks (including old ones) need only an amount: the goal is where their unit lives. */
export function loggedGoalIds(tracking: Tracking): Set<string> {
  const ids = new Set<string>();
  for (const day of Object.values(tracking)) {
    for (const [key, mark] of Object.entries(day ?? {})) {
      if (key.startsWith(PROGRESS_PREFIX) && typeof mark?.amount === "number" && mark.amount > 0) ids.add(key.slice(PROGRESS_PREFIX.length));
    }
  }
  return ids;
}

export class GoalUnitError extends Error {}

const SHORT_UNITS: Record<string, string> = { p: "page", pg: "page", kilometre: "km", kilometer: "km", mi: "mile", min: "minute", h: "hour", hr: "hour" };
/** One spelling per unit, to compare with: "Pages", "page" and "pgs" are the same; "minutes" and "hours" aren't. */
export function unitKey(u: unknown): string {
  const t = (cleanUnit(u) ?? "").toLowerCase().replace(/\.$/, "");
  const one = /(?:ss|x|ch|sh)es$/.test(t) ? t.slice(0, -2) : /[^aeiou]ies$/.test(t) ? `${t.slice(0, -3)}y` : /[^s]s$/.test(t) ? t.slice(0, -1) : t;
  return SHORT_UNITS[one] ?? one;
}

/** Goals without a unit never add up: nothing says they count the same thing. */
export const sameUnit = (a?: string, b?: string): boolean => !!unitKey(a) && unitKey(a) === unitKey(b);

const NUM = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });
export const num = (n: number) => NUM.format(n);
/** "3 pages"; just "1" for one, since units are typed in the plural. */
const amountText = (n: number, unit: string) => (unit && num(n) !== "1" ? `${num(n)} ${unit}` : num(n));

export type PaceState = "done" | "ahead" | "on" | "behind" | "over";

export interface GoalProgress {
  id: string;
  title: string;
  horizon: Horizon;
  /** "" when none was given. */
  unit: string;
  target: number;
  /** Logged on this goal and on the goals under it in the same unit. */
  total: number;
  /** Logged on this goal itself on the day shown. */
  amount: number;
  /** "on pace", "3 behind: 1.5 pages a day gets you there"…; "" when there's no date to measure against. */
  pace: string;
  state: PaceState | null;
  /** False when a measured goal under it takes the numbers. */
  loggable: boolean;
  /** Counted from this date on. Unset: everything ever logged. */
  from?: string;
  /** How many measured goals it sits under (the list is in tree order). */
  depth: number;
}

/** The goals above each goal, nearest first. A goal inside a parent loop (A under B under A) counts as
 *  having none: a loop must not double a total or leave both goals without an input. */
function goalsAbove(goals: Goal[]): Map<string, string[]> {
  const parent = new Map(goals.map((g) => [g.id, g.parentId]));
  const walk = (id: string): string[] => {
    const up: string[] = [];
    for (let p = parent.get(id); p && parent.has(p) && !up.includes(p); p = parent.get(p)) {
      if (p === id) return [];
      up.push(p);
    }
    return up;
  };
  return new Map(goals.map((g) => [g.id, walk(g.id)]));
}

/** A review follows the attendance report's exact seven days, even if the preferred week start changes. */
export function reviewPeriod(start: string, today: string) {
  const end = addDays(start, 6);
  return { start, date: end < today ? end : today };
}

/** A date selects a day to edit, not a cutoff. Only Review freezes the totals and pace at that date. */
export function goalProgress(goals: Goal[] = [], tracking: Tracking, today: string, weekStart: Day = "mon", view: string | ReturnType<typeof reviewPeriod> = today): GoalProgress[] {
  const date = typeof view === "string" ? view : view.date;
  const review = typeof view === "string" ? undefined : view;
  const paceDay = review?.date ?? today;
  const above = goalsAbove(goals);
  const measured = goals.filter(isMeasured);
  const countsFor = (from: Goal, to: Goal) => from.id === to.id || (!!above.get(from.id)?.includes(to.id) && sameUnit(from.unit, to.unit));
  const amountOn = (day: string, id: string) => {
    const n = tracking[day]?.[progressKey(id)]?.amount;
    return typeof n === "number" && n > 0 && Number.isFinite(n) ? n : 0;
  };
  const logged = Object.keys(tracking).filter((d) => !review || d <= date);

  const one = (g: Goal, depth: number): GoalProgress => {
    const weekly = g.horizon === "week";
    const from = weekly ? (review?.start ?? weekStartOf(date, weekStart)) : isDate(g.progressFrom) ? g.progressFrom : undefined;
    const until = weekly ? addDays(from!, 6) : undefined;
    // Paused, finished or no longer measured goals still pass on what was logged on them: it was done.
    const sources = goals.filter((x) => countsFor(x, g)).map((x) => x.id);
    const sumOn = (day: string) => sources.reduce((s, id) => s + amountOn(day, id), 0);
    const total = round2(logged.filter((d) => (!from || d >= from) && (!until || d <= until)).reduce((s, d) => s + sumOn(d), 0));
    const target = cleanTarget(g.target)!;
    const unit = cleanUnit(g.unit) ?? "";
    // A number set on Thursday isn't already three days behind: its first week is paced from Thursday.
    const start = weekly && isDate(g.progressFrom) && g.progressFrom > from! ? g.progressFrom : from;
    const end = until ?? (isDate(g.deadline) ? g.deadline : undefined);
    const pace = paceOf({ total, target, unit, today: paceDay, start, end, weekly, loggedToday: sumOn(paceDay) > 0, closed: paceDay < today });
    return {
      id: g.id,
      title: g.title,
      horizon: g.horizon,
      unit,
      target,
      total,
      amount: amountOn(date, g.id),
      pace: pace.text,
      state: pace.state,
      loggable: !measured.some((x) => x.id !== g.id && countsFor(x, g)),
      ...(from ? { from } : {}),
      depth,
    };
  };

  const isIn = new Set(measured.map((g) => g.id));
  const parentOf = (g: Goal) => above.get(g.id)?.find((id) => isIn.has(id));
  const branch = (parent: string | undefined, depth: number): GoalProgress[] => measured.filter((g) => parentOf(g) === parent).flatMap((g) => [one(g, depth), ...branch(g.id, depth + 1)]);
  return branch(undefined, 0);
}

export interface PaceInput {
  total: number;
  target: number;
  unit: string;
  today: string;
  /** First day it's paced over. */
  start?: string;
  /** Last day, inclusive. */
  end?: string;
  weekly?: boolean;
  loggedToday: boolean;
  /** The last day of a past review has ended, whether or not it had a log. */
  closed?: boolean;
}

/** Where the count stands against an even pace. Today counts as gone only once something is logged on
 *  it: a morning with nothing logged yet isn't "behind". */
export function paceOf({ total, target, unit, today, start, end, weekly, loggedToday, closed }: PaceInput): { state: PaceState | null; text: string } {
  if (total >= target) return { state: "done", text: "done" };
  if (!end || !start || (weekly && start > end)) return { state: null, text: "" }; // no date, or a week from before the number was set
  if (today > end || (closed && today === end)) {
    const count = `${num(total)} of ${num(target)}${unit ? ` ${unit}` : ""}`;
    return { state: "over", text: weekly ? `the week ended at ${count}` : `was due ${shortDate(end)}, ${closed ? "then" : "now"} at ${count}` };
  }
  if (today < start) return { state: null, text: "" }; // a week still to come
  const days = daysBetween(start, end) + 1;
  const gone = daysBetween(start, today) + (closed || loggedToday ? 1 : 0);
  const left = days - gone;
  const rest = round2(target - total);
  if (left <= 0) return { state: "behind", text: `last day: ${amountText(rest, unit)} to go` };
  const diff = total - (target * gone) / days;
  // Things counted whole (pages, sessions) are on pace until a whole one is missing; "0.4 sessions
  // behind" says nothing.
  const whole = Number.isInteger(target) && Number.isInteger(total);
  const slack = (whole ? 1 : target * 0.05) - 1e-9;
  if (Math.abs(diff) < slack) return { state: "on", text: "on pace" };
  if (diff > 0) return { state: "ahead", text: "ahead" };
  const by = whole || -diff >= 10 ? Math.round(-diff) : Number((-diff).toPrecision(2));
  if (closed) return { state: "behind", text: `${num(by)} behind` }; // no advice for a day that's gone
  return { state: "behind", text: `${num(by)} behind: ${rateText(rest, left, unit, loggedToday)} gets you there` };
}

/** What an even pace from here asks for, rounded up so that keeping it really arrives. */
function rateText(rest: number, left: number, unit: string, loggedToday: boolean): string {
  const up = (x: number) => (x >= 10 ? Math.ceil(x - 1e-9) : Math.ceil(x * 10 - 1e-9) / 10);
  if (left === 1) return `${amountText(rest, unit)} ${loggedToday ? "tomorrow" : "today"}`;
  const perDay = rest / left;
  if (perDay >= 1) return `${amountText(up(perDay), unit)} a day`;
  if (left >= 14 && perDay * 7 >= 1) return `${amountText(up(perDay * 7), unit)} a week`;
  return `${amountText(rest, unit)} in ${left} days`; // "0.3 books a day" isn't something to do
}

export const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** For the coach's prompt, a line per measured goal; "" when there are none. */
export function progressText(list: GoalProgress[], reviewStart?: string): string {
  return list
    .map((g) => {
      const count = `${num(g.total)} of ${num(g.target)}${g.unit ? ` ${g.unit}` : ""}`;
      const pace = g.state === "over" ? "the date has passed" : g.pace;
      const since = g.horizon === "week" ? (reviewStart ? `week of ${reviewStart}` : "this week") : g.from ? `since ${g.from}` : "";
      return `${"  ".repeat(g.depth)}- ${g.title} [${g.id}] (${g.horizon}): ${[count, since].filter(Boolean).join(" ")}${pace ? `, ${pace}` : ""}${g.loggable ? "" : " (includes the goals under it)"}`;
    })
    .join("\n");
}
