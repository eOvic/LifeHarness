// Where the day stands (now / next / unmarked), the focus timer, and marking several blocks at once:
// what the tray, the notification buttons and the catch-up sheet rely on.
import fs from "node:fs";
vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  process.env.LIFEHARNESS_DATA_DIR = mkdtempSync(join(tmpdir(), "lh-now-"));
});
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nowAndNext, suggestMark, unmarkedBlocks } from "@/src/core/now";
import { addDays, nowIn, toMin } from "@/src/core/time";
import type { DaySchedule, ScheduledBlock } from "@/src/core/types";
import { POST as track } from "@/app/api/track/route";
import { catchUpAfter, getFocus, letGo, nowState, startFocus, stopFocus } from "@/src/server/focus";
import { DATA_DIR, getSettings, getTracking, savePlans, saveProfile, saveSettings, saveTracking } from "@/src/server/store";

afterAll(() => fs.rmSync(DATA_DIR, { recursive: true, force: true }));

const b = (key: string, start: number, end: number, extra: Partial<ScheduledBlock> = {}): ScheduledBlock =>
  ({ key, title: key, category: "deep", source: "block", core: false, tracked: true, start, end, ...extra }) as ScheduledBlock;
const day = (date: string, blocks: ScheduledBlock[]) => ({ date, day: "mon", blocks, warnings: [], planVersion: 1 }) as unknown as DaySchedule;

describe("now, next and unmarked", () => {
  it("finds the block under way (a real one before an overlay) and the next one", () => {
    const d = day("2026-12-21", [b("block:a", 540, 600), b("block:o", 540, 660, { overlay: true }), b("block:c", 700, 760)]);
    const { current, next } = nowAndNext(d, 570);
    expect([current?.key, next?.key]).toEqual(["block:a", "block:c"]);
  });

  it("lists tracked blocks that ended without a mark, oldest first, never ones still to come", () => {
    const days = [day("2026-12-21", [b("block:a", 540, 600), b("block:b", 620, 680), b("block:x", 700, 720, { tracked: false })]), day("2026-12-20", [b("block:old", 600, 660)])];
    const tracking = { "2026-12-21": { "block:a": { status: "done" as const, at: "", title: "a", core: false, category: "deep" as const } } };
    const u = unmarkedBlocks(days, tracking, "2026-12-21", 700, "2026-12-15");
    expect(u.map((x) => `${x.date} ${x.key}`)).toEqual(["2026-12-20 block:old", "2026-12-21 block:b"]);
    expect(unmarkedBlocks(days, tracking, "2026-12-21", 650, "2026-12-21").map((x) => x.key)).toEqual([]); // block:b is still under way
  });

  it("doesn't ask about blocks that ended before a fresh start or a \"let them go\"", () => {
    const days = [day("2026-12-19", [b("block:old", 600, 660)]), day("2026-12-20", [b("block:fajr", 300, 320), b("block:late", 1300, 1320)])];
    const all = unmarkedBlocks(days, {}, "2026-12-20", 1400, "2026-12-14");
    expect(all.map((x) => x.key)).toEqual(["block:old", "block:fajr", "block:late"]);
    const after = unmarkedBlocks(days, {}, "2026-12-20", 1400, "2026-12-14", { date: "2026-12-20", min: 1290 });
    expect(after.map((x) => x.key)).toEqual(["block:late"]); // only what ended after the cutoff
  });

  it("suggests the mark from how much of the block was focused", () => {
    expect([suggestMark(85, 90), suggestMark(40, 90), suggestMark(10, 90)]).toEqual(["done", "half", "skip"]);
  });
});

describe("the focus timer and batch marking (live data folder)", () => {
  const tz = "UTC";
  let today = "";
  let nowMin = 0;
  beforeEach(() => {
    ({ date: today, min: nowMin } = nowIn(tz));
    // A block around now (so focus can start) and one that ended earlier today (to catch up).
    const start = Math.max(0, nowMin - 30);
    const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    saveProfile({ timezone: tz, sleep: { bed: "23:59", wake: "00:00" } } as never);
    savePlans([
      {
        version: 1,
        createdAt: "2026-01-01T00:00:00Z",
        adoptedAt: "2026-01-01T00:00:00Z",
        approach: "",
        goals: [],
        blocks: [{ id: "focus", title: "Deep work", durationMin: 60, category: "deep", earliest: fmt(start), latest: fmt(Math.min(1439, start + 60)) } as never],
      },
    ]);
    saveTracking({});
  });
  afterEach(() => {
    if (getFocus()) stopFocus(null);
  });

  it("starts on the block under way, counts down to its end, and stopping marks it as chosen", () => {
    if (nowMin < 30 || nowMin > 1380) return; // too close to midnight to place the fixture block around now
    expect(nowState().current?.key).toBe("block:focus");
    const f = startFocus(today, "block:focus");
    expect(Date.parse(f.endsAt)).toBeGreaterThan(Date.now());
    expect(nowState().focus?.key).toBe("block:focus");
    const r = stopFocus("half");
    expect(r.marked).toBe("half");
    expect(getTracking()[today]["block:focus"].status).toBe("half");
    expect(getFocus()).toBeNull();
  });

  it("refuses a block of another day or one that doesn't exist", () => {
    expect(() => startFocus(addDays(today, -1), "block:focus")).toThrow(/today/);
    expect(() => startFocus(today, "block:nope")).toThrow(/No such block/);
  });

  it("marks several blocks at once (the catch-up sheet), all or nothing per block", async () => {
    if (nowMin < 30 || nowMin > 1380) return;
    const s = nowState();
    expect(s.current?.key).toBe("block:focus");
    const r = await track(new Request("http://x/api/track", { method: "POST", body: JSON.stringify({ marks: [{ date: today, key: s.current!.key, status: "done" }] }) }));
    expect(r.status).toBe(200);
    expect(getTracking()[today][s.current!.key].status).toBe("done");
    const bad = await track(new Request("http://x/api/track", { method: "POST", body: JSON.stringify({ marks: [{ date: addDays(today, 2), key: s.current!.key, status: "done" }] }) }));
    expect(bad.status).toBe(400); // a future day
  });

  it("starts catch-up at the last Start fresh, or at the last \"let them go\", whichever is later", () => {
    savePlans([
      { version: 1, createdAt: "2026-12-01T00:00:00Z", adoptedAt: "2026-12-01T00:00:00Z", approach: "", goals: [], blocks: [] },
      { version: 2, createdAt: "2026-12-20T20:23:33Z", adoptedAt: "2026-12-20T20:23:33Z", approach: "", goals: [], blocks: [], cleared: true },
    ]);
    saveSettings({ ...getSettings(), catchUpAfter: undefined });
    expect(catchUpAfter()).toBe("2026-12-20T20:23:33Z");
    letGo(new Date("2027-01-05T10:00:00Z"));
    expect(catchUpAfter()).toBe("2027-01-05T10:00:00.000Z");
    saveSettings({ ...getSettings(), catchUpAfter: undefined });
  });

  it("time helpers agree with the fixture", () => expect(toMin("01:30")).toBe(90));
});
