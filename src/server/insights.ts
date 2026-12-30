// The weekly review's facts, the same for the page (/api/report) and the coach (prompts.ts): the week's
// report with streaks that reach back, the patterns, and the one change to test.
import { findPatterns, nextChange, PATTERN_DAYS, type Insights, type NextChange } from "../core/insights";
import { isBlockMark, STREAK_DAYS, weekReport, type WeekReport } from "../core/report";
import { addDays, isDate, nowIn, weekStartOf } from "../core/time";
import type { DaySchedule } from "../core/types";
import { clock, scheduleWeek } from "./schedule";
import { currentPlan, getPlans, getProfile, getTracking, type ChatRecord } from "./store";

export interface Review extends WeekReport {
  insights: Insights;
  change: NextChange | null;
  /** The first day of the current week: there is nothing to review after it. */
  thisWeek: string;
}

/** The week to review when none is chosen: the one `on` (today) is in, or the one before it while
 *  nothing is marked in this one yet. The first morning of a week is when people look back at the last. */
export function reviewStart(on?: string): string {
  const { today, weekStart } = clock();
  const week = weekStartOf(on && on < today ? on : today, weekStart);
  const before = addDays(week, -7);
  const tracking = getTracking();
  const marked = (from: string) => Array.from({ length: 7 }, (_, i) => tracking[addDays(from, i)] ?? {}).some((marks) => Object.keys(marks).some(isBlockMark));
  return !marked(week) && marked(before) ? before : week;
}

/** The week a review session is about. Sessions from before it was kept: the week they were started. */
export function reviewStartOf(rec: Pick<ChatRecord, "weekStart" | "createdAt">): string {
  if (isDate(rec.weekStart)) return rec.weekStart;
  const at = new Date(rec.createdAt);
  return reviewStart(Number.isNaN(at.getTime()) ? undefined : nowIn(clock().tz, at).date);
}

/** The weeks before `start`, as far as streaks and patterns look; none from before the first plan. */
function daysBefore(start: string, tz: string): DaySchedule[] {
  const adopted = getPlans().flatMap((p) => (p.adoptedAt ? [nowIn(tz, new Date(p.adoptedAt)).date] : []));
  const first = [...adopted, ...Object.keys(getTracking())].sort()[0];
  const weeks = Math.ceil((Math.max(PATTERN_DAYS, STREAK_DAYS) + 1) / 7);
  const days: DaySchedule[] = [];
  for (let from = addDays(start, -7 * weeks); from < start; from = addDays(from, 7)) {
    if (first && addDays(from, 6) >= first) days.push(...scheduleWeek(from).days);
  }
  return days;
}

/** The day after the latest "Start fresh": that day itself still holds the old plan's marks. */
function sinceFresh(tz: string): string | undefined {
  const fresh = getPlans().filter((p) => p.cleared && p.adoptedAt).at(-1);
  return fresh ? addDays(nowIn(tz, new Date(fresh.adoptedAt!)).date, 1) : undefined;
}

export function reviewFor(start: string = reviewStart()): Review {
  const profile = getProfile();
  const { today, nowMin, tz, weekStart } = clock(profile);
  const tracking = getTracking();
  const specs = currentPlan()?.blocks ?? [];
  const days = scheduleWeek(start, profile).days;
  const earlier = daysBefore(start, tz);
  const report = weekReport(days, tracking, today, nowMin, profile.tasks, earlier);
  const insights = findPatterns([...earlier, ...days], tracking, { today, since: sinceFresh(tz), specs });
  return { ...report, insights, change: nextChange(report, insights, specs), thisWeek: weekStartOf(today, weekStart) };
}
