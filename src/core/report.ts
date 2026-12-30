// Weekly tracking report.
// Score = done 1 · half 0.5 · skipped 0, over MARKED blocks only. Unmarked = started but never ticked:
// unknown, never failed. Coverage says how much of the week the score speaks for.
import { isTaskKey, taskStats, type TaskStat } from "./tasks";
import { addDays, daysBetween } from "./time";
import { PROGRESS_PREFIX, type Category, type DaySchedule, type Task, type Tracking } from "./types";

/** Under this share of marked blocks, the score says too little about the week to judge it. */
export const MIN_COVERAGE = 50;
/** A block at this score or above held; below it, it didn't. */
export const HELD = 70;
/** How far back a streak is followed. */
export const STREAK_DAYS = 60;

export interface BlockStat {
  /** Its key on the latest day it appears ("block:read"). */
  key: string;
  title: string;
  category: Category;
  core: boolean;
  done: number;
  half: number;
  skip: number;
  unmarked: number;
  /** Times it was deliberately let go that day: not a skip, and not in the score. */
  letGo: number;
  score: number | null; // 0-100
}

export interface DayStat {
  date: string;
  done: number;
  half: number;
  skip: number;
  unmarked: number;
  letGo: number;
  score: number | null;
  coreScore: number | null;
}

export interface Streak {
  key: string;
  title: string;
  days: number;
  /** It goes back further than STREAK_DAYS. */
  more?: boolean;
}

export interface WeekReport {
  start: string;
  end: string;
  days: DayStat[];
  blocks: BlockStat[];
  score: number | null;
  coreScore: number | null;
  coreMarked: number;
  marked: number;
  unmarked: number;
  /** marked / (marked + unmarked), 0-100; null when nothing has started yet. */
  coverage: number | null;
  letGo: number;
  streaks: Streak[];
  weakest: BlockStat | null;
  /** "score" = lowest-scoring block; "unmarked" = everything marked scored 100%, so the most-unmarked block. */
  weakestReason: "score" | "unmarked" | null;
  /** Daily tasks: days done out of days due (separate from the block score). */
  tasks: TaskStat[];
}

const pct = (done: number, half: number, marked: number) => (marked ? Math.round(((done + 0.5 * half) / marked) * 100) : null);

/** Marks also hold daily tasks and logged amounts ("task:", "goal:"): those aren't blocks. */
export const isBlockMark = (key: string) => !isTaskKey(key) && !key.startsWith(PROGRESS_PREFIX);

/** Too few marks to judge the week by its score. */
export const tooLittle = (r: Pick<WeekReport, "coverage">) => r.coverage != null && r.coverage < MIN_COVERAGE;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "21–27 Dec", "28 Dec – 3 Jan": the week that starts on `start`. */
export function weekLabel(start: string): string {
  const [a, b] = [start, addDays(start, 6)].map((d) => ({ day: Number(d.slice(8)), month: MONTHS[Number(d.slice(5, 7)) - 1] }));
  return a.month === b.month ? `${a.day}–${b.day} ${b.month}` : `${a.day} ${a.month} – ${b.day} ${b.month}`;
}

/** `today`/`nowMin` decide which blocks have started (only those can be "unmarked"). `earlier`: days
 *  before these, only for following streaks back. */
export function weekReport(days: DaySchedule[], tracking: Tracking, today: string, nowMin: number, tasks: Task[] = [], earlier: DaySchedule[] = []): WeekReport {
  // By title, with core and optional apart: an optional second "Reading" isn't the core one, while a
  // block that got a new id in a new plan is still the same row.
  const rows = new Map<string, BlockStat>();
  const rowOf = (b: { key: string; title: string; category: Category; core: boolean }) => {
    const id = `${b.core ? "★" : ""}${b.title}`;
    const st = rows.get(id) ?? { key: b.key, title: b.title, category: b.category, core: b.core, done: 0, half: 0, skip: 0, unmarked: 0, letGo: 0, score: null };
    st.key = b.key;
    rows.set(id, st);
    return st;
  };
  // A let-go entry has no category, so whether it's something to mark comes from its other days.
  const known = new Map([...earlier, ...days].flatMap((d) => d.blocks.map((b) => [b.key, b] as const)));
  // Moved to another day: it left one day (listed as let go there) and stands on another.
  const movedIn = new Map<string, number>();
  for (const b of days.flatMap((d) => d.blocks)) if (b.changed?.once) movedIn.set(b.key, (movedIn.get(b.key) ?? 0) + 1);

  const dayStats: DayStat[] = [];
  let tot = { done: 0, half: 0, skip: 0, unmarked: 0, letGo: 0 };
  let core = { done: 0, half: 0, marked: 0 };

  for (const d of days) {
    const marks = tracking[d.date] ?? {};
    const ds = { done: 0, half: 0, skip: 0, unmarked: 0, letGo: 0 };
    // Before the first plan was adopted nothing was being tracked: don't count those days.
    if (d.planVersion == null && !Object.keys(marks).some(isBlockMark)) {
      dayStats.push({ date: d.date, ...ds, score: null, coreScore: null });
      continue;
    }
    const dc = { done: 0, half: 0, marked: 0 };
    const seen = new Set<string>();
    for (const b of d.blocks) {
      if (!b.tracked) continue;
      const started = d.date < today || (d.date === today && b.start <= nowMin);
      const m = marks[b.key];
      seen.add(b.key);
      if (!m && (!started || b.early)) continue; // still to come, or from before the plan was adopted
      const st = rowOf(b);
      if (!m) {
        st.unmarked++;
        ds.unmarked++;
        continue;
      }
      st[m.status]++;
      ds[m.status]++;
      if (b.core) {
        dc.marked++;
        if (m.status === "done") dc.done++;
        if (m.status === "half") dc.half++;
      }
    }
    // Marks whose block no longer exists in the plan still count (the plan may have changed).
    for (const [key, m] of Object.entries(marks)) {
      if (seen.has(key) || !isBlockMark(key)) continue; // tasks and amounts have their own sections
      const st = rowOf({ key, title: m.title, category: m.category, core: m.core });
      st[m.status]++;
      ds[m.status]++;
      if (m.core) {
        dc.marked++;
        if (m.status === "done") dc.done++;
        if (m.status === "half") dc.half++;
      }
    }
    for (const g of d.date <= today ? (d.letGo ?? []) : []) {
      const b = known.get(g.key);
      if (marks[g.key] || (b && !b.tracked)) continue; // marked after all, or a meal: never asked about
      const moved = movedIn.get(g.key) ?? 0;
      if (moved) {
        movedIn.set(g.key, moved - 1);
        continue;
      }
      rowOf({ key: g.key, title: g.title, category: b?.category ?? "rest", core: g.core }).letGo++;
      ds.letGo++;
    }
    const marked = ds.done + ds.half + ds.skip;
    dayStats.push({ date: d.date, ...ds, score: pct(ds.done, ds.half, marked), coreScore: pct(dc.done, dc.half, dc.marked) });
    tot = { done: tot.done + ds.done, half: tot.half + ds.half, skip: tot.skip + ds.skip, unmarked: tot.unmarked + ds.unmarked, letGo: tot.letGo + ds.letGo };
    core = { done: core.done + dc.done, half: core.half + dc.half, marked: core.marked + dc.marked };
  }

  const blocks = [...rows.values()].map((b) => ({ ...b, score: pct(b.done, b.half, b.done + b.half + b.skip) }));
  blocks.sort((a, b) => (a.score ?? 101) - (b.score ?? 101) || b.skip - a.skip || b.unmarked - a.unmarked);

  // Weakest: lowest score among marked blocks; if all perfect, the most-unmarked block (tracking is the habit to fix).
  const scored = blocks.filter((b) => b.score != null);
  let weakest: BlockStat | null = scored.find((b) => (b.score ?? 100) < 100) ?? null;
  let weakestReason: WeekReport["weakestReason"] = weakest ? "score" : null;
  if (!weakest) {
    weakest = [...blocks].sort((a, b) => b.unmarked - a.unmarked).find((b) => b.unmarked > 0) ?? null;
    if (weakest) weakestReason = "unmarked";
  }

  const marked = tot.done + tot.half + tot.skip;
  return {
    start: days[0]?.date ?? today,
    end: days[days.length - 1]?.date ?? today,
    days: dayStats,
    blocks,
    score: pct(tot.done, tot.half, marked),
    coreScore: pct(core.done, core.half, core.marked),
    coreMarked: core.marked,
    marked,
    unmarked: tot.unmarked,
    coverage: pct(marked, 0, marked + tot.unmarked),
    letGo: tot.letGo,
    streaks: coreStreaks(days, tracking, today, earlier),
    weakest,
    weakestReason,
    tasks: taskStats(tasks, tracking, days.map((d) => d.date), today),
  };
}

/** Core streaks: how many times in a row (most recent first) each core block of these days was marked
 *  done. By key, so another block with the same title can't break it. Days without it (not in the plan
 *  that day, let go, moved away) are passed over; today only counts once it's done. */
function coreStreaks(days: DaySchedule[], tracking: Tracking, today: string, earlier: DaySchedule[]): Streak[] {
  const past = [...new Map([...earlier, ...days].map((d) => [d.date, d])).values()]
    .filter((d) => d.date <= today && (d.planVersion != null || Object.keys(tracking[d.date] ?? {}).some(isBlockMark)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const titles = new Map<string, string>();
  for (const d of days) {
    for (const g of d.letGo ?? []) if (g.core) titles.set(g.key, g.title); // paused all week: the streak waits
    for (const b of d.blocks) if (b.core && b.tracked) titles.set(b.key, b.title);
  }
  const out: Streak[] = [];
  for (const [key, title] of titles) {
    const streak: Streak = { key, title, days: 0 };
    for (const d of past) {
      const b = d.blocks.find((x) => x.key === key && x.core && x.tracked);
      if (!b) continue;
      const done = tracking[d.date]?.[key]?.status === "done";
      if (daysBetween(d.date, past[0].date) >= STREAK_DAYS) {
        if (done) streak.more = true;
        break;
      }
      if (done) streak.days++;
      else if (d.date !== today && !(b.early && !tracking[d.date]?.[key])) break; // today isn't over; "early" was never asked
    }
    out.push(streak);
  }
  return out.sort((a, b) => b.days - a.days);
}

export const streakText = (s: Streak) => `${s.days}${s.more ? "+" : ""}`;

export function reportText(r: WeekReport): string {
  const of = r.marked + r.unmarked;
  const n = (d: { unmarked: number; letGo: number }) => [d.unmarked && `${d.unmarked} unmarked`, d.letGo && `${d.letGo} let go`].filter(Boolean).join(", ");
  const lines = [
    `Week ${r.start} to ${r.end}: score ${r.score ?? "-"}% and core ${r.coreScore ?? "-"}%, over marked blocks only · marked ${r.marked} of ${of}${r.coverage == null ? "" : ` (coverage ${r.coverage}%)`} · unmarked ${r.unmarked} · let go: ${r.letGo}`,
    ...(tooLittle(r) ? [`Coverage is under ${MIN_COVERAGE}%: too little to judge the week. Don't read the score as a result. Unmarked means unknown, not failed.`] : []),
    ...(r.letGo ? ["Let go = deliberately dropped for that day. Not skips, and not in the score."] : []),
    "By day: " + r.days.map((d) => `${d.date.slice(5)} ${d.score ?? "-"}%${n(d) ? ` (${n(d)})` : ""}`).join(" · "),
    "By block (worst first):",
    ...r.blocks.map((b) => `- ${b.core ? "★ " : ""}${b.title}: ${b.score ?? "-"}% (done ${b.done}, half ${b.half}, skipped ${b.skip}, unmarked ${b.unmarked}${b.letGo ? `, let go ${b.letGo}` : ""})`),
    "Core streaks (times in a row, across weeks): " + (r.streaks.map((s) => `${s.title} ${streakText(s)}`).join(", ") || "-"),
    ...(r.tasks.length ? ["Daily tasks: " + r.tasks.map((t) => `${t.title} ${t.done}/${t.due} days`).join(", ")] : []),
    r.weakestReason === "unmarked"
      ? `Everything marked scored 100%. Most-unmarked block: ${r.weakest!.title} (${r.weakest!.unmarked} unmarked): tracking is the habit to fix.`
      : `Weakest block${tooLittle(r) ? " among the few marked" : ""}: ${r.weakest ? `${r.weakest.title} (${r.weakest.score ?? "-"}%)` : "none"}`,
  ];
  return lines.join("\n");
}
