// The command bar's server side: proposals say what they'd change and save nothing; confirming does it
// and can be undone; the AI's answers are checked like anyone's input.
import fs from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const [f, os, p] = ["node:fs", "node:os", "node:path"].map((m) => process.getBuiltinModule(m)) as [typeof import("node:fs"), typeof import("node:os"), typeof import("node:path")];
  process.env.LIFEHARNESS_DATA_DIR = f.mkdtempSync(p.join(os.tmpdir(), "lh-command-"));
});
vi.mock("@/src/server/google-calendar", () => ({ syncSoon: vi.fn() }));
vi.mock("@/src/server/llm", () => ({
  NoModelError: class extends Error {},
  resolveModel: vi.fn().mockRejectedValue(new Error("No model in this test")),
}));
import { POST } from "@/app/api/command/route";
import type { BlockSpec, Profile } from "@/src/core/types";
import { askAi, checkCommand, interpret, readJsonReply, runCommand } from "@/src/server/command";
import { NoModelError, resolveModel } from "@/src/server/llm";
import * as outcomes from "@/src/server/outcomes";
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

  it("names the day on marks and never describes tomorrow's changes as today's", () => {
    const before = files();
    for (const text of ["finished coding Friday", "finished coding tomorrow", "clear tomorrow evening"]) {
      expect(interpret(text)).toMatchObject({ choices: [], problem: expect.any(String) });
    }
    expect(interpret("clear tomorrow").choices[0]).toMatchObject({ label: "Clear tomorrow", details: expect.arrayContaining(["Coding: let go"]) });
    expect(interpret("clear tomorrow through Friday").choices[0].details).toContain("tomorrow · Reading: let go");
    expect(files()).toBe(before);
    const mark = interpret("finished coding today").choices[0];
    expect(mark.label).toMatch(/Coding.*today/);
    expect(runCommand(mark.command).done).toMatch(/Coding.*today/);
  });

  it("does it once confirmed, and undoes each kind", () => {
    const steps: [string, () => void][] = [
      ["move reading to 18:00", () => expect(at(TODAY, "block:read")).toBe(1080)],
      ["dentist tomorrow at 15:00", () => expect(scheduleDay("2026-12-31").day.blocks.some((b) => b.title === "Dentist")).toBe(true)],
      ["done coding", () => expect(store.getTracking()[TODAY]["block:code"].status).toBe("done")],
      ["I read 20 pages", () => expect(store.getTracking()[TODAY]["goal:pages"].amount).toBe(20)],
      ["essay due friday", () => expect(store.getProfile().deadlines).toMatchObject([{ title: "Essay", date: "2027-01-01" }])],
      ["every day: drink water", () => expect(store.getProfile().tasks).toMatchObject([{ title: "Drink water", since: TODAY }])],
      ["pause reading for 3 days", () => expect(at("2027-01-01", "block:read")).toBeUndefined()],
    ];
    for (const [text, check] of steps) {
      const choice = interpret(text).choices[0];
      const r = runCommand(choice.command, choice.previewId);
      check();
      expect(undoLast(r.undo!), text).toBeTruthy();
      const p = store.getProfile();
      expect([p.goals, p.deadlines ?? [], p.tasks ?? [], store.getDayChanges()], text).toEqual([profile.goals, [], [], {}]);
      expect(Object.values(store.getTracking()).flatMap((d) => Object.keys(d)), text).toEqual([]);
    }
  });

  it("checks supplied units and passes the canonical unit through to the write", () => {
    const c = { today: TODAY, nowMin: 720, days: [], measured: outcomes.measuredGoals() };
    const log = { kind: "progress", goalId: "pages", amount: 5, date: TODAY };
    for (const unit of ["chapters", "", null, 4]) expect(checkCommand({ ...log, unit }, c)).toMatch(/unit.*changed/);
    expect(checkCommand(log, c)).toMatchObject({ unit: "pages" });
    const write = vi.spyOn(outcomes, "logAmount");
    try {
      runCommand({ ...log, unit: " PAGES " });
      expect(write).toHaveBeenCalledWith("pages", TODAY, 5, "pages");
    } finally {
      write.mockRestore();
    }
  });

  it("doesn't relabel a pending amount if the goal's unit changed", () => {
    const choice = interpret("I read 20 pages").choices[0];
    const edited = store.getProfile();
    edited.goals![0].unit = "chapters";
    store.saveProfile(edited);
    const before = files();
    expect(() => runCommand(choice.command)).toThrow(/unit.*changed/);
    expect(files()).toBe(before);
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
    const r = await askAi("I'd rather read at 19:00, and remind me to stretch daily", ai.deps);
    expect(r.choices.map((c) => c.label)).toEqual(["Move Reading, today 19:00", "Daily task: Stretch"]);
    expect(files()).toBe(before);
    const sent = JSON.stringify(ai.calls[0].messages);
    expect(sent).toContain("block:read");
    expect(sent).toContain("Finish the statistics book [pages], counted in pages");
    expect(sent).toContain("2027-01-12"); // day 14 including today
    expect(sent).not.toContain("2027-01-13");
  });

  const day = (action: object) => ({ kind: "day", action });
  const move = (start: string, x = {}) => day({ do: "move", date: TODAY, key: "block:read", start, ...x });
  const log = (amount: number, x = {}) => ({ kind: "progress", goalId: "pages", amount, unit: "pages", date: TODAY, ...x });

  // Whatever the words or the language: the model read them, its fields are valid, and the person confirms.
  it.each<[string, object, string]>([
    ["I wrapped up the coding a while ago", { kind: "mark", date: TODAY, key: "block:code", status: "done" }, "Mark Coding ✓ done, today"],
    ["let's do my book time at 7pm instead", move("19:00"), "Move Reading, today 19:00"],
    ["the library closes at 6, so read after 19:00 and code at 20:00", move("19:00"), "Move Reading, today 19:00"],
    ["my in-laws are visiting tomorrow, nothing will get done", day({ do: "clear", date: "2026-12-31" }), "Clear tomorrow"],
    ["no reading this week, my eyes hurt", day({ do: "drop", date: TODAY, key: "block:read", until: "2027-01-03" }), "Let go of Reading, today to Sun 3 Jan"],
    ["remind me each morning to take my vitamins", { kind: "task", title: "Take vitamins" }, "Daily task: Take vitamins"],
    ["déplace la lecture à 19h", move("19:00"), "Move Reading, today 19:00"],
    ["j'ai lu 20 pages", log(20), "Log 20 pages, today"],
    ["dentiste demain à 15h", day({ do: "add", date: "2026-12-31", title: "Dentiste", start: "15:00", end: "16:00" }), "Add Dentiste, tomorrow 15:00"],
    ["أجّل القراءة إلى الساعة ١٩:٠٠", move("19:00"), "Move Reading, today 19:00"],
    ["قرأت 20 صفحة", log(20), "Log 20 pages, today"],
  ])("takes a request in any words: %s", async (text, command, label) => {
    const before = files();
    const r = await askAi(text, says(JSON.stringify({ commands: [command] })).deps);
    expect(r).toMatchObject({ ai: true, choices: [{ label }] });
    expect(r.choices[0].problem).toBeUndefined();
    expect((r.choices[0].check ?? []).join()).not.toMatch(/didn't write|You wrote/);
    expect(files()).toBe(before);
  });

  it.each<[string, object, RegExp]>([
    ["Could reading go a little later in the day?", move("15:35"), /didn't write 15:35/],
    ["Could reading go at 15:35?", move("15:35", { every: true }), /Every week from now on/],
    ["Could reading go at 15:35?", move("15:35", { end: "20:15" }), /length changes too: 1h → 4h/],
    ["Could reading go at 15:35 tomorrow?", move("15:35"), /You wrote tomorrow; this is for today/],
    ["Fit in a call sometime today", day({ do: "add", date: TODAY, title: "Call", start: "15:35", end: "16:35" }), /didn't write 15:35/],
    ["The essay is due today", { kind: "deadline", title: "Essay", date: TODAY, time: "15:35" }, /didn't write 15:35/],
    ["Clear tomorrow evening", day({ do: "clear", date: "2026-12-31" }), /whole day, not only a part/],
    ["Finished coding Friday", { kind: "mark", date: TODAY, key: "block:code", status: "done" }, /You wrote Friday.*for today/],
    ["I read a bit yesterday", log(5), /didn't write 5\. .*,You wrote Tuesday.*for today/],
  ])("points out what the request doesn't say: %s", async (text, command, want) => {
    const before = files();
    const r = await askAi(text, says(JSON.stringify({ commands: [command] })).deps);
    expect(r.choices[0].check?.join()).toMatch(want);
    expect(files()).toBe(before);
  });

  it("shows its other suggestions again as the day stands, without asking anyone", async () => {
    const both = [move("19:00"), day({ do: "move", date: TODAY, key: "block:code", start: "19:30" })];
    const text = "reading at 19:00 and coding at 19:30";
    const first = await askAi(text, says(JSON.stringify({ commands: both })).deps);
    expect(first.choices.map((c) => c.label)).toEqual(["Move Reading, today 19:00", "Move Coding, today 19:30"]);
    runCommand(first.choices[0].command, first.choices[0].previewId);
    expect(() => runCommand(first.choices[1].command, first.choices[1].previewId)).toThrow(/changed/); // its preview is old
    const r = await POST(new Request("http://x/api/command", { method: "POST", body: JSON.stringify({ again: [first.choices[1].command], text }) }));
    const left = await r.json();
    expect(resolveModel).not.toHaveBeenCalled();
    expect(left.choices[0].details.join()).toContain("Reading"); // now in its way
    expect(runCommand(left.choices[0].command, left.choices[0].previewId).done).toBe("Moved Coding, today 19:30");
  });

  it("never suggests an undo", async () => {
    expect((await askAi("oops", says('{"commands":[{"kind":"undo"}]}').deps)).choices).toEqual([]);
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
  it("only treats the boolean true as consent to contact a model", async () => {
    for (const ask of [undefined, false, "false", "true", 1, {}]) {
      const [status, j] = await post({ text: "make my week calmer", ask });
      expect(status).toBe(200);
      expect(j.canAsk).toBe(true);
    }
    expect(resolveModel).not.toHaveBeenCalled();
    vi.mocked(resolveModel).mockRejectedValueOnce(new NoModelError());
    expect((await post({ text: "make my week calmer", ask: true }))[0]).toBe(503);
    expect(resolveModel).toHaveBeenCalledTimes(1);
  });

  it("binds Undo to the displayed change, even when the newer change has the same label", async () => {
    const first = runCommand(interpret("I read 5 pages").choices[0].command);
    const { command, previewId } = (await post({ text: "undo" }))[1].choices[0];
    expect(previewId).toBe(first.undo);
    const second = runCommand(interpret("I read 5 pages").choices[0].command);
    const before = files();
    for (const id of [previewId, undefined, "", null]) {
      expect((await post({ run: command, previewId: id }))[0]).toBe(409);
      expect(files()).toBe(before);
    }
    const current = interpret("undo").choices[0];
    expect(current.previewId).toBe(second.undo);
    expect((await post({ run: current.command, previewId: current.previewId }))[0]).toBe(200);
    expect(store.getTracking()[TODAY]["goal:pages"].amount).toBe(5);
  });

  it("rejects a stale day preview before writing anything", async () => {
    const { command, previewId } = (await post({ text: "clear tomorrow" }))[1].choices[0];
    expect(previewId).toBeTruthy();
    const original = files();
    for (const id of [undefined, null, false, "", {}, "different"]) {
      expect((await post({ run: command, previewId: id }))[0]).toBe(409);
      expect(files()).toBe(original);
    }
    const change = interpret("skip reading tomorrow").choices[0];
    runCommand(change.command, change.previewId);
    const before = files();
    const [status, body] = await post({ run: command, previewId });
    expect(status).toBe(409);
    expect(body.error).toMatch(/schedule changed/i);
    expect(files()).toBe(before);
  });

  it("answers bad input with a message, never a crash", async () => {
    for (const body of ["{", {}, { text: "" }, { text: 5 }, { text: "x".repeat(600) }]) expect((await post(body))[0], JSON.stringify(body)).toBe(400);
    for (const run of [{}, [], "x", { kind: "day" }, { kind: "day", action: { do: "move", date: TODAY, key: "block:code", start: 5000 } }]) {
      const [status, j] = await post({ run });
      expect([status, typeof j.error], JSON.stringify(run)).toEqual([409, "string"]);
    }
    expect((await post({ text: "skip reading" }))[1].choices).toHaveLength(1);
  });
});
