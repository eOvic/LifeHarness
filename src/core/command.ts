// The command bar's grammar: everyday requests ("dentist tomorrow at 15:00", "no coding today", "move
// reading after Asr") turned into changes, on this computer, without an AI. Pure and tested
// (tests/command.test.ts). It only ever proposes: the person sees what would change and confirms.
// What it doesn't recognise returns no command, and the page offers to ask the AI instead.
import { editable, type DayAction } from "./day-changes";
import { unitKey } from "./outcomes";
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
  /** A long sentence taken as the name of something new: offer the AI beside it. */
  guess?: boolean;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WEEKDAY = "(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)";
const FULL_WEEKDAY = "(sunday|monday|tuesday|wednesday|thursday|friday|saturday)";
const COUNT: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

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
    [/\bin (\d{1,2}|a|one|two|three|four|five|six) (day|week)s?\b/, (m) => ({ date: addDays(today, (Number(m[1]) || COUNT[m[1]]) * (m[2] === "week" ? 7 : 1)) })],
    // "13/1" or "1/13": the number over 12 is the day. "5/6" could be either, so it isn't read.
    [/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/, (m) => {
      const [a, b] = [Number(m[1]), Number(m[2])];
      const [day, month] = a > 12 ? [a, b] : b > 12 ? [b, a] : [0, 0];
      return month >= 1 && month <= 12 ? dated(String(day), MONTHS[month - 1], m[3]) : null;
    }],
    [/\b(?:on )?the (\d{1,2})(?:st|nd|rd|th)\b|\bon (?:the )?(\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
      const day = (m[1] ?? m[2]).padStart(2, "0");
      for (let d = today, n = 0; n < 62; d = addDays(d, 1), n++) if (d.endsWith(`-${day}`)) return { date: d };
      return null;
    }],
    [/\b(?:for )?(?:the )?next week\b/, () => ({ date: nextWeek, until: addDays(nextWeek, 6) })],
    [/\b(?:for )?(?:the rest of )?(?:this|the) week\b/, () => ({ date: today, until: addDays(nextWeek, -1) })],
    [/\b(?:this|the) weekend\b/, () => (dayOf(today) === "sun" ? { date: today } : { date: coming("sat"), until: addDays(coming("sat"), 1) })],
    [new RegExp(`\\b(?:on )?next ${WEEKDAY}\\b`), (m) => ({ date: coming(m[1], nextWeek) })],
    [new RegExp(`\\b(?:on |this |coming )*${FULL_WEEKDAY}(?: morning| afternoon| evening| night)?\\b`), (m) => ({ date: coming(m[1]) })],
    // "sat", "sun", "wed" are also words ("SAT practice"): only after "on", or where a date would stand.
    [new RegExp(`\\b(?:on|this|coming) ${WEEKDAY}\\b|\\b${WEEKDAY}(?= at\\b| from\\b| \\d| morning| afternoon| evening| night|$)`), (m) => ({ date: coming(m[1] ?? m[2]) })],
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
    const included = m[1] === "to" || m[1] === "through";
    // A bare weekday can wrap around (Monday to Wednesday). Never move a written date by a
    // week, or turn an inclusive one-day range into eight days.
    const wrap = end.value.date < date && new RegExp(`^(?:on )?${WEEKDAY}$`).test(m[2]);
    const last = wrap ? addDays(end.value.date, 7) : end.value.date;
    const before = (start?.rest ?? s.slice(0, m.index).trim()).replace(/\bfrom$/, "");
    return { value: { date, until: included ? last : addDays(last, -1) }, rest: `${before} ${end.rest}`.trim() };
  }
  const lasting = s.match(/\bfor (?:the next )?(a|one|\d{1,2}) (day|week)s?\b/);
  if (lasting) {
    const rest = cut(s, lasting);
    const start = findDate(rest, c);
    const n = (lasting[1] === "a" || lasting[1] === "one" ? 1 : Number(lasting[1])) * (lasting[2] === "week" ? 7 : 1);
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

/** Words that say it's after noon: "dinner at 8", "tonight at 9". */
const LATE = /\b(?:tonight|evening|night|dinner|afternoon)\b/;
// findDate consumes some of these ("tomorrow evening"). A date alone is not the whole scope.
const DAY_PART = /\b(?:morning|afternoon|evening|night|tonight|noon|midday|midnight)s?\b/;

/** "at 15:00", "3pm", "from 14:00 to 16:00", "2-4pm", "at 5". Without am or pm, 1 to 6 means the
 *  afternoon ("3:30", but "03:30" is as written), and so does any hour beside "tonight" or "dinner". */
export function findTime(s: string): Found<{ start: number; end?: number }> | null {
  const late = LATE.test(s);
  const read = (hour: string, min?: string, half?: string): number | null => {
    const at = clockOf([hour, min ?? "00", half, undefined, undefined, undefined]);
    if (at == null || half || hour.length > 1 && hour.startsWith("0")) return at;
    const h = Number(hour);
    return (h >= 1 && h <= 6) || (late && h >= 1 && h < 12) ? at + 720 : at;
  };
  const from = (m: RegExpMatchArray, a: number | null, b: number | null) => (a != null && b != null && b > a ? { value: { start: a, end: b }, rest: cut(s, m) } : null);
  const SEP = "\\s*(?:-|–|to|until|till|and)\\s*";
  // "2-4pm": the half of the day is said once, for both.
  const shared = s.match(new RegExp(`\\b(?:from |at |between )?(\\d{1,2})(?::(\\d{2}))?${SEP}(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm)\\b`));
  if (shared) {
    const b = read(shared[3], shared[4], shared[5]);
    const a = read(shared[1], shared[2], shared[5]);
    const got = from(shared, a != null && b != null && a >= b ? read(shared[1], shared[2], "am") : a, b);
    if (got) return got;
  }
  const word = (g: (string | undefined)[]) => (g[5] || g[2] || g[4] ? clockOf(g) : read((g[0] ?? g[3])!, g[1]));
  const range = s.match(new RegExp(`\\b(?:from |at |between )?${CLOCK}${SEP}${CLOCK}(?!\\w)`));
  if (range) {
    const got = from(range, word(range.slice(1, 7)), word(range.slice(7, 13)));
    if (got) return got;
  }
  const bare = s.match(/\b(?:from|between) (\d{1,2}) (?:to|and|until|till) (\d{1,2})\b(?!\s*(?:min|h|:))/);
  if (bare) {
    const got = from(bare, read(bare[1]), read(bare[2]));
    if (got) return got;
  }
  const one = s.match(new RegExp(`(?:\\b(?:at|to|from|by|@)\\s*)?(?<![\\d:,/])${CLOCK}(?!\\w)`));
  if (one) {
    const at = word(one.slice(1, 7));
    if (at != null) return { value: { start: at }, rest: cut(s, one) };
  }
  const plain = s.match(/(?:\bat|\bto|@)\s*(\d{1,2})\b(?!\s*(?::|[.,/]\d|min|m\b|h|pages?|days?|weeks?|[a-z]*\s*(?:later|earlier)))/);
  const at = plain ? read(plain[1]) : null;
  return plain && at != null ? { value: { start: at }, rest: cut(s, plain) } : null;
}

/** "for 45 min", "1h30", "half an hour", "1.5 hours". */
export function findDuration(s: string): Found<number> | null {
  const words = s.match(/\b(?:for |by |to )?(?:about )?(half an hour|an hour and a half|an hour)\b/);
  if (words) return { value: words[1] === "half an hour" ? 30 : words[1] === "an hour" ? 60 : 90, rest: cut(s, words) };
  // "2h" is a length and "15h" a time (as "15:00" is written in French), unless it says "for" or "at".
  const hours = s.match(/\b(for |by |to |at |from )?(?:about )?(\d{1,2}(?:\.\d+)?)\s*(h|hr|hrs|hours?)(?:\s*(?:and )?(\d{1,2})\s*(?:m|min|mins|minutes)?)?\b/);
  const isTime = hours && hours[3] === "h" && !/^(?:for|by) $/.test(hours[1] ?? "") && (/^(?:at|from) $/.test(hours[1] ?? "") || Number(hours[2]) >= 7);
  const h = isTime ? null : hours;
  const m = s.match(/\b(?:for |by |to )?(?:about )?(\d{1,3})\s*(?:m|min|mins|minutes?)\b/);
  if (h) return { value: Math.round(Number(h[2]) * 60) + Number(h[4] ?? 0), rest: cut(s, h) };
  return m ? { value: Number(m[1]), rest: cut(s, m) } : null;
}

/** Digits as typed on an Arabic or Persian keyboard, as 0-9. */
const digits = (s: string) => s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15));

/** Every clock time written in a text, in any language that writes it with digits ("7pm", "19h", "à 7",
 *  "الساعة 19:00"). Without am or pm, "7" could be either, so both are given. This checks that a time was
 *  the person's own, so it must not miss one because of the words around it. */
export function timesIn(text: string): Set<number> {
  const s = digits(text.toLowerCase());
  const out = new Set<number>();
  const add = (h: string, m = "0", half = "") => {
    const [hour, min] = [Number(h), Number(m)];
    if (hour > 24 || min > 59) return;
    if (/^p/.test(half)) out.add((hour % 12) * 60 + 720 + min);
    else if (/^a/.test(half)) out.add((hour % 12) * 60 + min);
    else for (const x of hour >= 1 && hour <= 12 ? [hour % 24, (hour + 12) % 24] : [hour]) out.add(x * 60 + min);
  };
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})\s?[:h.]\s?(\d{2})(?!\d)\s*([ap]\.?m)?/g)) add(m[1], m[2], m[3]);
  for (const m of s.matchAll(/(?<![\d:.])(\d{1,2})\s*(?:([ap])\.?m\b|h(?![a-z\d])|uhr|o'clock)/g)) add(m[1], "0", m[2]);
  for (const m of s.matchAll(/(?:\b(?:at|um|las)|@|à|الساعة)\s*(\d{1,2})(?!\d|[:.,/]\d|\s*(?:[ap]\.?m\b|h))/g)) add(m[1]);
  if (/\b(?:noon|midday|midi)\b/.test(s)) out.add(720);
  if (/\b(?:midnight|minuit)\b/.test(s)) out.add(1440).add(0);
  for (let t = findTime(s), n = 0; t && n < 6; t = findTime(t.rest), n++) for (const x of [t.value.start, t.value.end]) if (x != null) out.add(x);
  return out;
}

/** Is this number written in the text, in digits? */
export const hasNumber = (text: string, n: number) => [...digits(text).replace(/(\d)[ ,](?=\d{3}(?!\d))/g, "$1").matchAll(/\d+(?:[.,]\d+)?/g)].some((m) => Number(m[0].replace(",", ".")) === n);

// The grammar is English. In another language "demain" or "déplace" would end up in a title, on the wrong day.
const OTHER_LANGUAGE = /(?!\p{Script=Latin})\p{L}|(?:^|\s)(?:à|déplace[rz]?|décale[rz]?|annule[rz]?|ajoute[rz]?|demain|aujourd'hui|hier|j'ai|mañana|hoy|ayer|morgen|heute|gestern)(?=\s|$)/u;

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

/** Does this part of a request name the thing the proposal is about? */
function mentionsTitle(text: string, title: string): boolean {
  const names = words(title);
  return words(text).some((w) => names.some((t) => alike(w, t) > 0));
}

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

  // "Plan tomorrow" is today's block, not a date: read around its name.
  const own = on(c.today)?.blocks.find((b) => b.tracked && s.includes(b.title.toLowerCase()) && findDate(b.title.toLowerCase(), c));
  if (own) {
    const around = s.replace(own.title.toLowerCase(), " ").replace(/\b(?:i(?:'ve| have)?|just|already|is|was|the|my|with|of|today|tonight)\b/g, " ").replace(/\s+/g, " ").trim();
    const status = /^(?:finished|completed|done|did)$/.test(around) ? "done" : /^half(?: done)?$/.test(around) ? "half" : /^(?:skipped|missed|didn't do)$/.test(around) ? "skip" : null;
    if (status) return one({ kind: "mark", date: c.today, key: own.key, title: own.title, status });
    if (/^(?:skip|drop|cancel|no)$/.test(around) && editable(own)) return one({ kind: "day", action: { do: "drop", date: c.today, key: own.key } });
  }

  // ---- the whole day ----
  // Only when the sentence says nothing else: "clear tomorrow" is about the day, "clear the garage
  // tomorrow" isn't.
  const when = findRange(s, c);
  const date = when?.value.date ?? c.today;
  const until = when?.value.until;
  const undated = when?.rest ?? s;
  const said = undated.replace(/\b(?:on|for|from|today|now|right now|again)$/, "").trim();
  const is = (re: string) => new RegExp(`^(?:${re})$`).test(said);
  const I = "(?:i'm |i am |i |i've |i have |we're |we are |i'll be |we'll be |feeling |feel )*";
  const VERY = "(?:so |very |really |too |a bit |completely |just )*";
  if (date === c.today) {
    const tired = is(`${I}${VERY}(?:tired|exhausted|drained|sick|ill|unwell|sleepy|low on energy|(?:low|no) energy)`);
    const late = is(`${I}${VERY}(?:overslept|slept in|woke up late|running late|fell behind|behind(?: schedule)?|(?:wasted|lost) (?:the|my) (?:morning|afternoon|day))`);
    const great = is(`${I}${VERY}(?:full of energy|feel(?:ing)? great|high energy)`);
    if (tired || late || great || is("(?:rescue|save|fix|salvage|recover)(?: (?:my|the|this|rest of the|rest of my|what's left of the|what's left of my))?(?: (?:day|afternoon|evening))?"))
      return one({ kind: "day", action: { do: "rescue", energy: tired ? "low" : great ? "high" : "normal" } });
  }
  if (is("(?:go )?(?:back to|reset|restore)(?: to)?(?: (?:the|my|this))?(?: (?:normal|usual|original))?(?: (?:plan|day))?")) return one({ kind: "day", action: { do: "reset", date } });
  const wish = "(?:give me |make (?:it |this |the day )?|have |need |i need |i want |plan )?(?:an? |the )?";
  const size = is(`${wish}(?:light(?:er)?|eas(?:y|ier)|short(?:er)?|minimum|minimal|small(?:er)?)(?: day)?|lighten(?: (?:it|my day|the day))?`) ? "min" : is(`${wish}(?:full(?:er)?|ambitious|big(?:ger)?|longer)(?: day)?`) ? "stretch" : is(`${wish}(?:normal|usual)(?: day)?`) ? "normal" : null;
  if (size) return one({ kind: "day", action: { do: "size", date, size } });
  const clear =
    is(`(?:${I}|take |have |give me )?(?:the |a |my )?(?:day|days|week) off`) ||
    is("(?:clear|empty|free up)(?: (?:my|the|this))?(?: (?:day|days|week|schedule|calendar|evening|afternoon))?(?: (?:on|for))?") ||
    is("(?:cancel|skip|clear|drop) everything(?: (?:on|for))?|nothing(?: (?:on|for|planned))?|no (?:blocks|plans)(?: (?:on|for))?") ||
    (when && is(`${I}(?:travell?ing|away|off|on (?:a )?(?:holidays?|vacation|leave|trip))(?: (?:on|for|from))?`));
  const wholeDaysOnly = "I can only clear whole days. To keep part of a day, name the block to skip instead.";
  if (clear) {
    if (DAY_PART.test(s) || findDate(undated, c) || /\b(?:days|week|from|now)\b/.test(undated) || (until && until < date)) return say(wholeDaysOnly);
    return one({ kind: "day", action: { do: "clear", date, ...(until ? { until } : {}) } });
  }
  // Don't reinterpret an unsupported window as a new appointment or deadline.
  if (/^(?:clear|empty|free up|(?:cancel|skip|drop) everything|no (?:blocks|plans)|nothing|day off)\b/.test(s) && (DAY_PART.test(s) || findTime(s) || /\b(?:after|before|between|except|until|from)\b/.test(undated))) return say(wholeDaysOnly);

  // ---- what was done ----
  // Yesterday is valid for a number, but never for a block mark. Read it separately from
  // forward-looking dates so that “coding was half done yesterday” gets a useful refusal too.
  const yesterday = /\b(?:yesterday|last night)\b/.test(undated);
  const report = undated.replace(/\b(?:yesterday|last night)\b/g, "").replace(/\s+/g, " ").trim();
  const VERBS = "read|wrote|ran|walked|swam|cycled|studied|practi[sc]ed|trained|solved|memori[sz]ed|revised";
  const finished = report.match(new RegExp(`^(?:i(?:'ve| have)? )?(?:just |already |finally )*((?:finished|completed|done(?: with)?|did|${VERBS}|log(?:ged)?)\\s+|\\+\\s*)(.+)$`));
  const did = finished?.[2];
  const timed = !!findTime(s);
  // "1,200 words" and "1 200 words" are twelve hundred; "5,5 km" and "5.5 km" are five and a half.
  const amount = (did ?? report).match(/(?<![\d.,])(\d{1,3}(?:[ ,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(?:more )?([\p{L}]+)/u);
  if (amount && (did || /^\+?\d/.test(report))) {
    // Units aren't fuzzy block titles: “miles” mustn't match “millilitres”. "ran 5k" is a distance, "wrote 5k words" isn't.
    const unit = amount[2] === "k" && /^(?:ran|walked|cycled)\b/.test(finished?.[1] ?? "") ? "km" : unitKey(amount[2]);
    const goals = (c.measured ?? []).filter((g) => unitKey(g.unit) === unit || unitKey(g.unit.split(" ")[0]) === unit);
    // "30 min of coding" is about coding: a goal that counts minutes takes it only when it's that goal, or
    // what the block is for.
    const about = cut(did ?? report, amount);
    const its = goals.filter((g) => mentionsTitle(about, g.title));
    const block = unit === "minute" || unit === "hour" ? matchBlocks(about, (on(date)?.blocks ?? []).filter((b) => b.tracked))[0] : undefined;
    const serves = goals.filter((g) => g.id === block?.goalId);
    if (goals.length && (its.length || serves.length || !block)) {
      const logDate = yesterday ? addDays(c.today, -1) : date;
      if (until || (when && yesterday) || findDate(report, c) || /\b(?:last|every|ago)\b|\d[/-]\d/.test(report) || (logDate !== c.today && logDate !== addDays(c.today, -1)))
        return say("You can log what you did today or yesterday. For another day, use its number on that day's page.");
      const n = /^\d{1,3}(?:[ ,]\d{3})+$/.test(amount[1]) ? Number(amount[1].replace(/[ ,]/g, "")) : Number(amount[1].replace(",", "."));
      return { commands: (its.length ? its : serves.length ? serves : goals).slice(0, 4).map((g) => ({ kind: "progress", goalId: g.id, title: g.title, unit: g.unit, amount: n, date: logDate })) };
    }
    // "2 pages" is an amount, not the name of a block: don't offer to mark "Revise the page" instead.
    if (did && !timed && !block && !/^(?:h|hrs?|hours?|m|mins?|minutes?|am|pm|at|to|on|in|of|for|and|from|by|with|st|nd|rd|th)$/.test(amount[2])) return say(`None of your goals counts ${amount[2]} yet. “Track a number for a goal” on Today adds one.`);
  }
  // Marks are today-only. Check the date before matching the title, for every word order and
  // status. Don't let the fuzzy matcher discard an unparsed qualifier ("last Friday", "5/6").
  const marked = (name: string, status: MarkStatus) => {
    const title = (findDuration(name)?.rest.replace(/^of /, "") ?? name).replace(/\s+(?:early|late|for now|at last|finally|already|too|as well|fully|completely)$/, "");
    if (date !== c.today || yesterday || until || findDate(title, c) || /\b(?:last|every|ago)\b|\d[/-]\d/.test(title))
      return say("From here I can only mark today's blocks. For another day, open it with the arrows on Today.");
    return each(named(title, date, (b) => b.tracked), (b) => ({ kind: "mark", date, key: b.key, title: b.title, status }));
  };
  const strip = (x: string) => {
    const t = findDuration(x)?.rest.replace(/^of /, "") ?? x; // "30 min of coding"
    return findDate(t, c)?.rest ?? t;
  };
  // "ran this morning", "read for an hour": the verb is the name.
  const asName = (verb: string) => ({ ran: "run", wrote: "write", swam: "swim", studied: "study" })[verb] ?? verb;
  const only = finished && !words(findDuration(finished[2])?.rest ?? finished[2]).length && new RegExp(`^(?:${VERBS})$`).test(finished[1].trim());
  if (finished && (!timed || /^(?:finished|completed|done|did)\b/.test(finished[1]))) return marked(only ? asName(finished[1].trim()) : finished[2], "done");
  const isDone = report.match(/^(.+?) (?:is |was )?(done|finished|completed|half done|skipped)$/);
  if (isDone) return marked(isDone[1], isDone[2] === "half done" ? "half" : isDone[2] === "skipped" ? "skip" : "done");
  const half = report.match(/^(?:i )?(?:only |just )?(?:did |finished )?(?:half(?:way)?|partly)(?: did| done| finished)?(?: with| of| through)? (.+)$/);
  if (half) return marked(half[1], "half");
  const skipped = report.match(/^(?:i(?:'ve| have)? )?(?:skipped|missed|didn't(?: do| get to)?) (.+)$/);
  if (skipped) return marked(skipped[1], "skip");
  // "read tonight" could be a plan as well, so it isn't guessed.
  const bare = report.match(new RegExp(`^(i )?(?:just |already |finally )*(${VERBS})$`));
  if (bare && (bare[1] || bare[2] !== "read")) return marked(asName(bare[2]), "done");
  if (bare || /^(?:i )?(?:never|couldn't|haven't|hadn't)\b/.test(report)) return none;

  // ---- one block ----
  const every = /\b(?:every (?:week|day|time)|always|from now on)\b/.test(s);
  const drop = s.match(/^(?!drop off\b|stop (?:at|by)\b)(?:skip|drop|cancel|remove|delete|pause|no|let go of|don't do|stop)\s+(.+)$/);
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
  // "push reading by 30 min", "bring coding forward by an hour", "extend reading by 15 min".
  const shift = s.match(/^(push|delay|postpone|bring|extend|lengthen|shorten|cut)\s+(.+?)(?: (?:back|forward|out|down))?\s+by\s+(.+)$/);
  const by = shift && findDuration(`by ${shift[3]}`);
  if (shift && by) {
    const d = findDate(by.rest, c) ?? findDate(shift[2], c);
    const day = d?.value.date ?? c.today;
    const minutes = /^(?:bring|shorten|cut)$/.test(shift[1]) ? -by.value : by.value;
    const moves = /^(?:push|delay|postpone|bring)$/.test(shift[1]); // the others change its length
    return each(named(strip(shift[2]), day), (b) => ({
      kind: "day",
      action: { do: "move", date: day, key: b.key, ...(moves ? { start: Math.max(0, b.start + minutes) } : { start: b.start, end: Math.max(b.start + 5, b.end + minutes) }) },
    }));
  }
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
    if (typeof hits === "string") {
      // "change the tyres at 10:00" isn't about a block: it's something new, read below.
      if (!time || !/^(?:change|do|start|put)\b/.test(s)) return say(hits);
    } else {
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
  if (OTHER_LANGUAGE.test(s)) return say("I only read English myself. The AI can read other languages.");
  const length = findDuration(s);
  // The time is read from the whole sentence's words ("tonight at 8"), the length taken out first ("2h").
  const time = findTime(length?.rest ?? s);
  const d = findDate(time?.rest ?? length?.rest ?? s, c);
  const what = title(d?.rest ?? time?.rest ?? length?.rest ?? s);
  if (!what || what.length > 100) return none;
  // Part of a date or time left over means it was misread: better to ask than to put it on the wrong day.
  if ((d || time) && /\d[:/]\d|\b\d+(?:st|nd|rd|th)\b|\b(?:in|next|this|last) (?:\w+ )?(?:days?|weeks?|months?|years?)\b|\b\d{1,2}\s*(?:am|pm)\b|\bnext\b/i.test(what)) return say("I'm not sure which day or time that is. Write it like “13 January” or “15:30”.");
  const guess = what.split(" ").length > 5 || /\b(?:it|so|then|because|instead|until|again|nothing|everything|never)\b|n't\b/i.test(what) ? { guess: true } : {};
  const isDue = /\b(?:deadline|due|submit|hand in|by (?:mon|tue|wed|thu|fri|sat|sun|tomorrow|next|\d))\b/.test(s);
  if (d && !d.value.until && (isDue || !time)) return { ...one({ kind: "deadline", title: title(what.replace(/\b(?:deadline|due)\b:?/gi, "").trim()), date: d.value.date, ...(time ? { time: fmt(time.value.start) } : {}) }), ...guess };
  if (time) {
    const { start } = time.value;
    const end = Math.min(1440, time.value.end ?? start + (length?.value ?? 60));
    return { ...one({ kind: "day", action: { do: "add", date: d?.value.date ?? c.today, title: what, start, end, firm: true, ...(/^add\b/.test(s) ? { tracked: true } : {}) } }), ...guess };
  }
  return none;
}
