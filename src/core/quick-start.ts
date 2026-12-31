// Quick start: a first week from a two-minute form, with no AI. Pure (tests/quick-start.test.ts): it
// checks the form and turns it into life-map fields, goals and blocks. The scheduler places them like
// any other plan; src/server/quick-start.ts saves it.
//
// It only ever adds to the life map: goals and commitments already there (after Start fresh) stay as
// they are. It never sets goalsConfirmed or fixedConfirmed, so a later interview still asks about both.
import { clampDeep } from "./limits";
import { mergeProfile, snapshotOf, type ProfilePatch } from "./profile";
import { buildWeek } from "./scheduler";
import { addDays, dayOf, fmt, fmtDuration, isHM, isTimeZone, nowIn, toMin, weekStartOf } from "./time";
import { CATEGORIES, DAYS, PRAYERS, type BlockSpec, type Category, type Day, type FixedCommitment, type Goal, type Profile, type WeekSchedule } from "./types";

export const QUICK_LIMITS = { items: 3, fixed: 20, minMinutes: 5, maxMinutes: 240, title: 80, place: 80 } as const;
/** What a person makes time for. Prayer, sleep and meals aren't picked here: they have no goal to track. */
export const QUICK_CATEGORIES: Category[] = ["learn", "deep", "health", "relationships", "personal", "faith", "work"];
export const QUICK_FIXED_CATEGORIES: Category[] = ["work", "class", "health", "relationships", "personal"];
export const QUICK_PARTS = ["any", "morning", "midday", "afternoon", "evening"] as const;
export type QuickPart = (typeof QUICK_PARTS)[number];
export const DAY_NAMES: Record<Day, string> = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };

/** What the form sends. Anything left out of the last group stays as the life map has it. */
export interface QuickStartInput {
  items: { title: string; category: Category; minutes: number; days?: Day[]; timesPerWeek?: number; part?: QuickPart }[];
  /** Index of the item that matters most. */
  main?: number;
  fixed?: { title: string; days: Day[]; start: string; end: string; category?: Category }[];
  sleep?: { bed: string; wake: string };
  timezone?: string;
  weekStart?: Day;
  /** A city turns prayer times on; false turns them off; left out: as they are. */
  prayers?: { city: string; country?: string } | false;
}

export class QuickStartError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

function bad(message: string): never {
  throw new QuickStartError(message);
}
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

function listOf(v: unknown, max: number, tooMany: string): Record<string, unknown>[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v) || !v.every(isObject)) bad("That form couldn't be read. Reload the page and try again.");
  if (v.length > max) bad(tooMany);
  return v;
}

function daysOf(v: unknown, what: string): Day[] {
  if (!Array.isArray(v) || !v.length || !v.every((d) => DAYS.includes(d as Day))) bad(`${what}: choose at least one day.`);
  return DAYS.filter((d) => v.includes(d));
}

// ---- reading the form ------------------------------------------------------------------------------------

/** Checks everything and returns it clean. Throws QuickStartError, in words for the person. */
export function readQuickStart(raw: unknown, have: Profile): QuickStartInput {
  const r = clampDeep(raw);
  if (!isObject(r)) bad("Fill in the form first.");

  const items = listOf(r.items, QUICK_LIMITS.items, `Start with up to ${QUICK_LIMITS.items} things. You can add more later.`).map((it) => {
    const title = line(it.title, QUICK_LIMITS.title);
    if (!title) bad("Give each thing a name.");
    if (!QUICK_CATEGORIES.includes(it.category as Category)) bad(`${title}: choose what kind of thing it is.`);
    if (!whole(it.minutes) || it.minutes < QUICK_LIMITS.minMinutes || it.minutes > QUICK_LIMITS.maxMinutes)
      bad(`${title}: choose between ${QUICK_LIMITS.minMinutes} and ${QUICK_LIMITS.maxMinutes} minutes a day.`);
    const part = it.part ?? "any";
    if (!QUICK_PARTS.includes(part as QuickPart)) bad(`${title}: choose a part of the day.`);
    const base = { title, category: it.category as Category, minutes: it.minutes, part: part as QuickPart };
    if (it.days !== undefined) return { ...base, days: daysOf(it.days, title) };
    if (!whole(it.timesPerWeek) || it.timesPerWeek < 1 || it.timesPerWeek > 7) bad(`${title}: choose 1 to 7 times a week, or the days.`);
    return { ...base, timesPerWeek: it.timesPerWeek };
  });
  if (!items.length) bad("Name at least one thing you want to make time for.");
  const main = r.main ?? 0;
  if (!whole(main) || main < 0 || main >= items.length) bad("Choose which one matters most.");

  const fixed = listOf(r.fixed, QUICK_LIMITS.fixed, `At most ${QUICK_LIMITS.fixed} commitments here. Keep the ones that repeat every week.`).map((f) => {
    const title = line(f.title, QUICK_LIMITS.title);
    if (!title) bad("Give each commitment a name.");
    const days = daysOf(f.days, title);
    if (!isHM(f.start) || !isHM(f.end)) bad(`${title}: give a start and an end time.`);
    const start = toMin(f.start) % 1440;
    const end = toMin(f.end) || 1440; // "until 00:00" means midnight
    if (end > 1440 || end <= start) bad(`${title}: it ends before it starts. If it runs past midnight, add it as two: until 00:00, and from 00:00.`);
    const category = f.category ?? "work";
    if (!QUICK_FIXED_CATEGORIES.includes(category as Category)) bad(`${title}: choose what kind of commitment it is.`);
    return { title, days, start: fmt(start), end: fmt(end), category: category as Category };
  });

  if (r.timezone === undefined ? !isTimeZone(have.timezone) : !isTimeZone(r.timezone)) bad("Choose your time zone from the list.");
  if (r.weekStart === undefined ? !have.weekStart : !DAYS.includes(r.weekStart as Day)) bad("Choose the first day of your week.");

  return {
    items,
    main,
    fixed,
    ...(r.sleep === undefined && have.sleep ? {} : { sleep: sleepOf(r.sleep) }),
    ...(r.timezone === undefined ? {} : { timezone: r.timezone as string }),
    ...(r.weekStart === undefined ? {} : { weekStart: r.weekStart as Day }),
    ...(r.prayers === undefined || r.prayers === null ? {} : { prayers: prayersOf(r.prayers) }),
  };
}

function sleepOf(v: unknown): { bed: string; wake: string } {
  if (!isObject(v) || !isHM(v.bed) || !isHM(v.wake)) bad("Give the times you go to bed and wake up.");
  const [bed, wake] = [toMin(v.bed) % 1440, toMin(v.wake) % 1440];
  // As the scheduler reads it: a bedtime before noon belongs to the evening before.
  const awake = (bed < 720 ? bed + 1440 : bed) - wake;
  if (awake <= 0) bad(`Bed at ${fmt(bed)} comes before waking at ${fmt(wake)} that day. Quick start can't plan around that.`);
  const asleep = 1440 - awake;
  if (asleep < 180 || asleep > 840) bad(`Bed at ${fmt(bed)} and up at ${fmt(wake)} is ${fmtDuration(Math.max(0, asleep))} of sleep. Check both times.`);
  return { bed: fmt(bed), wake: fmt(wake) };
}

function prayersOf(v: unknown): NonNullable<QuickStartInput["prayers"]> | false {
  if (v === false) return false;
  const city = isObject(v) ? line(v.city, QUICK_LIMITS.place) : "";
  if (!city) bad("Prayer times need your city.");
  const country = line((v as Record<string, unknown>).country, QUICK_LIMITS.place);
  return { city, ...(country ? { country } : {}) };
}

// ---- from the form to a plan --------------------------------------------------------------------------------

export interface QuickPlan {
  profile: Profile;
  goals: Goal[];
  blocks: BlockSpec[];
  approach: string;
  /** The current week with this plan. */
  week: WeekSchedule;
  today: string;
  nowMin: number;
  /** What to know before using it, in plain words. */
  notes: string[];
  /** Prayer times are on, but this place has no coordinates yet. */
  lookUp: { city: string; country?: string } | null;
}

/** A readable id that nothing else has: "Read more" -> "read-more", then "read-more-2". */
function newId(title: string, fallback: string, taken: Set<string>): string {
  const slug = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "") || fallback;
  let id = slug;
  for (let n = 2; taken.has(id); n++) id = `${slug}-${n}`;
  taken.add(id);
  return id;
}

const same = (a: unknown, b: string) => typeof a === "string" && a.trim().toLowerCase() === b.trim().toLowerCase();
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : (xs[0] ?? ""));
const round5 = (n: number) => Math.round(n / 5) * 5;
const missing = (w: WeekSchedule) => w.unplaced.reduce((n, u) => n + u.wanted - u.placed, 0);

/** The plan for a checked form (readQuickStart), on top of what the life map has. */
export function quickPlan(q: QuickStartInput, have: Profile, now = new Date(), reserved: Iterable<string> = []): QuickPlan {
  // Starting fresh can remove a goal but retain its logs. Never give those numbers to a new goal.
  const goalIds = new Set([...reserved, ...(have.goals ?? []).map((g) => g.id)]);
  const added: Goal[] = [];
  const goals = q.items.map((it) => {
    const known = [...(have.goals ?? []), ...added].find((g) => (g.status ?? "active") === "active" && same(g.title, it.title));
    if (known) return known;
    const often = it.days ? `on ${list(it.days.map((d) => DAY_NAMES[d]))}` : it.timesPerWeek === 7 ? "every day" : it.timesPerWeek === 1 ? "once a week" : `${it.timesPerWeek} times a week`;
    const goal: Goal = { id: newId(it.title, "goal", goalIds), horizon: "month", title: it.title, measure: `${it.minutes} minutes ${often}, for a month`, kind: "habit", status: "active" };
    added.push(goal);
    return goal;
  });

  // Commitments: a repeat of one they already have is skipped (also makes a retry harmless). One with
  // dates doesn't count: last term's lectures may be over.
  const fixedIds = new Set((have.fixed ?? []).map((f) => f.id));
  const fixed: FixedCommitment[] = (q.fixed ?? [])
    .filter((f) => !(have.fixed ?? []).some((x) => !x.from && !x.until && same(x.title, f.title) && x.start === f.start && x.end === f.end && f.days.every((d) => x.days?.includes(d))))
    .map((f) => ({ id: newId(f.title, "commitment", fixedIds), ...f }));

  const patch: ProfilePatch = { timezone: q.timezone, weekStart: q.weekStart, sleep: q.sleep, goals: added, fixed };
  if (q.prayers) patch.faith = { enabled: true };
  else if (q.prayers === false && have.faith?.enabled) patch.faith = { enabled: false };
  const { profile } = mergeProfile(have, patch);
  if (added.some((g) => !profile.goals?.some((x) => x.id === g.id)) || fixed.some((f) => !profile.fixed?.some((x) => x.id === f.id)))
    throw new QuickStartError("Your life map is full. Remove some goals or commitments first.", 409);
  // Another city: the old one's coordinates would give the wrong prayer times. The profile API finds the new ones.
  if (q.prayers && !(same(have.location?.city, q.prayers.city) && (!q.prayers.country || same(have.location?.country, q.prayers.country)))) profile.location = { ...q.prayers };

  const { date: today, min: nowMin } = nowIn(profile.timezone!, now);
  const weekStart = profile.weekStart!;
  const snapshot = snapshotOf(profile);
  const start = weekStartOf(today, weekStart);
  const blocksWith = (settleIn: number): BlockSpec[] => {
    const wake = profile.sleep?.wake;
    const from = isHM(wake) ? toMin(wake) + settleIn : 0;
    const ids = new Set<string>(["wake", "bed", ...PRAYERS, "plan-tomorrow", "weekly-review"]); // anchors and the two below
    return [
      ...q.items.map((it, i): BlockSpec => ({
        id: newId(it.title, "block", ids),
        title: it.title,
        category: it.category,
        goalId: goals[i].id,
        durationMin: it.minutes,
        minMin: Math.min(it.minutes, Math.max(5, round5(it.minutes / 2))),
        ...(it.days ? { days: it.days } : { timesPerWeek: it.timesPerWeek }),
        window: it.part ?? "any",
        ...(settleIn && from > 0 && from < 1440 ? { earliest: fmt(from) } : {}),
        priority: i === q.main ? 1 : 2,
        ...(i === q.main ? { core: true } : {}),
      })),
      { id: "plan-tomorrow", title: "Plan tomorrow", category: "admin", durationMin: 10, minMin: 5, before: { ref: "bed", gapMin: 30 }, priority: 2, note: "Mark today's blocks and look at tomorrow's." },
      { id: "weekly-review", title: "Weekly review", category: "admin", durationMin: 30, minMin: 15, days: [dayOf(addDays(start, 6))], earliest: "15:00", priority: 2, note: "What held this week, what didn't, and what to change." },
    ];
  };
  // Half an hour to get up before the first block, unless something only fits without it.
  const build = (blocks: BlockSpec[]) => ({ blocks, week: buildWeek({ snapshot, plan: { version: 0, blocks } }, start) });
  const [easy, tight] = [build(blocksWith(30)), build(blocksWith(0))];
  const { blocks, week } = missing(easy.week) > missing(tight.week) ? tight : easy;

  const first = q.items[q.main ?? 0].title;
  const others = q.items.filter((_, i) => i !== (q.main ?? 0)).map((it) => it.title);
  const approach = [
    `Made with Quick start. The week protects **${first}** first${others.length ? `, then makes time for ${list(others)}` : ""}.`,
    `Ten minutes each evening go to planning tomorrow, and half an hour on ${DAY_NAMES[dayOf(addDays(start, 6))]} to a weekly review.`,
  ].join(" ");
  const noPlace = !!profile.faith?.enabled && (typeof profile.location?.lat !== "number" || typeof profile.location?.lon !== "number");
  const lookUp = noPlace && profile.location?.city ? { city: profile.location.city, ...(profile.location.country ? { country: profile.location.country } : {}) } : null;
  return { profile, goals: [...new Set(goals)], blocks, approach, week, today, nowMin, notes: notesFor(week, noPlace), lookUp };
}

/** What the grid alone doesn't say: clashes between commitments, no prayer times yet, no slack. */
function notesFor(week: WeekSchedule, noPlace: boolean): string[] {
  const on = new Map<string, Day[]>();
  const say = (text: string, day: Day) => on.set(text, [...(on.get(text) ?? []), day]);
  for (const d of week.days) {
    for (const w of d.warnings) say(w.replace(/^\d{4}-\d{2}-\d{2}: /, ""), d.day);
    for (const b of d.blocks) if (b.key.startsWith("fixed:") && (b.start < d.wake || b.end > d.bed)) say(`${b.title} (${fmt(b.start)}–${fmt(b.end)}) runs into your sleep`, d.day);
  }
  const notes = [...on].slice(0, 6).map(([text, days]) => `${text} (${days.length === 7 ? "every day" : list(days.map((d) => DAY_NAMES[d]))}).`);
  if (noPlace) notes.push("Prayer times aren't in this preview. They appear once your city is found, and your blocks then move around them.");
  notes.push(...week.warnings.filter((w) => !w.startsWith("Prayer times need")));
  if (week.stats.freePct < 15) notes.push(`Only ${week.stats.freePct}% of your waking time is free. A week this full breaks at the first surprise.`);
  return notes;
}

/** "Learning / study" and so on, for the form. */
export const categoryLabel = (c: Category) => CATEGORIES[c].label;
