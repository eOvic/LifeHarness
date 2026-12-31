// Measured goals: "6 of 10 pages, on pace". The rules (pure), then what is saved, the API, and what a
// fresh start does to the logs.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "lh-outcomes-"));
  process.env.LIFEHARNESS_DATA_DIR = dir;
});
vi.mock("@/src/server/google-calendar", () => ({ syncSoon: vi.fn() }));
import { GET, POST } from "@/app/api/outcomes/route";
import { POST as updateProfile } from "@/app/api/profile/route";
import { goalProgress, GoalUnitError, paceOf, parseAmount, progressText, sameUnit, type PaceInput } from "@/src/core/outcomes";
import { mergeProfile } from "@/src/core/profile";
import { addDays } from "@/src/core/time";
import type { Goal, Plan, Profile, Tracking } from "@/src/core/types";
import { startFresh, undoFresh } from "@/src/server/fresh";
import { reviewFor } from "@/src/server/insights";
import { getOutcomes, logAmount, measuredGoals, setTarget } from "@/src/server/outcomes";
import { liveContext } from "@/src/server/prompts";
import * as store from "@/src/server/store";
import { execUpdateProfile } from "@/src/server/tools";
import { markBlock } from "@/src/server/track";

afterAll(() => fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true }));

const MON = "2026-12-28";
const TODAY = "2026-12-30"; // Wednesday
const goal = (id: string, over: Partial<Goal> = {}): Goal => ({ id, title: id, horizon: "month", target: 10, unit: "pages", progressFrom: "2026-12-01", ...over });
/** { "2026-12-28": { week: 4 } } as tracking */
const logs = (days: Record<string, Record<string, number>>): Tracking =>
  Object.fromEntries(Object.entries(days).map(([d, m]) => [d, Object.fromEntries(Object.entries(m).map(([id, amount]) => [`goal:${id}`, { status: "done" as const, at: "", title: id, core: false, category: "routine" as const, amount }]))]));
const totals = (goals: Goal[], t: Tracking, date?: string) => Object.fromEntries(goalProgress(goals, t, TODAY, "mon", date).map((g) => [g.id, g.total]));

describe("counting", () => {
  it("adds up to the goals above in the same unit, once each, and asks only at the bottom", () => {
    const goals = [
      goal("year", { horizon: "year", target: 300 }),
      goal("chapters", { parentId: "year", unit: "chapters" }),
      goal("month", { parentId: "chapters", target: 40, unit: " Pages " }),
      goal("week", { parentId: "month", horizon: "week" }),
      goal("other", { horizon: "year", unit: "km" }),
    ];
    const t = logs({ [MON]: { week: 4, chapters: 1 }, [TODAY]: { week: 2.5, month: 1, other: 5 } });
    expect(totals(goals, t)).toEqual({ year: 7.5, chapters: 1, month: 7.5, week: 6.5, other: 5 });
    const list = goalProgress(goals, t, TODAY, "mon");
    expect(list.filter((g) => g.loggable).map((g) => g.id)).toEqual(["chapters", "week", "other"]);
    expect(list.map((g) => `${g.id} ${g.depth}`)).toEqual(["year 0", "chapters 1", "month 2", "week 3", "other 0"]);
    expect(list.find((g) => g.id === "month")!.amount).toBe(1); // the day's own number, without the week's
  });

  it("a finished goal's numbers still count above it, and the goal above takes numbers again", () => {
    const goals = [goal("month"), goal("week", { parentId: "month", horizon: "week", status: "done" })];
    const [month, ...rest] = goalProgress(goals, logs({ [MON]: { week: 4 } }), TODAY);
    expect([month.total, month.loggable, rest]).toEqual([4, true, []]);
  });

  it("goals without a unit don't add up: nothing says they count the same thing", () => {
    expect(totals([goal("a", { unit: undefined }), goal("b", { unit: undefined, parentId: "a" })], logs({ [MON]: { b: 3 } }))).toEqual({ a: 0, b: 3 });
  });

  it("a goal for the week counts the week shown; the others count from the day they got a number", () => {
    const goals = [goal("month", { progressFrom: MON }), goal("week", { horizon: "week", unit: "km" })];
    const t = logs({ "2026-12-27": { week: 9, month: 9 }, [MON]: { week: 1, month: 1 }, [TODAY]: { week: 2, month: 2 } });
    expect(totals(goals, t)).toEqual({ month: 3, week: 3 });
    expect(totals(goals, t, "2026-12-27")).toEqual({ month: 3, week: 9 });
    expect(goalProgress(goals, t, TODAY, "sun")[1].total).toBe(12); // their own first day of the week
  });

  it("a parent loop ends, doubles nothing and leaves every goal with an input", () => {
    const goals = [goal("a", { parentId: "b" }), goal("b", { parentId: "a" }), goal("self", { parentId: "self" }), goal("under", { parentId: "a" })];
    const list = goalProgress(goals, logs({ [MON]: { a: 1, b: 2, self: 3, under: 4 } }), TODAY);
    expect(Object.fromEntries(list.map((g) => [g.id, g.total]))).toEqual({ a: 5, b: 6, self: 3, under: 4 });
    expect(list.filter((g) => g.loggable).map((g) => g.id)).toEqual(["under", "self"]);
  });

  it("reads typed numbers", () => {
    expect(["2.5", "2,5", " 7 ", "", "1,000", "1,234.5", "-1", "1.234", "ten", "1e3", "1000001"].map(parseAmount)).toEqual([2.5, 2.5, 7, 0, 1000, 1234.5, null, null, null, null, null]);
  });
});

describe("pace", () => {
  const pace = (over: Partial<PaceInput>) => paceOf({ total: 0, target: 10, unit: "pages", today: "2026-12-06", start: "2026-12-01", end: "2026-12-10", loggedToday: false, ...over }).text;

  it("compares with an even pace; today counts once something is logged on it", () => {
    expect(pace({ total: 5 })).toBe("on pace"); // 5 full days gone
    expect(pace({ total: 2 })).toBe("3 behind: 1.6 pages a day gets you there"); // 8 in the 5 days left
    expect(pace({ total: 5, loggedToday: true })).toBe("1 behind: 1.3 pages a day gets you there");
    expect(pace({ total: 7 })).toBe("ahead");
    expect(pace({ total: 10 })).toBe("done");
    expect(pace({ total: 4.5, target: 10.5 })).toMatch(/^0\.75 behind/);
  });

  it("on the first day nothing is behind yet", () => {
    expect(pace({ today: "2026-12-01" })).toBe("on pace");
  });

  it("words the end plainly: tomorrow, today, the last day, and after it", () => {
    expect(pace({ today: "2026-12-10", total: 7 })).toBe("2 behind: 3 pages today gets you there");
    expect(pace({ today: "2026-12-09", total: 6, loggedToday: true })).toBe("3 behind: 4 pages tomorrow gets you there");
    expect(pace({ today: "2026-12-10", total: 9, loggedToday: true })).toBe("last day: 1 to go");
    expect(pace({ today: "2026-12-20", total: 7 })).toBe("was due 10 Dec, now at 7 of 10 pages");
    expect(pace({ today: "2026-12-20", total: 7, weekly: true })).toBe("the week ended at 7 of 10 pages");
  });

  it("uses weeks, or the days left, when a day's share would be a fraction", () => {
    expect(pace({ target: 60, unit: "books", start: "2026-01-01", end: "2026-12-31", today: "2026-07-01", total: 20 })).toBe("10 behind: 1.6 books a week gets you there");
    expect(pace({ target: 3, unit: "runs", end: "2026-12-07", today: "2026-12-04" })).toBe("1 behind: 3 runs in 4 days gets you there");
  });

  it("says only the count without a real date", () => {
    const at = (over: Partial<Goal>) => goalProgress([goal("g", over)], {}, TODAY)[0].pace;
    expect([at({}), at({ deadline: "end of June" }), at({ deadline: "2026-02-31" })]).toEqual(["", "", ""]);
    expect(at({ deadline: "2026-12-31" })).toMatch(/behind/);
  });

  it("a weekly number set midweek is paced from that day, and says nothing about the weeks before it", () => {
    const g = goal("g", { horizon: "week", progressFrom: TODAY });
    expect(goalProgress([g], {}, TODAY)[0]).toMatchObject({ from: MON, pace: "on pace" });
    expect(goalProgress([g], {}, TODAY, "mon", addDays(MON, -7))[0].pace).toBe("");
    expect(goalProgress([g], {}, TODAY, "mon", addDays(MON, 7))[0].pace).toBe("");
  });

  it("gives the coach a line per goal", () => {
    const goals = [goal("month", { title: "Read more", target: 40 }), goal("week", { title: "Ten pages", horizon: "week", parentId: "month" })];
    expect(progressText(goalProgress(goals, logs({ [TODAY]: { week: 10 } }), TODAY))).toBe(
      "- Read more [month] (month): 10 of 40 pages since 2026-12-01 (includes the goals under it)\n  - Ten pages [week] (week): 10 of 10 pages this week, done",
    );
    expect(progressText([])).toBe("");
  });
});

// ---- the server ----------------------------------------------------------------------------------------
const profile: Profile = {
  timezone: "Pacific/Auckland", // 13 hours ahead: its date is often not the UTC one
  weekStart: "mon",
  sleep: { bed: "22:00", wake: "06:00" },
  goals: [
    { id: "book", horizon: "month", title: "Read the atlas", status: "active" },
    { id: "run", horizon: "week", title: "Run", status: "active" },
    { id: "parked", horizon: "year", title: "Learn to sail", status: "paused" },
  ],
};
const plan: Plan = { version: 1, createdAt: "2026-12-01T00:00:00Z", adoptedAt: "2026-12-01T00:00:00Z", approach: "", goals: [], blocks: [{ id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "08:00", latest: "09:00", core: true }], snapshot: structuredClone(profile) };
const post = async (body: unknown) => {
  const r = await POST(new Request("http://x/api/outcomes", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
const saved = (id: string) => store.getProfile().goals!.find((g) => g.id === id)!;

describe("measured goals (saved)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T12:00:00Z") }); // already the 30th in Auckland
    store.saveProfile(structuredClone(profile));
    store.savePlans([structuredClone(plan)]);
    store.saveTracking({});
  });
  afterAll(() => vi.useRealTimers());

  it("a goal counts from the day it gets a number, in their time zone; a later change keeps that day", () => {
    setTarget("book", { target: 10, unit: "  pages " });
    expect(saved("book")).toMatchObject({ target: 10, unit: "pages", progressFrom: TODAY });
    vi.setSystemTime(new Date("2027-01-05T12:00:00Z"));
    setTarget("book", { target: 20, unit: "pages" });
    expect(saved("book")).toMatchObject({ target: 20, progressFrom: TODAY });
    const { profile: p } = mergeProfile(store.getProfile(), { goals: [{ id: "book", target: 30 } as Goal] }); // the coach
    expect(p.goals![0]).toMatchObject({ title: "Read the atlas", target: 30, unit: "pages", progressFrom: TODAY });
  });

  it("the life map drops a bad number, unit or date and keeps what was there", () => {
    const merge = (from: Profile, g: object) => mergeProfile(from, { goals: [{ id: "x", horizon: "month", title: "X", ...g } as Goal] }).profile;
    for (const target of [0, -1, NaN, "10", null, 2_000_000]) {
      const g = merge({ timezone: "UTC" }, { target, unit: 5, progressFrom: "soon" }).goals![0];
      expect([g.target, g.unit, g.progressFrom], String(target)).toEqual([undefined, undefined, undefined]);
    }
    const p = merge({ timezone: "UTC" }, { target: 42.195, unit: "km", progressFrom: "2026-12-01" });
    expect(p.goals![0]).toMatchObject({ target: 42.2, unit: "km", progressFrom: "2026-12-01" });
    expect(merge(p, { target: "lots", unit: "" }).goals![0]).toMatchObject({ target: 42.2, unit: "km", progressFrom: "2026-12-01" });
  });

  it("logs one number a day, replaces it, removes it, and hands back what was there", () => {
    setTarget("run", { target: 20, unit: "km" });
    expect(logAmount("run", TODAY, 5.5)).toBeNull();
    expect(store.getTracking()[TODAY]["goal:run"]).toMatchObject({ status: "done", title: "Run", core: false, category: "routine", amount: 5.5 });
    expect(logAmount("run", TODAY, 6)?.amount).toBe(5.5);
    expect(getOutcomes().goals).toMatchObject([{ id: "run", total: 6, amount: 6 }]);
    expect(logAmount("run", TODAY, 0)?.amount).toBe(6);
    expect(logAmount("run", TODAY, null)).toBeNull();
    expect(store.getTracking()).toEqual({});
    logAmount("run", MON, 3);
    expect(getOutcomes(MON).goals[0]).toMatchObject({ amount: 3, total: 3 });
    expect(getOutcomes(TODAY).goals[0]).toMatchObject({ amount: 0, total: 3 });
  });

  it("locks the unit, not the target, for the editor, coach and profile merge, even after stopping", async () => {
    setTarget("run", { target: 60, unit: "minutes" });
    logAmount("run", MON, 30);
    const change: Goal = { id: "run", title: "Run", horizon: "week", target: 5, unit: "hours" };
    const request = () => post({ target: { goalId: "run", target: 5, unit: "hours" } });
    expect(getOutcomes().goals[0]).toMatchObject({ total: 30, unit: "minutes", unitLocked: true });
    expect(await request()).toMatchObject({ status: 409, body: { error: expect.stringMatching(/unit.*logged.*minutes.*new goal/) } });
    expect(() => mergeProfile(store.getProfile(), { goals: [change] })).toThrow(GoalUnitError);
    const settings = await updateProfile(new Request("http://x/api/profile", { method: "POST", body: JSON.stringify({ goals: [change] }) }));
    expect(settings.status).toBeGreaterThanOrEqual(400);
    expect(settings.status).toBeLessThan(500);
    expect(await settings.json()).toMatchObject({ error: expect.stringMatching(/logged numbers/) });
    await expect(execUpdateProfile({ goals: [change] })).rejects.toThrow(/logged numbers/);
    expect(saved("run")).toMatchObject({ target: 60, unit: "minutes" });
    setTarget("run", null);
    expect(getOutcomes().choices.find((g) => g.id === "run")).toMatchObject({ unit: "minutes", unitLocked: true });
    expect((await request()).status).toBe(409);
    await expect(execUpdateProfile({ goals: [change] })).rejects.toThrow(/logged numbers/);
    expect(saved("run").target).toBeUndefined();
    setTarget("run", { target: 45, unit: " MINUTES " });
    store.saveProfile(mergeProfile(store.getProfile(), { goals: [{ ...change, target: 90, unit: "minutes" }] }).profile);
    expect(getOutcomes().goals[0]).toMatchObject({ total: 30, target: 90, unit: "minutes" });
  });

  it("takes another spelling of the unit, and a rename the person confirmed", async () => {
    setTarget("run", { target: 60, unit: "minuts" });
    logAmount("run", MON, 30);
    const change = (unit: string, over = {}) => post({ target: { goalId: "run", target: 60, unit, ...over } });
    expect((await change("minutes")).status).toBe(409);
    expect((await change("minutes", { rename: "yes" })).status).toBe(409);
    expect((await change("minutes", { rename: true })).status).toBe(200);
    for (const unit of ["min", "Minute", "mins"]) expect((await change(unit)).status, unit).toBe(200);
    expect(getOutcomes().goals[0]).toMatchObject({ total: 30, unit: "mins" });
    expect(sameUnit("glasses", "glass") && sameUnit("stories", "Story") && sameUnit("pgs", "pages")).toBe(true);
    expect(sameUnit("hours", "minutes") || sameUnit("page", "pageviews") || sameUnit("", "")).toBe(false);
  });

  it("checks old, untagged logs outside the visible week, including a removed id", () => {
    setTarget("run", { target: 60, unit: "minutes" });
    const history = logs({ "2026-09-01": { run: 30 } });
    store.saveTracking(history);
    expect(getOutcomes().goals[0]).toMatchObject({ total: 0, unitLocked: true });
    expect(() => setTarget("run", { target: 5, unit: "hours" })).toThrow(GoalUnitError);
    const patch = { goals: [{ ...saved("run"), target: 5, unit: "hours" }] };
    expect(() => mergeProfile(store.getProfile(), patch, history)).toThrow(GoalUnitError);
    const removed = mergeProfile(store.getProfile(), { remove: { goals: ["run"] } }, history).profile;
    expect(() => mergeProfile(removed, patch, history)).toThrow(/new goal id/);
    expect(mergeProfile(store.getProfile(), patch, {}).profile.goals?.[1].unit).toBe("hours");
  });

  it("allows a correction before the first number but refuses a stale draft with the old unit", async () => {
    setTarget("run", { target: 60, unit: "minutes" });
    setTarget("run", { target: 5, unit: "hours" });
    expect(getOutcomes().goals[0]).toMatchObject({ unit: "hours", unitLocked: false });
    expect((await post({ log: { goalId: "run", date: TODAY, amount: 30, unit: "minutes" } })).status).toBe(409);
    expect(store.getTracking()).toEqual({});
    logAmount("run", TODAY, 0.5, "hours");
    logAmount("run", TODAY, null, "hours");
    setTarget("run", { target: 90, unit: "minutes" });
    expect(getOutcomes().goals[0]).toMatchObject({ total: 0, unit: "minutes", unitLocked: false });
  });

  it("keeps an unlabeled number unlabeled while allowing a new target", () => {
    store.saveProfile({ ...profile, goals: [goal("run", { unit: undefined })] });
    logAmount("run", TODAY, 3);
    expect(() => setTarget("run", { target: 5, unit: "hours" })).toThrow(GoalUnitError);
    setTarget("run", { target: 5, unit: "" });
    expect(getOutcomes().goals[0]).toMatchObject({ total: 3, target: 5, unit: "", unitLocked: true });
  });

  it("lists the goals that take a number, and those that don't have one yet", () => {
    setTarget("run", { target: 20, unit: "km" });
    expect(measuredGoals()).toEqual([{ id: "run", title: "Run", unit: "km" }]);
    expect(getOutcomes().choices.map((c) => c.id)).toEqual(["book"]); // not the parked one
  });

  it("refuses what makes no sense, in words, and never with a 500", async () => {
    setTarget("run", { target: 20, unit: "km" });
    setTarget("book", { target: 10, unit: "pages" });
    const log = (over: object) => post({ log: { goalId: "run", date: TODAY, amount: 1, ...over } });
    const target = (over: object) => post({ target: { goalId: "run", target: 5, unit: "km", ...over } });
    const cases: [Promise<{ status: number; body: { error?: string } }>, number, RegExp][] = [
      [log({ amount: -1 }), 400, /from 0 to 1,000,000/],
      [log({ amount: 1.234 }), 400, /2 decimals/],
      [log({ amount: 1_000_001 }), 400, /1,000,000/],
      [log({ amount: "5" }), 400, /number/],
      [log({ amount: undefined }), 400, /amount/],
      [log({ date: addDays(TODAY, 1) }), 400, /hasn't come/],
      [log({ date: addDays(TODAY, -61) }), 400, /last 60 days/],
      [log({ date: "2026-02-31" }), 400, /real day/],
      [log({ date: 7 }), 400, /real day/],
      [log({ goalId: "nope" }), 404, /No such goal/],
      [log({ goalId: { a: 1 } }), 404, /No such goal/],
      [log({ goalId: "parked" }), 400, /isn't active/],
      [log({ goalId: "book", date: MON }), 400, /counts from 30 Dec/],
      [target({ target: 0 }), 400, /more than 0/],
      [target({ target: 1.234 }), 400, /2 decimals/],
      [target({ target: undefined }), 400, /target/],
      [target({ unit: "  " }), 400, /counting/],
      [target({ unit: 5 }), 400, /counting/],
      [target({ unit: "x".repeat(31) }), 400, /30 characters/],
      [target({ goalId: "nope" }), 404, /No such goal/],
      [post({}), 400, /required/],
      [post("null"), 400, /required/],
      [post("not json"), 400, /required/],
      [post({ log: 5 }), 400, /required/],
    ];
    for (const [sent, status, words] of cases) {
      const r = await sent;
      expect(r.status, String(words)).toBe(status);
      expect(r.body.error).toMatch(words);
    }
    expect((await GET(new Request("http://x/api/outcomes?date=soon"))).status).toBe(400);
    expect(store.getTracking()).toEqual({});
    expect(saved("run").target).toBe(20);
    expect((await log({ date: addDays(TODAY, -60) })).status).toBe(200);
    expect((await log({})).body).toMatchObject({ date: TODAY, open: true, goals: [{ id: "book" }, { id: "run", amount: 1 }] });
    expect((await (await GET(new Request(`http://x/api/outcomes?date=${addDays(TODAY, 1)}`))).json()).open).toBe(false);
  });

  it("reviews weekly and cumulative progress through the selected week's end, not the day being edited", async () => {
    const start = "2026-12-21";
    const end = "2026-12-27";
    const month = goal("month", { progressFrom: "2026-12-20", deadline: "2026-12-29" });
    const week = goal("week", { parentId: "month", horizon: "week" });
    const book = goal("book", { progressFrom: undefined, deadline: "2026-12-31" });
    store.saveProfile({ ...profile, goals: [month, week, book] });
    store.saveTracking(logs({ [start]: { week: 4 }, [end]: { book: 4 }, [TODAY]: { week: 6, book: 6 } }));
    const report = reviewFor(start);
    const r = await GET(new Request(`http://x/api/outcomes?reviewStart=${report.start}`));
    expect(await r.json()).toMatchObject({
      date: report.end,
      today: TODAY,
      open: true,
      goals: [
        { id: "month", total: 4, pace: "4 behind", state: "behind" }, // eight full days, even with no log on the last one
        { id: "week", total: 4, pace: "the week ended at 4 of 10 pages", state: "over" },
        { id: "book", total: 4, amount: 4 },
      ],
    });
    const edit = await GET(new Request(`http://x/api/outcomes?date=${end}`));
    expect(await edit.json()).toMatchObject({ date: end, goals: [{ total: 10, state: "done" }, { total: 4 }, { total: 10, amount: 4 }] });
    expect(getOutcomes({ reviewStart: MON })).toMatchObject({ date: TODAY, goals: [{ total: 10 }, { total: 6 }, { total: 10 }] });
    expect(getOutcomes(MON).goals[1]).toMatchObject({ total: 6, amount: 0 }); // the day's editor still counts the full week

    const chat = store.newChat("review", start);
    const check = () => {
      const text = liveContext(chat);
      expect(text).toContain(`as of ${report.end}`);
      expect(text).toContain(`(${report.start} to ${report.end}, a past week)`);
      expect(text).toContain("[month] (month): 4 of 10 pages since 2026-12-20, 4 behind");
      expect(text).toContain(`[week] (week): 4 of 10 pages week of ${start}`);
      expect(text).toContain("[book] (month): 4 of 10 pages");
      expect(text).not.toMatch(/(?:10|6) of 10 pages/);
    };
    check();
    expect(liveContext(store.newChat("replan"))).toContain("[week] (week): 6 of 10 pages this week");
    // A later turn still follows the report's dates, not the new preferred first day of the week.
    store.saveProfile({ ...store.getProfile(), weekStart: "sun" });
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    check();
  });

  it("keeps the earlier month but not an earlier week, and cuts off an ongoing review at local today", () => {
    store.saveProfile({ ...profile, goals: [goal("month"), goal("week", { horizon: "week", parentId: "month" })] });
    store.saveTracking(logs({ "2026-12-27": { week: 3 }, [TODAY]: { week: 2 }, "2026-12-31": { week: 5 } }));
    expect(getOutcomes({ reviewStart: MON })).toMatchObject({ date: TODAY, goals: [{ total: 5 }, { total: 2, amount: 2 }] });
  });

  it("rejects invalid or ambiguous review periods", async () => {
    for (const query of ["reviewStart=soon", "reviewStart=2027-01-01", `reviewStart=${MON}&date=${TODAY}`]) {
      expect((await GET(new Request(`http://x/api/outcomes?${query}`))).status).toBe(400);
    }
  });

  it("never changes the week's score", () => {
    markBlock(MON, "block:read", "half");
    setTarget("run", { target: 20, unit: "km" });
    const before = reviewFor();
    logAmount("run", MON, 5);
    logAmount("run", TODAY, 8);
    expect(reviewFor()).toEqual(before);
    expect(before.score).toBe(50);
  });

  it("removing the number keeps the logs, and the goals above still count them", () => {
    setTarget("book", { target: 40, unit: "pages" });
    store.saveProfile(mergeProfile(store.getProfile(), { goals: [{ id: "bit", horizon: "week", title: "Ten pages", parentId: "book", target: 10, unit: "pages" }] }).profile);
    logAmount("bit", TODAY, 4);
    const logged = store.getTracking();
    setTarget("bit", null);
    expect(store.getTracking()).toEqual(logged);
    expect([saved("bit").target, saved("bit").progressFrom]).toEqual([undefined, undefined]);
    expect(getOutcomes().goals).toMatchObject([{ id: "book", total: 4, loggable: true, unitLocked: false }]);
    expect(() => setTarget("bit", { target: 5, unit: "chapters" })).toThrow(GoalUnitError);
    setTarget("bit", { target: 5, unit: "Pages" });
    expect(getOutcomes().goals.map((g) => g.total)).toEqual([4, 4]);
  });

  it("Start fresh with the marks clears the logs; undo brings them back", () => {
    setTarget("run", { target: 20, unit: "km" });
    logAmount("run", TODAY, 5);
    startFresh({});
    expect(getOutcomes().goals[0].total).toBe(5); // marks not chosen: kept
    startFresh({ tracking: true }, new Date("2026-12-29T13:00:00Z"));
    expect(store.getTracking()).toEqual({});
    expect(getOutcomes().goals[0].total).toBe(0);
    undoFresh();
    expect(getOutcomes().goals[0].total).toBe(5);
  });
});
