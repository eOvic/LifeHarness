// Undo for quick changes (a moved block, a rescued day, something typed in the command bar): what the
// touched items were before, newest last, in data/undo.json. A new plan or a fresh start clears it:
// the days it would restore belong to the plan before.
import { randomUUID } from "node:crypto";
import type { Deadline, DayChange, Mark, Task } from "../core/types";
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
  /** id -> the item before (null: it was new). */
  tasks?: Record<string, Task | null>;
  deadlines?: Record<string, Deadline | null>;
  /** The plan version this change made. */
  planVersion?: number;
}

const list = () => readJson<UndoEntry[]>(FILE, []);
export const lastUndo = (): UndoEntry | null => list().at(-1) ?? null;
export const clearUndo = () => writeJson(FILE, []);

export function remember(e: Omit<UndoEntry, "id" | "at">): UndoEntry {
  const entry = { id: randomUUID().slice(0, 8), at: new Date().toISOString(), ...e };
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
  const e = all.at(-1);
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
