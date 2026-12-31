// Quick start (a first week from a form, no AI) and the example week on /demo.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "lh-quick-"));
  process.env.LIFEHARNESS_DATA_DIR = dir;
});
import { POST } from "@/app/api/quick-start/route";
import { applyDayChange, effectText, rescueDay, type DayInput } from "@/src/core/day-changes";
import { DEMO_NOW, demoWeek } from "@/src/core/demo";
import { quickPlan, readQuickStart, type QuickStartInput } from "@/src/core/quick-start";
import { validateBlocks } from "@/src/core/scheduler";
import { addDays, fmt } from "@/src/core/time";
import type { Plan, Profile } from "@/src/core/types";
import { startFresh } from "@/src/server/fresh";
import { scheduleWeek } from "@/src/server/schedule";
import * as store from "@/src/server/store";

const DIR = process.env.LIFEHARNESS_DATA_DIR!;
afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(DIR, { recursive: true, force: true });
});

const form = (over: Partial<QuickStartInput> = {}): QuickStartInput => ({
  items: [
    { title: "Read", category: "learn", minutes: 30, timesPerWeek: 7, part: "evening" },
    { title: "Study for the exam", category: "deep", minutes: 60, timesPerWeek: 5, part: "morning" },
    { title: "Swim", category: "health", minutes: 45, days: ["sat", "tue"], part: "any" },
  ],
  main: 1,
  sleep: { bed: "23:00", wake: "06:30" },
  fixed: [{ title: "Work", days: ["mon", "tue", "wed", "thu", "fri"], start: "09:00", end: "17:00" }],
  timezone: "Europe/Paris",
  weekStart: "mon",
  ...over,
});
const send = async (input: unknown, apply = false) => {
  const r = await POST(new Request("http://localhost/api/quick-start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input, apply }) }));
  return { status: r.status, body: await r.json() };
};
const solid = (days: ReturnType<typeof scheduleWeek>["days"]) => days.map((d) => d.blocks.filter((b) => !b.overlay));
const overlapping = (days: ReturnType<typeof scheduleWeek>["days"]) => solid(days).flatMap((bs) => bs.filter((b, i) => i > 0 && b.start < bs[i - 1].end).map((b) => b.title));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T09:00:00Z") }); // a Wednesday
  for (const f of ["profile.json", "plans.json", "day-changes.json"]) fs.rmSync(`${DIR}/${f}`, { force: true });
});

describe("quick start", () => {
  it("a dry run shows the week and saves nothing", async () => {
    const { status, body } = await send(form());
    expect(status).toBe(200);
    expect(body).toMatchObject({ applied: false, today: "2026-12-30", lookUp: null });
    expect(body.week.unplaced).toEqual([]);
    expect(body.profile).toBeUndefined();
    expect(fs.existsSync(`${DIR}/profile.json`) || fs.existsSync(`${DIR}/plans.json`)).toBe(false);
  });

  it("adopts one normal plan version with the expected blocks, goals and life map", async () => {
    const { status, body } = await send(form(), true);
    expect(status).toBe(200);
    const plans = store.getPlans();
    expect(plans).toHaveLength(1);
    expect(plans[0]).toMatchObject({ version: 1, adoptedAt: "2026-12-30T09:00:00.000Z", snapshot: { timezone: "Europe/Paris", weekStart: "mon", sleep: { bed: "23:00", wake: "06:30" } } });
    expect(body.plan).toEqual(plans[0]);
    const { blocks, goals } = plans[0];
    expect(blocks.map((b) => [b.id, b.durationMin, b.minMin, !!b.core])).toEqual([
      ["read", 30, 15, false],
      ["study-for-the-exam", 60, 30, true],
      ["swim", 45, 25, false],
      ["plan-tomorrow", 10, 5, false],
      ["weekly-review", 30, 15, false],
    ]);
    expect(blocks[1]).toMatchObject({ window: "morning", timesPerWeek: 5, priority: 1, goalId: "study-for-the-exam" });
    expect(blocks[4].days).toEqual(["sun"]); // the last day of their week
    expect(goals.map((g) => [g.horizon, g.measure])).toEqual([
      ["month", "30 minutes every day, for a month"],
      ["month", "60 minutes 5 times a week, for a month"],
      ["month", "45 minutes on Tuesday and Saturday, for a month"],
    ]);
    expect(validateBlocks(blocks, ["work"], goals.map((g) => g.id))).toEqual([]);
    const p = store.getProfile();
    expect(p.goals).toEqual(goals);
    expect(p.fixed?.map((f) => f.id)).toEqual(["work"]);
    expect([p.goalsConfirmed, p.fixedConfirmed, p.faith]).toEqual([undefined, undefined, undefined]); // the interview still asks
    // On the pages: every session placed, nothing on top of anything else, no first block at the alarm.
    const w = scheduleWeek();
    expect(w.unplaced).toEqual([]);
    expect(overlapping(w.days)).toEqual([]);
    expect(w.days.flatMap((d) => d.blocks).filter((b) => b.source === "block").every((b) => b.start >= 7 * 60)).toBe(true);
  });

  it("does not reuse an id with amounts from a removed goal", async () => {
    const history = { "2026-12-28": { "goal:read": { status: "done", at: "", category: "routine", core: false, title: "Old book", amount: 30 } } } as const;
    store.saveTracking(history);
    try {
      const { body } = await send(form(), true);
      expect(body.plan.goals[0].id).toBe("read-2");
      expect(store.getTracking()).toEqual(history);
    } finally {
      store.saveTracking({});
    }
  });

  it("a double click makes one version; an active plan is refused, dry run too", async () => {
    const both = await Promise.all([send(form(), true), send(form(), true)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(store.getPlans()).toHaveLength(1);
    expect(store.getProfile().goals).toHaveLength(3);
    const again = await send(form());
    expect(again).toMatchObject({ status: 409, body: { error: expect.stringMatching(/already have a plan/) } });
  });

  it("after Start fresh it adds to the life map and overwrites nothing", async () => {
    const life: Profile = {
      timezone: "Africa/Cairo",
      weekStart: "sat",
      values: [{ name: "Family" }],
      goals: [
        { id: "read", horizon: "year", title: "Read twelve books", measure: "One a month", status: "active" },
        { id: "pool", horizon: "month", title: "swim", measure: "Two lengths", status: "active" },
      ],
      goalsConfirmed: true,
      sleep: { bed: "22:00", wake: "05:30", override: { days: ["fri"], wake: "08:00" } },
      fixed: [
        { id: "work", title: "Clinic", days: ["sun"], start: "10:00", end: "14:00" },
        { id: "w2", title: "Work", days: ["mon", "tue", "wed", "thu", "fri"], start: "09:00", end: "17:00" },
      ],
    };
    store.saveProfile(structuredClone(life));
    store.savePlans([{ version: 1, createdAt: "", adoptedAt: "2026-12-01T00:00:00Z", approach: "", goals: [], blocks: [] } as Plan]);
    startFresh({});
    const { sleep: _s, timezone: _t, weekStart: _w, ...rest } = form();
    const choir = { title: "Choir", days: ["thu" as const], start: "19:00", end: "20:00", category: "relationships" as const };
    expect((await send({ ...rest, fixed: [...rest.fixed!, choir] }, true)).status).toBe(200);
    const p = store.getProfile();
    expect(p).toMatchObject({ timezone: life.timezone, weekStart: "sat", values: life.values, sleep: life.sleep, goalsConfirmed: true });
    expect(p.goals?.slice(0, 2)).toEqual(life.goals);
    expect(p.goals?.slice(2).map((g) => g.id)).toEqual(["read-2", "study-for-the-exam"]); // "swim" was there already
    expect(p.fixed?.slice(0, 2)).toEqual(life.fixed);
    expect(p.fixed?.slice(2).map((f) => f.title)).toEqual(["Choir"]); // the same "Work" isn't added twice
    const plan = store.currentPlan()!;
    expect(plan.version).toBe(3);
    expect(plan.blocks.find((b) => b.title === "Swim")?.goalId).toBe("pool");
  });

  it("says what doesn't fit, and which commitments clash", async () => {
    const { body } = await send(
      form({
        items: [{ title: "Long lunch", category: "personal", minutes: 120, days: ["mon"], part: "midday" }],
        main: 0,
        fixed: [
          { title: "Work", days: ["mon"], start: "06:00", end: "17:00" },
          { title: "Class", days: ["mon"], start: "16:00", end: "18:00", category: "class" },
        ],
      }),
    );
    expect(body.week.unplaced).toMatchObject([{ title: "Long lunch", wanted: 1, placed: 0 }]);
    expect(body.notes.join("\n")).toMatch(/"Work" overlaps "Class" at 16:00 \(Monday\)\./);
    expect(body.notes.join("\n")).toMatch(/Work \(06:00–17:00\) runs into your sleep \(Monday\)\./);
  });

  it("prayer times wait for the city, and never use another city's coordinates", async () => {
    store.saveProfile({ timezone: "Africa/Cairo", location: { city: "Cairo", country: "Egypt", lat: 30.04, lon: 31.24 } });
    const here = await send(form({ prayers: { city: "cairo" } }));
    expect(here.body.lookUp).toBeNull();
    expect(here.body.week.days[0].prayers.dhuhr).toBeGreaterThan(600);
    const { status, body } = await send(form({ prayers: { city: "Paris" } }), true);
    expect([status, body.lookUp]).toEqual([200, { city: "Paris" }]);
    expect(store.getProfile()).toMatchObject({ faith: { enabled: true }, location: { city: "Paris" } });
    expect(store.getProfile().location?.lat).toBeUndefined();
    expect(scheduleWeek().days[0].prayers).toBeUndefined();
  });

  it("refuses garbage with a message, not a crash, and saves nothing", async () => {
    const item = form().items[0];
    const cases: [unknown, RegExp][] = [
      [null, /Fill in/],
      ["x", /Fill in/],
      [[], /Fill in/],
      [{}, /at least one thing/],
      [form({ items: Array(1000).fill(item) }), /up to 3/],
      [{ ...form(), items: "read" }, /couldn't be read/],
      [{ ...form(), items: [null] }, /couldn't be read/],
      [form({ items: [{ ...item, title: "  " }] }), /name/],
      [{ ...form(), items: [{ ...item, title: { a: 1 } }] }, /name/],
      ...[0, -5, 1e9, 12.5, NaN, "30"].map((minutes): [unknown, RegExp] => [{ ...form(), main: 0, items: [{ ...item, minutes }] }, /between 5 and 240 minutes/]),
      [{ ...form(), items: [{ ...item, category: "__proto__" }] }, /kind of thing/],
      [{ ...form(), items: [{ ...item, part: "night" }] }, /part of the day/],
      [{ ...form(), items: [{ ...item, timesPerWeek: 40 }] }, /1 to 7/],
      [{ ...form(), items: [{ ...item, days: ["someday"] }] }, /at least one day/],
      [form({ main: 7 }), /matters most/],
      [form({ sleep: { bed: "25:99", wake: "07:00" } }), /go to bed/],
      [{ ...form(), sleep: undefined }, /go to bed/],
      [form({ sleep: { bed: "07:00", wake: "23:00" } }), /16h of sleep/],
      [form({ sleep: { bed: "13:00", wake: "20:00" } }), /can't plan around/],
      [form({ fixed: [{ title: "Night shift", days: ["mon"], start: "22:00", end: "06:00" }] }), /past midnight/],
      [form({ fixed: [{ title: "Work", days: [], start: "09:00", end: "17:00" }] }), /at least one day/],
      [form({ fixed: Array(1000).fill(form().fixed![0]) }), /At most 20/],
      [form({ timezone: "Mars/Base" }), /time zone/],
      [{ ...form(), weekStart: "noday" }, /first day/],
      [{ ...form(), prayers: true }, /city/],
      [{ ...form(), prayers: { city: 5 } }, /city/],
    ];
    for (const [input, message] of cases) {
      const r = await send(input, true);
      expect([r.status, r.body.error], JSON.stringify(input)?.slice(0, 120)).toEqual([400, expect.stringMatching(message)]);
    }
    expect((await POST(new Request("http://localhost/api/quick-start", { method: "POST", body: "{" }))).status).toBe(400);
    expect(store.getPlans()).toEqual([]);
    expect(fs.existsSync(`${DIR}/profile.json`)).toBe(false);
  });

  it("accepts midnight ends, late nights and names without Latin letters", () => {
    const q = readQuickStart(form({ sleep: { bed: "00:30", wake: "8:00" }, fixed: [{ title: "Bar", days: ["fri"], start: "18:00", end: "00:00" }], items: [{ title: "قراءة", category: "faith", minutes: 5, timesPerWeek: 7 }, { title: "读书", category: "learn", minutes: 5, timesPerWeek: 7 }], main: 0 }), {});
    expect([q.sleep, q.fixed![0].end]).toEqual([{ bed: "00:30", wake: "08:00" }, "24:00"]);
    const plan = quickPlan(q, {});
    expect(plan.blocks.slice(0, 2).map((b) => b.id)).toEqual(["block", "block-2"]);
    expect(validateBlocks(plan.blocks, [], plan.goals.map((g) => g.id))).toEqual([]);
    expect(plan.week.unplaced).toEqual([]);
  });
});

describe("the example week", () => {
  it("builds the same Wednesday from any day, with everything placed and nothing overlapping", () => {
    for (let i = 0; i < 7; i++) {
      const demo = demoWeek(addDays("2026-12-28", i));
      expect(demo.today).toBe("2026-12-30");
      expect(demo.week.unplaced).toEqual([]);
      expect(demo.week.days.flatMap((d) => d.warnings)).toEqual([]);
      expect(overlapping(demo.week.days)).toEqual([]);
      expect(validateBlocks(demo.specs, [], demo.goals.map((g) => g.id))).toEqual([]);
    }
  });

  it("rescue works at each energy, and each gives a different afternoon", () => {
    const demo = demoWeek("2026-12-30");
    const base = demo.week.days[2];
    const input: DayInput = { base, day: base, marks: demo.marks[demo.today], from: DEMO_NOW, specs: demo.specs, at: "" };
    const texts = (["low", "normal", "high"] as const).map((energy) => {
      const p = rescueDay(input, energy);
      expect(p.day.warnings, energy).toEqual([]);
      expect(applyDayChange(base, p.change)).toEqual(p.day);
      const study = p.day.blocks.find((b) => b.key === "block:study")!; // the missed one comes back
      expect(study.start, energy).toBeGreaterThan(DEMO_NOW);
      expect(p.effects.length).toBeGreaterThan(0);
      return p.effects.map(effectText).join(" | ") + ` (study ${fmt(study.start)})`;
    });
    expect(new Set(texts).size, texts.join("\n")).toBe(3);
  });
});
