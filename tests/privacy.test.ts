// "See what the AI receives" (Settings → Data & privacy): the real live context, no secrets, and looking
// at it saves nothing. Invented data only.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dirs = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule("node:fs");
  const { join } = process.getBuiltinModule("node:path");
  const root = mkdtempSync(join(process.getBuiltinModule("node:os").tmpdir(), "lh-privacy-"));
  const d = { root, data: join(root, "data"), private: join(root, "private") };
  process.env.LIFEHARNESS_DATA_DIR = d.data;
  process.env.LIFEHARNESS_AUTH_FILE = join(d.private, "auth.json"); // the private folder: this test's own
  return d;
});
import { GET } from "@/app/api/privacy/route";
import type { Plan, Profile } from "@/src/core/types";
import { doctrine, liveContext } from "@/src/server/prompts";
import * as store from "@/src/server/store";

const SECRETS = ["sk-fake-privacy-test-key", "GOCSPX-fake-privacy-secret", "fake-refresh-token", "fake-access-token"];
const profile: Profile = { timezone: "UTC", weekStart: "mon", name: "Noor", about: "Learns the oud", sleep: { bed: "22:00", wake: "06:00" } };
const plan: Plan = {
  version: 3,
  createdAt: "2026-10-01T00:00:00Z",
  adoptedAt: "2026-10-01T00:00:00Z",
  approach: "Short practice before work",
  goals: [],
  blocks: [{ id: "oud", title: "Oud practice", category: "deep", durationMin: 60, earliest: "08:00", latest: "09:30", core: true, priority: 1 }],
  snapshot: structuredClone(profile),
};
const get = (query: string) => GET(new Request(`http://x/api/privacy${query}`));
const preview = async (phase: string) => (await (await get(`?phase=${phase}`)).json()) as { phase: string; text: string; instructions: string[] };
/** Every file in the scratch folder, with its contents. */
const files = () => Object.fromEntries((fs.readdirSync(dirs.root, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dirs.root, f)).isFile()).sort().map((f) => [f, fs.readFileSync(path.join(dirs.root, f), "utf8")]));

beforeAll(() => {
  fs.mkdirSync(dirs.private, { recursive: true });
  fs.writeFileSync(path.join(dirs.private, "auth.json"), JSON.stringify({ openai: { type: "api_key", key: SECRETS[0] } }));
  fs.writeFileSync(path.join(dirs.private, "google-calendar.json"), JSON.stringify({ clientId: "1-x.apps.googleusercontent.com", clientSecret: SECRETS[1], refreshToken: SECRETS[2], accessToken: SECRETS[3] }));
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-30T12:00:00Z") }); // a Wednesday
  store.saveProfile(structuredClone(profile));
  store.savePlans([plan]);
  store.saveTracking({ "2026-12-28": { "block:oud": { status: "done", at: "", title: "Oud practice", core: true, category: "deep" } } });
});
afterAll(() => {
  vi.useRealTimers();
  fs.rmSync(dirs.root, { recursive: true, force: true });
});

describe("what the AI receives", () => {
  it("holds the life map and the plan, and in a review the week's tracking report", async () => {
    const [p, r] = [await preview("plan"), await preview("review")];
    for (const { text } of [p, r]) {
      for (const part of ["## Life map (JSON)", "Learns the oud", "## Adopted plan (v3)", "Oud practice", "Short practice before work"]) expect(text).toContain(part);
    }
    expect(p.text).toContain("phase: plan.");
    expect(p.text).not.toContain("## Tracking report");
    expect(r.text).toContain("(2026-12-28 to 2027-01-03, the current week, not over yet)");
  });

  it("is what a session started now sends, word for word", async () => {
    const shown = { plan: await preview("plan"), review: await preview("review") };
    expect(shown.plan.text).toBe(liveContext(store.newChat("replan")));
    expect(shown.review.text).toBe(liveContext(store.newChat("review")));
    fs.rmSync(path.join(dirs.data, "chats"), { recursive: true }); // only these two, made here
  });

  it("names every instruction file the coach gets, in order", async () => {
    for (const enabled of [false, true]) {
      store.saveProfile({ ...profile, faith: { enabled } });
      for (const phase of ["plan", "review"] as const) {
        const { instructions } = await preview(phase);
        expect(instructions.map((f) => fs.readFileSync(path.join("prompts", f), "utf8").trim()).join("\n\n---\n\n")).toBe(doctrine(phase));
      }
    }
  });

  it("holds no key, sign-in or token", async () => {
    for (const phase of ["plan", "review"]) {
      const body = await (await get(`?phase=${phase}`)).text();
      for (const s of [...SECRETS, "apps.googleusercontent.com", dirs.private]) expect(body).not.toContain(s);
    }
  });

  it("changes no file and makes no session", async () => {
    const before = files();
    await preview("plan");
    await preview("review");
    expect(files()).toEqual(before);
    expect(fs.existsSync(path.join(dirs.data, "chats"))).toBe(false);
  });

  it("knows only planning and reviews", async () => {
    for (const q of ["", "?phase=intake", "?phase=../base"]) expect((await get(q)).status).toBe(400);
  });
});
