// The example week on /demo: an invented person, fixed in code. Pure, and built by the same scheduler
// as a real week, so what the demo shows is what the app does. It never reads or saves anyone's data.
import { mergeProfile, snapshotOf } from "./profile";
import { buildWeek } from "./scheduler";
import { addDays, weekStartOf } from "./time";
import type { BlockSpec, DaySchedule, Goal, Mark, MarkStatus, Profile, Tracking, WeekSchedule } from "./types";

export const DEMO_NAME = "Defne";
export const DEMO_TZ = "Europe/Istanbul";
/** The demo's clock always says Wednesday 14:30: a morning that slipped, and an afternoon to rescue. */
export const DEMO_NOW = 14 * 60 + 30;

const goals: Goal[] = [
  { id: "exam", horizon: "year", title: "Pass the architecture licensing exam", measure: "Pass in June, on the first try", why: "Sign my own drawings", kind: "outcome", confidence: 70, status: "active" },
  { id: "run", horizon: "quarter", title: "Run 10 km", measure: "10 km without stopping", why: "Energy for long days", kind: "outcome", confidence: 80, status: "active" },
  { id: "spanish", horizon: "quarter", title: "Hold a ten-minute chat in Spanish", measure: "One call a month with a tutor", kind: "learning", confidence: 60, status: "active" },
];

const persona: Profile = {
  name: DEMO_NAME,
  timezone: DEMO_TZ,
  weekStart: "mon",
  sleep: { bed: "23:00", wake: "06:30" },
  fixed: [
    { id: "office", title: "Architecture office", days: ["mon", "tue", "thu"], start: "09:00", end: "17:00", category: "work", travelMin: 20 },
    { id: "office-short", title: "Architecture office", days: ["wed", "fri"], start: "09:00", end: "13:00", category: "work", travelMin: 20 },
    { id: "drawing", title: "Life drawing class", days: ["wed"], start: "17:00", end: "19:00", category: "class", travelMin: 15 },
  ],
};

const blocks: BlockSpec[] = [
  { id: "study", title: "Exam study", category: "deep", goalId: "exam", durationMin: 60, minMin: 30, days: ["mon", "tue", "wed", "thu", "fri"], earliest: "07:00", latest: "08:30", core: true, priority: 1, ifThen: "If the coffee is poured, then I open the question bank at yesterday's page." },
  { id: "portfolio", title: "Competition drawings", category: "personal", durationMin: 90, minMin: 60, days: ["wed", "fri"], earliest: "14:00", latest: "17:00", priority: 2, note: "One board at a time." },
  { id: "run", title: "Run", category: "health", goalId: "run", durationMin: 45, minMin: 20, days: ["tue", "thu", "sat"], earliest: "17:30", latest: "19:00", priority: 2, ifThen: "If I'm home from the office, then I put my shoes on before I sit down." },
  { id: "study-long", title: "Exam study: long session", category: "deep", goalId: "exam", durationMin: 120, minMin: 60, days: ["sat"], earliest: "09:30", latest: "12:30", priority: 1 },
  { id: "dinner", title: "Dinner with family", category: "relationships", durationMin: 60, minMin: 60, earliest: "19:00", latest: "21:00", priority: 1, note: "Phones stay in the hall." },
  { id: "spanish", title: "Spanish", category: "learn", goalId: "spanish", durationMin: 30, minMin: 20, days: ["mon", "wed", "thu", "sun"], earliest: "20:30", latest: "22:00", priority: 3 },
  { id: "plan-tomorrow", title: "Plan tomorrow", category: "admin", durationMin: 10, minMin: 10, before: { ref: "bed", gapMin: 30 }, priority: 2, note: "Mark today's blocks and look at tomorrow's." },
  { id: "weekly-review", title: "Weekly review", category: "admin", durationMin: 40, minMin: 20, days: ["sun"], earliest: "17:00", latest: "19:00", priority: 2 },
];

/** Monday's and Tuesday's marks, block by block; "done" when not listed. */
const HISTORY: Partial<Record<string, MarkStatus>>[] = [{ "block:spanish": "skip" }, { "block:run": "half" }];

export interface DemoWeek {
  week: WeekSchedule;
  /** The Wednesday the demo plays on. */
  today: string;
  goals: Goal[];
  specs: BlockSpec[];
  marks: Tracking;
}

export const demoMark = (b: DaySchedule["blocks"][number], status: MarkStatus): Mark => ({ status, at: "", title: b.title, core: b.core, category: b.category, start: b.start, min: b.end - b.start });

/** The example week that contains `date`. */
export function demoWeek(date: string): DemoWeek {
  const { profile } = mergeProfile(persona, { goals });
  const week = buildWeek({ snapshot: snapshotOf(profile), plan: { version: 1, blocks } }, weekStartOf(date, "mon"));
  const today = addDays(week.start, 2);
  const marks: Tracking = {};
  week.days.slice(0, 2).forEach((d, i) => {
    marks[d.date] = Object.fromEntries(d.blocks.filter((b) => b.tracked).map((b) => [b.key, demoMark(b, HISTORY[i][b.key] ?? "done")]));
  });
  // Wednesday: she went to work, but the morning's study never happened and isn't marked.
  marks[today] = Object.fromEntries(week.days[2].blocks.filter((b) => b.key === "fixed:office-short").map((b) => [b.key, demoMark(b, "done")]));
  return { week, today, goals, specs: blocks, marks };
}
