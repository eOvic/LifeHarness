// Changes to single days (move, let go, add, a lighter day, "Rescue my day"), and moving a block for
// every week. Each is planned first, saving nothing, so the page can show what it will do; applying it
// remembers what was there for Undo. The rules are in src/core/day-changes.ts.
import { createHash, randomUUID } from "node:crypto";
import { addBlock, applyDayChange, clearDay, DayChangeError, diffChange, dropBlock, moveBlock, previewDay, refitDay, rescueDay, resetDay, restoreBlock, sendAway, sizeDay, type DayAction, type DayInput, type DayPreview } from "../core/day-changes";
import { buildWeek, normalizeCategory } from "../core/scheduler";
import { addDays, dayOf, daysBetween, fmt, fmtDuration, isDate, weekStartOf } from "../core/time";
import { ONCE_PREFIX, type BlockSpec, type DayBlock, type DayChange, type Plan } from "../core/types";
import { getFocus } from "./focus";
import { clock, continuingSnapshot, dayBuilder, followProfile, scheduleDay } from "./schedule";
import { currentPlan, getDayChanges, getPlans, getProfile, getTracking, saveDayChanges, savePlans } from "./store";
import { clearUndo, remember, type UndoEntry } from "./undo";

export { DayChangeError, type DayAction };

export interface PlannedChange {
  label: string;
  days: DayPreview[];
  /** Said beside the preview (what doesn't fit, what else happens). */
  notes: string[];
  /** The new plan version, for a change to every week. */
  plan?: Plan;
  /** The minute "Rescue my day" planned from. */
  asOf?: number;
  /** Changes outside the displayed day(s), e.g. a refitted appointment day or a move's origin. */
  also?: Record<string, DayChange | null>;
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
  return { base, day, change: getDayChanges()[date], marks: getTracking()[date], from: date === today ? nowMin : 0, specs: plan?.blocks, keep: focus?.date === date ? [focus.key] : [], at: new Date().toISOString() };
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

/** What an action would do. Throws DayChangeError, with words for the person, when it can't be done.
 *  `asOf`: plan a rescue from this minute of today, not from now (see applyChange). */
export function planChange(a: DayAction, asOf?: number): PlannedChange {
  const { today, nowMin } = clock();
  switch (a.do) {
    case "rescue": {
      if (!["low", "normal", "high"].includes(a.energy)) throw new DayChangeError("energy must be low, normal or high");
      const from = asOf ?? nowMin;
      return { label: "Rescued today", days: [rescueDay({ ...input(today), from }, a.energy)], notes: [], asOf: from };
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
      if (!i.day.letGo?.length && !i.day.blocks.some((b) => b.changed?.was)) throw new DayChangeError("That day already follows the plan.");
      // What went to another day comes back from there, unless it's marked or over there.
      const others = new Map<string, DayPreview>();
      const gone: string[] = [];
      for (const [key, to] of Object.entries(i.change?.away ?? {})) {
        // Two blocks can be visiting the same day. Stage both removals on that one day, not two
        // independent copies whose last write would bring the first block back.
        const p = fetchBack(key, a.date, to, others.get(to));
        if (p) others.set(to, p);
        else gone.push(key);
      }
      return { label: `Back to the plan: ${nice(a.date, today)}`, days: [resetDay(i, gone), ...others.values()], notes: i.day.blocks.some((b) => b.changed?.once) ? ["What you added to this day stays."] : [] };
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
    case "restore": {
      const i = input(a.date);
      const to = i.change?.away?.[a.key];
      const there = to ? fetchBack(a.key, a.date, to) : null;
      if (to && !there) throw new DayChangeError(`It was moved to ${nice(to, today)}, and that's done or over.`);
      const p = restoreBlock(i, a.key);
      return { label: `Brought back ${p.day.blocks.find((b) => b.key === a.key)!.title}, ${nice(a.date, today)}`, days: [p, ...(there ? [there] : [])], notes: [] };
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
      if (a.every && a.toDate && a.toDate !== a.date) throw new DayChangeError("A move to another day is for one occurrence only.");
      if (a.every) return everyWeek(a.date, a.key, start, end);
      const from = input(a.date);
      const to = a.toDate && a.toDate !== a.date ? a.toDate : null;
      if (!to) {
        const p = moveBlock(from, a.key, start, end);
        const b = p.day.blocks.find((x) => x.key === a.key)!;
        const was = from.day.blocks.find((x) => x.key === a.key)!;
        const label = b.start === was.start ? `Changed ${b.title} to ${fmtDuration(b.end - b.start)}, ${nice(a.date, today)}` : `Moved ${b.title}, ${nice(a.date, today)} ${fmt(b.start)}`;
        return { label, days: [p], notes: [] };
      }
      const b = from.day.blocks.find((x) => x.key === a.key);
      if (b?.source === "fixed") throw new DayChangeError(`${b.title} is a fixed commitment: move it within its day, or tell the coach it changed.`);
      const left = sendAway(from, a.key, to); // also checks that it can be moved
      const { start: s, end: e, title, category, goalId, core, tracked, note, ifThen } = b!;
      const all = getDayChanges();
      // If it took the slot of a dropped occurrence with the same key, only the origin has the link.
      const home = from.change?.added?.find((x) => x.key === a.key)?.from ?? Object.keys(all).find((d) => all[d].away?.[a.key] === a.date) ?? a.date;
      if (home !== a.date && left.change?.away?.[a.key]) {
        left.change = dropBlock(from, a.key).change;
        left.day = applyDayChange(from.base, left.change);
      }
      const dest = input(to);
      if (dest.change?.away?.[a.key] && to !== home) throw new DayChangeError(`That day's ${title} is already moved elsewhere. Bring it back first.`);
      // A dropped visitor still owns its return link. This also covers a visitor that replaced
      // a dropped local occurrence, where the only surviving link is on the original day.
      if (Object.entries(all).some(([d, c]) => d !== home && c.away?.[a.key] === to) || dest.change?.added?.some((x) => x.key === a.key && x.from && x.from !== home)) {
        throw new DayChangeError(`Another day's ${title} was moved there. Bring it back first.`);
      }
      if ((end ?? start + e - s) <= dest.from) throw new DayChangeError("That time has already passed.");
      const there = addBlock(dest, { key: a.key, title, category, goalId, core, tracked, note, ifThen, start, end: end ?? start + e - s }, false);
      if (there.change?.added && to !== home && !a.key.startsWith(ONCE_PREFIX)) there.change.added = there.change.added.map((x) => (x.key === a.key ? { ...x, from: home } : x));
      // Moved on from a day it only visited: the day it belongs to must know where it is now.
      const origin = home !== a.date && home !== to && home >= today ? all[home] : undefined;
      const also = origin?.away?.[a.key] ? { [home]: { ...origin, away: { ...origin.away, [a.key]: to } } } : undefined;
      return { label: `Moved ${title} to ${nice(to, today)} ${fmt(start)}`, days: [left, there], notes: [], ...(also ? { also } : {}) };
    }
    default:
      throw new DayChangeError("Unknown change.");
  }
}

/** Take a block that was moved from `home` off the day it went to. Null: it must stay there (marked,
 *  being focused on, or that day is over). */
function fetchBack(key: string, home: string, to: string, staged?: DayPreview): DayPreview | null {
  if (to < clock().today) return null;
  const i = input(to);
  if (i.marks?.[key] || i.keep?.includes(key)) return null;
  const before = staged ? staged.change : i.change;
  // Don't remove a different occurrence if an older file contains conflicting origins.
  if (before?.added?.some((a) => a.key === key && a.from && a.from !== home)) return previewDay(i.day, staged?.day ?? i.day, before ?? null);
  const remaining = (staged?.day ?? i.day).blocks.filter((b) => b.key !== key);
  const change = diffChange(i.base, remaining, i.at, { ...before, at: i.at, added: before?.added?.filter((a) => !(a.key === key && a.from === home)) });
  return previewDay(i.day, applyDayChange(i.base, change), change);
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
  if (!now) throw new DayChangeError("That block isn't on this day.");
  const { window: _w, earliest: _e, latest: _l, after: _a, before: _b, fill: _f, ...rest } = spec;
  // The plan's own length, unless this very change gives it another: one lighter day mustn't make every
  // week lighter.
  const [shown, planned] = [now, i.base.blocks.find((b) => b.key === key)].map((b) => (b ? b.end - b.start : spec.durationMin));
  const durationMin = Math.max(5, end != null && end - start !== shown ? end - start : planned);
  const pinned: BlockSpec = { ...rest, durationMin, at: fmt(start) };
  const blocks = plan.blocks.map((b) => (b === spec ? pinned : b));
  const snapshot = continuingSnapshot(profile, plan);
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
  // Project onto the *actual* dates before confirmation. Do not write a temporary plan to disk:
  // the preview and the eventual commit must use exactly the same protected blocks and refits.
  const all = getDayChanges();
  const versions = getPlans();
  const proposed = dayBuilder(profile, [...versions, next]);
  const original = dayBuilder(profile, versions);
  const { nowMin } = clock(profile);
  const focus = getFocus();
  const marks = getTracking();
  const also: NonNullable<PlannedChange["also"]> = {};
  const notes = [`${spec.title}: ${fmt(start)}–${fmt(start + durationMin)} every week, as plan v${next.version} from today.`];
  const exceptions: string[] = [];
  const project = (d: string) => {
    const base = proposed.base(d);
    const prior = applyDayChange(original.base(d), all[d]);
    let change: DayChange | null = all[d] ?? null;
    if (change?.moved?.[key]) {
      const { [key]: _oldTime, ...moved } = change.moved;
      change = { ...change, moved };
    }
    const keep = focus?.date === d ? [focus.key] : [];
    const raw = applyDayChange(base, change);
    if (d === today) {
      // A new template must not rewrite this morning, or move today's remaining work into the past.
      const stay = prior.blocks.filter((b) => b.source === "block" && (b.start <= nowMin || marks[d]?.[b.key] || keep.includes(b.key) || (b.key === key && start <= nowMin)));
      const fixed = new Set(stay.map((b) => b.key));
      keep.push(...fixed);
      // Moving a morning block later can pull *other* work back into that newly free hour.
      // Keep its previous slot as the starting point for refitting; never invent work in the past.
      const remaining = raw.blocks.flatMap((b) => {
        if (fixed.has(b.key)) return [];
        if (b.source !== "block" || b.start > nowMin) return [b];
        return prior.blocks.filter((old) => old.key === b.key);
      });
      change = diffChange(base, [...remaining, ...stay], at, change);
    }
    const fitted = refitDay({ base, day: applyDayChange(base, change), change: change ?? undefined, from: d === today ? nowMin : 0, specs: blocks, keep, marks: marks[d], at });
    const final = fitted.day.blocks.find((b) => b.key === key);
    if (base.blocks.some((b) => b.key === key) && (!final || final.start !== start || final.end !== start + durationMin)) {
      const actual = final ? `${fmt(final.start)}–${fmt(final.end)}` : "not scheduled";
      exceptions.push(`${nice(d, today)}: ${actual}`);
    }
    return previewDay(prior, fitted.day, fitted.change, fitted.day.warnings.filter((w) => !prior.warnings.includes(w)));
  };
  const selected = project(date);
  const others = new Set([today, ...week.days.map((d) => d.date), ...Object.keys(all)]);
  for (const d of [...others].sort()) {
    if (d < today || d === date) continue;
    const p = project(d);
    if (!sameChange(p.change, all[d])) {
      also[d] = p.change;
      const old = all[d]?.moved?.[key];
      if (old && p.effects.some((e) => e.key === key)) notes.push(`${nice(d, today)}: replaces the one-day time for ${spec.title} (${fmt(old.start)}–${fmt(old.end)}).`);
    }
    for (const e of p.effects) if (e.key !== key && e.kind === "letgo") notes.push(`${nice(d, today)}: ${e.title} no longer fits.`);
  }
  if (exceptions.length) notes.push(`Exceptions for ${spec.title} — ${exceptions.join("; ")}.`);
  for (const u of week.unplaced) {
    const before = was.unplaced.find((x) => x.blockId === u.blockId);
    if (!before || before.placed > u.placed) notes.push(`${u.title} no longer fits every time: ${u.placed} of ${u.wanted} a week.`);
  }
  return { label: `${spec.title} at ${fmt(start)} every week`, days: [selected], notes, plan: next, also };
}

function sameChange(a?: DayChange | null, b?: DayChange | null) {
  return JSON.stringify({ ...a, at: "" }) === JSON.stringify({ ...b, at: "" });
}

/** Don't commit a different result if the clock, a mark or an appointment changed during confirmation. */
export function previewId(p: PlannedChange): string {
  const days = p.days.map(({ date, day, warnings, effects }) => ({ date, day, warnings, effects }));
  const also = Object.entries(p.also ?? {}).map(([d, c]) => [d, { ...c, at: "" }]);
  // New appointment ids are random on each dry run. Existing ids and all visible fields still count.
  const fresh = new Set(days.flatMap((d) => d.effects.filter((e) => e.kind === "added" && e.key.startsWith(ONCE_PREFIX)).map((e) => e.key)));
  const body = JSON.stringify([p.label, days, p.notes, also], (k, v) => (k === "key" && fresh.has(v) ? ONCE_PREFIX : v));
  return `${createHash("sha256").update(body).digest("hex")}${p.asOf == null ? "" : `@${p.asOf}`}`;
}

/** How long a rescue may be looked at before it's planned again. */
const RESCUE_KEEPS = 15;

/** Do it, and remember what was there. */
export function applyChange(a: DayAction, expected?: string): PlannedChange & { undo: UndoEntry } {
  // A rescue starts from the present minute, so reading it for a while would make it "changed". Planned
  // from the minute it was shown at, it differs only if something else did.
  const seen = Number(expected?.split("@")[1] ?? NaN);
  const waited = clock().nowMin - seen;
  const p = planChange(a, a.do === "rescue" && waited >= 0 && waited <= RESCUE_KEEPS ? seen : undefined);
  if (expected && previewId(p) !== expected) throw new DayChangeError("The schedule changed. Check the updated preview before applying it.");
  const all = getDayChanges();
  const before: Record<string, DayChange | null> = {};
  const put = (date: string, change: DayChange | null) => {
    if (!(date in before)) before[date] = all[date] ?? null;
    if (change) all[date] = change;
    else delete all[date];
  };
  for (const d of p.days) put(d.date, d.change);
  for (const [date, c] of Object.entries(p.also ?? {})) put(date, c);
  if (p.plan) savePlans([...getPlans(), p.plan]);
  saveDayChanges(all);
  const undo = remember({ label: p.label, days: before, ...(p.plan ? { planVersion: p.plan.version } : {}) });
  return { ...p, undo };
}

/** The plan or a commitment changed: on days from today on that differ from the plan, what now stands
 *  in the way of something else makes room. */
function refitDays(all: Record<string, DayChange>, put: (date: string, change: DayChange | null) => void) {
  const { today } = clock();
  for (const date of Object.keys(all).filter((d) => d >= today).sort()) {
    const i = input(date);
    const change = refitDay(i).change;
    if (!sameChange(change, i.change)) put(date, change);
  }
}

/** A new plan (or an empty one) applies from today: one-day moves made on the old plan go, but
 *  appointments stay (and the new plan's blocks make room for them), and so do past days. */
export function planChanged(today = clock().today) {
  const all = Object.fromEntries(
    Object.entries(getDayChanges()).flatMap(([date, c]): [string, DayChange][] => {
      if (date < today) return [[date, c]];
      const added = c.added?.filter((b) => b.key.startsWith(ONCE_PREFIX));
      return added?.length ? [[date, { at: c.at, added }]] : [];
    }),
  );
  saveDayChanges(all);
  refit(all);
  clearUndo();
}

/** The life map changed: the plan follows its facts from today on (schedule.ts), and changed days are
 *  fitted again. Undo is cleared: what it would restore was made around the old facts. */
export function lifeChanged(): boolean {
  if (!followProfile()) return false;
  refit(getDayChanges());
  clearUndo();
  return true;
}

function refit(all: Record<string, DayChange>) {
  refitDays(all, (date, change) => {
    if (change) all[date] = change;
    else delete all[date];
  });
  saveDayChanges(all);
}
