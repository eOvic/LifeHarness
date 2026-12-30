// Where the day stands, for every surface that shows it (Today, the sidebar, the tray, the catch-up
// sheet, the focus timer): the block under way, the next one, and the blocks that ended unmarked.
import type { DaySchedule, MarkStatus, ScheduledBlock, Tracking } from "./types";

/** The block under way (a real block before an overlay) and the next one to start. */
export function nowAndNext(day: DaySchedule | undefined, nowMin: number): { current?: ScheduledBlock; next?: ScheduledBlock } {
  const blocks = (day?.blocks ?? []).filter((b) => b.source !== "sleep");
  const current = blocks.filter((b) => b.start <= nowMin && nowMin < b.end).sort((a, b) => Number(!!a.overlay) - Number(!!b.overlay))[0];
  const next = blocks.find((b) => b.start > nowMin && !b.overlay);
  return { current, next };
}

export interface Unmarked {
  date: string;
  key: string;
  title: string;
  start: number;
  end: number;
  category: ScheduledBlock["category"];
  core: boolean;
}

/** Tracked blocks that have ended and have no mark yet, oldest first, from `since` (a date) to now.
 *  `after` (local date + minute): blocks that ended by then aren't asked about any more, after a fresh
 *  start or "Let them go". */
export function unmarkedBlocks(days: DaySchedule[], tracking: Tracking, today: string, nowMin: number, since: string, after?: { date: string; min: number }): Unmarked[] {
  const out: Unmarked[] = [];
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.date < since || d.date > today || !d.planVersion) continue;
    const marks = tracking[d.date] ?? {};
    for (const b of d.blocks) {
      if (!b.tracked || b.overlay || b.early || marks[b.key]) continue;
      if (d.date === today && b.end > nowMin) continue; // still to come or under way
      if (after && (d.date < after.date || (d.date === after.date && b.end <= after.min))) continue; // let go
      out.push({ date: d.date, key: b.key, title: b.title, start: b.start, end: b.end, category: b.category, core: b.core });
    }
  }
  return out;
}

/** A focus session's suggested mark: most of the block → done, a good part → half, little → skipped. */
export function suggestMark(focusedMin: number, plannedMin: number): MarkStatus {
  if (plannedMin <= 0) return "done";
  const r = focusedMin / plannedMin;
  return r >= 0.8 ? "done" : r >= 0.3 ? "half" : "skip";
}
