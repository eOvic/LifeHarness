// The command bar's grammar: everyday requests ("dentist tomorrow at 15:00", "no coding today", "move
// reading after Asr") turned into changes, on this computer, without an AI. Pure and tested
// (tests/command.test.ts). It only ever proposes: the person sees what would change and confirms.
// What it doesn't recognise returns no command, and the page offers to ask the AI instead.
import { editable, type DayAction } from "./day-changes";
import { addDays, dayOf, daysBetween, fmt, isDate, weekStartOf } from "./time";
import { DAYS, type Day, type DaySchedule, type MarkStatus, type ScheduledBlock } from "./types";

export type Command =
  | { kind: "day"; action: DayAction }
  | { kind: "mark"; date: string; key: string; title: string; status: MarkStatus }
  /** Adds to what's already logged that day. */
  | { kind: "progress"; goalId: string; title: string; unit: string; amount: number; date: string }
  | { kind: "deadline"; title: string; date: string; time?: string }
  | { kind: "task"; title: string }
  | { kind: "now" }
  | { kind: "undo" };

export interface CommandContext {
  today: string;
  nowMin: number;
  weekStart?: Day;
  /** The coming days, as they stand. */
  days: DaySchedule[];
  /** Goals that count something. */
  measured?: { id: string; title: string; unit: string }[];
}

export interface Parsed {
  /** More than one: the words fit several things, the person picks. */
  commands: Command[];
  /** Understood, but it can't be done as said ("Nothing called … today"). */
  problem?: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY = "(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)";

interface Found<T> {
  value: T;
  /** The text without the part that was read. */
  rest: string;
}
const cut = (s: string, m: RegExpMatchArray) => `${s.slice(0, m.index)} ${s.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim();

type Dates = { date: string; until?: string };

/** The first date in the text: "tomorrow", "on friday", "13 december", "next week", "in 3 days"… */
export function findDate(s: string, c: Pick<CommandContext, "today" | "weekStart">): Found<Dates> | null {
  const { today } = c;
  const nextWeek = addDays(weekStartOf(today, c.weekStart ?? "mon"), 7);
  const coming = (d: string, from = today) => addDays(from, (DAYS.indexOf(d.slice(0, 3) as Day) - DAYS.indexOf(dayOf(from)) + 7) % 7);
  const dated = (day: string, month: string, year?: string): Dates | null => {
    const mm = String(MONTHS.indexOf(month.slice(0, 3)) + 1).padStart(2, "0");
    const of = (y: number) => `${y}-${mm}-${day.padStart(2, "0")}`;
    const y = Number(year ?? today.slice(0, 4));
    const date = !year && isDate(of(y)) && of(y) < today ? of(y + 1) : of(y);
    return isDate(date) ? { date } : null;
  };
  const rules: [RegExp, (m: RegExpMatchArray) => Dates | null][] = [
    [/\b(?:on )?(\d{4}-\d{2}-\d{2})\b/, (m) => (isDate(m[1]) ? { date: m[1] } : null)],
    [new RegExp(`\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH}(?: (\\d{4}))?\\b`), (m) => dated(m[1], m[2], m[3])],
    [new RegExp(`\\b(?:on )?${MONTH} (?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?!\\s*(?::|\\d|am|pm|h\\b))(?: (\\d{4}))?\\b`), (m) => dated(m[2], m[1], m[3])],
    [/\b(?:the )?day after tomorrow\b/, () => ({ date: addDays(today, 2) })],
    [/\btomorrow(?: morning| afternoon| evening| night)?\b/, () => ({ date: addDays(today, 1) })],
    [/\b(?:today|tonight|this (?:morning|afternoon|evening))\b/, () => ({ date: today })],
    [/\bin (\d{1,2}) days?\b/, (m) => ({ date: addDays(today, Number(m[1])) })],
    [/\bin (?:a|one) week\b/, () => ({ date: addDays(today, 7) })],
    [/\b(?:for )?(?:the )?next week\b/, () => ({ date: nextWeek, until: addDays(nextWeek, 6) })],
    [/\b(?:for )?(?:the rest of )?(?:this|the) week\b/, () => ({ date: today, until: addDays(nextWeek, -1) })],
    [/\b(?:this|the) weekend\b/, () => (dayOf(today) === "sun" ? { date: today } : { date: coming("sat"), until: addDays(coming("sat"), 1) })],
    [new RegExp(`\\b(?:on )?next ${WEEKDAY}\\b`), (m) => ({ date: coming(m[1], nextWeek) })],
    [new RegExp(`\\b(?:on |this |coming )*${WEEKDAY}(?: morning| afternoon| evening| night)?\\b`), (m) => ({ date: coming(m[1]) })],
  ];
  for (const [re, read] of rules) {
    const m = s.match(re);
    const value = m && read(m);
    if (m && value) return { value, rest: cut(s, m) };
  }
  return null;
}

/** Dates with an end: "from monday to friday" and "through friday" include it; "until friday" is the
 *  day it starts again; "for 3 days". */
function findRange(s: string, c: CommandContext): Found<Dates> | null {
  const m = s.match(new RegExp(`\\b(until|till?|through|to)\\s+((?:on |the )?(?:${WEEKDAY}|\\d|tomorrow|next|${MONTH}).*)$`));
  const end = m && findDate(m[2], c);
  if (m && end) {
    const start = findDate(s.slice(0, m.index), c);
    const date = start?.value.date ?? c.today;
    const last = end.value.date <= date ? addDays(end.value.date, 7) : end.value.date;
    const included = m[1] === "to" || m[1] === "through";
    const before = (start?.rest ?? s.slice(0, m.index).trim()).replace(/\bfrom$/, "");
    return { value: { date, until: included ? last : addDays(last, -1) }, rest: `${before} ${end.rest}`.trim() };
  }
  const lasting = s.match(/\bfor (?:the next )?(a|one|\d{1,2}) (day|week)s?\b/);
  if (lasting) {
    const rest = cut(s, lasting);
    const start = findDate(rest, c);
    const n = (Number(lasting[1]) || 1) * (lasting[2] === "week" ? 7 : 1);
    const date = start?.value.date ?? c.today;
    return { value: { date, until: addDays(date, n - 1) }, rest: start?.rest ?? rest };
  }
  return findDate(s, c);
}

const CLOCK = "(?:(\\d{1,2})(?::|h|\\.)(\\d{2})\\s*(am|pm)?|(\\d{1,2})\\s*(am|pm|h)(?![a-z])|(noon|midday|midnight))";
/** Minutes from what CLOCK's six groups caught. */
function clockOf([h, m, ap, h2, ap2, word]: (string | undefined)[]): number | null {
  if (word) return word === "midnight" ? 1440 : 720;
  const half = ap ?? ap2;
  let hour = Number(h ?? h2);
  if (half === "pm" && hour < 12) hour += 12;
  if (half === "am" && hour === 12) hour = 0;
  const at = hour * 60 + Number(m ?? 0);
  return Number(m ?? 0) < 60 && at <= 1440 ? at : null;
}

/** "at 15:00", "3pm", "from 14:00 to 16:00", "at 5" (afternoon, unless it's 7 or later). */
export function findTime(s: string): Found<{ start: number; end?: number }> | null {
  const range = s.match(new RegExp(`\\b(?:from |at |between )?${CLOCK}\\s*(?:-|–|to|until|till|and)\\s*${CLOCK}(?!\\w)`));
  if (range) {
    const a = clockOf(range.slice(1, 7));
    const b = clockOf(range.slice(7, 13));
    if (a != null && b != null && b > a) return { value: { start: a, end: b }, rest: cut(s, range) };
  }
  const bareRange = s.match(/\b(?:from|between) (\d{1,2}) (?:to|and|until|till) (\d{1,2})\b(?!\s*(?:min|h|:))/);
  if (bareRange) {
    const [a, b] = [bare(bareRange[1]), bare(bareRange[2])];
    if (a != null && b != null && b > a) return { value: { start: a, end: b }, rest: cut(s, bareRange) };
  }
  const one = s.match(new RegExp(`(?:\\b(?:at|to|from|by|@)\\s*)?(?<![\\d:])${CLOCK}(?!\\w)`));
  if (one) {
    const at = clockOf(one.slice(1, 7));
    if (at != null) return { value: { start: at }, rest: cut(s, one) };
  }
  const plain = s.match(/(?:\bat|\bto|@)\s*(\d{1,2})\b(?!\s*(?::|\.\d|min|m\b|h|pages?|days?|weeks?|[a-z]*\s*(?:later|earlier)))/);
  const at = plain ? bare(plain[1]) : null;
  return plain && at != null ? { value: { start: at }, rest: cut(s, plain) } : null;
}
/** A bare hour: 1 to 6 means the afternoon. */
const bare = (h: string): number | null => {
  const n = Number(h);
  return n > 24 ? null : (n >= 1 && n <= 6 ? n + 12 : n) * 60;
};

/** "for 45 min", "1h30", "half an hour", "1.5 hours". */
export function findDuration(s: string): Found<number> | null {
  const words = s.match(/\b(?:for |by |to )?(?:about )?(half an hour|an hour and a half|an hour)\b/);
  if (words) return { value: words[1] === "half an hour" ? 30 : words[1] === "an hour" ? 60 : 90, rest: cut(s, words) };
  const h = s.match(/\b(?:for |by |to )?(?:about )?(\d{1,2}(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)(?:\s*(?:and )?(\d{1,2})\s*(?:m|min|mins|minutes)?)?\b/);
  const m = s.match(/\b(?:for |by |to )?(?:about )?(\d{1,3})\s*(?:m|min|mins|minutes?)\b/);
  if (h) return { value: Math.round(Number(h[1]) * 60) + Number(h[2] ?? 0), rest: cut(s, h) };
  return m ? { value: Number(m[1]), rest: cut(s, m) } : null;
}

const SKIP_WORDS = new Set("the a an my our some session sessions block blocks today's to for of on in and is it that this please all just up".split(" "));
const stem = (w: string) => w.replace(/(ings?|ed|es|s|e|ation|izing|ising|ize|ise)$/, "").slice(0, 12);
const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !SKIP_WORDS.has(w));
const alike = (a: string, b: string) => {
  if (a === b) return 1;
  const [x, y] = [stem(a), stem(b)];
  const short = Math.min(x.length, y.length);
  return short >= 3 && (x.startsWith(y) || y.startsWith(x)) ? 0.85 : 0;
};

/** The blocks these words name, in time order; several when they fit equally well. */
export function matchBlocks(name: string, blocks: ScheduledBlock[]): ScheduledBlock[] {
  const q = words(name);
  if (!q.length) return [];
  const scored = blocks
    .map((b) => {
      const t = words(b.title);
      const got = q.map((w) => Math.max(0, ...t.map((x) => alike(w, x))));
      const hit = got.reduce((a, x) => a + x, 0);
      return { b, asked: hit / q.length, title: hit / Math.max(1, t.length) };
    })
    .filter((x) => x.asked >= 0.6);
  const best = Math.max(0, ...scored.map((x) => x.asked));
  const top = scored.filter((x) => x.asked >= best - 0.01);
  const exact = top.filter((x) => x.title >= 0.8);
  return (exact.length === 1 ? exact : top).map((x) => x.b).sort((a, b) => a.start - b.start);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function parseCommand(input: string, c: CommandContext): Parsed {
  // Keep the person's own capitals for titles: match on a lower-case copy of the same length.
  const raw = input.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const s = raw
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/^(?:please |hey |ok |okay |can you |could you |would you |i(?:'d| would) like to |i want to |i need to |i have to |let's |lets )+/, "")
    .replace(/ please$/, "");
  const none: Parsed = { commands: [] };
  if (!s) return none;
  const one = (command: Command): Parsed => ({ commands: [command] });
  const say = (problem: string): Parsed => ({ commands: [], problem });
  const on = (date: string) => c.days.find((d) => d.date === date);
  const dayName = (date: string) => {
    const n = daysBetween(c.today, date);
    return n === 0 ? "today" : n === 1 ? "tomorrow" : `on ${new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}`;
  };
  /** The blocks named on a date, or what to say when there are none. */
  const named = (name: string, date: string, ok: (b: ScheduledBlock) => boolean = editable): ScheduledBlock[] | string => {
    const day = on(date);
    if (!day) return "That's too far ahead to change one day. Tell the coach instead.";
    const hits = matchBlocks(name, day.blocks.filter(ok));
    return hits.length ? hits : `Nothing called “${name.trim()}” ${dayName(date)}.`;
  };
  const each = (hits: ScheduledBlock[] | string, make: (b: ScheduledBlock) => Command): Parsed => (typeof hits === "string" ? say(hits) : { commands: hits.slice(0, 4).map(make) });

  if (/^(?:undo|take (?:it|that) back|revert)\b/.test(s)) return one({ kind: "undo" });
  if (/^(?:what|where)\b.*\b(?:now|next|do)\b|^(?:now|next|what's up|whats next)$/.test(s)) return one({ kind: "now" });

  // ---- the whole day ----
  const tired = /\b(?:tired|exhausted|drained|sick|ill|unwell|sleepy|(?:low|no) energy)\b/.test(s);
  const late = /\b(?:overslept|slept in|woke up late|running late|(?:fell |i'm |am )behind|wasted (?:the|my) (?:morning|day)|lost (?:the|my) (?:morning|day))\b/.test(s);
  if (/^(?:rescue|save|fix|salvage|recover)(?: (?:my|the|this|rest of the|rest of my))?(?: (?:day|today|afternoon|evening))?\b/.test(s) || late || (tired && !/\b(?:tomorrow|next)\b/.test(s)))
    return one({ kind: "day", action: { do: "rescue", energy: tired ? "low" : /\b(?:high energy|full of energy|feel(?:ing)? great)\b/.test(s) ? "high" : "normal" } });

  const when = findRange(s, c);
  const date = when?.value.date ?? c.today;
  const until = when?.value.until;
  if (/\b(?:back to|reset|restore)\b.*\b(?:plan|day|today|tomorrow|normal)\b/.test(s)) return one({ kind: "day", action: { do: "reset", date } });
  const size = /\b(?:light(?:er)?|easy|easier|short(?:er)?|minimum|minimal|small(?:er)?)\b.*\bday\b|^lighten\b/.test(s) ? "min" : /\b(?:full(?:er)?|ambitious|big(?:ger)?|long(?:er)?)\b.*\bday\b/.test(s) ? "stretch" : /\b(?:normal|usual)\b.*\bday\b/.test(s) ? "normal" : null;
  if (size) return one({ kind: "day", action: { do: "size", date, size } });
  if (
    /\bday off\b|^(?:clear|empty|free up|cancel everything|skip everything|nothing|no blocks|no plans)\b/.test(s) ||
    (when && /\b(?:travell?ing|away|(?:on )?(?:holiday|vacation|a trip)|off)\b/.test(when.rest) && !findTime(s))
  )
    return one({ kind: "day", action: { do: "clear", date, ...(until ? { until } : {}) } });

  // ---- what was done ----
  const did = s.match(/^(?:i(?:'ve| have)? )?(?:just |already )?(?:finished|completed|done(?: with)?|did|read|wrote|ran|walked|studied|memori[sz]ed|revised|logged?|\+)\s*(.+)$/);
  const amount = (did?.[1] ?? s).match(/(\d+(?:[.,]\d+)?)\s*(?:more )?([\p{L}]+)/u);
  if (amount && (did || /^\+?\d/.test(s))) {
    const unit = stem(amount[2]);
    const goals = (c.measured ?? []).filter((g) => words(g.unit).some((u) => stem(u) === unit || alike(u, amount[2]) > 0));
    const named = goals.length > 1 ? goals.filter((g) => words(cut(did?.[1] ?? s, amount)).some((w) => words(g.title).some((t) => alike(w, t) > 0))) : goals;
    const past = /\byesterday\b/.test(s) ? addDays(c.today, -1) : c.today;
    if (goals.length) return { commands: (named.length ? named : goals).slice(0, 4).map((g) => ({ kind: "progress", goalId: g.id, title: g.title, unit: g.unit, amount: Number(amount[1].replace(",", ".")), date: past })) };
  }
  const tracked = (b: ScheduledBlock) => b.tracked;
  const marked = (name: string, status: MarkStatus) => each(named(name, c.today, tracked), (b) => ({ kind: "mark", date: c.today, key: b.key, title: b.title, status }));
  const strip = (x: string) => findDate(x, c)?.rest ?? x;
  if (did && !findTime(s)) return marked(strip(did[1]), "done");
  const isDone = s.match(/^(.+?) (?:is |was )?(done|finished|half done|skipped)$/) ?? null;
  if (isDone) return marked(strip(isDone[1]), isDone[2] === "half done" ? "half" : isDone[2] === "skipped" ? "skip" : "done");
  const half = s.match(/^(?:i )?(?:half(?:way)?|partly)(?: did| done| finished)?(?: with| of)? (.+)$/);
  if (half) return marked(strip(half[1]), "half");
  const skipped = s.match(/^(?:i(?:'ve| have)? )?(?:skipped|missed|didn't do) (.+)$/);
  if (skipped) return marked(strip(skipped[1]), "skip");

  // ---- one block ----
  const every = /\b(?:every (?:week|day|time)|always|from now on)\b/.test(s);
  const drop = s.match(/^(?:skip|drop|cancel|remove|delete|pause|no|let go of|don't do|stop)\s+(.+)$/);
  if (drop) {
    const r = findRange(drop[1], c);
    const name = (r?.rest ?? drop[1]).replace(/\b(?:from|until|till|for)$/, "").trim();
    const from = r?.value.date ?? c.today;
    const end = r?.value.until;
    // Over several days, look for it on any of them.
    const days = end ? c.days.filter((d) => d.date >= from && d.date <= end) : [];
    const seen = new Map(days.flatMap((d) => d.blocks.filter(editable)).map((b) => [b.key, b]));
    const hits = end ? matchBlocks(name, [...seen.values()]) : named(name, from);
    if (end && Array.isArray(hits) && !hits.length) return say(`Nothing called “${name}” in those days.`);
    return each(hits, (b) => ({ kind: "day", action: { do: "drop", date: from, key: b.key, ...(end && end !== from ? { until: end } : {}) } }));
  }

  const move = s.match(/^(?:move|shift|push|put|reschedule|change|do|start)\s+(.+)$/);
  const later = s.match(/^(?:move |shift |push )?(.+?)\s+(?:by )?(\d{1,3})\s*(?:min|mins|minutes|m)\s+(later|earlier)$/);
  if (later) {
    const by = Number(later[2]) * (later[3] === "later" ? 1 : -1);
    return each(named(strip(later[1]), date), (b) => ({ kind: "day", action: { do: "move", date, key: b.key, start: b.start + by } }));
  }
  if (move) {
    let text = move[1].replace(/\b(?:every (?:week|day|time)|always|from now on)\b/, "").replace(/\s+/g, " ").trim();
    const next = text.match(/^(.*?)\s+(after|before)\s+(.+)$/);
    const time = next ? null : findTime(text);
    if (time) text = time.rest;
    const length = next ? null : findDuration(text);
    if (length) text = length.rest;
    const d = findDate(next ? next[1] : text, c) ?? (next ? findDate(next[3], c) : null);
    const name = (next ? (findDate(next[1], c)?.rest ?? next[1]) : (d?.rest ?? text)).replace(/\s+(?:to|at|on|from)$/, "");
    // "move coding to tomorrow": the block is on today, the date is where it goes; "move tomorrow's
    // coding to 10" or a block that only stands on that date: the date is where it is.
    const target = d?.value.date ?? c.today;
    const here = named(name, c.today);
    const goes = target !== c.today && Array.isArray(here) && !/^(?:tomorrow|\w+day)'s /.test(text);
    const from = goes ? c.today : target;
    const hits = goes ? here : named(name, target);
    if (typeof hits === "string") return say(hits);
    const to = on(target);
    let anchor: ScheduledBlock | undefined;
    if (next) {
      const where = strip(next[3]);
      anchor = matchBlocks(where, (to?.blocks ?? []).filter((b) => b.source !== "sleep" && !hits.some((h) => h.key === b.key)))[0];
      if (!anchor) return say(`Nothing called “${where}” ${dayName(target)}.`);
    }
    if (!anchor && !time && !goes && !length) return none;
    return each(hits, (b) => {
      const len = length?.value ?? b.end - b.start;
      const start = anchor ? (next![2] === "after" ? anchor.end : anchor.start - len) : (time?.value.start ?? b.start);
      const end = time?.value.end ?? (length ? start + len : undefined);
      return { kind: "day", action: { do: "move", date: from, key: b.key, start, ...(end != null ? { end } : {}), ...(goes ? { toDate: target } : every ? { every: true } : {}) } };
    });
  }
  const resize = s.match(/^(?:make|shorten|cut|extend|lengthen)\s+(.+)$/);
  if (resize) {
    const length = findDuration(resize[1]);
    if (length) {
      const d = findDate(length.rest, c);
      const day = d?.value.date ?? c.today;
      return each(named((d?.rest ?? length.rest).replace(/\b(?:only|just|long|to|down)\b/g, " "), day), (b) => ({ kind: "day", action: { do: "move", date: day, key: b.key, start: b.start, end: b.start + length.value, ...(every ? { every: true } : {}) } }));
    }
  }

  // ---- something new ----
  const title = (x: string) => {
    const t = x
      .replace(/^(?:add|new|remind me (?:of|about|to)|i have|i've got|i got|i am|i'm|there's|there is|deadline|due|daily task|task|schedule|book)\b[: ]*/, "")
      .replace(/^(?:an?|the|my)\s+/, "")
      .replace(/^(?:deadline|daily task|task)[: ]+(?:for )?/, "")
      .replace(/\b(?:is|on|at|due|by|from)$/g, "")
      .replace(/[:,-]+$/, "")
      .trim();
    const i = raw.toLowerCase().indexOf(t); // as they wrote it
    return cap((i >= 0 && t ? raw.slice(i, i + t.length) : t).trim());
  };
  const daily = s.match(/^(?:add )?(?:a )?(?:new )?(?:daily task|every day)\s*[:,]?\s*(?:to )?(.+)$/) ?? s.match(/^(.+) every day$/);
  if (daily) return one({ kind: "task", title: title(daily[1]) });
  const time = findTime(s);
  const length = findDuration(time?.rest ?? s);
  const d = findDate(length?.rest ?? time?.rest ?? s, c);
  const what = title(d?.rest ?? length?.rest ?? time?.rest ?? s);
  if (!what || what.length > 100) return none;
  const isDue = /\b(?:deadline|due|submit|hand in|by (?:mon|tue|wed|thu|fri|sat|sun|tomorrow|next|\d))\b/.test(s);
  if (d && !d.value.until && (isDue || !time)) return one({ kind: "deadline", title: title(what.replace(/\b(?:deadline|due)\b:?/gi, "").trim()), date: d.value.date, ...(time ? { time: fmt(time.value.start) } : {}) });
  if (time) {
    const { start } = time.value;
    const end = Math.min(1440, time.value.end ?? start + (length?.value ?? 60));
    return one({ kind: "day", action: { do: "add", date: d?.value.date ?? c.today, title: what, start, end, firm: true, ...(/^add\b/.test(s) ? { tracked: true } : {}) } });
  }
  return none;
}
