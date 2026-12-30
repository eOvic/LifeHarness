// Changes to single days (move, let go, add, a lighter day, "Rescue my day"), and moving a block for
// every week. Each is planned first, saving nothing, so the page can show what it will do; applying it
// remembers what was there for Undo. The rules are in src/core/day-changes.ts.
import { randomUUID } from "node:crypto";
import { addBlock, clearDay, DayChangeError, dropBlock, moveBlock, rescueDay, sizeDay, type DayInput, type DayPreview, type Energy } from "../core/day-changes";
import { snapshotOf } from "../core/profile";
import { buildWeek, normalizeCategory } from "../core/scheduler";
import { addDays, dayOf, daysBetween, fmt, isDate, weekStartOf } from "../core/time";
import { ONCE_PREFIX, type BlockSpec, type Category, type DayBlock, type DayChange, type Plan } from "../core/types";
import { getFocus } from "./focus";
import { clock, scheduleDay } from "./schedule";
import { currentPlan, getDayChanges, getPlans, getProfile, getTracking, saveDayChanges, savePlans } from "./store";
import { clearUndo, remember, type UndoEntry } from "./undo";

export { DayChangeError };

export type DayAction =
  /** Move or resize one block; `toDate` moves it to another day, `every` changes the plan itself. */
  | { do: "move"; date: string; key: string; start: number; end?: number; toDate?: string; every?: boolean }
  /** An appointment (`firm`) or something extra, on that day only. */
  | { do: "add"; date: string; title: string; start: number; end: number; category?: Category; firm?: boolean; tracked?: boolean }
  /** Let a block go, that day or every day up to `until`. */
  | { do: "drop"; date: string; key: string; until?: string }
  | { do: "clear"; date: string; until?: string }
  | { do: "size"; date: string; size: "min" | "normal" | "stretch" }
  | { do: "rescue"; energy: Energy }
  /** Back to the plan. */
  | { do: "reset"; date: string };

export interface PlannedChange {
  label: string;
  days: DayPreview[];
  /** Said beside the preview (what doesn't fit, what else happens). */
  notes: string[];
  /** The new plan version, for a change to every week. */
  plan?: Plan;
}

const MAX_DAYS = 62;
const nice = (date: string, today: string) => {
  const n = daysBetween(today, date);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

function input(date: string): DayInput {
  const { today, nowMin } = clock();
  if (!isDate(date)) throw new DayChangeError("date must be YYYY-MM-DD");
  if (date < today) throw new DayChangeError("Past days stay as they were.");
  if (daysBetween(today, date) > 366) throw new DayChangeError("That's more than a year away.");
  const { base, day, plan } = scheduleDay(date);
  const focus = getFocus();
  return { base, day, marks: getTracking()[date], from: date === today ? nowMin : 0, specs: plan?.blocks, keep: focus?.date === date ? [focus.key] : [], at: new Date().toISOString() };
}

function datesTo(date: string, until?: string): string[] {
  if (!until) return [date];
  if (!isDate(until) || until < date) throw new DayChangeError("The last day must be on or after the first.");
  if (daysBetween(date, until) >= MAX_DAYS) throw new DayChangeError(`At most ${MAX_DAYS} days at once. For longer, change the plan with the coach.`);
  return Array.from({ length: daysBetween(date, until) + 1 }, (_, n) => addDays(date, n));
}

const minute = (n: unknown): number => {
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1440) throw new DayChangeError("That isn't a time of day.");
  return Math.round(n);
};

/** What an action would do. Throws DayChangeError, with words for the person, when it can't be done. */
export function planChange(a: DayAction): PlannedChange {
  const { today } = clock();
  switch (a.do) {
    case "rescue": {
      if (!["low", "normal", "high"].includes(a.energy)) throw new DayChangeError("energy must be low, normal or high");
      return { label: "Rescued today", days: [rescueDay(input(today), a.energy)], notes: [] };
    }
    case "size": {
      if (!["min", "normal", "stretch"].includes(a.size)) throw new DayChangeError("size must be min, normal or stretch");
      const word = a.size === "min" ? "Lighter day" : a.size === "stretch" ? "Fuller day" : "Usual lengths";
      return { label: `${word}: ${nice(a.date, today)}`, days: [sizeDay(input(a.date), a.size)], notes: [] };
    }
    case "clear": {
      const days = datesTo(a.date, a.until).map((d) => clearDay(input(d)));
      return { label: `Cleared ${nice(a.date, today)}${a.until && a.until !== a.date ? ` to ${nice(a.until, today)}` : ""}`, days, notes: ["Prayers, commitments and appointments stay."] };
    }
    case "reset": {
      const i = input(a.date);
      const change = getDayChanges()[a.date];
      if (!change) throw new DayChangeError("That day already follows the plan.");
      const back = scheduleDay(a.date).base;
      return { label: `Back to the plan: ${nice(a.date, today)}`, days: [{ date: a.date, change: null, day: back, effects: [], warnings: [] }], notes: i.day.blocks.some((b) => b.key.startsWith(ONCE_PREFIX)) ? ["Appointments added to this day are removed too."] : [] };
    }
    case "drop": {
      const days: DayPreview[] = [];
      let title = "";
      for (const d of datesTo(a.date, a.until)) {
        const i = input(d);
        const b = i.day.blocks.find((x) => x.key === a.key);
        if (!b || (a.until && i.marks?.[a.key])) continue; // not on that day, or already marked
        title = b.title;
        days.push(dropBlock(i, a.key));
      }
      if (!days.length) throw new DayChangeError("That isn't on this day.");
      return { label: `Let go: ${title}, ${nice(a.date, today)}${a.until && a.until !== a.date ? ` to ${nice(a.until, today)}` : ""}`, days, notes: [] };
    }
    case "add": {
      const title = String(a.title ?? "").trim().slice(0, 120);
      if (!title) throw new DayChangeError("What is it?");
      const block: DayBlock = { key: `${ONCE_PREFIX}${randomUUID().slice(0, 8)}`, title, category: normalizeCategory(a.category ?? "personal"), start: minute(a.start), end: minute(a.end), ...(a.tracked ? { tracked: true } : {}) };
      return { label: `Added ${title}, ${nice(a.date, today)} ${fmt(block.start)}`, days: [addBlock(input(a.date), block, a.firm !== false)], notes: [] };
    }
    case "move": {
      const start = minute(a.start);
      const end = a.end == null ? undefined : minute(a.end);
      if (a.every) return everyWeek(a.date, a.key, start, end);
      const from = input(a.date);
      const to = a.toDate && a.toDate !== a.date ? a.toDate : null;
      if (!to) {
        const p = moveBlock(from, a.key, start, end);
        const b = p.day.blocks.find((x) => x.key === a.key)!;
        return { label: `Moved ${b.title}, ${nice(a.date, today)} ${fmt(b.start)}`, days: [p], notes: [] };
      }
      const b = from.day.blocks.find((x) => x.key === a.key);
      if (b?.source === "fixed") throw new DayChangeError(`${b.title} is a fixed commitment: move it within its day, or tell the coach it changed.`);
      const left = dropBlock(from, a.key); // also checks that it can be moved
      const { start: s, end: e, title, category, goalId, core, tracked, note, ifThen } = b!;
      const there = addBlock(input(to), { key: a.key, title, category, goalId, core, tracked, note, ifThen, start, end: end ?? start + e - s }, false);
      return { label: `Moved ${title} to ${nice(to, today)} ${fmt(start)}`, days: [left, there], notes: [] };
    }
    default:
      throw new DayChangeError("Unknown change.");
  }
}

/** Put a plan block at this time every week: a new plan version, from today on. */
function everyWeek(date: string, key: string, start: number, end?: number): PlannedChange {
  const { today } = clock();
  const profile = getProfile();
  const plan = currentPlan();
  const spec = plan?.blocks.find((b) => `block:${b.id}` === key);
  if (!plan || !spec) throw new DayChangeError("Only blocks from your plan can change every week.");
  const i = input(date);
  const now = i.day.blocks.find((b) => b.key === key);
  const { window: _w, earliest: _e, latest: _l, after: _a, before: _b, fill: _f, ...rest } = spec;
  const durationMin = Math.max(5, (end ?? start + (now ? now.end - now.start : spec.durationMin)) - start);
  const pinned: BlockSpec = { ...rest, durationMin, at: fmt(start) };
  const blocks = plan.blocks.map((b) => (b === spec ? pinned : b));
  const snapshot = snapshotOf(profile);
  const { updates: _u, chatId: _c, ...kept } = plan;
  const at = new Date().toISOString();
  const next: Plan = { ...kept, version: (getPlans().at(-1)?.version ?? 0) + 1, createdAt: at, adoptedAt: at, blocks, snapshot };
  // A full week from `date`'s own week, to say honestly where it lands and what no longer fits.
  const week = buildWeek({ snapshot, plan: next }, weekStartOf(date, snapshot.weekStart ?? "mon"));
  const was = buildWeek({ snapshot, plan }, week.start);
  const day = week.days.find((d) => d.date === date)!;
  const put = day.blocks.find((b) => b.key === key);
  if (put?.start !== start) {
    const wall = day.blocks.find((b) => b.key !== key && b.source !== "sleep" && !b.overlay && b.start < start + durationMin && start < b.end);
    throw new DayChangeError(`${spec.title} can't be at ${fmt(start)} on ${dayOf(date)}${wall ? `: ${wall.title} is there (${fmt(wall.start)}–${fmt(wall.end)})` : ""}.`);
  }
  const notes = [`${spec.title}: ${fmt(start)}–${fmt(start + durationMin)} every week, as plan v${next.version} from today.`];
  const elsewhere = week.days.filter((d) => d.date !== date).flatMap((d) => d.blocks.filter((b) => b.key === key && b.start !== start).map((b) => `${d.day} ${fmt(b.start)}`));
  if (elsewhere.length) notes.push(`Something stands in the way on some days, so it lands at ${elsewhere.join(", ")}.`);
  for (const u of week.unplaced) {
    const before = was.unplaced.find((x) => x.blockId === u.blockId);
    if (!before || before.placed > u.placed) notes.push(`${u.title} no longer fits every time: ${u.placed} of ${u.wanted} a week.`);
  }
  return { label: `${spec.title} at ${fmt(start)} every week`, days: [{ date, change: i.base === i.day ? null : (getDayChanges()[date] ?? null), day, effects: now ? [{ key, title: spec.title, core: !!spec.core, kind: "moved", from: { start: now.start, end: now.end }, to: { start, end: start + durationMin } }] : [], warnings: [] }], notes, plan: next };
}

/** Do it, and remember what was there. */
export function applyChange(a: DayAction): PlannedChange & { undo: UndoEntry } {
  const p = planChange(a);
  const all = getDayChanges();
  const before: Record<string, DayChange | null> = {};
  if (p.plan) {
    // That block's one-day times from today on would hide its new weekly time.
    const key = a.do === "move" ? a.key : "";
    const { today } = clock();
    for (const [date, c] of Object.entries(all)) {
      if (date < today || !c.moved?.[key]) continue;
      before[date] = structuredClone(c);
      delete c.moved[key];
    }
    savePlans([...getPlans(), p.plan]);
  } else {
    for (const d of p.days) {
      before[d.date] = all[d.date] ?? null;
      if (d.change) all[d.date] = d.change;
      else delete all[d.date];
    }
  }
  saveDayChanges(all);
  const undo = remember({ label: p.label, days: before, ...(p.plan ? { planVersion: p.plan.version } : {}) });
  return { ...p, undo };
}

/** A new plan (or an empty one) applies from today: one-day moves made on the old plan go, but
 *  appointments stay, and so do past days. */
export function planChanged(today = clock().today) {
  const out = Object.fromEntries(
    Object.entries(getDayChanges()).flatMap(([date, c]): [string, DayChange][] => {
      if (date < today) return [[date, c]];
      const added = c.added?.filter((b) => b.key.startsWith(ONCE_PREFIX));
      return added?.length ? [[date, { at: c.at, added }]] : [];
    }),
  );
  saveDayChanges(out);
  clearUndo();
}
