// Marking, shared by the Today page, the catch-up sheet, the focus timer and the shell (notification
// buttons, tray menu): a plan block is done / half / skipped; a daily task ("task:<id>") is done or not.
import { taskApplies } from "../core/tasks";
import { weekStartOf } from "../core/time";
import { TASK_PREFIX, type Mark, type MarkStatus, type ScheduledBlock, type Tracking } from "../core/types";
import { scheduleWeek } from "./schedule";
import { getProfile, getTracking, saveTracking } from "./store";

export class MarkError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface MarkRequest {
  date: string;
  key: string;
  status: MarkStatus | null;
}

/** The plan's own length, when that day's was shorter or longer (a lighter day, a rescued one). */
const fullLength = (b: ScheduledBlock) => {
  const was = b.changed?.was;
  return was && was.end - was.start !== b.end - b.start ? { fullMin: was.end - was.start } : {};
};

/** The most marks one request may set (the catch-up sheet sends a day or a week at once). */
export const MAX_MARKS = 200;

/** Sets (or, with status null, removes) several marks, checking each first; one save for all. All or
 *  nothing: a bad item rejects the whole request. Returns the marks of the days touched. */
export function markBlocks(items: MarkRequest[]): Tracking {
  if (!Array.isArray(items) || items.length > MAX_MARKS) throw new MarkError(`at most ${MAX_MARKS} marks at once`);
  const profile = getProfile();
  const weeks = new Map<string, ReturnType<typeof scheduleWeek>>();
  const weekOf = (date: string) => {
    const ws = weekStartOf(date, profile.weekStart ?? "mon");
    if (!weeks.has(ws)) weeks.set(ws, scheduleWeek(ws));
    return weeks.get(ws)!;
  };
  const planned: { date: string; key: string; status: MarkStatus | null; mark: Omit<Mark, "status" | "at"> }[] = [];
  for (const it of items) {
    const { date, key, status } = (it ?? {}) as MarkRequest;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof key !== "string" || !key || key.length > 200) throw new MarkError("date and key required");
    if (status != null && !["done", "half", "skip"].includes(status)) throw new MarkError("bad status");
    const week = weekOf(date);
    if (date > week.today) throw new MarkError("Can't mark a future day");
    if (key.startsWith(TASK_PREFIX)) {
      const task = profile.tasks?.find((t) => key === TASK_PREFIX + t.id);
      if (!task || !taskApplies(task, date)) throw new MarkError("No such task that day", 404);
      if (status != null && status !== "done") throw new MarkError("A task is done or not done");
      planned.push({ date, key, status, mark: { title: task.title, core: false, category: "routine" } });
    } else {
      const block = week.days.find((d) => d.date === date)?.blocks.find((b) => b.key === key);
      if (!block) throw new MarkError("No such block that day", 404);
      planned.push({ date, key, status, mark: { title: block.title, core: block.core, category: block.category, start: block.start, min: block.end - block.start, ...fullLength(block) } });
    }
  }
  const t = getTracking();
  const at = new Date().toISOString();
  const touched: Tracking = {};
  for (const p of planned) {
    t[p.date] = { ...(t[p.date] ?? {}) };
    if (p.status == null) delete t[p.date][p.key];
    else t[p.date][p.key] = { status: p.status, at, ...p.mark };
    touched[p.date] = t[p.date];
  }
  saveTracking(t);
  return touched;
}

/** Sets (or, with status null, removes) a mark; returns that day's marks. */
export function markBlock(date: string, key: string, status: MarkStatus | null): Record<string, Mark> {
  return markBlocks([{ date, key, status }])[date] ?? {};
}
