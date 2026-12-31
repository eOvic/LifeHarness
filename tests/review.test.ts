// The weekly review: which week it's about (the page and every turn of the coach), an honest score
// (coverage, let go), streaks that reach back, and the patterns in the marks, which must stay silent
// on noise. Invented data only.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "lh-review-"));
  process.env.LIFEHARNESS_DATA_DIR = dir;
});
import { createAssistantMessageEventStream, fauxAssistantMessage, fauxText, type Api, type Context, type Model } from "@earendil-works/pi-ai";
import { POST } from "@/app/api/chats/route";
import { GET } from "@/app/api/report/route";
import { findPatterns, fisherLow, nextChange, patternsText } from "@/src/core/insights";
import { reportText, tooLittle, weekLabel, weekReport } from "@/src/core/report";
import { addDays, dayOf } from "@/src/core/time";
import type { BlockSpec, DaySchedule, Mark, MarkStatus, Plan, Profile, ScheduledBlock, Tracking } from "@/src/core/types";
import { runTurn } from "@/src/server/agent";
import { applyChange } from "@/src/server/day-changes";
import { startFresh } from "@/src/server/fresh";
import { reviewFor, type Review } from "@/src/server/insights";
import { systemPrompt } from "@/src/server/prompts";
import * as store from "@/src/server/store";
import { markBlock } from "@/src/server/track";

afterAll(() => fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true }));

const MON = "2026-12-28"; // a Monday
const at = (date: string, hm = "12:00") => new Date(`${date}T${hm}:00Z`);
const profile: Profile = { timezone: "UTC", weekStart: "mon", sleep: { bed: "22:00", wake: "06:00" } };
const specs: BlockSpec[] = [
  { id: "code", title: "Coding", category: "deep", durationMin: 90, earliest: "08:00", latest: "09:30", core: true, priority: 1 },
  { id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "10:00", latest: "11:00", priority: 2 },
];
const plan = (over: Partial<Plan> = {}): Plan => ({ version: 1, createdAt: "2026-10-01T00:00:00Z", adoptedAt: "2026-10-01T00:00:00Z", approach: "", goals: [], blocks: specs, snapshot: structuredClone(profile), ...over });

/** Marks both blocks on `n` days from `from`. */
const markDays = (from: string, n: number, code: MarkStatus = "done", read: MarkStatus = "done") => {
  const t = store.getTracking();
  for (let i = 0; i < n; i++) t[addDays(from, i)] = { "block:code": { status: code, at: "", title: "Coding", core: true, category: "deep" }, "block:read": { status: read, at: "", title: "Reading", core: false, category: "learn" } };
  store.saveTracking(t);
};
const post = (body: unknown) => POST(new Request("http://x/api/chats", { method: "POST", body: JSON.stringify(body) }));
const report = async (start?: string) => (await (await GET(new Request(`http://x/api/report${start ? `?start=${start}` : ""}`))).json()) as Review;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: at(addDays(MON, 2)) });
  store.saveProfile(structuredClone(profile));
  store.savePlans([plan()]);
  store.saveTracking({});
  store.saveDayChanges({});
  store.writeJson("undo.json", []);
});
afterAll(() => vi.useRealTimers());

describe("the week under review", () => {
  it("is the one chosen on the page, on every turn, even weeks later", async () => {
    const chosen = addDays(MON, -7);
    markDays(chosen, 7, "done", "skip");
    markDays(MON, 2);
    const chat = (await (await post({ kind: "review", weekStart: chosen })).json()) as store.ChatRecord;
    expect(chat).toMatchObject({ weekStart: chosen, title: "Weekly review · 21–27 Dec" });

    const seen: string[] = [];
    const stream = (_m: Model<Api>, ctx: Context) => {
      seen.push(ctx.systemPrompt!);
      const msg = fauxAssistantMessage([fauxText("Coding held.")]);
      const s = createAssistantMessageEventStream();
      queueMicrotask(() => s.push({ type: "done", reason: "stop", message: msg }));
      return s;
    };
    const deps = { model: { id: "fake", provider: "fake", api: "fake" } as unknown as Model<Api>, stream };
    await runTurn(chat.id, { type: "start" }, () => {}, deps);
    await runTurn(chat.id, { type: "message", text: "And Reading?" }, () => {}, deps);
    vi.setSystemTime(at(addDays(MON, 15))); // they come back to it two weeks later
    await runTurn(chat.id, { type: "message", text: "Where were we?" }, () => {}, deps);
    expect(seen).toHaveLength(3);
    for (const p of seen) {
      expect(p).toContain("## Tracking report for 21–27 Dec (2026-12-21 to 2026-12-27, a past week)");
      expect(p).toContain("- Reading: 0% (done 0, half 0, skipped 7, unmarked 0)");
      expect(p).toContain("## Patterns in their marks");
    }
  });

  it("must be a real date that has started", async () => {
    for (const weekStart of ["2026-02-31", "next week", 7, addDays(MON, 7)]) expect((await post({ kind: "review", weekStart })).status, String(weekStart)).toBe(400);
    expect((await GET(new Request("http://x/api/report?start=2026-02-31"))).status).toBe(400);
    const replan = (await (await post({ kind: "replan", weekStart: "2026-12-21" })).json()) as store.ChatRecord;
    expect(replan.weekStart).toBeUndefined(); // only a review is about a week
    expect(replan.title).toBe("Re-plan");
  });

  it("defaults to last week on a fresh Monday, and to this week from its first mark; page and coach agree", async () => {
    vi.setSystemTime(at(MON, "09:45"));
    expect((await report()).start).toBe(MON); // nothing anywhere
    markDays(addDays(MON, -7), 6);
    // a ticked task and a logged amount aren't marks on blocks
    store.saveTracking({ ...store.getTracking(), [MON]: { "task:water": { status: "done", at: "", title: "Water", core: false, category: "routine" }, "goal:pages": { status: "done", at: "", title: "Pages", core: false, category: "learn", amount: 9 } } });
    const last = addDays(MON, -7);
    expect((await report()).start).toBe(last);
    const chat = (await (await post({ kind: "review" })).json()) as store.ChatRecord;
    expect(chat.weekStart).toBe(last);
    markBlock(MON, "block:code", "done");
    expect((await report()).start).toBe(MON);
    expect(((await (await post({ kind: "review" })).json()) as store.ChatRecord).weekStart).toBe(MON);
    expect(systemPrompt(store.getChat(chat.id)!)).toContain("Tracking report for 21–27 Dec"); // the first one stays on its week
  });

  it("an older session without a week keeps the week it was started in", () => {
    markDays(addDays(MON, -7), 9);
    const old = { ...store.newChat("review"), title: "Weekly review", createdAt: at(addDays(MON, -3)).toISOString() };
    expect(old.weekStart).toBeUndefined();
    expect(systemPrompt(old)).toContain("Tracking report for 21–27 Dec");
    expect(systemPrompt({ ...old, createdAt: "?" })).toContain("Tracking report for 28 Dec – 3 Jan (2026-12-28 to 2027-01-03, the current week");
  });

  it("is named by its dates", () => {
    expect([weekLabel("2026-12-21"), weekLabel("2026-12-28"), weekLabel("2026-09-07")]).toEqual(["21–27 Dec", "28 Dec – 3 Jan", "7–13 Sep"]);
  });
});

describe("an honest score", () => {
  it("says how much was marked, and doesn't judge a week on a few marks", async () => {
    markDays(MON, 1); // 2 marks; by Wednesday noon, 4 more blocks started unmarked
    const r = await report();
    expect(r).toMatchObject({ score: 100, marked: 2, unmarked: 4, coverage: 33 });
    expect(tooLittle(r)).toBe(true);
    expect(reportText(r)).toMatch(/marked 2 of 6 \(coverage 33%\)[\s\S]*too little to judge the week[\s\S]*unknown, not failed/);
    expect(r.change).toMatchObject({ from: "marking", why: expect.stringContaining("2 of 6") });
    markDays(MON, 3);
    const full = await report();
    expect(full).toMatchObject({ coverage: 100, score: 100 });
    expect(reportText(full)).not.toMatch(/too little/);
    expect(full.change?.from).toBe("none");
  });

  it("counts what was let go apart: not a skip, not unmarked; a block moved to another day isn't let go", async () => {
    store.savePlans([plan({ blocks: [specs[0], { ...specs[1], days: ["mon", "tue", "wed", "thu"] }] })]);
    markDays(MON, 2);
    applyChange({ do: "drop", date: addDays(MON, 2), key: "block:code", until: addDays(MON, 4) }); // today and two days to come
    applyChange({ do: "move", date: addDays(MON, 2), key: "block:read", toDate: addDays(MON, 5), start: 900 });
    const r = await report();
    expect(r).toMatchObject({ letGo: 1, marked: 4, unmarked: 0, coverage: 100, score: 100 });
    expect(r.blocks.find((b) => b.title === "Coding")).toMatchObject({ letGo: 1, skip: 0 });
    expect(r.blocks.find((b) => b.title === "Reading")).toMatchObject({ letGo: 0 });
    expect(reportText(r)).toMatch(/let go: 1/);
    vi.setSystemTime(at(addDays(MON, 5), "14:00"));
    applyChange({ do: "drop", date: addDays(MON, 5), key: "block:read" }); // let go after all, where it had been moved to
    expect((await report()).letGo).toBe(4); // Coding three times, Reading once
  });

  it("suggests one concrete change: the weakest block, smaller, once it missed twice", async () => {
    markDays(MON, 3, "done", "skip");
    const r = await report();
    expect(r.change).toEqual({ from: "weakest", text: "Do Reading at 30 min instead of 60.", why: "Reading was done 0 of 3." });
    // already at its smallest: right after something that held
    const tiny = [{ ...specs[1], durationMin: 10 }, specs[0]];
    expect(nextChange(r, r.insights, tiny)?.text).toBe("Do Reading (10 min) right after Coding.");
    // Time together is protected if either the week or the current plan identifies it.
    const family = [specs[0], { ...specs[1], category: "relationships" as const }];
    const together = { ...r, blocks: r.blocks.map((b) => (b.title === "Reading" ? { ...b, category: "relationships" as const } : b)) };
    for (const change of [nextChange(together, r.insights, specs), nextChange(r, r.insights, family)]) {
      expect(change).toMatchObject({ from: "weakest", why: "Reading was done 0 of 3." });
      expect(change?.text).toMatch(/what got in the way of “Reading” last time.*protect that time together\?/i);
    }
    // no longer in the plan: nothing to change there
    expect(nextChange(r, r.insights, [specs[0]])?.from).toBe("none");
  });
});

describe("streaks", () => {
  const two = [...specs, { id: "extra", title: "Coding", category: "deep", durationMin: 30, earliest: "15:00", latest: "15:30" } as BlockSpec];

  it("go back over earlier weeks, and an optional block with the same title doesn't break them", async () => {
    store.savePlans([plan({ blocks: two })]);
    markDays(addDays(MON, -27), 30); // up to today; the optional "Coding" is never marked
    const r = await report();
    expect(r.streaks).toEqual([{ key: "block:code", title: "Coding", days: 30 }]);
    expect(r.blocks.filter((b) => b.title === "Coding").map((b) => [b.core, b.done])).toEqual(expect.arrayContaining([[true, 3], [false, 0]]));
  });

  it("wait while the block is let go or not planned, and stop at a skip", async () => {
    markDays(addDays(MON, -20), 23);
    applyChange({ do: "drop", date: addDays(MON, 3), key: "block:code", until: addDays(MON, 6) });
    vi.setSystemTime(at(addDays(MON, 7), "23:00"));
    markDays(addDays(MON, 7), 1);
    expect((await report()).streaks[0].days).toBe(24); // four days off in between
    markDays(addDays(MON, -5), 1, "skip");
    expect((await report()).streaks[0].days).toBe(8);
  });

  it("are followed for 60 days at most, and say when they go on", async () => {
    markDays(addDays(MON, -80), 83);
    expect((await report()).streaks[0]).toEqual({ key: "block:code", title: "Coding", days: 60, more: true });
  });
});

// ---- patterns ----------------------------------------------------------------------------------------
/** A repeatable random generator (mulberry32). */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const START = addDays(MON, -49);
const days56 = (blocks: ScheduledBlock[] = []): DaySchedule[] =>
  Array.from({ length: 56 }, (_, i) => ({ date: addDays(START, i), day: dayOf(addDays(START, i)), wake: 300, bed: 1320, blocks, warnings: [], planVersion: 1 }));
const mark = (title: string, status: MarkStatus, over: Partial<Mark> = {}): Mark => ({ status, at: "", title, core: false, category: "learn", start: 600, min: 60, ...over });
const today = addDays(START, 55);
const find = (t: Tracking, over: Partial<Parameters<typeof findPatterns>[2]> = {}, days = days56()) => findPatterns(days, t, { today, specs, ...over });

/** Reading: done 0 of 9 at 05:15, 14 of 20 at 08:00. */
function planted(): Tracking {
  const t: Tracking = {};
  const early = [1, 4, 6, 9, 12, 16, 19, 22, 27];
  let late = 0;
  for (let i = 0; i < 29; i++) t[addDays(START, i)] = { "block:read": early.includes(i) ? mark("Reading", "skip", { start: 315 }) : mark("Reading", late++ % 10 < 7 ? "done" : "skip", { start: 480 }) };
  return t;
}

describe("patterns", () => {
  it("Fisher's exact test, one-sided", () => {
    expect(fisherLow(0, 9, 14, 29)).toBeCloseTo(5005 / 10015005, 10);
    expect(fisherLow(3, 4, 3, 4)).toBeCloseTo(1, 10);
  });

  it("find a planted 0 of 9, say it with counts and one experiment, and never why", () => {
    const { findings } = find(planted());
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      kind: "time",
      text: "Reading before 06:00: done 0 of 9; at other times 14 of 20.",
      try: "For two weeks, put Reading around 08:00 every time, then compare.",
    });
    expect(patternsText({ findings, marks: 29 })).not.toMatch(/because|due to|caused/i);
    // without the mark's own time, the scheduled one counts; a prayer or a dropped block gets no experiment
    expect(find(planted(), { specs: [] }).findings[0].try).toBeUndefined();
  });

  it("still find it among ten other blocks, and leave missing marks out", () => {
    const r = random(5);
    const t = planted();
    for (let i = 0; i < 56; i++) for (let b = 0; b < 10; b++) if (r() < 0.7) (t[addDays(START, i)] ??= {})[`block:b${b}`] = mark(`Block ${b}`, r() < 0.75 ? "done" : "skip", { start: 420 + b * 60 });
    expect(find(t).findings.map((f) => f.key)).toContain("block:read");
    // the same block on the schedule every day, unmarked on 27 of them: the counts don't change
    const scheduled = days56([{ key: "block:read", start: 315, end: 375, title: "Reading", category: "learn", source: "block", core: false, tracked: true }]);
    expect(find(planted(), {}, scheduled).findings[0].text).toContain("done 0 of 9; at other times 14 of 20");
  });

  it("see a weekday, a short version, and a block that never happens", () => {
    const weekday: Tracking = {};
    const short: Tracking = {};
    const never: Tracking = {};
    for (let i = 0; i < 56; i++) {
      const date = addDays(START, i);
      const fri = dayOf(date) === "fri";
      weekday[date] = { "block:read": mark("Reading", fri ? "skip" : i % 6 ? "done" : "half") };
      short[date] = { "block:read": i % 2 ? mark("Reading", "done", { min: 30, fullMin: 60 }) : mark("Reading", i % 3 ? "skip" : "done") };
      never[date] = { "block:code": mark("Coding", i % 5 ? "done" : "skip"), ...(i % 7 ? {} : { "block:read": mark("Reading", "skip") }) };
    }
    expect(find(weekday).findings[0]).toMatchObject({ kind: "weekday", text: "Reading on Fridays: done 0 of 8; on other days 48 of 48 (half done counts).", try: "For two weeks, do the small version of Reading (30 min) on Fridays, then compare." });
    expect(find(short).findings[0]).toMatchObject({ kind: "length", text: "Reading at 30 min or less: done 28 of 28; when longer 10 of 28.", try: "For two weeks, plan Reading at 30 min every time, then compare." });
    expect(find(never).findings[0]).toMatchObject({ kind: "never", text: "Reading: done 0 of 8; your other blocks 44 of 56.", try: "For two weeks, plan Reading at 30 min, then decide whether to keep it." });
  });

  it("asks how to protect time together even when a block never happens", () => {
    const dinner: BlockSpec = { id: "dinner", title: "Family dinner", category: "relationships", durationMin: 60 };
    const t: Tracking = {};
    for (let i = 0; i < 7; i++) t[addDays(START, i)] = {
      "block:dinner": mark(dinner.title, "skip", { category: dinner.category }),
      "block:code": mark("Coding", "done"),
      "block:read": mark("Reading", "done"),
    };
    const week = weekReport(days56().slice(0, 7), t, today, 0);
    for (const minMin of [30, 60]) {
      const plan = [...specs, { ...dinner, minMin }];
      const i = find(t, { specs: plan });
      const [f] = i.findings;
      expect(f).toMatchObject({ kind: "never", text: "Family dinner: done 0 of 7; your other blocks 14 of 14." });
      expect(f.try).toMatch(/what got in the way of “Family dinner” last time.*protect that time together\?/i);
      expect(f.try).not.toMatch(/\bmin\b|leave|shorten|drop|cut|whether to keep/i);
      expect(nextChange(week, i, plan)).toEqual({ from: "pattern", text: f.try, why: f.text });
      expect(patternsText(i)).toContain(`Question: ${f.try}`);
    }
    expect(find(t, { specs: undefined }).findings[0].try).toContain("protect that time"); // marks alone
    expect(find(t, { specs: [] }).findings[0].try).toBeUndefined(); // no longer planned
  });

  it.each(["time", "weekday", "length"] as const)("asks about the harder side of a relationship %s pattern, in either direction", (kind) => {
    const plan: BlockSpec[] = [{ id: "visit", title: "Visit friends", category: "relationships", durationMin: 60 }];
    const contexts = {
      time: ["before 06:00", "at other times"],
      weekday: ["on Fridays", "on other days"],
      length: ["when you planned less time", "when you planned more time"],
    };
    for (const [direction, when] of contexts[kind].entries()) {
      const t: Tracking = {};
      for (let i = 0; i < 56; i++) {
        const date = addDays(START, i);
        const side = kind === "weekday" ? dayOf(date) === "fri" : i % 2 === 0;
        const slot = kind === "time" && side ? { start: 315 } : kind === "length" && side ? { min: 30, fullMin: 60 } : {};
        // The plan alone identifies time together; the marks still have the old category.
        t[date] = { "block:visit": mark("Visit friends", side === (direction === 0) ? "skip" : "done", slot) };
      }
      const [f] = find(t, { specs: plan }).findings;
      expect(f.kind).toBe(kind);
      expect(f.try).toContain(`what got in the way of “Visit friends” ${when}.`);
      expect(f.try).toMatch(/protect that time together\?$/);
      expect(f.try).not.toMatch(/\bmin\b|leave|shorten|drop|cut|every time/i);
    }
  });

  it("counts all eligible blocks before checking which ones never happened", () => {
    // Twelve blocks, six marks each, 40 of 72 done. Only the first is 0 of 6, but any could have been.
    const t: Tracking = {};
    const done = [0, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 3];
    for (let i = 0; i < 6; i++) {
      t[addDays(START, i)] = Object.fromEntries(done.map((n, b) => [`block:b${b}`, mark(`Block ${b}`, i < n ? "done" : "skip")]));
    }
    const p = fisherLow(0, 6, 40, 72);
    expect(p).toBeGreaterThan(0.05 / 12);
    expect(p).toBeLessThan(0.01);
    expect(find(t)).toMatchObject({ findings: [], marks: 72, note: expect.stringMatching(/Nothing stands out/) });
    // A much stronger signal still clears the report-wide threshold.
    for (const marks of Object.values(t)) for (let b = 1; b < 12; b++) marks[`block:b${b}`].status = "done";
    expect(find(t).findings).toMatchObject([{ key: "block:b0", kind: "never", text: "Block 0: done 0 of 6; your other blocks 66 of 66." }]);
  });

  it("keeps the 1% cap on a small report, even when the other blocks are doing well", () => {
    const t: Tracking = {};
    for (let i = 0; i < 14; i++) t[addDays(START, i)] = {
      "block:code": mark("Coding", i < 9 ? "done" : "skip"),
      ...(i < 6 ? { "block:read": mark("Reading", "skip") } : {}),
    };
    expect(find(t).findings).toEqual([]); // 0/6 vs 9/14, p = .0119
    t[addDays(START, 9)]["block:code"].status = "done";
    expect(find(t).findings).toMatchObject([{ key: "block:read", kind: "never" }]); // vs 10/14, p = .0054
  });

  it("shares the threshold with within-block splits, counting only attainable tests", () => {
    // Reading alone: 0/5 vs 5/5 (p = 1/252). Twelve other six-mark blocks could each show a gap
    // when completion is high; at 50% their smallest possible p is too large to count.
    const history = (done: number) => {
      const t: Tracking = {};
      for (let i = 0; i < 10; i++) {
        const date = addDays(START, i);
        t[date] = { "block:read": mark("Reading", i < 5 ? "skip" : "done", { start: i < 5 ? 315 : 480 }) };
        if (i < 6) for (let b = 0; b < 12; b++) t[date][`block:b${b}`] = mark(`Block ${b}`, i < done ? "done" : "skip");
      }
      return find(t).findings;
    };
    expect(history(5)).toEqual([]);
    expect(history(3)).toMatchObject([{ key: "block:read", kind: "time" }]);
  });

  it("stay silent on noise: at most 3% of 200 random histories give any finding", () => {
    // Eight blocks, each with its own steady rate, at varying times, lengths and weekdays: nothing to find.
    // (Over 3000 seeds, 1.8% gave one.)
    let wrong = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const r = random(seed);
      const t: Tracking = {};
      const blocks = Array.from({ length: 8 }, () => ({ rate: 0.5 + r() * 0.45, days: 2 + Math.floor(r() * 6), marked: 0.5 + r() * 0.5, start: 300 + Math.floor(r() * 15) * 60 }));
      for (let i = 0; i < 56; i++) {
        t[addDays(START, i)] = Object.fromEntries(
          blocks.flatMap((b, n) => {
            if (i % 7 >= b.days || r() > b.marked) return [];
            const cut = r() < 0.2 ? { min: 30, fullMin: 60 } : {};
            return [[`block:b${n}`, mark(`Block ${n}`, r() < b.rate ? "done" : "skip", { start: b.start + Math.floor(r() * 5) * 30, ...cut })]];
          }),
        );
      }
      if (find(t).findings.length) wrong++;
    }
    expect(wrong).toBeLessThanOrEqual(6);
  });

  it("with too little to go on, say how much more is needed", () => {
    expect(find({})).toMatchObject({ findings: [], marks: 0, note: "Too early for patterns: they need the same block marked for about 5 weeks." });
    const t: Tracking = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [addDays(START, i), { "block:read": mark("Reading", i % 2 ? "done" : "skip") }]));
    expect(find(t).note).toBe("Too early for patterns: about 3 more weeks of marks are needed. Reading is closest, with 14 so far.");
  });

  it("never look at what came before the latest Start fresh", async () => {
    store.saveTracking(planted());
    vi.setSystemTime(at(today));
    expect((await report()).insights.findings).toHaveLength(1);
    startFresh({});
    expect((await report()).insights).toMatchObject({ findings: [], marks: 0 });
    expect((await report(addDays(MON, -14))).insights.note).toMatch(/before you started fresh/);
  });

  it("reach the planner only when there is something, and the review always", async () => {
    vi.setSystemTime(at(today));
    const replan = store.newChat("replan");
    expect(systemPrompt(replan)).not.toContain("What their record shows");
    store.saveTracking(planted());
    expect(systemPrompt(replan)).toMatch(/## What their record shows[\s\S]*Reading before 06:00: done 0 of 9/);
    expect(systemPrompt(store.newChat("onboarding"))).not.toContain("What their record shows");
    const review = systemPrompt(store.newChat("review"));
    expect(review).toMatch(/## Patterns in their marks[\s\S]*done 0 of 9[\s\S]*Experiment: For two weeks/);
    expect(review).toMatch(/## The one change their review page suggests\n\nFor two weeks, put Reading around 08:00/);
  });

  it("the report stays fast with months of plans and marks", () => {
    markDays(addDays(MON, -100), 103);
    store.savePlans(Array.from({ length: 12 }, (_, i) => plan({ version: i + 1, adoptedAt: at(addDays(MON, -100 + i * 8)).toISOString() })));
    const t0 = performance.now();
    reviewFor();
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

it("weekReport without earlier days still works on the week alone", () => {
  const r = weekReport(days56().slice(0, 7), {}, today, 0);
  expect(r).toMatchObject({ coverage: null, letGo: 0, streaks: [], score: null });
});
