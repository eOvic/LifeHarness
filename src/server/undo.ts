// Undo for quick changes (a moved block, a rescued day, something typed in the command bar): what the
// touched items were before, newest last, in data/undo.json. It takes back today's changes only: by
// tomorrow, life has moved on around them. A new plan, a fresh start or new facts about the person's
// life clear it, because the days it would restore belong to what was before.
import { randomUUID } from "node:crypto";
import { applyDayChange } from "../core/day-changes";
import { nowIn } from "../core/time";
import type { Deadline, DayChange, Mark, Task } from "../core/types";
import { getFocus } from "./focus";
import { clock, dayBuilder } from "./schedule";
import { getDayChanges, getPlans, getProfile, getTracking, readJson, saveDayChanges, savePlans, saveProfile, saveTracking, writeJson } from "./store";

const FILE = "undo.json";
const KEEP = 20;

export interface UndoEntry {
  id: string;
  at: string;
  /** What was done: "Rescued today". */
  label: string;
  /** date -> the day's change before (null: none). */
  days?: Record<string, DayChange | null>;
  /** date -> key -> the mark before (null: none). */
  marks?: Record<string, Record<string, Mark | null>>;
  /** date -> key -> when the mark was made: one changed since is left alone. */
  marked?: Record<string, Record<string, string | null>>;
  /** id -> the item before (null: it was new). */
  tasks?: Record<string, Task | null>;
  deadlines?: Record<string, Deadline | null>;
  /** The plan version this change made. */
  planVersion?: number;
}

const list = () => readJson<UndoEntry[]>(FILE, []);
/** A move may have been marked or focused on since it was made. Rewinding only its date would
 *  leave the mark without a block, or detach a timer. Check both ends before touching either. */
function canRestoreDays(e: UndoEntry, today: string): boolean {
  if (!e.days) return true;
  const plans = getPlans();
  if (e.planVersion && plans.at(-1)?.version !== e.planVersion) return false;
  const focus = getFocus();
  const tracking = getTracking();
  const changes = getDayChanges();
  const profile = getProfile();
  const current = dayBuilder(profile, plans);
  const restored = e.planVersion ? dayBuilder(profile, plans.slice(0, -1)) : current;
  const dates = new Set(Object.keys(e.days));
  if (e.planVersion) dates.add(today);
  for (const date of dates) {
    const protectedKeys = new Set(Object.keys(tracking[date] ?? {}));
    if (focus?.date === date) protectedKeys.add(focus.key);
    if (!protectedKeys.size) continue;
    const before = applyDayChange(current.base(date), changes[date]);
    const after = applyDayChange(restored.base(date), date in e.days ? e.days[date] : changes[date]);
    for (const b of before.blocks) {
      if (!protectedKeys.has(b.key)) continue;
      if (!after.blocks.some((x) => x.key === b.key && x.start === b.start && x.end === b.end)) return false;
    }
  }
  return true;
}

export function lastUndo(): UndoEntry | null {
  const e = list().at(-1);
  const { tz, today } = clock();
  return e && nowIn(tz, new Date(e.at)).date === today && canRestoreDays(e, today) ? e : null;
}
export const clearUndo = () => writeJson(FILE, []);

export function remember(e: Omit<UndoEntry, "id" | "at" | "marked">): UndoEntry {
  const t = getTracking();
  const marked = e.marks && Object.fromEntries(Object.entries(e.marks).map(([date, keys]) => [date, Object.fromEntries(Object.keys(keys).map((k) => [k, t[date]?.[k]?.at ?? null]))]));
  const entry = { id: randomUUID().slice(0, 8), at: new Date().toISOString(), ...e, ...(marked ? { marked } : {}) };
  writeJson(FILE, [...list(), entry].slice(-KEEP));
  return entry;
}

const restore = <T extends { id: string }>(now: T[] = [], before: Record<string, T | null>): T[] => {
  const left = new Map(Object.entries(before));
  const out = now.flatMap((x) => {
    if (!left.has(x.id)) return [x];
    const was = left.get(x.id);
    left.delete(x.id);
    return was ? [was] : [];
  });
  return [...out, ...[...left.values()].filter((x): x is T => !!x)];
};

/** Undo the newest change (with `id`: only if it is still the newest). Returns what was undone. */
export function undoLast(id?: string): UndoEntry | null {
  const all = list();
  const e = lastUndo();
  if (!e || (id && e.id !== id)) return null;
  if (e.days) {
    const days = getDayChanges();
    for (const [date, was] of Object.entries(e.days)) {
      if (was) days[date] = was;
      else delete days[date];
    }
    saveDayChanges(days);
  }
  if (e.marks) {
    const t = getTracking();
    for (const [date, keys] of Object.entries(e.marks)) {
      t[date] = { ...(t[date] ?? {}) };
      for (const [key, was] of Object.entries(keys)) {
        if ((t[date][key]?.at ?? null) !== (e.marked?.[date]?.[key] ?? null)) continue; // marked again since
        if (was) t[date][key] = was;
        else delete t[date][key];
      }
    }
    saveTracking(t);
  }
  if (e.tasks || e.deadlines) {
    const p = getProfile();
    if (e.tasks) p.tasks = restore(p.tasks, e.tasks);
    if (e.deadlines) p.deadlines = restore(p.deadlines, e.deadlines);
    saveProfile(p);
  }
  if (e.planVersion) {
    const plans = getPlans();
    if (plans.at(-1)?.version === e.planVersion) savePlans(plans.slice(0, -1));
  }
  writeJson(FILE, all.slice(0, -1));
  return e;
}
