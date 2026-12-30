// Changing one day without touching the plan. Pure: no clock, no server (tests/day-changes.test.ts).
// The plan says what a normal week looks like; a DayChange says how one date differs from it (moved,
// let go, added). Every function here takes the day as it stands and returns a preview: the new day,
// the change to store, and what it does in words. Nothing is saved (src/server/day-changes.ts does).
//
// What never moves by itself: sleep, prayers, fixed commitments, appointments, and anything already
// marked. Only the plan's own blocks make room for each other.
import { freeIntervals, overlapWarnings } from "./scheduler";
import { fmt } from "./time";
import { ONCE_PREFIX, type BlockSpec, type Category, type DayBlock, type DayChange, type DaySchedule, type Mark, type ScheduledBlock } from "./types";

type Interval = [number, number];
type Span = { start: number; end: number };

export class DayChangeError extends Error {}

const len = (b: Span) => b.end - b.start;
const hits = (a: Span, b: Span) => a.start < b.end && b.start < a.end;
const round5 = (n: number) => Math.round(n / 5) * 5;
const ceil5 = (n: number) => Math.ceil(n / 5) * 5;

/** Can the person move it or let it go for a day? (Not sleep, prayers or travel.) */
export const editable = (b: ScheduledBlock) => b.source === "block" || (b.source === "fixed" && b.key.startsWith("fixed:"));
/** May LifeHarness move it to make room? Only the plan's own blocks, never an appointment. */
const flexible = (b: ScheduledBlock) => b.source === "block" && !b.key.startsWith(ONCE_PREFIX);

/** The small version that still counts, and the long one, of a block this long in the plan. */
export const minimumOf = (fullMin: number, spec?: BlockSpec) => Math.min(fullMin, Math.max(5, spec?.minMin ?? Math.max(10, round5(fullMin / 2))));
export const stretchOf = (fullMin: number, spec?: BlockSpec) => Math.max(fullMin, spec?.stretchMin ?? round5(fullMin * 1.5));

/** What a person can ask for (dates YYYY-MM-DD, times in minutes from 00:00). */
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
  /** Bring back a block that was let go. */
  | { do: "restore"; date: string; key: string }
  /** Back to the plan. */
  | { do: "reset"; date: string };

// ---- applying a stored change ------------------------------------------------------------------------

const toScheduled = (a: DayBlock): ScheduledBlock => ({
  key: a.key,
  start: a.start,
  end: a.end,
  title: a.title,
  category: a.category,
  source: "block",
  refId: a.key.startsWith("block:") ? a.key.slice(6) : undefined,
  goalId: a.goalId,
  core: !!a.core,
  tracked: a.tracked ?? false,
  note: a.note,
  ifThen: a.ifThen,
  changed: { once: true },
});

/** The day as it is with its change on top. Keys the plan no longer has are ignored. */
export function applyDayChange(base: DaySchedule, change?: DayChange | null): DaySchedule {
  if (!change) return base;
  const dropped = new Set(change.dropped ?? []);
  const letGo: NonNullable<DaySchedule["letGo"]> = [];
  const shift = new Map<string, number>(); // a fixed commitment's travel goes with it
  const gone = new Set<string>();
  const blocks: ScheduledBlock[] = [];
  for (const b of base.blocks) {
    if (!editable(b)) {
      blocks.push({ ...b });
      continue;
    }
    if (dropped.has(b.key)) {
      letGo.push({ key: b.key, title: b.title, start: b.start, end: b.end, core: b.core });
      if (b.source === "fixed" && b.refId) gone.add(b.refId);
      continue;
    }
    const m = change.moved?.[b.key];
    if (m && (m.start !== b.start || m.end !== b.end)) {
      if (b.source === "fixed" && b.refId) shift.set(b.refId, m.start - b.start);
      blocks.push({ ...b, ...m, changed: { was: { start: b.start, end: b.end } } });
    } else blocks.push({ ...b });
  }
  let out = blocks.filter((b) => !(b.key.startsWith("travel:") && b.refId && gone.has(b.refId)));
  for (const b of out) {
    const d = b.key.startsWith("travel:") && b.refId ? shift.get(b.refId) : undefined;
    if (d !== undefined) {
      const after = b.key.endsWith(":post");
      const host = out.find((x) => x.key === `fixed:${b.refId}`);
      const l = len(b);
      b.start = after && host ? host.end : b.start + d;
      b.end = b.start + l;
    }
  }
  const have = new Set(out.map((b) => b.key));
  out.push(...(change.added ?? []).filter((a) => !have.has(a.key)).map(toScheduled));
  // A prayer break whose commitment is gone is an ordinary prayer again.
  out = out.map((b) => (b.overlay && !out.some((x) => x !== b && !x.overlay && x.source !== "sleep" && hits(x, b)) ? { ...b, overlay: undefined } : b));
  out.sort((a, b) => a.start - b.start || a.end - b.end);
  const changed = letGo.length > 0 || out.some((b) => b.changed);
  return { ...base, blocks: out, warnings: [...base.warnings.filter((w) => !w.includes('" overlaps "')), ...overlapWarnings(base.date, out)], ...(changed ? { changed: true } : {}), ...(letGo.length ? { letGo } : {}) };
}

/** What to store so that applyDayChange(base) gives these editable blocks. Null: same as the plan. */
export function diffChange(base: DaySchedule, blocks: ScheduledBlock[], at: string): DayChange | null {
  const planned = base.blocks.filter(editable);
  const now = new Map(blocks.filter(editable).map((b) => [b.key, b]));
  const moved: NonNullable<DayChange["moved"]> = {};
  const dropped: string[] = [];
  for (const b of planned) {
    const n = now.get(b.key);
    if (!n) dropped.push(b.key);
    else if (n.start !== b.start || n.end !== b.end) moved[b.key] = { start: n.start, end: n.end };
    now.delete(b.key);
  }
  const added = [...now.values()].map((b): DayBlock => ({
    key: b.key,
    title: b.title,
    category: b.category,
    start: b.start,
    end: b.end,
    ...(b.goalId ? { goalId: b.goalId } : {}),
    ...(b.core ? { core: true } : {}),
    ...(b.tracked ? { tracked: true } : {}),
    ...(b.note ? { note: b.note } : {}),
    ...(b.ifThen ? { ifThen: b.ifThen } : {}),
  }));
  if (!Object.keys(moved).length && !dropped.length && !added.length) return null;
  return { at, ...(Object.keys(moved).length ? { moved } : {}), ...(dropped.length ? { dropped } : {}), ...(added.length ? { added } : {}) };
}

// ---- previews ----------------------------------------------------------------------------------------

export interface Effect {
  key: string;
  title: string;
  core: boolean;
  kind: "kept" | "moved" | "shorter" | "longer" | "letgo" | "added" | "back";
  from?: Span;
  to?: Span;
}

export interface DayPreview {
  date: string;
  change: DayChange | null;
  day: DaySchedule;
  /** What differs from the day as it stood, in time order. */
  effects: Effect[];
  warnings: string[];
}

export interface DayInput {
  /** The plan's day, and the day as it stands (with any earlier change). */
  base: DaySchedule;
  day: DaySchedule;
  marks?: Record<string, Mark>;
  /** First minute that can still be planned: now on today, 0 on a later day. */
  from: number;
  specs?: BlockSpec[];
  /** Blocks not to touch, e.g. the one being focused on. */
  keep?: string[];
  at: string;
}

export function effectText(e: Effect): string {
  const t = (s: Span) => `${fmt(s.start)}–${fmt(s.end)}`;
  switch (e.kind) {
    case "letgo":
      return `${e.title}: let go today`;
    case "added":
      return `${e.title}: ${t(e.to!)}`;
    case "back":
      return `${e.title}: back at ${t(e.to!)}`;
    case "kept":
      return `${e.title}: stays at ${t(e.to!)}`;
    default:
      return `${e.title}: ${t(e.from!)} → ${t(e.to!)}`;
  }
}

function finish(i: DayInput, blocks: ScheduledBlock[], warnings: string[] = []): DayPreview {
  const change = diffChange(i.base, blocks, i.at);
  const day = applyDayChange(i.base, change);
  const before = new Map(i.day.blocks.filter(editable).map((b) => [b.key, b]));
  const effects: Effect[] = [];
  for (const b of day.blocks.filter(editable)) {
    const was = before.get(b.key);
    before.delete(b.key);
    const to = { start: b.start, end: b.end };
    const e = { key: b.key, title: b.title, core: b.core, to };
    if (!was) effects.push({ ...e, kind: i.base.blocks.some((x) => x.key === b.key) ? "back" : "added" });
    else {
      const from = { start: was.start, end: was.end };
      const d = len(b) - len(was);
      if (d || b.start !== was.start) effects.push({ ...e, from, kind: d < 0 ? "shorter" : d > 0 ? "longer" : "moved" });
    }
  }
  for (const b of before.values()) effects.push({ key: b.key, title: b.title, core: b.core, kind: "letgo", from: { start: b.start, end: b.end } });
  effects.sort((a, b) => (a.to ?? a.from)!.start - (b.to ?? b.from)!.start);
  return { date: i.base.date, change, day, effects, warnings };
}

const bedOf = (d: DaySchedule) => Math.min(d.bed, 1440);
const solid = (b: ScheduledBlock) => b.source !== "sleep" && !b.overlay;
const specOf = (i: DayInput, key: string) => i.specs?.find((s) => `block:${s.id}` === key);
/** How long the plan makes it (a change may have shortened it already). */
const fullOf = (i: DayInput, b: ScheduledBlock) => len(i.base.blocks.find((x) => x.key === b.key) ?? b);

/** The free start nearest to `prefer` for `dur` minutes, or null. `pad`: breathing room around it. */
function nearestSlot(busy: Interval[], lo: number, hi: number, dur: number, prefer: number, pad = 0): number | null {
  let best: number | null = null;
  for (const [s, e] of freeIntervals(busy, lo, hi)) {
    const first = ceil5(s === lo ? s : s + pad);
    const last = (e === hi ? e : e - pad) - dur;
    if (last < first) continue;
    const at = Math.min(Math.max(prefer, first), last);
    if (best == null || Math.abs(at - prefer) < Math.abs(best - prefer)) best = at;
  }
  return best;
}

function mustBeOpen(i: DayInput, key: string): ScheduledBlock {
  const b = i.day.blocks.find((x) => x.key === key);
  if (!b) throw new DayChangeError("That isn't on this day.");
  if (!editable(b)) throw new DayChangeError(`${b.title} can't be moved: ${b.source === "prayer" ? "it follows the prayer times" : "it follows your sleep or a commitment"}.`);
  if (i.marks?.[key]) throw new DayChangeError(`${b.title} is already marked. Clear its mark first.`);
  return b;
}

/** Put `b` on the day exactly where it is and let the plan's own blocks make room: each goes to the
 *  free time nearest its own, shorter if it must, and is let go when nothing is left. */
function settle(i: DayInput, b: ScheduledBlock, firm: boolean): DayPreview {
  if (b.start < 0 || b.end > 1440 || len(b) < 5) throw new DayChangeError("That time isn't inside the day.");
  const others = i.day.blocks.filter((x) => x.key !== b.key);
  const inWay = others.filter((x) => solid(x) && hits(x, b));
  const stuck = inWay.filter((x) => !flexible(x) || i.marks?.[x.key] || i.keep?.includes(x.key));
  const warnings: string[] = [];
  if (stuck.length) {
    const what = stuck.map((x) => `${x.title} (${fmt(x.start)}–${fmt(x.end)})`).join(" and ");
    if (!firm) {
      const free = nearestSlot(others.filter(solid).map((x): Interval => [x.start, x.end]), Math.max(i.from, i.day.wake), bedOf(i.day), len(b), b.start);
      throw new DayChangeError(`${fmt(b.start)}–${fmt(b.end)} overlaps ${what}.${free == null ? "" : ` The nearest free time is ${fmt(free)}.`}`);
    }
    warnings.push(`Overlaps ${what}.`);
  }
  if (b.start < i.day.wake || b.end > i.day.bed) warnings.push(`Outside your waking hours (${fmt(i.day.wake)}–${fmt(i.day.bed)}).`);
  const push = inWay.filter((x) => !stuck.includes(x)).sort((x, y) => Number(y.core) - Number(x.core) || (specOf(i, x.key)?.priority ?? 2) - (specOf(i, y.key)?.priority ?? 2) || x.start - y.start);
  const placed = [...others.filter((x) => !push.includes(x)), b];
  for (const x of push) {
    const busy = placed.filter(solid).map((y): Interval => [y.start, y.end]);
    const lo = Math.max(i.from, i.day.wake);
    for (const dur of [len(x), minimumOf(fullOf(i, x), specOf(i, x.key))]) {
      const at = dur <= len(x) ? nearestSlot(busy, lo, bedOf(i.day), dur, x.start) : null;
      if (at == null) continue;
      placed.push({ ...x, start: at, end: at + dur });
      break;
    }
  }
  return finish(i, placed, warnings);
}

/** Move a block to a time that day (and give it another length, with `end`). */
export function moveBlock(i: DayInput, key: string, start: number, end?: number): DayPreview {
  const b = mustBeOpen(i, key);
  const to = { start: Math.round(start), end: Math.round(end ?? start + len(b)) };
  if (to.end <= i.from) throw new DayChangeError("That time has already passed.");
  return settle(i, { ...b, ...to }, !flexible(b));
}

/** Add something to this day only. `firm` (an appointment): it stays even over a prayer or a class,
 *  with a warning; otherwise a clash is refused, with the nearest free time. */
export function addBlock(i: DayInput, a: DayBlock, firm: boolean): DayPreview {
  if (i.day.blocks.some((b) => b.key === a.key)) throw new DayChangeError(`${a.title} is already on that day.`);
  return settle(i, toScheduled(a), firm);
}

/** Let one block go that day. */
export function dropBlock(i: DayInput, key: string): DayPreview {
  mustBeOpen(i, key);
  return finish(i, i.day.blocks.filter((b) => b.key !== key));
}

/** Bring back a block of the plan that was let go: at its own time, or the nearest free one left. */
export function restoreBlock(i: DayInput, key: string): DayPreview {
  const b = i.base.blocks.find((x) => x.key === key);
  if (!b || i.day.blocks.some((x) => x.key === key)) throw new DayChangeError("There's nothing to bring back.");
  const busy = i.day.blocks.filter(solid).map((x): Interval => [x.start, x.end]);
  const lo = Math.max(i.from, i.day.wake);
  const full = len(b);
  for (const dur of [full, minimumOf(full, specOf(i, key))]) {
    const at = !flexible(b) ? b.start : nearestSlot(busy, lo, bedOf(i.day), dur, b.start);
    if (at != null) return finish(i, [...i.day.blocks, { ...b, start: at, end: at + dur }]);
  }
  throw new DayChangeError(`No free time is left for ${b.title} that day.`);
}

/** The plan's blocks still open on this day, most important first. */
function openBlocks(i: DayInput): ScheduledBlock[] {
  return i.day.blocks
    .filter((b) => flexible(b) && !b.overlay && !i.marks?.[b.key] && !i.keep?.includes(b.key))
    .sort((a, b) => Number(b.core) - Number(a.core) || (specOf(i, a.key)?.priority ?? 2) - (specOf(i, b.key)?.priority ?? 2) || a.start - b.start);
}

/** Let go of every block still to come (a day off). */
export function clearDay(i: DayInput): DayPreview {
  const open = new Set(openBlocks(i).filter((b) => b.end > i.from).map((b) => b.key));
  return finish(i, i.day.blocks.filter((b) => !open.has(b.key)));
}

/** A lighter or fuller day: the blocks still to come at their small, usual or long version. */
export function sizeDay(i: DayInput, size: "min" | "normal" | "stretch"): DayPreview {
  const blocks = i.day.blocks.map((b) => ({ ...b }));
  for (const o of openBlocks(i)) {
    if (o.start < i.from) continue;
    const b = blocks.find((x) => x.key === o.key)!;
    const spec = specOf(i, b.key);
    const full = fullOf(i, b);
    const want = size === "min" ? minimumOf(full, spec) : size === "stretch" ? stretchOf(full, spec) : full;
    if (want < len(b) && spec?.before && !spec.after) b.start = b.end - want; // it leads up to something: keep its end
    else if (want < len(b)) b.end = b.start + want;
    else {
      const next = Math.min(bedOf(i.day), ...blocks.filter((x) => x !== b && solid(x) && x.start >= b.end).map((x) => x.start));
      b.end = Math.max(b.end, Math.min(b.start + want, next));
    }
  }
  return finish(i, blocks);
}

export type Energy = "low" | "normal" | "high";
/** How much of the free time left a rescued day may fill: the rest stays free, or it fails again. */
const FILL: Record<Energy, number> = { low: 0.5, normal: 0.7, high: 0.9 };

/** "Rescue my day": plan what's left of today from now, with the blocks that were missed. The most
 *  important come first; all get shorter together before any is let go. */
export function rescueDay(i: DayInput, energy: Energy): DayPreview {
  const open = openBlocks(i);
  const lo = Math.max(ceil5(i.from + 5), i.day.wake);
  const hi = bedOf(i.day);
  const rest = i.day.blocks.filter((b) => !open.includes(b));
  const walls = rest.filter(solid).map((b): Interval => [b.start, b.end]);
  const room = FILL[energy] * freeIntervals(walls, lo, hi).reduce((s, [a, b]) => s + b - a, 0);

  const attempt = (share: number, all: boolean): ScheduledBlock[] | null => {
    const placed: ScheduledBlock[] = [];
    let used = 0;
    for (const b of open) {
      const full = fullOf(i, b);
      const dur = Math.max(minimumOf(full, specOf(i, b.key)), Math.min(full, round5(full * share)));
      const busy: Interval[] = [...walls, ...placed.map((p): Interval => [p.start, p.end])];
      const missed = b.start < lo;
      const at = used + dur > room && (all || placed.length > 0) ? null : missed ? nearestSlot(busy, lo, hi, dur, lo, 5) : (nearestSlot(busy, lo, hi, dur, b.start) ?? null);
      if (at == null) {
        if (all) return null;
        continue; // no room even for its small version: let it go today
      }
      placed.push({ ...b, start: at, end: at + dur });
      used += dur;
    }
    return placed;
  };
  const shares = energy === "low" ? [0] : [1, 0.75, 0.5, 0];
  const placed = shares.reduce<ScheduledBlock[] | null>((got, s) => got ?? attempt(s, true), null) ?? attempt(0, false)!;
  return finish(i, [...rest, ...placed]);
}
