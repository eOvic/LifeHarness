// Focus sessions that outlive their block: they can always be ended, old notification and tray buttons
// only act on their own session, and every extension asks again. The server, the shell and the page.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const page = vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "lh-focus-"));
  process.env.LIFEHARNESS_DATA_DIR = dir;
  return { now: null as unknown };
});
// Rendering to a string runs no effects, so /api/now is never fetched: the state that starts as null
// (useNow) starts as what the server would answer instead.
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: (init: unknown) => react.useState(init === null ? page.now : init) };
});
import { POST as focusPost } from "@/app/api/focus/route";
import { GET as nowGet } from "@/app/api/now/route";
import { GET as remindersGet } from "@/app/api/reminders/route";
import { POST as trackPost } from "@/app/api/track/route";
import { DetachedFocus, FocusControls } from "@/components/Focus";
import { addDays } from "@/src/core/time";
import type { BlockSpec, Plan, Profile } from "@/src/core/types";
import { applyChange } from "@/src/server/day-changes";
import { getFocus, nowState, startFocus, stopFocus } from "@/src/server/focus";
import * as store from "@/src/server/store";

afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true });
});

const MON = "2026-12-28";
const TUE = addDays(MON, 1);
const CODE = "block:code"; // 08:00–09:30
const READ = "block:read"; // 10:00–11:00
const profile: Profile = { timezone: "UTC", weekStart: "mon", sleep: { bed: "22:00", wake: "06:00" } };
const specs: BlockSpec[] = [
  { id: "code", title: "Coding", category: "deep", durationMin: 90, earliest: "08:00", latest: "09:30" },
  { id: "read", title: "Reading", category: "learn", durationMin: 60, earliest: "10:00", latest: "11:00" },
];
const plan = (blocks = specs): Plan => ({ version: 1, createdAt: `${MON}T00:00:00Z`, adoptedAt: `${MON}T00:00:00Z`, approach: "", goals: [], blocks, snapshot: structuredClone(profile) });
const clock = (hm: string, date = MON) => vi.setSystemTime(new Date(`${date}T${hm}:00Z`));
const marks = (date = MON) => Object.fromEntries(Object.entries(store.getTracking()[date] ?? {}).map(([k, m]) => [k, m.status]));

const post = async (body: object) => {
  const r = await focusPost(new Request("http://x/api/focus", { method: "POST", body: JSON.stringify(body) }));
  return { status: r.status, ...((await r.json()) as { error?: string; marked?: string | null; focus?: { id: string; endsAt: string } }) };
};
const timesUp = async () => ((await (await remindersGet()).json()) as { items: { id: string; kind?: string; focusId?: string }[] }).items.filter((r) => r.kind === "end");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${MON}T08:10:00Z`) });
  store.saveProfile(structuredClone(profile));
  store.savePlans([plan()]);
  store.saveTracking({});
  store.saveDayChanges({});
  store.writeJson("focus.json", null);
  page.now = null;
});

describe("the focus session (server)", () => {
  it("an old button can't stop, mark or extend the session that runs now", async () => {
    const old = startFocus(MON, CODE);
    stopFocus(null);
    clock("10:05");
    const cur = startFocus(MON, READ);
    expect(cur.id).not.toBe(old.id);
    for (const body of [{ action: "stop", status: "done" }, { action: "stop", status: null }, { action: "extend", min: 5 }])
      expect(await post({ ...body, id: old.id })).toMatchObject({ status: 409, error: "That focus session is over." });
    expect(getFocus()).toEqual(cur);
    expect(marks()).toEqual({});
    expect(await post({ action: "stop", status: "done", id: cur.id })).toMatchObject({ status: 200, marked: "done" });
    expect(marks()).toEqual({ [READ]: "done" });
    expect((await post({ action: "stop", status: "done", id: cur.id })).status).toBe(409); // pressed twice
  });

  it("a session saved before sessions had an id gets a stable one", async () => {
    store.writeJson("focus.json", { date: MON, key: CODE, title: "Coding", startedAt: `${MON}T08:00:00.000Z`, endsAt: `${MON}T09:30:00.000Z` });
    const id = getFocus()!.id;
    expect(id).toBeTruthy();
    expect(nowState().focus?.id).toBe(id);
    expect((await post({ action: "extend", min: 5, id })).status).toBe(200);
    expect(getFocus()!.id).toBe(id);
    expect((await post({ action: "stop", status: "half", id })).status).toBe(200);
    expect(marks()).toEqual({ [CODE]: "half" });
  });

  it("doesn't replace a session with time left; starting the same block again keeps it", async () => {
    const f = startFocus(MON, CODE);
    await post({ action: "extend", min: 60 }); // to 10:30, into the next block
    clock("10:05");
    const r = await post({ action: "start", date: MON, key: READ });
    expect(r.status).toBe(409);
    expect(r.error).toContain("Coding");
    expect(getFocus()).toMatchObject({ id: f.id, key: CODE });
    expect((await post({ action: "start", date: MON, key: CODE })).focus).toEqual(getFocus()); // past the block's own end, still running
  });

  it("a session that ran out makes way for the next, and its block still waits for a mark", async () => {
    const old = startFocus(MON, CODE);
    clock("10:05");
    expect(await post({ action: "start", date: MON, key: "block:nope" })).toMatchObject({ status: 404 });
    expect(getFocus()).toEqual(old); // a refused start ends nothing
    const r = await post({ action: "start", date: MON, key: READ });
    expect(r.status).toBe(200);
    expect(r.focus!.id).not.toBe(old.id);
    expect(marks()).toEqual({});
    expect(nowState().unmarked.map((u) => u.title)).toEqual(["Coding"]);
  });

  it("ends when its block is gone from the day, marking nothing", async () => {
    clock("10:05");
    startFocus(MON, READ);
    expect(() => applyChange({ do: "drop", date: MON, key: READ })).toThrow(/Finish focusing/);
    // Older versions allowed a drop while focusing. A timer saved that way must still be stoppable.
    store.saveDayChanges({ [MON]: { at: new Date().toISOString(), dropped: [READ] } });
    expect(await post({ action: "stop", status: "done" })).toMatchObject({ status: 200, marked: null });
    expect(getFocus()).toBeNull();
    startFocus(MON, CODE, Date.parse(`${MON}T09:00:00Z`));
    store.savePlans([plan([specs[1]])]); // a new plan without it
    expect(await post({ action: "stop", status: "suggested" })).toMatchObject({ status: 200, marked: null });
    expect(getFocus()).toBeNull();
    expect(marks()).toEqual({});
  });

  it("yesterday's session can be marked, or ended without a mark", async () => {
    startFocus(MON, CODE);
    clock("10:05", TUE);
    expect(await post({ action: "stop", status: "half" })).toMatchObject({ status: 200, marked: "half" });
    expect([marks(MON), marks(TUE)]).toEqual([{ [CODE]: "half" }, {}]);
    store.writeJson("focus.json", { id: "x", date: "2026-11-01", key: "block:long-gone", title: "Old", startedAt: "2026-11-01T08:00:00Z", endsAt: "2026-11-01T09:00:00Z" });
    expect(await post({ action: "stop", status: null, id: "x" })).toMatchObject({ status: 200, marked: null });
    expect(getFocus()).toBeNull();
  });

  it("every extension is a new reminder that says which session it's about", async () => {
    const f = startFocus(MON, CODE);
    const [first] = await timesUp();
    expect(first.focusId).toBe(f.id);
    await post({ action: "extend", min: 5, id: f.id });
    const [second] = await timesUp();
    expect(second.id).not.toBe(first.id);
    expect(second.focusId).toBe(f.id);
  });

  it("+5 min long after the end doesn't count the time in between as focused", async () => {
    startFocus(MON, CODE); // 08:10 to 09:30
    clock("14:00");
    await post({ action: "extend", min: 5 });
    expect(nowState().focus).toMatchObject({ minLeft: 5, focusedMin: 80 });
  });
});

// ---- the desktop shell ----------------------------------------------------------------------------------
// electron/main.cjs itself, with a stand-in for Electron and its requests answered by the real routes.
type Item = { label?: string; click?: () => void; submenu?: Item[] };
type Shown = { title: string; body: string; press: (text: string) => void };
const require_ = createRequire(import.meta.url);

function shell() {
  const shown: Shown[] = [];
  const tray = { menu: [] as Item[], tip: "", setContextMenu: (m: Item[]) => (tray.menu = m), setToolTip: (t: string) => (tray.tip = t), setTitle: () => {} };
  const userData = path.join(store.DATA_DIR, "shell");
  const nothing = () => {};
  class Notification {
    static isSupported = () => true;
    private handlers: Record<string, (e: object) => void> = {};
    constructor(private o: { title: string; body: string; actions: { text: string }[] }) {}
    on(event: string, run: (e: object) => void) {
      this.handlers[event] = run;
    }
    show() {
      const { title, body, actions } = this.o;
      shown.push({ title, body, press: (text) => this.handlers.action({ actionIndex: actions.findIndex((a) => a.text === text) }) });
    }
  }
  const electron = {
    app: { setName: nothing, requestSingleInstanceLock: () => true, getPath: () => userData, whenReady: () => new Promise(nothing), on: nothing, isPackaged: true },
    ipcMain: { on: nothing, handle: nothing },
    Menu: { buildFromTemplate: (items: Item[]) => items },
    Notification,
  };
  const routes: Record<string, (req: Request) => Response | Promise<Response>> = { "/api/now": nowGet, "/api/reminders": remindersGet, "/api/focus": focusPost, "/api/track": trackPost };
  const answer = async (p: string, init: RequestInit, cb: (res: EventEmitter) => void) => {
    const r = await routes[p](new Request(`http://x${p}`, init));
    const res = Object.assign(new EventEmitter(), { statusCode: r.status, setEncoding: nothing });
    cb(res);
    res.emit("data", await r.text());
    res.emit("end");
  };
  const http = {
    get: (url: string, _o: object, cb: (res: EventEmitter) => void) => (void answer(new URL(url).pathname, {}, cb), { on: nothing, setTimeout: nothing }),
    request: (o: { path: string }, cb: (res: EventEmitter) => void) => ({ on: nothing, setTimeout: nothing, end: (body: string) => void answer(o.path, { method: "POST", body }, cb) }),
  };
  const main = path.resolve("electron/main.cjs");
  const load = (id: string) => (id === "electron" ? electron : id === "node:http" ? http : require_(id.startsWith(".") ? path.join(path.dirname(main), id) : id));
  const run = new Function("require", "process", "__dirname", "setTimeout", "clearTimeout", "useTray", `${fs.readFileSync(main, "utf8")}\n;appOrigin = "http://127.0.0.1:1"; tray = useTray; return { refreshReminders, refreshTray };`);
  // Timers: only what is due now runs; a test moves the clock and refreshes, as the shell does every 5 minutes.
  const api = run(load, { platform: "linux", env: { LIFEHARNESS_DATA_DIR: store.DATA_DIR }, argv: [], on: nothing }, path.dirname(main), (f: () => void, ms: number) => void (ms <= 0 && setImmediate(f)), nothing, tray) as {
    refreshReminders: () => Promise<void>;
    refreshTray: () => Promise<void>;
  };
  const labels = () => tray.menu.map((i) => i.label ?? "-");
  const find = (label: string, items = tray.menu) => items.find((i) => i.label?.startsWith(label));
  return { ...api, shown, tray, labels, find, log: () => fs.readFileSync(path.join(userData, "logs", "main.log"), "utf8") };
}

describe("the notifications and the tray (shell)", () => {
  it("Done on an old notification leaves the block that runs now alone, and says why", async () => {
    const s = shell();
    startFocus(MON, CODE);
    clock("09:30");
    await s.refreshReminders();
    await vi.waitFor(() => expect(s.shown.map((n) => n.title)).toEqual(["Time's up: Coding"]));
    clock("10:05");
    startFocus(MON, READ);
    s.shown[0].press("✓ Done");
    await vi.waitFor(() => expect(s.shown.at(-1)!.body).toBe("That focus session is over."));
    expect(marks()).toEqual({});
    expect(getFocus()?.key).toBe(READ);
    expect(s.log()).not.toMatch(/Coding|Reading/); // the log stays free of plan details
  });

  it("asks again after +5 min", async () => {
    const s = shell();
    const f = startFocus(MON, CODE);
    clock("09:30");
    await s.refreshReminders();
    await vi.waitFor(() => expect(s.shown).toHaveLength(1));
    s.shown[0].press("+5 min");
    await vi.waitFor(() => expect(getFocus()!.endsAt > f.endsAt).toBe(true));
    clock("09:36");
    await s.refreshReminders();
    await vi.waitFor(() => expect(s.shown.map((n) => n.title)).toEqual(["Time's up: Coding", "Time's up: Coding"]));
    s.shown[1].press("½ Half");
    await vi.waitFor(() => expect(marks()).toEqual({ [CODE]: "half" }));
    expect(getFocus()).toBeNull();
  });

  it("the tray offers an expired session's marks and the current block's Start, each for its own session", async () => {
    const s = shell();
    startFocus(MON, CODE);
    clock("10:05", TUE);
    await s.refreshTray();
    expect(s.labels()).toEqual(expect.arrayContaining(["Time's up: Coding", "Stop and mark", "+5 min", "▶ Start focus"]));
    expect(s.labels().some((l) => l.startsWith("Now: Reading"))).toBe(true);
    const old = s.find("Stop and mark")!.submenu!;
    s.find("▶ Start focus")!.click!();
    await vi.waitFor(() => expect(s.labels().some((l) => l.startsWith("Focus: Reading"))).toBe(true));
    s.find("✓ Done", old)!.click!(); // the menu as it was before
    await vi.waitFor(() => expect(s.shown.at(-1)?.body).toBe("That focus session is over."));
    expect([marks(MON), marks(TUE)]).toEqual([{}, {}]);
    s.find("End without marking", s.find("Stop and mark")!.submenu)!.click!();
    await vi.waitFor(() => expect(getFocus()).toBeNull());
    expect(marks(TUE)).toEqual({});
  });
});

// ---- the page ----------------------------------------------------------------------------------------------
describe("the timer on Today", () => {
  /** The Now card's controls for `key`, and the card of its own, as Today shows them. */
  const today = (key?: string, marked?: "done") => {
    page.now = nowState();
    const date = nowState().date;
    return {
      card: key ? renderToStaticMarkup(createElement(FocusControls, { date, blockKey: key, marked })) : "",
      detached: renderToStaticMarkup(createElement(DetachedFocus, { date, currentKey: key })),
    };
  };
  const START = "Start focus";

  it("shows the session on the Now card while its block is current, also when it's already marked", () => {
    startFocus(MON, CODE);
    for (const marked of [undefined, "done"] as const) {
      const { card, detached } = today(CODE, marked);
      expect(card).toContain("Stop");
      expect(card).not.toContain(START);
      expect(detached).toBe("");
    }
    stopFocus(null);
    expect(today(CODE).card).toContain(START);
    expect(today(CODE, "done").card).toBe("");
  });

  it("shows an expired session on a card of its own, with every way to end it, and offers Start for the current block", () => {
    startFocus(MON, CODE);
    for (const [date, key] of [[MON, READ], [TUE, CODE], [TUE, READ], [MON, undefined]] as const) {
      clock(key === CODE ? "08:30" : "10:05", date);
      const { card, detached } = today(key);
      for (const text of ["Coding", "up", "Done", "Half", "Skipped", "5 min", "End without marking"]) expect(detached, `${date} ${key}`).toContain(text);
      if (key) expect(card).toContain(START);
      expect(card).not.toContain("Focusing on");
    }
  });

  it("while a session for another block still runs, the Now card only names it", async () => {
    startFocus(MON, CODE);
    await post({ action: "extend", min: 60 });
    clock("10:05");
    const { card, detached } = today(READ);
    expect(card).toContain("Focusing on Coding");
    expect(card).not.toContain(START);
    expect(detached).toContain("25:00");
    expect(detached).toContain("End without marking");
  });

  it("shows nothing without a session", () => {
    expect(today(CODE).detached).toBe("");
    expect(today().detached).toBe("");
  });
});
