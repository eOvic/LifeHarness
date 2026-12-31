// "What we've learned about you": patterns in the marks, and one change to test next. Pure: no clock,
// no server (tests/review.test.ts).
//
// Compare a block with itself by weekday, time or length. The exception: check whether it almost
// never happens while other blocks do. Looking at many comparisons at once always turns up
// something by luck, so almost all are thrown away: a wrong "you can't do mornings" costs more than a
// missed pattern. What is left is said with its counts, never with a cause, and unmarked blocks are
// left out (unknown isn't failed).
import { minimumOf } from "./day-changes";
import { HELD, isBlockMark, MIN_COVERAGE, tooLittle, type BlockStat, type WeekReport } from "./report";
import { addDays, dayOf, fmt } from "./time";
import { ONCE_PREFIX, type BlockSpec, type DaySchedule, type Tracking } from "./types";

/** How far back to look: long enough for a few of each weekday, short enough to be about now. */
export const PATTERN_DAYS = 56;
/** Marks needed on each side of a comparison. */
const MIN_SIDE = 5;
/** A block that never happens: at least this many marks... */
const MIN_NEVER = 6;
/** ...while the person's other blocks are done at least this often. */
const OTHERS_FINE = 0.6;
/** No single comparison counts above this, however few there are. */
const MAX_P = 0.01;
/** The chance of any false pattern in one report, across all its comparisons. */
const FAMILY = 0.05;
const MAX_FINDINGS = 3;

export interface Finding {
  key: string;
  title: string;
  kind: "time" | "weekday" | "length" | "never";
  /** What the marks show, with its counts. */
  text: string;
  /** One thing to try, or a question about protecting time together. */
  try?: string;
  /** Chance of a gap this big if the difference weren't there (one-sided Fisher exact). */
  p: number;
}

export interface Insights {
  findings: Finding[];
  /** Block marks looked at. */
  marks: number;
  /** Without findings: why, or how much more is needed, in one line. */
  note?: string;
}

export interface PatternOptions {
  today: string;
  /** First day that counts: the marks before a "Start fresh" are about another life. */
  since?: string;
  /** The plan's blocks now: only these get an experiment. */
  specs?: BlockSpec[];
}

interface Occurrence {
  date: string;
  weekday: number;
  start?: number;
  min?: number;
  full?: number;
  /** Done, or half done: half of it counts. */
  ok: boolean;
  half: boolean;
}

interface Group {
  key: string;
  title: string;
  together: boolean;
  all: Occurrence[];
}

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const DAY_INDEX = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** Parts of the day. When two split a block's marks the same way, the first one names it. */
const PARTS: { label: string; from: number; to: number }[] = [
  { label: "before 06:00", from: 0, to: 360 },
  { label: "before 05:30", from: 0, to: 330 },
  { label: "before 07:00", from: 0, to: 420 },
  { label: "before 12:00", from: 0, to: 720 },
  { label: "between 12:00 and 17:00", from: 720, to: 1020 },
  { label: "from 17:00 on", from: 1020, to: 1441 },
  { label: "from 21:00 on", from: 1260, to: 1441 },
];

// ---- the test ---------------------------------------------------------------------------------------

const logs: number[] = [0];
const logFactorial = (n: number): number => {
  for (let i = logs.length; i <= n; i++) logs.push(logs[i - 1] + Math.log(i));
  return logs[n];
};
const logChoose = (n: number, k: number) => logFactorial(n) - logFactorial(k) - logFactorial(n - k);

/** Fisher's exact test, one-sided: the chance of `done` or fewer among `n` marks, when `allDone` of
 *  `all` were done whichever side they fell on. */
export function fisherLow(done: number, n: number, allDone: number, all: number): number {
  const missed = all - allDone;
  let p = 0;
  for (let x = Math.max(0, n - missed); x <= done; x++) p += Math.exp(logChoose(allDone, x) + logChoose(missed, n - x) - logChoose(all, n));
  return Math.min(1, p);
}
/** The smallest value that test could give with these totals. */
const fisherFloor = (n: number, allDone: number, all: number) => fisherLow(Math.max(0, n - (all - allDone)), n, allDone, all);

/** The bar each comparison must pass so that all of them together stay under FAMILY. Comparisons that
 *  couldn't pass whatever the marks were don't raise it (Tarone's correction for exact tests), or every
 *  rarely marked block would hide the real patterns of the others. */
function threshold(floors: number[]): number {
  let k = 1;
  while (floors.filter((f) => f <= FAMILY / k).length > k) k++;
  return Math.min(MAX_P, FAMILY / k);
}

// ---- what to compare --------------------------------------------------------------------------------

function collect(days: DaySchedule[], tracking: Tracking): Group[] {
  const groups = new Map<string, Group>();
  for (const d of days) {
    for (const [key, m] of Object.entries(tracking[d.date] ?? {})) {
      if (!isBlockMark(key) || key.startsWith(ONCE_PREFIX)) continue; // a one-off never repeats
      const b = d.blocks.find((x) => x.key === key);
      const was = b?.changed?.was;
      const min = m.min ?? (b && b.end - b.start);
      const g: Group = groups.get(key) ?? { key, title: m.title, together: false, all: [] };
      g.title = b?.title ?? m.title;
      g.together ||= m.category === "relationships" || b?.category === "relationships";
      g.all.push({ date: d.date, weekday: DAY_INDEX[dayOf(d.date)], start: m.start ?? b?.start, min, full: m.fullMin ?? (was ? was.end - was.start : min), ok: m.status !== "skip", half: m.status === "half" });
      groups.set(key, g);
    }
  }
  return [...groups.values()];
}

interface Split {
  kind: "time" | "weekday" | "length";
  label: string;
  other: string;
  side: Occurrence[];
  rest: Occurrence[];
}

/** Every way to split a block's marks in two with enough on each side; the same split only once. */
function splits(g: Group): Split[] {
  const out = new Map<string, Split>();
  const add = (kind: Split["kind"], label: string, other: string, among: Occurrence[], inside: (o: Occurrence) => boolean) => {
    const side = among.filter(inside);
    const rest = among.filter((o) => !inside(o));
    if (side.length < MIN_SIDE || rest.length < MIN_SIDE) return;
    const [a, b] = [side, rest].map((x) => x.map((o) => o.date).join());
    const same = out.get(a < b ? a + b : b + a);
    if (!same) out.set(a < b ? a + b : b + a, { kind, label, other, side, rest });
    // Always the same weekday and the same time: say both, the marks can't tell them apart.
    else if (same.kind === "time" && kind === "weekday" && same.side[0] === side[0]) Object.assign(same, { label: `${same.label} (${label})`, other: "otherwise" });
  };
  const timed = g.all.filter((o) => o.start != null);
  for (const p of PARTS) add("time", p.label, "at other times", timed, (o) => o.start! >= p.from && o.start! < p.to);
  WEEKDAYS.forEach((name, i) => add("weekday", `on ${name}`, "on other days", g.all, (o) => o.weekday === i));
  const sized = g.all.filter((o) => o.min != null);
  const full = Math.max(0, ...sized.map((o) => o.full ?? o.min!));
  const short = (o: Occurrence) => o.min! <= full * 0.75; // five minutes less isn't a short version
  const longest = Math.max(0, ...sized.filter(short).map((o) => o.min!));
  add("length", `at ${longest} min or less`, "when longer", sized, short);
  return [...out.values()];
}

const doneOf = (list: Occurrence[]) => list.filter((o) => o.ok).length;
const rate = (list: Occurrence[]) => (list.length ? doneOf(list) / list.length : 0);
const halfNote = (list: Occurrence[]) => (list.some((o) => o.half) ? " (half done counts)" : "");

/** The usual start of the times it was done, to the nearest quarter of an hour. */
function usualStart(list: Occurrence[]): number | null {
  const starts = list.filter((o) => o.ok && o.start != null).map((o) => o.start!).sort((a, b) => a - b);
  return starts.length ? Math.round(starts[Math.floor((starts.length - 1) / 2)] / 15) * 15 : null;
}

// ---- what to try ------------------------------------------------------------------------------------

/** The plan's block, when it can be changed: not a prayer, a class, or something no longer planned. */
function changeable(key: string, specs?: BlockSpec[]): { spec?: BlockSpec } | null {
  if (!key.startsWith("block:")) return null;
  const spec = specs?.find((s) => `block:${s.id}` === key);
  return spec || !specs ? { spec } : null;
}

function smallVersion(g: Group, spec?: BlockSpec): number | null {
  const full = spec?.durationMin ?? Math.max(0, ...g.all.map((o) => o.full ?? 0));
  const small = minimumOf(full, spec);
  return full && small < full ? small : null;
}

/** Ask about the harder circumstances, not whether time with people is worth keeping. */
function protectTime(title: string, s?: Split): string {
  let when = "last time";
  if (s) {
    const sideWorse = rate(s.side) < rate(s.rest);
    if (s.kind === "length") when = sideWorse ? "when you planned less time" : "when you planned more time";
    else when = sideWorse ? s.label : s.kind === "weekday" ? "on other days" : "at other times";
  }
  return `Think back to what got in the way of “${title}” ${when}. What would help you protect that time together?`;
}

function experimentFor(g: Group, s: Split | undefined, specs?: BlockSpec[]): string | undefined {
  const plan = changeable(g.key, specs);
  if (!plan) return undefined;
  if (g.together || plan.spec?.category === "relationships") return protectTime(g.title, s);
  const small = smallVersion(g, plan.spec);
  if (!s) return small ? `For two weeks, plan ${g.title} at ${small} min, then decide whether to keep it.` : `For two weeks, leave ${g.title} out, then decide whether you want it back.`;
  const sideWorse = rate(s.side) < rate(s.rest);
  switch (s.kind) {
    case "time": {
      const at = usualStart(sideWorse ? s.rest : s.side);
      return at == null ? undefined : `For two weeks, put ${g.title} around ${fmt(at)} every time, then compare.`;
    }
    case "weekday": {
      const when = sideWorse ? s.label : s.other;
      return small ? `For two weeks, do the small version of ${g.title} (${small} min) ${when}, then compare.` : `For two weeks, leave ${g.title} out ${when}, then compare.`;
    }
    case "length": // the short version doing worse says little: it's often what a bad day leaves
      return sideWorse ? undefined : `For two weeks, plan ${g.title} at ${Math.max(...s.side.map((o) => o.min!))} min every time, then compare.`;
  }
}

/** Patterns in the PATTERN_DAYS up to the last of `days`, strongest first, at most one per block. */
export function findPatterns(days: DaySchedule[], tracking: Tracking, o: PatternOptions): Insights {
  const last = days.at(-1)?.date ?? o.today;
  const from = [addDays(last, 1 - PATTERN_DAYS), o.since ?? ""].sort()[1];
  if (from > last) return { findings: [], marks: 0, note: "This week is from before you started fresh, so it says nothing about how your plan works now." };
  const groups = collect(days.filter((d) => d.date >= from && d.date <= o.today), tracking);
  const everything = groups.flatMap((g) => g.all);

  const compared: { g: Group; s?: Split; p: number; floor: number }[] = groups.flatMap((g) =>
    splits(g).flatMap((s) => {
      const [n, r, all, allDone] = [s.side.length, s.rest.length, s.side.length + s.rest.length, doneOf(s.side) + doneOf(s.rest)];
      // Both directions are looked at, so both count as comparisons.
      return [
        { g, s, p: fisherLow(doneOf(s.side), n, allDone, all), floor: fisherFloor(n, allDone, all) },
        { g, s, p: fisherLow(doneOf(s.rest), r, allDone, all), floor: fisherFloor(r, allDone, all) },
      ];
    }),
  );
  // One more one-sided test per eligible block, against all the others. Count these BEFORE looking
  // at the rates: any of them could have been the block that (almost) never happened.
  const totalDone = doneOf(everything);
  for (const g of groups) {
    const n = g.all.length;
    if (n < MIN_NEVER || n === everything.length) continue;
    compared.push({ g, p: fisherLow(doneOf(g.all), n, totalDone, everything.length), floor: fisherFloor(n, totalDone, everything.length) });
  }

  const bar = threshold(compared.map((c) => c.floor));
  const found: Finding[] = [];
  for (const { g, s, p } of compared) {
    if (p >= bar) continue;
    let text: string;
    if (s) {
      text = `${g.title} ${s.label}: done ${doneOf(s.side)} of ${s.side.length}; ${s.other} ${doneOf(s.rest)} of ${s.rest.length}${halfNote([...s.side, ...s.rest])}.`;
    } else {
      const done = doneOf(g.all);
      const others = everything.length - g.all.length;
      const otherDone = totalDone - done;
      if (done / g.all.length > 0.1 || otherDone / others < OTHERS_FINE) continue;
      text = `${g.title}: done ${done} of ${g.all.length}; your other blocks ${otherDone} of ${others}${halfNote(everything)}.`;
    }
    const experiment = experimentFor(g, s, o.specs);
    found.push({ key: g.key, title: g.title, kind: s?.kind ?? "never", text, ...(experiment ? { try: experiment } : {}), p });
  }

  found.sort((a, b) => a.p - b.p || a.key.localeCompare(b.key));
  const findings = found.filter((f, i) => found.findIndex((x) => x.key === f.key) === i).slice(0, MAX_FINDINGS);
  return { findings, marks: everything.length, ...(findings.length ? {} : { note: noteFor(groups, everything.length, compared.length > 0) }) };
}

/** Nothing found: say whether that's an answer, or how much more is needed for one. */
function noteFor(groups: Group[], marks: number, compared: boolean): string {
  if (compared) return `Nothing stands out in your last ${marks} marks.`;
  // Marked every week, a block has enough of one weekday after MIN_SIDE weeks.
  const most = (g: Group) => Math.max(...WEEKDAYS.map((_, i) => g.all.filter((x) => x.weekday === i).length));
  const closest = groups.filter((g) => new Set(g.all.map((x) => x.weekday)).size > 1).sort((a, b) => most(b) - most(a) || b.all.length - a.all.length)[0];
  if (!closest) return `Too early for patterns: they need the same block marked for about ${MIN_SIDE} weeks.`;
  const weeks = Math.max(1, MIN_SIDE - most(closest));
  return `Too early for patterns: about ${weeks} more ${weeks === 1 ? "week" : "weeks"} of marks are needed. ${closest.title} is closest, with ${closest.all.length} so far.`;
}

/** For the coach's context. */
export function patternsText(i: Insights): string {
  if (!i.findings.length) return `None. ${i.note ?? ""}`.trim();
  return i.findings.map((f) => {
    if (!f.try) return `- ${f.text}`;
    const label = f.try.endsWith("?") ? "Question" : "Experiment";
    return `- ${f.text} ${label}: ${f.try}`;
  }).join("\n");
}

// ---- one change to test next week -------------------------------------------------------------------

export interface NextChange {
  from: "pattern" | "marking" | "weakest" | "none";
  text: string;
  /** What it rests on, with counts. */
  why: string;
}

const countOf = (b: BlockStat) => `done ${b.done} of ${b.done + b.half + b.skip}${b.half ? `, ${b.half} half` : ""}`;

/** One change, never a list: the strongest pattern's experiment; else marking, when too little is
 *  marked to pick anything; else help with the weakest block. */
export function nextChange(r: WeekReport, i: Insights, specs: BlockSpec[]): NextChange | null {
  const pattern = i.findings.find((f) => f.try);
  if (pattern) return { from: "pattern", text: pattern.try!, why: pattern.text };
  if (r.coverage == null) return null;
  if (tooLittle(r)) {
    const evening = specs.find((s) => s.category === "admin" && /plan|tomorrow/i.test(s.title));
    return {
      from: "marking",
      text: `Mark the day's blocks once a day${evening ? `, during “${evening.title}”` : ", at the same moment each evening"}.`,
      why: `${r.marked} of ${r.marked + r.unmarked} blocks are marked. From ${MIN_COVERAGE}% on, the week can show what to change.`,
    };
  }
  // One miss says nothing (docs/METHODOLOGY.md §9), so a block needs two before it's worth changing.
  const spec = (b: BlockStat) => specs.find((s) => `block:${s.id}` === b.key);
  // What serves a goal first.
  const serves = (b: BlockStat) => Number(b.core || !!spec(b)?.goalId);
  const weak = r.blocks.filter((b) => b.score != null && b.score < HELD && b.half + b.skip >= 2 && spec(b)).sort((a, b) => serves(b) - serves(a));
  const held = r.blocks.filter((b) => b.score === 100 && b.done >= 2).sort((a, b) => b.done - a.done || Number(b.core) - Number(a.core))[0];
  for (const b of weak) {
    const s = spec(b)!;
    if (b.category === "relationships" || s.category === "relationships") return { from: "weakest", text: protectTime(b.title), why: `${b.title} was ${countOf(b)}.` };
    const small = minimumOf(s.durationMin, s);
    if (small < s.durationMin) return { from: "weakest", text: `Do ${b.title} at ${small} min instead of ${s.durationMin}.`, why: `${b.title} was ${countOf(b)}.` };
    if (held) return { from: "weakest", text: `Do ${b.title} (${s.durationMin} min) right after ${held.title}.`, why: `${b.title} was ${countOf(b)}; ${held.title} held, ${countOf(held)}.` };
  }
  if ((r.score ?? 0) >= HELD) return { from: "none", text: "Keep the plan as it is for another week.", why: "Nothing you marked calls for a change." };
  return { from: "none", text: "No single block stands out. Talk the week through with the coach.", why: `The marked blocks came to ${r.score}%.` };
}
