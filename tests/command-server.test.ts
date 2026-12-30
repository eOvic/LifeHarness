// The command bar's server side: proposals say what they'd change and save nothing; confirming does it
// and can be undone; the AI's answers are checked like anyone's input.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const [f, os, p] = ["node:fs", "node:os", "node:path"].map((m) => process.getBuiltinModule(m)) as [typeof import("node:fs"), typeof import("node:os"), typeof import("node:path")];
  process.env.LIFEHARNESS_DATA_DIR = f.mkdtempSync(p.join(os.tmpdir(), "lh-command-"));
});
import { POST } from "@/app/api/command/route";
import type { BlockSpec, Profile } from "@/src/core/types";
import { askAi, interpret, readJsonReply, runCommand } from "@/src/server/command";
import { scheduleDay } from "@/src/server/schedule";
import * as store from "@/src/server/store";
import { undoLast } from "@/src/server/undo";

const TODAY = "2026-12-30";
const profile: Profile = {
  timezone: "UTC",
  weekStart: "mon",
  sleep: { bed: "22:00", wake: "06:00" },
  goals: [{ id: "pages", horizon: "month", title: "Finish the statistics book", target: 100, unit: "pages", progressFrom: "2026-12-01", status: "active" }],
};
const blocks: BlockSpec[] = [
  { id: "code", title: "Coding", category: "deep", durationMin: 90, earliest: "09:00", latest: "10:30", core: true },
  { id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "16:00", latest: "17:00" },
];
const at = (date: string, key: string) => scheduleDay(date).day.blocks.find((b) => b.key === key)?.start;
const files = () => ["profile.json", "plans.json", "tracking.json", "day-changes.json", "undo.json"].map((f) => JSON.stringify(store.readJson(f, null))).join();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T12:00:00Z`) });
  store.saveProfile(structuredClone(profile));
  store.savePlans([{ version: 1, createdAt: "2026-12-01T00:00:00Z", adoptedAt: "2026-12-01T00:00:00Z", approach: "", goals: [], blocks, snapshot: structuredClone(profile) }]);
  for (const f of ["tracking.json", "day-changes.json"]) store.writeJson(f, {});
  store.writeJson("undo.json", []);
  store.writeJson("focus.json", null);
});
afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true });
});

describe("typing a change", () => {
  it("proposes in words and saves nothing", () => {
    const before = files();
    const r = interpret("dentist today at 16:15 for 45 min");
    expect(r.choices[0].label).toBe("Add Dentist, today 16:15");
    expect(r.choices[0].details.join()).toMatch(/Dentist: 16:15–17:00.*|Reading: 16:00–17:00 → 15:15–16:15/);
    expect(interpret("skip reading tomorrow").choices[0]).toMatchObject({ label: "Let go of Reading, tomorrow" });
    expect(interpret("move reading to 03:00").choices[0].problem).toMatch(/passed/);
    expect(interpret("become a better person")).toMatchObject({ choices: [], canAsk: true });
    expect(interpret("what should I do now?").answer).toMatch(/Reading at 16:00.*Coding isn't done yet/);
    expect(files()).toBe(before);
  });

  it("does it once confirmed, and undoes each kind", () => {
    const steps: [string, () => void][] = [
      ["move reading to 18:00", () => expect(at(TODAY, "block:read")).toBe(1080)],
      ["done coding", () => expect(store.getTracking()[TODAY]["block:code"].status).toBe("done")],
      ["I read 20 pages", () => expect(store.getTracking()[TODAY]["goal:pages"].amount).toBe(20)],
      ["essay due friday", () => expect(store.getProfile().deadlines).toMatchObject([{ title: "Essay", date: "2027-01-01" }])],
      ["every day: drink water", () => expect(store.getProfile().tasks).toMatchObject([{ title: "Drink water", since: TODAY }])],
      ["pause reading for 3 days", () => expect(at("2027-01-01", "block:read")).toBeUndefined()],
    ];
    for (const [text, check] of steps) {
      const r = runCommand(interpret(text).choices[0].command);
      check();
      expect(undoLast(r.undo!), text).toBeTruthy();
      const p = store.getProfile();
      expect([p.goals, p.deadlines ?? [], p.tasks ?? [], store.getDayChanges()], text).toEqual([profile.goals, [], [], {}]);
      expect(Object.values(store.getTracking()).flatMap((d) => Object.keys(d)), text).toEqual([]);
    }
  });

  it("adds to what's already logged that day", () => {
    runCommand(interpret("I read 20 pages").choices[0].command);
    expect(runCommand(interpret("I read 5 more pages").choices[0].command).done).toMatch(/25 today/);
    undoLast();
    expect(store.getTracking()[TODAY]["goal:pages"].amount).toBe(20);
  });
});

describe("asking the AI", () => {
  const model = { provider: "x", id: "y" } as never;
  const says = (text: string, stopReason = "stop") => {
    const calls: { systemPrompt?: string; messages: unknown[] }[] = [];
    const stream = ((_m: unknown, ctx: { systemPrompt?: string; messages: unknown[] }) => {
      calls.push(ctx);
      return { result: async () => ({ content: [{ type: "text", text }], stopReason, errorMessage: "401 bad key" }) };
    }) as never;
    return { calls, deps: { stream, model } };
  };

  it("turns its JSON into the same proposals, with nothing done yet", async () => {
    const before = files();
    const ai = says(
      'Sure!\n```json\n{"commands":[{"kind":"day","action":{"do":"move","date":"2026-12-30","key":"block:read","start":"19:00"}},{"kind":"task","title":"Stretch"}]}\n```',
    );
    const r = await askAi("I'd rather read later, and remind me to stretch daily", ai.deps);
    expect(r.choices.map((c) => c.label)).toEqual(["Move Reading, today 19:00", "Daily task: Stretch"]);
    expect(files()).toBe(before);
    expect(JSON.stringify(ai.calls[0].messages)).toContain("block:read");
  });

  it("refuses anything outside the grammar: past days, made-up blocks, other files, nonsense", async () => {
    const bad = [
      { kind: "day", action: { do: "move", date: "2026-12-01", key: "block:code", start: "09:00" } },
      { kind: "day", action: { do: "erase", date: TODAY } },
      { kind: "mark", date: TODAY, key: "../../auth.json", status: "done" },
      { kind: "progress", goalId: "nope", amount: 5, date: TODAY },
      { kind: "progress", goalId: "pages", amount: 1e12, date: TODAY },
      { kind: "day", action: { do: "add", date: TODAY, title: "", start: 1, end: 2 } },
      { kind: "day", action: { do: "clear", date: TODAY, until: "9999-99-99" } },
      "drop everything",
      null,
    ];
    for (const c of bad) {
      const r = await askAi("x", says(JSON.stringify({ commands: [c] })).deps);
      expect(r.choices, JSON.stringify(c)).toEqual([]);
      expect(r.problem).toBeTruthy();
      expect(() => runCommand(c)).toThrow();
    }
    const unknown = await askAi("x", says('{"commands":[{"kind":"day","action":{"do":"drop","date":"2026-12-30","key":"block:ghost"}}]}').deps);
    expect(unknown.choices[0].problem).toMatch(/isn't on this day/);
    expect((await askAi("x", says("I'd rather chat.").deps)).problem).toMatch(/couldn't be read/);
    expect((await askAi("x", says('{"commands":[],"say":"The coach can help with that."}').deps)).problem).toBe("The coach can help with that.");
    await expect(askAi("x", says("", "error").deps)).rejects.toThrow(/401/);
  });

  it("reads JSON wherever it stands, and only an object", () => {
    expect(readJsonReply('x {"a":1} y')).toEqual({ a: 1 });
    expect(readJsonReply("[1]")).toBeNull();
    expect(readJsonReply("{oops}")).toBeNull();
  });
});

describe("the endpoint", () => {
  const post = async (body: unknown) => {
    const r = await POST(new Request("http://127.0.0.1/api/command", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));
    return [r.status, await r.json()] as const;
  };
  it("answers bad input with a message, never a crash", async () => {
    for (const body of ["{", {}, { text: "" }, { text: 5 }, { text: "x".repeat(600) }]) expect((await post(body))[0], JSON.stringify(body)).toBe(400);
    for (const run of [{}, [], "x", { kind: "day" }, { kind: "day", action: { do: "move", date: TODAY, key: "block:code", start: 5000 } }]) {
      const [status, j] = await post({ run });
      expect([status, typeof j.error], JSON.stringify(run)).toEqual([409, "string"]);
    }
    expect((await post({ text: "skip reading" }))[1].choices).toHaveLength(1);
  });
});
