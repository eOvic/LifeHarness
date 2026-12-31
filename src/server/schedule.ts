// Turn the profile + versioned plans into concrete days.
// Each adopted plan version carries a snapshot of the profile and applies from its adoption date on,
// so adopting a new plan never rewrites past days (or their tracking). Facts that change while a plan
// runs (a new city, an exam) are added to it as dated updates: they apply from that day on, too.
// What the person changed for one day only is applied last (src/core/day-changes.ts).
//
// A day depends on the plan and its date alone: each version is built on its own calendar weeks (the
// week start it was adopted with), whatever week the page shows.
import { applyDayChange } from "../core/day-changes";
import { snapshotOf } from "../core/profile";
import { buildWeek, weekStats } from "../core/scheduler";
import { isTimeZone, addDays, nowIn, weekStartOf } from "../core/time";
import type { DaySchedule, Plan, Profile, ProfileSnapshot, WeekSchedule } from "../core/types";
import { getDayChanges, getPlans, getProfile, savePlans } from "./store";

export function clock(profile: Profile = getProfile()) {
  const tz = isTimeZone(profile.timezone) ? profile.timezone : "UTC"; // a bad stored zone can't stop the app
  const now = nowIn(tz);
  return { tz, today: now.date, nowMin: now.min, weekStart: profile.weekStart ?? "mon" };
}

/** A moment as the clock on the wall showed it then: in the zone the person was in, not where they are
 *  now. Flying west mustn't move an adoption to the day before and rewrite that day. */
const localOf = (iso: string, then: ProfileSnapshot | undefined, tz: string) => nowIn(isTimeZone(then?.timezone) ? then.timezone : tz, new Date(iso));

/** The plan version in force on a date (latest adopted on or before it), or null. `tz`: for plans that
 *  don't know their own zone. */
export function planFor(date: string, plans: Plan[], tz: string): Plan | null {
  let found: Plan | null = null;
  for (const p of plans) {
    if (p.adoptedAt && localOf(p.adoptedAt, p.snapshot, tz).date <= date) found = p;
  }
  return found;
}

/** The profile facts a plan runs on at a date: as adopted, then with each later update. */
function snapshotOn(plan: Plan | null, date: string, tz: string, live: ProfileSnapshot): ProfileSnapshot {
  if (!plan) return live;
  let s = plan.snapshot ?? live;
  for (const u of plan.updates ?? []) if (localOf(u.at, u.snapshot, tz).date <= date) s = u.snapshot;
  return s;
}

/** Builds days one by one, each from its own plan version (built weeks are kept for reuse). */
export function dayBuilder(profile: Profile, versions: Plan[] = getPlans()) {
  const { tz, today } = clock(profile);
  const plans = versions.filter((p) => p.adoptedAt);
  const live = snapshotOf(profile);
  const weeks = new Map<ProfileSnapshot, Map<string, WeekSchedule>>();
  const nothing = new Map<string, WeekSchedule>();
  const weekOf = (plan: Plan | null, date: string): WeekSchedule => {
    const snapshot = snapshotOn(plan, date, tz, live);
    const start = weekStartOf(date, snapshot.weekStart ?? "mon");
    const built = plan ? (weeks.get(snapshot) ?? weeks.set(snapshot, new Map()).get(snapshot)!) : nothing;
    const key = `${plan?.version ?? 0}|${start}`;
    if (!built.has(key)) built.set(key, buildWeek({ snapshot, plan }, start));
    return built.get(key)!;
  };
  const latest = plans[plans.length - 1] ?? null;
  /** Past and present days use the version in force then; future days use the latest one. */
  const governing = (date: string) => (date <= today ? planFor(date, plans, tz) : latest);
  const planned = (plan: Plan | null, date: string): DaySchedule => {
    const day = weekOf(plan, date).days.find((d) => d.date === date)!;
    const at = plan?.adoptedAt ? localOf(plan.adoptedAt, plan.snapshot, tz) : null;
    if (!plan || at?.date !== date) return day;
    // The day it was adopted: what had already started wasn't asked of them, unless it had started in
    // the plan before this one too.
    const older = plans.slice(0, plans.indexOf(plan));
    const before = planFor(date, older, tz);
    const asked = new Set(before ? planned(before, date).blocks.filter((b) => !b.early && b.start < at.min).map((b) => b.key) : []);
    return { ...day, blocks: day.blocks.map((b) => (b.tracked && b.start < at.min && !asked.has(b.key) ? { ...b, early: true } : b)) };
  };
  const base = (date: string) => planned(governing(date), date);
  return { base, week: (date: string) => weekOf(governing(date), date), plan: governing };
}

export interface ShownWeek extends WeekSchedule {
  today: string;
  nowMin: number;
  tz: string;
}

export function scheduleWeek(start?: string, profile: Profile = getProfile()): ShownWeek {
  const { tz, today, nowMin, weekStart } = clock(profile);
  const from = start ?? weekStartOf(today, weekStart);
  const build = dayBuilder(profile);
  const changes = getDayChanges();
  const days: DaySchedule[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(from, i);
    days.push(applyDayChange(build.base(date), changes[date]));
  }
  // What didn't fit is about the plan that runs at the end of this week.
  const { unplaced, warnings } = build.week(addDays(from, 6));
  return { start: from, days, unplaced, warnings, stats: weekStats(days), today, nowMin, tz };
}

/** One date: the plan's own day, and the day with that date's changes. */
export function scheduleDay(date: string, profile: Profile = getProfile()): { base: DaySchedule; day: DaySchedule; plan: Plan | null } {
  const build = dayBuilder(profile);
  const base = build.base(date);
  return { base, day: applyDayChange(base, getDayChanges()[date]), plan: build.plan(date) };
}

/** N consecutive weeks of days (for the .ics export). */
export function scheduleDays(weeks: number): { days: DaySchedule[]; tz: string } {
  const profile = getProfile();
  const { tz, today, weekStart } = clock(profile);
  const first = weekStartOf(today, weekStart);
  const days: DaySchedule[] = [];
  for (let w = 0; w < weeks; w++) days.push(...scheduleWeek(addDays(first, 7 * w), profile).days);
  return { days, tz };
}

/** The same facts, whatever the order of their keys. */
function sameFacts(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return (a ?? null) === (b ?? null);
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameFacts(x[k], y[k]));
}

/** Recurrence spacing is relative to the week in which the plan was designed. A display preference
 *  must not re-anchor timesPerWeek when a fact changes or a single activity is pinned. */
export function continuingSnapshot(profile: Profile, plan: Plan): ProfileSnapshot {
  const live = snapshotOf(profile);
  return plan.snapshot ? { ...live, weekStart: plan.snapshot.weekStart } : live;
}

/** After a change to the life map: if it changes where the plan's blocks go (city, time zone, sleep,
 *  fixed commitments, energy, prayer settings), the plan in force follows from today on. Days before
 *  today keep what they had. Returns true when the plan was updated. */
export function followProfile(now = new Date()): boolean {
  const profile = getProfile();
  const plans = getPlans();
  const plan = plans.filter((p) => p.adoptedAt).at(-1);
  if (!plan?.snapshot) return false;
  const updates = plan.updates ?? [];
  const live = continuingSnapshot(profile, plan);
  if (sameFacts(updates.at(-1)?.snapshot ?? plan.snapshot, live)) return false;
  const { tz } = clock(profile);
  const today = nowIn(tz, now).date;
  // One update a day is enough: a later one the same day replaces it.
  plan.updates = [...updates.filter((u) => localOf(u.at, u.snapshot, tz).date < today), { at: now.toISOString(), snapshot: live }];
  savePlans(plans);
  return true;
}
