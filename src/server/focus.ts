// The focus timer: "Start" on the block under way runs a countdown to its end. Stopping it (or the
// time running out) suggests the mark from how much of the block was focused: ≥80% done, ≥30% half.
// One session at a time, in data/focus.json, so the window, the tray and the notifications agree.
import { nowAndNext, suggestMark, unmarkedBlocks, type Unmarked } from "../core/now";
import { addDays, nowIn, weekStartOf, zonedToUtc } from "../core/time";
import type { MarkStatus } from "../core/types";
import { clock, scheduleWeek } from "./schedule";
import { getPlans, getProfile, getSettings, getTracking, readJson, saveSettings, writeJson } from "./store";
import { MarkError, markBlock } from "./track";

export interface FocusSession {
  date: string;
  key: string;
  title: string;
  startedAt: string;
  endsAt: string;
}

const FILE = "focus.json";
export const getFocus = () => readJson<FocusSession | null>(FILE, null);
const saveFocus = (f: FocusSession | null) => writeJson(FILE, f);

const minutes = (fromIso: string, to: number) => Math.max(0, Math.round((to - Date.parse(fromIso)) / 60_000));

/** Start focusing on a block of today that hasn't ended: a countdown to its end. */
export function startFocus(date: string, key: string, now = Date.now()): FocusSession {
  const { tz, today } = clock();
  if (date !== today) throw new MarkError("Focus works on today's blocks");
  const day = scheduleWeek(weekStartOf(date, getProfile().weekStart ?? "mon")).days.find((d) => d.date === date);
  const block = day?.blocks.find((b) => b.key === key);
  if (!block || !block.tracked) throw new MarkError("No such block today", 404);
  const endsAt = zonedToUtc(date, block.end, tz).getTime();
  if (endsAt <= now) throw new MarkError("This block has already ended");
  const f: FocusSession = { date, key, title: block.title, startedAt: new Date(now).toISOString(), endsAt: new Date(endsAt).toISOString() };
  saveFocus(f);
  return f;
}

export function extendFocus(min: number): FocusSession {
  const f = getFocus();
  if (!f) throw new MarkError("No focus session", 404);
  const next = { ...f, endsAt: new Date(Math.max(Date.parse(f.endsAt), Date.now()) + Math.round(min) * 60_000).toISOString() };
  saveFocus(next);
  return next;
}

/** Stop the session: mark it with `status`, or with the suggestion when status is "suggested",
 *  or not at all (null: the person decides later on the catch-up sheet). */
export function stopFocus(status: MarkStatus | "suggested" | null, now = Date.now()) {
  const f = getFocus();
  if (!f) throw new MarkError("No focus session", 404);
  const focusedMin = minutes(f.startedAt, Math.min(now, Date.parse(f.endsAt)));
  const plannedMin = minutes(f.startedAt, Date.parse(f.endsAt));
  const suggested = suggestMark(focusedMin, plannedMin);
  const mark = status === "suggested" ? suggested : status;
  if (mark) markBlock(f.date, f.key, mark);
  saveFocus(null);
  return { focusedMin, plannedMin, suggested, marked: mark };
}

export interface NowState {
  date: string;
  nowMin: number;
  current: { key: string; title: string; start: number; end: number; tracked: boolean; mark: MarkStatus | null; category: string } | null;
  next: { key: string; title: string; start: number } | null;
  focus: (FocusSession & { minLeft: number; focusedMin: number }) | null;
  /** Tracked blocks of the last 7 days that ended without a mark. */
  unmarked: Unmarked[];
}

/** The instant before which catch-up stops asking: the last Start fresh (the old plan's blocks are
 *  history, not homework) or the last "Let them go", whichever is later. */
export function catchUpAfter(): string | undefined {
  const fresh = getPlans()
    .filter((p) => p.cleared && p.adoptedAt)
    .map((p) => p.adoptedAt!);
  const all = [...fresh, getSettings().catchUpAfter].filter((x): x is string => !!x && !Number.isNaN(Date.parse(x)));
  return all.sort().at(-1);
}

/** "Let them go": stop asking about every block that has ended so far (they stay unmarked). */
export function letGo(now = new Date()) {
  saveSettings({ ...getSettings(), catchUpAfter: now.toISOString() });
}

/** Everything the tray, the sidebar and the catch-up sheet need, in one read. */
export function nowState(now = Date.now()): NowState {
  const profile = getProfile();
  const { today, nowMin, tz } = clock(profile);
  const cut = catchUpAfter();
  const after = cut ? nowIn(tz, new Date(cut)) : undefined;
  const ws = weekStartOf(today, profile.weekStart ?? "mon");
  const days = [...scheduleWeek(addDays(ws, -7), profile).days, ...scheduleWeek(ws, profile).days];
  const tracking = getTracking();
  const day = days.find((d) => d.date === today);
  const { current, next } = nowAndNext(day, nowMin);
  const f = getFocus();
  return {
    date: today,
    nowMin,
    current: current
      ? { key: current.key, title: current.title, start: current.start, end: current.end, tracked: current.tracked, mark: tracking[today]?.[current.key]?.status ?? null, category: current.category }
      : null,
    next: next ? { key: next.key, title: next.title, start: next.start } : null,
    focus: f ? { ...f, minLeft: Math.max(0, Math.ceil((Date.parse(f.endsAt) - now) / 60_000)), focusedMin: minutes(f.startedAt, Math.min(now, Date.parse(f.endsAt))) } : null,
    unmarked: unmarkedBlocks(days, tracking, today, nowMin, addDays(today, -6), after ? { date: after.date, min: after.min } : undefined),
  };
}
