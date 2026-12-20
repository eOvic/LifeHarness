// Fixes from the security review (Dec 2026): each test is one finding, so it can't come back.
import fs from "node:fs";
vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  process.env.LIFEHARNESS_DATA_DIR = mkdtempSync(join(tmpdir(), "lh-sec-"));
});
import { afterAll, describe, expect, it, vi } from "vitest";
import { toIcs } from "@/src/core/ics";
import { clampDeep, LIST_MAX } from "@/src/core/limits";
import { mergeProfile } from "@/src/core/profile";
import { isTimeZone, nowIn } from "@/src/core/time";
import type { DaySchedule } from "@/src/core/types";
import { cleanKey } from "@/src/server/connections";
import { clock } from "@/src/server/schedule";
import { DATA_DIR, getProfile, saveProfile } from "@/src/server/store";
import { MAX_MARKS, markBlocks } from "@/src/server/track";

afterAll(() => fs.rmSync(DATA_DIR, { recursive: true, force: true }));

describe("a bad time zone can't stop the app", () => {
  it("is refused when the AI (or anyone) tries to set it", () => {
    expect(isTimeZone("Africa/Cairo")).toBe(true);
    for (const bad of ["Not/AZone", "GMT+3 ", "Africa/Cairo\r\nX: y", "", 42]) expect(isTimeZone(bad)).toBe(false);
    expect(() => mergeProfile({}, { timezone: "Not/AZone" })).toThrow(/isn't a time zone/);
  });
  it("and one already stored falls back to UTC instead of crashing every page", () => {
    saveProfile({ timezone: "Not/AZone" });
    expect(clock().tz).toBe("UTC");
    expect(() => nowIn("Not/AZone")).not.toThrow();
  });
});

describe("the life map keeps its shape and size", () => {
  it("ignores wrong types for text and yes/no fields", () => {
    const { profile } = mergeProfile({}, { name: { a: 1 } as never, goalsConfirmed: "yes" as never, about: "ok" });
    expect(profile.name).toBeUndefined();
    expect(profile.goalsConfirmed).toBeUndefined();
    expect(profile.about).toBe("ok");
  });
  it("cuts huge strings, long lists and deep nesting; drops control characters and __proto__", () => {
    const c = clampDeep({ s: "x".repeat(10_000), a: Array(500).fill(1), z: "a\u0000b\nc", ["__proto__"]: { polluted: 1 } } as Record<string, unknown>);
    expect((c.s as string).length).toBe(4000);
    expect((c.a as unknown[]).length).toBe(200);
    expect(c.z).toBe("ab\nc");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    let deep: Record<string, unknown> = { v: 1 };
    for (let i = 0; i < 50; i++) deep = { d: deep };
    expect(() => JSON.stringify(clampDeep(deep))).not.toThrow();
  });
  it("refuses goals past the cap (the AI can't flood the map or the calendar)", () => {
    const goals = Array.from({ length: LIST_MAX.goals + 30 }, (_, i) => ({ id: `g${i}`, title: `Goal ${i}`, level: "month" as const }));
    let p = mergeProfile({}, { goals: goals.slice(0, 150) as never }).profile;
    p = mergeProfile(p, { goals: goals.slice(100) as never }).profile;
    expect(p.goals).toHaveLength(LIST_MAX.goals);
  });
});

describe(".ics export", () => {
  it("a lone CR (or any control character) in a title can't start a new line, property or event", () => {
    const day = { date: "2026-12-28", day: "mon", blocks: [], warnings: [], planVersion: 1 } as unknown as DaySchedule;
    const ics = toIcs([day], "UTC", "LifeHarness", [{ id: "x", title: "HW\rEND:VEVENT\rBEGIN:VEVENT\rSUMMARY:Injected\u0007", date: "2026-12-28" }]);
    expect(ics).not.toMatch(/\r(?!\n)/); // no bare CR anywhere
    expect(ics.split("\r\n").filter((l) => l.startsWith("BEGIN:VEVENT"))).toHaveLength(1);
    expect(ics).toContain("SUMMARY:Due: HW\\nEND:VEVENT\\nBEGIN:VEVENT\\nSUMMARY:Injected");
  });
});

describe("requests", () => {
  it("marks at most a bounded number of blocks at once", () => {
    expect(() => markBlocks(Array(MAX_MARKS + 1).fill({ date: "2026-12-20", key: "block:x", status: "done" }))).toThrow(/at most/);
  });
  it("a pasted key with $VAR or !command is refused (the provider library would expand it)", () => {
    expect(() => cleanKey("sk-$HOME")).toThrow();
    expect(() => cleanKey("!cat ~/.ssh/id_rsa")).toThrow();
    expect(cleanKey("sk-ant-api03-abc_DEF-123")).toBe("sk-ant-api03-abc_DEF-123");
  });
  it("every profile save keeps the previous version, readable by you only", () => {
    saveProfile({ timezone: "UTC", about: "first" });
    saveProfile({ timezone: "UTC", about: "second" });
    const dir = `${DATA_DIR}/history`;
    const files = fs.readdirSync(dir).sort();
    expect(fs.readFileSync(`${dir}/${files.at(-1)}`, "utf8")).toContain("first");
    if (process.platform !== "win32") expect(fs.statSync(`${dir}/${files.at(-1)}`).mode & 0o777).toBe(0o600);
    expect(getProfile().about).toBe("second");
  });
});

describe("the desktop shell checks it's talking to its own server", () => {
  it("/api/health signs the shell's challenge with this launch's secret, and nothing else can", async () => {
    const { createHmac } = await import("node:crypto");
    const { GET } = await import("@/app/api/health/route");
    process.env.LIFEHARNESS_API_SECRET = "s3cret-for-test";
    try {
      const r = await GET(new Request("http://x/api/health", { headers: { "x-lifeharness-challenge": "0123456789abcdef0123" } }));
      expect((await r.json()).proof).toBe(createHmac("sha256", "s3cret-for-test").update("0123456789abcdef0123").digest("hex"));
      const odd = await GET(new Request("http://x/api/health", { headers: { "x-lifeharness-challenge": "not hex!" } }));
      expect((await odd.json()).proof).toBeUndefined();
    } finally {
      delete process.env.LIFEHARNESS_API_SECRET;
    }
  });
});
