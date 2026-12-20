// Marking, shared by the Today page, the catch-up sheet, the focus timer and the shell (notification
// buttons, tray menu): a plan block is done / half / skipped; a daily task ("task:<id>") is done or not.
import { taskApplies } from "../core/tasks";
import { weekStartOf } from "../core/time";
import { TASK_PREFIX, type Mark, type MarkStatus } from "../core/types";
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

/** Sets (or, with status null, removes) a mark; returns that day's marks. */
export function markBlock(date: string, key: string, status: MarkStatus | null): Record<string, Mark> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !key) throw new MarkError("date and key required");
  if (status != null && !["done", "half", "skip"].includes(status)) throw new MarkError("bad status");
  const profile = getProfile();
  const week = scheduleWeek(weekStartOf(date, profile.weekStart ?? "mon"));
  if (date > week.today) throw new MarkError("Can't mark a future day");

  let mark: Omit<Mark, "status" | "at">;
  if (key.startsWith(TASK_PREFIX)) {
    const task = profile.tasks?.find((t) => key === TASK_PREFIX + t.id);
    if (!task || !taskApplies(task, date)) throw new MarkError("No such task that day", 404);
    if (status != null && status !== "done") throw new MarkError("A task is done or not done");
    mark = { title: task.title, core: false, category: "routine" };
  } else {
    const block = week.days.find((d) => d.date === date)?.blocks.find((b) => b.key === key);
    if (!block) throw new MarkError("No such block that day", 404);
    mark = { title: block.title, core: block.core, category: block.category };
  }
  const t = getTracking();
  t[date] = { ...(t[date] ?? {}) };
  if (status == null) delete t[date][key];
  else t[date][key] = { status, at: new Date().toISOString(), ...mark };
  saveTracking(t);
  return t[date];
}
