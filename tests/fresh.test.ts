// Start fresh (an empty week from today, by choice clearing more, always undoable) and one-off or
// term-limited fixed commitments (an exam must not come back every week).
import fs from "node:fs";
vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  process.env.LIFEHARNESS_DATA_DIR = mkdtempSync(join(tmpdir(), "lh-fresh-"));
});
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mergeProfile } from "@/src/core/profile";
import { buildWeek } from "@/src/core/scheduler";
import type { Plan, Profile, Tracking } from "@/src/core/types";
import { clearedProfile, lastFreshBackup, startFresh, undoFresh } from "@/src/server/fresh";
import { planFor } from "@/src/server/schedule";
import { currentPlan, DATA_DIR, getPlans, getProfile, getTracking, savePlans, saveProfile, saveTracking } from "@/src/server/store";

afterAll(() => fs.rmSync(DATA_DIR, { recursive: true, force: true }));

const life: Profile = {
  timezone: "Europe/Istanbul",
  location: { city: "Somewhere", country: "Nowhere" },
  faith: { enabled: true },
  values: [{ name: "Faith first" }],
  vision: "A calm, capable engineer",
  sleep: { bed: "22:00", wake: "05:30" },
  goals: [{ id: "exams", title: "Pass the exams", level: "month" }],
  tasks: [{ id: "duha", title: "Pray Duha" }],
  deadlines: [{ id: "exam", title: "Final exam", date: "2026-12-15" }],
  fixed: [{ id: "lectures", title: "Lectures", days: ["mon"], start: "09:00", end: "11:00" }],
  fixedConfirmed: true,
  goalsConfirmed: true,
  lessons: [{ id: "l1", text: "Mornings hold", evidence: "80%" }],
} as unknown as Profile;
const oldPlan: Plan = { version: 1, createdAt: "2026-11-21T07:00:00Z", adoptedAt: "2026-11-21T07:40:00Z", approach: "Exam season", goals: [], blocks: [{ id: "study", title: "Study", durationMin: 60, category: "deep" } as never] };
const marks: Tracking = { "2026-12-01": { "block:study": { status: "done", at: "", title: "Study", core: true, category: "deep" } } };

beforeEach(() => {
  saveProfile(structuredClone(life));
  savePlans([structuredClone(oldPlan)]);
  saveTracking(structuredClone(marks));
});

describe("start fresh", () => {
  it("clears the week from today and keeps past weeks on the plan they had", () => {
    const r = startFresh({}, new Date("2026-12-20T10:00:00Z"));
    expect(r.version).toBe(2);
    const plan = currentPlan()!;
    expect(plan).toMatchObject({ version: 2, cleared: true, blocks: [], goals: [] });
    expect(planFor("2026-12-01", getPlans(), "UTC")?.version).toBe(1); // history untouched
    expect(planFor("2026-12-20", getPlans(), "UTC")?.version).toBe(2);
    expect(getTracking()).toEqual(marks);
    expect(getProfile().goals).toHaveLength(1); // nothing else chosen: the life map stays
  });

  it("clears what you choose: goals, tasks and deadlines; fixed commitments; marks", () => {
    startFresh({ work: true, fixed: true, tracking: true });
    const p = getProfile();
    expect([p.goals, p.tasks, p.deadlines, p.fixed]).toEqual([[], [], [], []]);
    expect([p.goalsConfirmed, p.fixedConfirmed]).toEqual([false, false]);
    expect(p.values?.[0].name).toBe("Faith first"); // who they are stays
    expect(p.sleep).toEqual(life.sleep);
    expect(getTracking()).toEqual({});
  });

  it("\"everything\" restarts the interview but keeps the settings: place, time zone, prayers", () => {
    const { profile, cleared } = clearedProfile(life, { everything: true });
    expect(profile).toEqual({ timezone: life.timezone, location: life.location, weekStart: undefined, faith: life.faith });
    expect(cleared).toContain("everything you told the coach");
  });

  it("can be undone: the backup puts the plan, the life map and the marks back", () => {
    startFresh({ work: true, fixed: true, tracking: true }, new Date("2030-01-01T10:00:00Z")); // newer than the other tests' backups
    expect(lastFreshBackup()?.at).toBe("2030-01-01T10:00:00.000Z");
    expect(undoFresh()).toEqual({ restored: "2030-01-01T10:00:00.000Z" });
    expect(getPlans().map((p) => p.version)).toEqual([1]);
    expect(getProfile().goals?.[0].id).toBe("exams");
    expect(getTracking()).toEqual(marks);
    expect(lastFreshBackup()?.at).not.toBe("2030-01-01T10:00:00.000Z"); // that backup is used up
  });
});

describe("fixed commitments with dates", () => {
  const week = (fixed: Profile["fixed"]) =>
    buildWeek({ snapshot: { timezone: "UTC", sleep: { bed: "23:00", wake: "07:00" }, fixed }, plan: null }, "2026-12-07").days; // Mon 7 to Sun 13 Dec

  it("a one-off exam is on its date only, not every week", () => {
    const exam = { id: "exam", title: "Exam", days: ["sun" as const], start: "16:30", end: "19:30", from: "2026-12-13", until: "2026-12-13" };
    const onSun = (d: string, f: Profile["fixed"]) => buildWeek({ snapshot: { timezone: "UTC", sleep: { bed: "23:00", wake: "07:00" }, fixed: f }, plan: null }, d).days.at(-1)!.blocks.some((b) => b.key === "fixed:exam");
    expect(onSun("2026-12-07", [exam])).toBe(true); // Sun 13 Dec
    expect(onSun("2026-12-14", [exam])).toBe(false); // Sun 20 Dec: over
    expect(onSun("2026-11-30", [exam])).toBe(false); // Sun 6 Dec: not yet
  });

  it("lectures stop after the last day of term", () => {
    const lectures = [{ id: "lec", title: "Lectures", days: ["mon" as const, "thu" as const], start: "09:00", end: "11:00", until: "2026-12-10" }];
    const has = week(lectures).map((d) => d.blocks.some((b) => b.key === "fixed:lec"));
    expect(has).toEqual([true, false, false, true, false, false, false]); // Mon 7 and Thu 10
  });

  it("the life map drops a date that isn't one (it would hide the commitment)", () => {
    const { profile } = mergeProfile({}, { fixed: [{ id: "x", title: "X", days: ["mon"], start: "09:00", end: "10:00", until: "end of term" }] });
    expect(profile.fixed?.[0].until).toBeUndefined();
  });
});

describe("Start fresh twice at the same instant (found by the security review)", () => {
  it("keeps the first backup: undo restores the life map from before both", () => {
    const at = new Date("2031-01-01T10:00:00Z");
    startFresh({ everything: true, tracking: true }, at);
    startFresh({ work: true }, at); // a double click, a retried request
    expect(undoFresh()?.restored).toBe("2031-01-01T10:00:00.000Z"); // the second (newest) backup first…
    expect(undoFresh()?.restored).toBe("2031-01-01T10:00:00.000Z"); // …then the first, untouched
    expect(getProfile().goals?.[0].id).toBe("exams");
    expect(getTracking()).toEqual(marks);
  });

  it("writes backups readable by you only", () => {
    if (process.platform === "win32") return;
    startFresh({}, new Date("2032-01-01T10:00:00Z"));
    const dir = `${DATA_DIR}/backups/${lastFreshBackup()!.name}`;
    expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    expect(fs.statSync(`${dir}/profile.json`).mode & 0o777).toBe(0o600);
    undoFresh();
  });
});

describe("an unreadable data file", () => {
  it("is kept as a copy before anything overwrites it", () => {
    fs.writeFileSync(`${DATA_DIR}/profile.json`, '{"values": [{"name": "Faith first"}], "goals": [');
    expect(getProfile().goals).toBeUndefined(); // the app carries on with defaults...
    saveProfile({ timezone: "UTC" });
    const copies = fs.readdirSync(DATA_DIR).filter((n) => n.startsWith("profile.json.unreadable-"));
    expect(copies).toHaveLength(1); // ...but the original text is safe
    expect(fs.readFileSync(`${DATA_DIR}/${copies[0]}`, "utf8")).toContain("Faith first");
  });
});
