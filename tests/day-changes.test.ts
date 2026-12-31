// One-day changes: moving, letting go, adding, lighter days and "Rescue my day". The rules (pure),
// then the server side: preview, apply, undo, every week, and what a new plan does to them.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "lh-days-"));
  process.env.LIFEHARNESS_DATA_DIR = dir;
});
import { addBlock, applyDayChange, clearDay, dropBlock, moveBlock, rescueDay, sizeDay, type DayInput } from "@/src/core/day-changes";
import { buildWeek } from "@/src/core/scheduler";
import { addDays, fmt } from "@/src/core/time";
import type { BlockSpec, DaySchedule, Mark, Plan, Profile } from "@/src/core/types";
import { REMINDER_DEFAULTS, remindersFor } from "@/src/core/reminders";
import { runCommand } from "@/src/server/command";
import { applyChange, lifeChanged, planChange, planChanged, previewId } from "@/src/server/day-changes";
import { execProposePlan, execUpdateProfile } from "@/src/server/tools";
import { logAmount } from "@/src/server/outcomes";
import { adoptProposal } from "@/src/server/plans";
import { reviewFor } from "@/src/server/insights";
import { followProfile, scheduleDay, scheduleWeek } from "@/src/server/schedule";
import { nowState, startFocus, stopFocus } from "@/src/server/focus";
import * as store from "@/src/server/store";
import { undoLast } from "@/src/server/undo";
import { markBlock } from "@/src/server/track";
import { undoFresh, startFresh } from "@/src/server/fresh";

afterAll(() => fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true }));

const MON = "2026-12-28";
const profile: Profile = {
  timezone: "UTC",
  weekStart: "mon",
  sleep: { bed: "22:00", wake: "06:00" },
  fixed: [{ id: "class", title: "Class", days: ["mon"], start: "12:00", end: "13:00", category: "class", travelMin: 15 }],
};
const specs: BlockSpec[] = [
  { id: "code", title: "Coding", category: "deep", durationMin: 90, earliest: "08:00", latest: "09:30", core: true, priority: 1 },
  { id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "10:00", latest: "11:00", priority: 2 },
  { id: "walk", title: "Walk", category: "health", durationMin: 40, earliest: "17:00", latest: "17:40", priority: 3 },
  { id: "plan", title: "Plan tomorrow", category: "admin", durationMin: 20, earliest: "21:30", latest: "21:50", core: true },
];
const monday = (): DaySchedule => buildWeek({ snapshot: profile, plan: { version: 1, blocks: specs } }, MON).days[0];
const input = (from = 0, over: Partial<DayInput> = {}): DayInput => ({ base: monday(), day: monday(), from, specs, at: "2026-12-28T00:00:00Z", ...over });
const at = (d: DaySchedule, id: string) => {
  const b = d.blocks.find((x) => x.key === id || x.key === `block:${id}`);
  return b ? `${fmt(b.start)}-${fmt(b.end)}` : null;
};
const mark = (status: Mark["status"]): Mark => ({ status, at: "", title: "", core: true, category: "deep" });

describe("changing one day (rules)", () => {
  it("moves a block; what stood there makes room; the stored change reproduces the day", () => {
    const p = moveBlock(input(), "block:read", 480);
    expect(at(p.day, "read")).toBe("08:00-09:00");
    expect(at(p.day, "code")).toBe("09:00-10:30"); // nearest free time to its own
    expect(p.effects.map((e) => `${e.title} ${e.kind}`)).toEqual(["Reading moved", "Coding moved"]);
    expect(applyDayChange(monday(), JSON.parse(JSON.stringify(p.change)))).toEqual(p.day);
    // and back again: no difference from the plan is stored
    const back = moveBlock({ ...input(), day: p.day }, "block:code", 480);
    expect(moveBlock({ ...input(), day: back.day }, "block:read", 600).change).toBeNull();
  });

  it("refuses to move onto a class, over something marked, or a marked block, and says what is free", () => {
    expect(() => moveBlock(input(), "block:read", 720)).toThrow(/Class \(12:00–13:00\).*nearest free time is 1[0-3]:/);
    expect(() => moveBlock(input(0, { marks: { "block:code": mark("done") } }), "block:read", 500)).toThrow(/overlaps Coding/);
    expect(() => moveBlock(input(0, { marks: { "block:read": mark("done") } }), "block:read", 900)).toThrow(/already marked/);
    expect(() => moveBlock(input(), "sleep:0", 900)).toThrow(/can't be moved/);
  });

  it("an appointment stays even over a class (with a warning) and pushes the plan's own blocks", () => {
    const visit = { key: "once:x", title: "Dentist", category: "personal" as const, start: 600, end: 740 };
    const p = addBlock(input(), visit, true);
    expect(at(p.day, "once:x")).toBe("10:00-12:20");
    expect(p.warnings.join()).toMatch(/Overlaps .*Class/);
    expect(p.day.blocks.find((b) => b.key === "block:read")!.start >= 740 || p.day.blocks.find((b) => b.key === "block:read")!.end <= 600).toBe(true);
    // a later move can't push the appointment away
    expect(() => moveBlock({ ...input(), day: p.day }, "block:walk", 610)).toThrow(/Dentist/);
  });

  it("letting a class go takes its travel too, and lists it", () => {
    const p = dropBlock(input(), "fixed:class");
    expect(p.day.blocks.some((b) => b.key.startsWith("travel:") || b.key === "fixed:class")).toBe(false);
    expect(p.day.letGo?.map((b) => b.title)).toEqual(["Class"]);
    const m = moveBlock(input(), "fixed:class", 840);
    expect(["travel:class:pre", "fixed:class", "travel:class:post"].map((k) => at(m.day, k))).toEqual(["13:45-14:00", "14:00-15:00", "15:00-15:15"]);
  });

  it("a lighter day shortens what is still to come; the usual size brings it back", () => {
    const p = sizeDay(input(590, { specs: specs.map((s) => (s.id === "walk" ? { ...s, minMin: 10 } : s)) }), "min");
    expect(at(p.day, "code")).toBe("08:00-09:30"); // over by now
    expect(at(p.day, "read")).toBe("10:00-10:30");
    expect(at(p.day, "walk")).toBe("17:00-17:10");
    expect(sizeDay({ ...input(590), day: p.day }, "normal").change).toBeNull();
    expect(at(sizeDay(input(590), "stretch").day, "read")).toBe("10:00-11:30");
  });

  it("clears a day but keeps the class and what is marked", () => {
    const p = clearDay(input(0, { marks: { "block:code": mark("done") } }));
    expect(p.day.blocks.filter((b) => b.source !== "sleep" && b.source !== "fixed").map((b) => b.key)).toEqual(["block:code"]);
  });
});

describe("rescue my day (rules)", () => {
  it("brings the missed blocks back, keeps the class and the marked, and touches nothing before now", () => {
    const p = rescueDay(input(14 * 60, { marks: { "block:read": mark("done") } }), "normal");
    const code = p.day.blocks.find((b) => b.key === "block:code")!;
    expect(code.start).toBeGreaterThanOrEqual(14 * 60 + 5);
    expect(code.end - code.start).toBe(90);
    expect(at(p.day, "read")).toBe("10:00-11:00"); // marked: stays
    expect(at(p.day, "plan")).toBe("21:30-21:50"); // still ahead: keeps its time
    expect(at(p.day, "fixed:class")).toBe("12:00-13:00");
    expect(p.day.warnings).toEqual([]);
  });

  it("shortens everything together before letting anything go, then lets the least important go", () => {
    const evening = rescueDay(input(19 * 60), "normal"); // 3 h left for 3.5 h of blocks
    const lens = evening.day.blocks.filter((b) => b.source === "block").map((b) => b.end - b.start);
    expect(lens).toHaveLength(4);
    expect(lens.reduce((a, b) => a + b)).toBeLessThanOrEqual(0.7 * 180);
    const late = rescueDay(input(20 * 60 + 50), "normal"); // about an hour
    expect(late.day.blocks.find((b) => b.key === "block:code")).toBeTruthy(); // core
    expect(late.day.letGo?.map((b) => b.title)).toContain("Walk");
    expect(late.day.blocks.filter((b) => b.source === "block").every((b) => b.start >= 20 * 60 + 50 && b.end <= 22 * 60)).toBe(true);
  });

  it("low energy uses the small versions; the block being focused on is left alone", () => {
    const low = rescueDay(input(14 * 60), "low");
    const code = low.day.blocks.find((b) => b.key === "block:code")!;
    expect(code.end - code.start).toBe(45);
    const kept = rescueDay(input(8 * 60 + 30, { keep: ["block:code"] }), "low");
    expect(at(kept.day, "code")).toBe("08:00-09:30");
  });

  it("never overlaps, whatever the time and energy", () => {
    for (let now = 360; now < 1310; now += 35)
      for (const e of ["low", "normal", "high"] as const) {
        const p = rescueDay(input(now), e);
        expect(p.day.warnings, `${fmt(now)} ${e}`).toEqual([]);
        expect(applyDayChange(monday(), p.change)).toEqual(p.day);
      }
  });
});

// ---- the server ----------------------------------------------------------------------------------------
const noon = (date: string, hm = "12:00") => new Date(`${date}T${hm}:00Z`);
const plan = (over: Partial<Plan> = {}): Plan => ({ version: 1, createdAt: "2026-12-01T00:00:00Z", adoptedAt: "2026-12-01T00:00:00Z", approach: "", goals: [], blocks: specs, snapshot: structuredClone(profile), ...over });

describe("changing one day (saved)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: noon(MON, "09:45") });
    store.saveProfile(structuredClone(profile));
    store.savePlans([plan()]);
    store.saveTracking({});
    store.saveDayChanges({});
    store.writeJson("undo.json", []);
    store.writeJson("focus.json", null);
  });
  afterAll(() => vi.useRealTimers());

  it("a preview saves nothing; applying shows everywhere; undo restores", () => {
    planChange({ do: "move", date: MON, key: "block:read", start: 600 + 240 });
    expect(store.getDayChanges()).toEqual({});
    const done = applyChange({ do: "move", date: MON, key: "block:read", start: 840, end: 870 });
    expect(at(scheduleWeek().days[0], "read")).toBe("14:00-14:30");
    expect(at(scheduleWeek().days[1], "read")).toBe("10:00-11:00"); // only that day
    markBlock(MON, "block:read", "done");
    expect(store.getTracking()[MON]["block:read"]).toMatchObject({ start: 840, min: 30, fullMin: 60 });
    markBlock(MON, "block:read", null);
    expect(undoLast("nope")).toBeNull();
    expect(undoLast(done.undo.id)?.label).toMatch(/Reading/);
    expect(at(scheduleWeek().days[0], "read")).toBe("10:00-11:00");
  });

  it("moves to another day, and pauses a block over several days in one undo step", () => {
    const tue = addDays(MON, 1);
    applyChange({ do: "drop", date: tue, key: "block:read" });
    applyChange({ do: "move", date: MON, key: "block:read", toDate: tue, start: 900 });
    expect([at(scheduleDay(MON).day, "read"), at(scheduleDay(tue).day, "read")]).toEqual([null, "15:00-16:00"]);
    markBlock(MON, "block:walk", "done");
    const p = applyChange({ do: "drop", date: MON, key: "block:walk", until: addDays(MON, 6) });
    expect(p.days).toHaveLength(6); // Monday's is already marked
    undoLast();
    expect(at(scheduleDay(tue).day, "walk")).toBe("17:00-17:40");
    expect(() => planChange({ do: "drop", date: addDays(MON, -1), key: "block:walk" })).toThrow(/Past days/);
  });

  it("every week: a new version from today with the chosen time; past days and undo intact", () => {
    vi.setSystemTime(noon(addDays(MON, 2)));
    const wed = addDays(MON, 2);
    const p = applyChange({ do: "move", date: wed, key: "block:read", start: 900, every: true });
    expect(p.plan?.version).toBe(2);
    expect(at(scheduleDay(MON).day, "read")).toBe("10:00-11:00");
    expect(at(scheduleDay(addDays(wed, 7)).day, "read")).toBe("15:00-16:00");
    expect(scheduleDay(wed).day.blocks.find((b) => b.key === "block:code")?.early).toBeUndefined(); // the plan before had it: still asked
    undoLast();
    expect(store.getPlans()).toHaveLength(1);
    expect(() => planChange({ do: "move", date: addDays(MON, 7), key: "block:read", start: 720, every: true })).toThrow(/Class is there/);
  });

  it("a new plan drops one-day moves from today on, but keeps appointments and past days; undoing a fresh start brings them back", () => {
    applyChange({ do: "add", date: addDays(MON, 1), title: "Dentist", start: 900, end: 960 });
    applyChange({ do: "move", date: addDays(MON, 1), key: "block:read", start: 1080 });
    startFresh({});
    expect(store.getDayChanges()[addDays(MON, 1)]).toMatchObject({ added: [{ title: "Dentist" }] });
    expect(store.getDayChanges()[addDays(MON, 1)].moved).toBeUndefined();
    undoFresh();
    expect(store.getDayChanges()[addDays(MON, 1)].moved).toEqual({ "block:read": { start: 1080, end: 1140 } });
    planChanged("2027-01-01");
    expect(store.getDayChanges()[addDays(MON, 1)].moved).toBeDefined(); // past by then
  });
});

describe("the plan follows real life", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: noon(addDays(MON, 1)) });
    store.saveProfile(structuredClone(profile));
    store.savePlans([plan()]);
    store.saveTracking({});
    store.saveDayChanges({});
  });
  afterAll(() => vi.useRealTimers());

  it("a new exam or bedtime shows from today on, without a re-plan; earlier days don't change", () => {
    const thu = addDays(MON, 3);
    store.saveProfile({ ...profile, sleep: { bed: "21:00", wake: "05:00" }, fixed: [...profile.fixed!, { id: "exam", title: "Exam", days: ["thu"], start: "10:00", end: "12:00", from: thu, until: thu }] });
    expect(followProfile()).toBe(true);
    expect(followProfile()).toBe(false); // nothing new
    const w = scheduleWeek();
    expect(at(w.days[3], "fixed:exam")).toBe("10:00-12:00");
    expect(w.days.map((d) => d.wake)).toEqual([360, 300, 300, 300, 300, 300, 300]);
    store.saveProfile({ ...profile, sleep: { bed: "23:00", wake: "07:00" } });
    followProfile();
    expect(store.getPlans()[0].updates).toHaveLength(1); // one a day
    expect(store.getPlans()).toHaveLength(1);
  });

  it("changing the first day of the week moves nothing", () => {
    const days = (start?: string) => Object.fromEntries(scheduleWeek(start).days.map((d) => [d.date, d.blocks.map((b) => `${b.key} ${b.start}`)]));
    store.savePlans([plan({ blocks: [...specs, { id: "run", title: "Run", category: "health", durationMin: 45, days: ["sat", "mon", "wed"] }, { id: "swim", title: "Swim", category: "health", durationMin: 30, timesPerWeek: 2 }] })]);
    const before = { ...days(MON), ...days(addDays(MON, 7)) };
    store.saveProfile({ ...profile, weekStart: "sat" });
    const past = scheduleWeek(addDays(MON, -2));
    expect(past.days[2].blocks.map((b) => `${b.key} ${b.start}`)).toEqual(before[MON]);
    expect(past.unplaced).toEqual([]);
    expect(lifeChanged()).toBe(false); // changing a display preference isn't a change to the plan
    const after = { ...days(addDays(MON, -2)), ...days(addDays(MON, 5)), ...days(addDays(MON, 12)) };
    for (const date of Object.keys(before)) expect(after[date], date).toEqual(before[date]);
    const swim = () => scheduleWeek(addDays(MON, 7)).days.filter((d) => d.blocks.some((b) => b.key === "block:swim")).map((d) => d.day);
    expect(swim()).toEqual(["tue", "fri"]);
    store.saveProfile({ ...profile, weekStart: "sat", sleep: { bed: "22:30", wake: "06:00" } });
    expect(lifeChanged()).toBe(true);
    expect(swim()).toEqual(["tue", "fri"]);
    applyChange({ do: "move", date: addDays(MON, 7), key: "block:read", start: 900, every: true });
    expect(swim()).toEqual(["tue", "fri"]);
    for (const d of scheduleWeek().days) expect(d.blocks.some((b) => b.key === "block:run"), d.date).toBe(["sat", "mon", "wed"].includes(d.day));
  });

  it("the day a first plan is adopted, what had already started isn't asked about", () => {
    store.savePlans([]);
    const c = store.newChat("onboarding");
    c.proposal = { toolCallId: "t", proposedAt: "", approach: "", goals: [], blocks: specs, preview: scheduleWeek() };
    store.saveChat(c);
    adoptProposal(c.id);
    expect(nowState().unmarked).toEqual([]);
    expect(reviewFor(MON).unmarked).toBe(0);
    const tue = addDays(MON, 1);
    markBlock(tue, "block:code", "done"); // done anyway? it counts
    expect(reviewFor(MON).marked).toBe(1);
    vi.setSystemTime(noon(tue, "18:00"));
    expect(nowState().unmarked.map((u) => u.title)).toEqual(["Walk"]);
  });
});

// Each of these was a real bug, found by a reviewer before the release.
describe("found by trying to break it", () => {
  const read = specs[1];
  const at4 = { ...read, earliest: "16:00", latest: "17:00" };
  const withRead = [specs[0], at4, { id: "lunch", title: "Lunch", category: "routine", durationMin: 30, earliest: "13:00", latest: "14:00" } as BlockSpec];
  const [tue, thu] = [addDays(MON, 1), addDays(MON, 3)];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: noon(MON, "07:00") });
    store.saveProfile(structuredClone(profile));
    store.savePlans([plan({ blocks: structuredClone(withRead) })]);
    store.saveTracking({});
    store.saveDayChanges({});
    store.writeJson("undo.json", []);
    store.writeJson("focus.json", null);
  });
  afterAll(() => vi.useRealTimers());
  const day = (d: string) => scheduleDay(d).day;
  const exam = () => execUpdateProfile({ fixed: [{ id: "exam", title: "Exam", days: ["thu"], start: "18:00", end: "19:00", from: thu, until: thu }] });

  it("Undo only takes back today's changes, never what came after them", async () => {
    applyChange({ do: "move", date: MON, key: "block:read", start: 1080, every: true });
    vi.setSystemTime(noon(tue, "08:00"));
    expect(undoLast()).toBeNull(); // yesterday's
    expect(at(day(MON), "read")).toBe("18:00-19:00");
    applyChange({ do: "move", date: thu, key: "block:code", start: 600 });
    await exam();
    expect(undoLast()).toBeNull(); // the exam came after
    const skipped = runCommand({ kind: "mark", date: tue, key: "block:read", status: "skip" });
    vi.setSystemTime(noon(tue, "09:00"));
    markBlock(tue, "block:read", "done");
    undoLast(skipped.undo!);
    expect(store.getTracking()[tue]["block:read"].status).toBe("done"); // marked again since
  });

  it("a moved block is announced again, at its new time; an appointment has no mark buttons", () => {
    const ids = () => remindersFor([day(MON)], {}, REMINDER_DEFAULTS, "UTC", new Date()).filter((r) => r.kind === "start");
    const before = ids().find((r) => r.title === "Coding")!;
    applyChange({ do: "move", date: MON, key: "block:code", start: 1110 });
    expect(ids().map((r) => r.id)).not.toContain(before.id);
    applyChange({ do: "add", date: MON, title: "Dentist", start: 1300, end: 1310 });
    expect(ids().find((r) => r.title === "Dentist")?.block).toBeUndefined();
  });

  it("the coach can't choose an exact time itself, but takes one from the person's words", () => {
    const chat = store.newChat("replan");
    const propose = () => execProposePlan(chat, "pin", { approach: "", goals: [], blocks: [{ ...at4, at: "15:35" }] });
    chat.messages.push({ role: "user", content: "Could Reading move later? I have 15 pages left and 35 minutes.", timestamp: Date.now() });
    expect(propose().isError).toBe(true);
    expect(chat.proposal).toBeNull();
    for (const content of ["I'd like to read at 3:35pm, please", "la lecture à 15h35", "القراءة الساعة 15:35"]) {
      const said = store.newChat("replan");
      said.messages.push({ role: "user", content, timestamp: Date.now() });
      expect(execProposePlan(said, "pin", { approach: "", goals: [], blocks: [{ ...at4, at: "15:35" }] }).isError, content).toBeFalsy();
    }
    chat.answers.q = { other: "15:35 works" };
    expect(propose().isError).toBeFalsy();
    store.saveChat(chat);
    const pinned = adoptProposal(chat.id);
    expect(pinned.blocks[0].at).toBe("15:35");
    const next = store.newChat("replan");
    const revise = (blocks: BlockSpec[]) => execProposePlan(next, "again", { approach: "", goals: [], blocks });
    expect(revise(pinned.blocks).isError).toBeFalsy();
    store.saveChat(next);
    expect(revise([{ ...pinned.blocks[0], title: "Read the atlas" }]).isError).toBeFalsy(); // renamed, still theirs
    expect(revise([{ ...pinned.blocks[0], at: "16:35" }]).isError).toBe(true);
    applyChange({ do: "move", key: "block:read", date: tue, start: 1080, every: true });
    expect(() => adoptProposal(next.id)).toThrow(/draft/);
  });

  it("the coach cannot relabel a logged goal, even through a proposal drafted before logging", async () => {
    const goal = { id: "study", title: "Study", horizon: "month" as const, target: 300, unit: "minutes" };
    const other = { ...goal, target: 5, unit: "hours" };
    store.saveProfile({ ...profile, goals: [goal] });
    const chat = store.newChat("replan");
    const propose = () => execProposePlan(chat, "unit", { approach: "", goals: [other], blocks: withRead });
    expect(propose().isError).toBeFalsy();
    store.saveChat(chat);
    logAmount(goal.id, MON, 30);
    await expect(execUpdateProfile({ goals: [other] })).rejects.toThrow(/unit/);
    expect(propose().isError).toBe(true);
    expect(() => adoptProposal(chat.id)).toThrow(/unit/);
    expect(store.getProfile().goals).toEqual([goal]);
    expect(store.getPlans()).toHaveLength(1);
  });

  it("a number logged during a city lookup still locks its unit", async () => {
    const goal = { id: "study", title: "Study", horizon: "month" as const, target: 300, unit: "minutes" };
    store.saveProfile({ ...profile, goals: [goal] });
    const lookup = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));
    try {
      const update = execUpdateProfile({ location: { city: "Paris" }, goals: [{ ...goal, unit: "hours" }] });
      logAmount(goal.id, MON, 30);
      await expect(update).rejects.toThrow(/unit/);
      expect(store.getProfile().goals).toEqual([goal]);
    } finally {
      lookup.mockRestore();
    }
  });

  it("a new weekly time, a new plan and a new exam make room on changed days", async () => {
    applyChange({ do: "add", date: thu, title: "Dentist", start: 1080, end: 1140 });
    applyChange({ do: "move", date: tue, key: "block:code", start: 1080 });
    applyChange({ do: "move", date: addDays(MON, 2), key: "block:read", start: 1080, every: true });
    for (const d of [tue, thu]) expect(day(d).warnings, d).toEqual([]);
    expect(at(day(tue), "code")).toBe("18:00-19:30"); // moved by hand: it stays, the other gives way
    applyChange({ do: "move", date: thu, key: "block:code", start: 1140 });
    await execUpdateProfile({ fixed: [{ id: "exam", title: "Exam", days: ["thu"], start: "19:00", end: "20:00", from: thu, until: thu }] });
    expect(day(thu).warnings).toEqual([]);
    expect(at(day(thu), "fixed:exam")).toBe("19:00-20:00");
  });

  it("“every week” leaves today as it is when the new time is over, or the block is marked", () => {
    vi.setSystemTime(noon(MON, "14:00"));
    applyChange({ do: "move", date: thu, key: "block:read", start: 600, every: true });
    expect(at(day(MON), "read")).toBe("16:00-17:00");
    expect(at(day(tue), "read")).toBe("10:00-11:00");
    expect(nowState().unmarked.filter((u) => u.date === MON).map((u) => u.title)).toEqual(["Coding", "Class"]);
    undoLast();
    markBlock(MON, "block:read", "done");
    applyChange({ do: "move", date: thu, key: "block:read", start: 1200, every: true });
    expect(at(day(MON), "read")).toBe("16:00-17:00");
  });

  it("weekly previews include actual appointments, other displaced work and today's exceptions", () => {
    applyChange({ do: "add", date: thu, title: "Dentist", start: 1080, end: 1140 });
    const action = { do: "move", date: thu, key: "block:read", start: 1080, every: true } as const;
    const before = store.getDayChanges();
    const p = planChange(action);
    expect(store.getPlans()).toHaveLength(1);
    expect(store.getDayChanges()).toEqual(before);
    const preview = p.days[0];
    expect(preview.day.blocks.some((b) => b.title === "Dentist")).toBe(true);
    expect(at(preview.day, "read")).toBe("17:00-18:00");
    expect(preview.effects.find((e) => e.key === action.key)?.to?.start).toBe(1020);
    expect(p.notes.join()).toContain("17:00–18:00");
    vi.setSystemTime(noon(MON, "07:01"));
    applyChange(action, previewId(p));
    expect(day(thu)).toEqual(preview.day);
    undoLast();
    expect(store.getDayChanges()).toEqual(before);
    vi.setSystemTime(noon(MON, "14:00"));
    const earlier = { ...action, date: MON, start: 600 };
    const keep = planChange(earlier);
    expect(at(keep.days[0].day, "read")).toBe("16:00-17:00");
    applyChange(earlier, previewId(keep));
    expect(day(MON)).toEqual(keep.days[0].day);
  });

  it("moving a morning pin later cannot pull a different block into the past", () => {
    store.savePlans([plan({ blocks: [
      { id: "code", title: "Coding", category: "deep", durationMin: 120, at: "06:00" },
      { id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "06:00", latest: "09:00" },
    ] })]);
    vi.setSystemTime(noon(MON, "07:30"));
    expect(at(day(MON), "read")).toBe("08:00-09:00");
    applyChange({ do: "move", date: tue, key: "block:code", start: 600, every: true });
    expect(at(day(MON), "code")).toBe("06:00-08:00");
    expect(at(day(MON), "read")).toBe("08:00-09:00");
    expect(day(MON).warnings).toEqual([]);
    expect(at(day(tue), "code")).toBe("10:00-12:00");
  });

  it("changing another day's override invalidates a weekly confirmation that would replace it", () => {
    const once = { do: "move", date: tue, key: "block:read", start: 900 } as const;
    const weekly = { ...once, date: thu, start: 1080, every: true };
    applyChange(once);
    const p = planChange(weekly);
    expect(p.notes.join()).toContain("15:00–16:00");
    const id = previewId(p);
    applyChange({ ...once, start: 1020 });
    expect(() => applyChange(weekly, id)).toThrow(/updated preview/);
    expect(at(day(tue), "read")).toBe("17:00-18:00");
  });

  it("a rescue can be read for a while; anything else that changes still stops it", () => {
    vi.setSystemTime(noon(MON, "18:01"));
    const rescue = { do: "rescue", energy: "normal" } as const;
    const seen = planChange(rescue);
    vi.setSystemTime(noon(MON, "18:12"));
    applyChange(rescue, previewId(seen));
    expect(day(MON)).toEqual(seen.days[0].day);
    undoLast();
    vi.setSystemTime(noon(MON, "18:13"));
    const old = previewId(planChange(rescue));
    vi.setSystemTime(noon(MON, "18:40"));
    expect(() => applyChange(rescue, old)).toThrow(/updated preview/); // too long ago
    const now = previewId(planChange(rescue));
    markBlock(MON, "block:read", "done");
    expect(() => applyChange(rescue, now)).toThrow(/updated preview/);
  });

  it("a confirmation never silently applies a different preview", () => {
    const action = { do: "move", date: thu, key: "block:read", start: 1080, every: true } as const;
    const old = previewId(planChange(action));
    const visit = { do: "add", date: thu, title: "Dentist", start: 1080, end: 1140 } as const;
    applyChange(visit, previewId(planChange(visit))); // generated ids don't cause false alarms
    expect(() => applyChange(action, old)).toThrow(/updated preview/);
    expect(store.getPlans()).toHaveLength(1);
    expect(at(day(thu), "read")).toBe("16:00-17:00");
  });

  it("reset returns two visitors from the same destination exactly once, and Undo puts both back", () => {
    store.savePlans([plan({ blocks: [specs[0], at4].map((b) => ({ ...b, days: ["mon"] })) })]);
    for (const [key, start] of [["block:code", 480], ["block:read", 960]] as const) applyChange({ do: "move", date: MON, toDate: tue, key, start });
    const moved = store.getDayChanges();
    const reset = applyChange({ do: "reset", date: MON });
    expect(reset.days.map((d) => d.date)).toEqual([MON, tue]);
    expect(reset.days[1].effects).toHaveLength(2);
    for (const id of ["code", "read"]) {
      expect(at(day(MON), id)).not.toBeNull();
      expect(at(day(tue), id)).toBeNull();
    }
    undoLast(reset.undo.id);
    expect(store.getDayChanges()).toEqual(moved);
  });

  it("a second occurrence cannot steal the return link of a dropped visitor", () => {
    const wed = addDays(MON, 2);
    store.savePlans([plan({ blocks: [{ ...at4, days: ["mon", "wed"] }] })]);
    const key = "block:read";
    const visit = { do: "move", key, date: MON, toDate: tue, start: 900 } as const;
    applyChange(visit);
    applyChange({ do: "drop", date: tue, key });
    expect(() => applyChange({ ...visit, date: wed })).toThrow(/Bring it back/);
    applyChange({ do: "restore", date: MON, key });
    expect(at(day(MON), "read")).toBe("16:00-17:00");
    applyChange({ ...visit, date: wed });
    expect(at(day(tue), "read")).toBe("15:00-16:00");
    expect(day(wed).letGo).toMatchObject([{ movedTo: tue }]);
  });

  it("returning to a dropped occurrence doesn't duplicate it when the visitor goes home", () => {
    applyChange({ do: "drop", date: tue, key: "block:read" });
    applyChange({ do: "move", date: MON, toDate: tue, key: "block:read", start: 900 });
    applyChange({ do: "reset", date: MON });
    expect(at(day(MON), "read")).toBe("16:00-17:00");
    expect(at(day(tue), "read")).toBeNull();
  });

  it("Undo never strands a mark or a focus session on the day a block visited", () => {
    store.savePlans([plan({ blocks: [{ ...at4, days: ["tue"] }] })]);
    const key = "block:read";
    const move = applyChange({ do: "move", date: tue, toDate: MON, key, start: 420 });
    const during = store.getDayChanges();
    const f = startFocus(MON, key);
    expect(() => applyChange({ do: "drop", date: MON, key })).toThrow(/focusing/);
    expect(() => applyChange({ do: "move", date: MON, key, start: 480 })).toThrow(/focusing/);
    expect(undoLast(move.undo.id)).toBeNull();
    expect(stopFocus("done", f.id).marked).toBe("done");
    expect(undoLast(move.undo.id)).toBeNull();
    expect(store.getDayChanges()).toEqual(during);
    markBlock(MON, key, null);
    expect(undoLast(move.undo.id)).not.toBeNull();
    expect(at(day(MON), "read")).toBeNull();
    expect(at(day(tue), "read")).toBe("16:00-17:00");
  });

  it("a lighter day doesn't make every week lighter", () => {
    applyChange({ do: "size", date: MON, size: "min" });
    applyChange({ do: "move", date: MON, key: "block:code", start: 600, end: 645, every: true }); // as dragged, 45 min today
    expect(store.getPlans().at(-1)!.blocks[0].durationMin).toBe(90);
  });

  it("rescue doesn't serve lunch again in the evening", () => {
    vi.setSystemTime(noon(MON, "18:00"));
    const p = planChange({ do: "rescue", energy: "normal" }).days[0];
    expect(p.effects.map((e) => e.title).sort()).toEqual(["Coding", "Reading"]);
    expect(at(p.day, "lunch")).toBe("13:15-13:45");
  });

  it("a block moved to another day can't get lost on the way back", () => {
    applyChange({ do: "drop", date: tue, key: "block:read" });
    applyChange({ do: "move", date: MON, key: "block:read", toDate: tue, start: 1200 });
    expect(day(MON).letGo).toMatchObject([{ title: "Reading", movedTo: tue }]);
    applyChange({ do: "drop", date: tue, key: "block:read" });
    expect(day(tue).letGo?.map((b) => b.title)).toEqual(["Reading"]);
    applyChange({ do: "restore", date: tue, key: "block:read" });
    expect(day(tue).blocks.some((b) => b.key === "block:read")).toBe(true);
    applyChange({ do: "reset", date: MON }); // it comes home, and isn't on both days
    expect(at(day(MON), "read")).toBe("16:00-17:00");
    // …unless it was done over there
    store.saveDayChanges({});
    const sat = addDays(MON, 5);
    store.savePlans([plan({ blocks: [{ ...at4, days: ["mon"] }] })]);
    applyChange({ do: "move", date: MON, key: "block:read", toDate: sat, start: 600 });
    applyChange({ do: "move", date: sat, key: "block:read", toDate: thu, start: 660 }); // and on again
    expect([at(day(MON), "read"), at(day(sat), "read"), at(day(thu), "read")]).toEqual([null, null, "11:00-12:00"]);
    expect(day(MON).letGo).toMatchObject([{ movedTo: thu }]);
    applyChange({ do: "restore", date: MON, key: "block:read" });
    expect([at(day(MON), "read"), at(day(thu), "read")]).toEqual(["16:00-17:00", null]);
  });

  it("a class moves with its travel, and the plan makes room for both", () => {
    const p = planChange({ do: "move", date: MON, key: "fixed:class", start: 900 }).days[0];
    expect(p.day.warnings).toEqual([]);
    expect(at(p.day, "read")).toBe("16:15-17:15");
    applyChange({ do: "drop", date: MON, key: "fixed:class" });
    applyChange({ do: "move", date: MON, key: "block:code", start: 720 });
    applyChange({ do: "restore", date: MON, key: "fixed:class" });
    expect(at(day(MON), "fixed:class")).toBe("12:00-13:00");
    expect(day(MON).warnings).toEqual([]);
  });

  it("flying west doesn't rewrite the day before a plan was adopted", () => {
    const fri = "2026-12-25";
    store.savePlans([plan({ blocks: [specs[0]] }), plan({ version: 2, adoptedAt: `${fri}T03:00:00Z`, blocks: [at4], snapshot: { ...profile, timezone: "Asia/Dubai" } })]);
    store.saveProfile({ ...profile, timezone: "Asia/Dubai" });
    const eve = () => [scheduleDay("2026-12-24").day.planVersion, scheduleDay(fri).day.planVersion];
    expect(eve()).toEqual([1, 2]);
    store.saveProfile({ ...profile, timezone: "America/Los_Angeles" });
    expect(eve()).toEqual([1, 2]);
  });

  it("random changes never overlap the plan's blocks, lose one, or fail to undo", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const faith: Profile = { ...profile, timezone: "Africa/Cairo", location: { city: "Cairo", lat: 30.04, lon: 31.24 }, faith: { enabled: true, prayers: { method: "Egyptian" } } };
    store.saveProfile(faith);
    store.savePlans([plan({ blocks: [...withRead, specs[2], specs[3]], snapshot: faith })]);
    const keys = ["block:code", "block:read", "block:walk", "block:plan", "fixed:class"];
    let done = 0;
    for (let n = 0; n < 120; n++) {
      vi.setSystemTime(noon(MON, `${String(4 + rnd(15)).padStart(2, "0")}:${String(rnd(60)).padStart(2, "0")}`));
      const date = [MON, MON, tue][rnd(3)];
      const key = keys[rnd(5)];
      const a = [
        { do: "move", date, key, start: rnd(280) * 5 },
        { do: "drop", date, key },
        { do: "restore", date, key },
        { do: "size", date, size: ["min", "normal", "stretch"][rnd(3)] },
        { do: "rescue", energy: ["low", "normal", "high"][rnd(3)] },
        { do: "reset", date },
      ][rnd(6)] as Parameters<typeof applyChange>[0];
      const before = store.getDayChanges();
      let r;
      try {
        r = applyChange(a);
      } catch (e) {
        expect((e as Error).name === "Error" && (e as Error).message.length > 5, String(e)).toBe(true); // refused, in words
        continue;
      }
      done++;
      for (const p of r.days) {
        const d = day(p.date);
        expect(d.blocks, JSON.stringify(a)).toEqual(p.day.blocks);
        const own = d.blocks.filter((b) => b.key.startsWith("block:"));
        for (const b of own) for (const x of d.blocks) if (x !== b && x.source !== "sleep") expect(b.start < x.end && x.start < b.end, `${JSON.stringify(a)}: ${b.key} over ${x.key}`).toBe(false);
        expect([...d.blocks, ...(d.letGo ?? [])].map((b) => b.key)).toEqual(expect.arrayContaining(scheduleDay(p.date).base.blocks.filter((b) => !b.key.startsWith("travel:")).map((b) => b.key)));
        expect(d.blocks.every((b) => b.start >= 0 && b.end <= 1440 && b.end > b.start)).toBe(true);
      }
      if (rnd(3) === 0) {
        undoLast();
        expect(store.getDayChanges()).toEqual(before);
      }
    }
    expect(done).toBeGreaterThan(50);
  }, 60_000);
});
