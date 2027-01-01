// Only the sign-ins LifeHarness chose are offered, whatever pi's library brings. No network.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const [f, os, p] = ["node:fs", "node:os", "node:path"].map((m) => process.getBuiltinModule(m)) as [typeof import("node:fs"), typeof import("node:os"), typeof import("node:path")];
  const d = f.mkdtempSync(p.join(os.tmpdir(), "lh-signins-"));
  process.env.LIFEHARNESS_DATA_DIR = p.join(d, "data");
  process.env.LIFEHARNESS_CONFIG_DIR = d;
  process.env.LIFEHARNESS_AUTH_FILE = p.join(d, "auth.json");
  process.env.LIFEHARNESS_CLAUDE_BIN = p.join(d, "no-claude");
  for (const k of Object.keys(process.env)) if (/_API_KEY$|_TOKEN$/.test(k)) delete process.env[k];
  return d;
});
import { disconnect, listProviders, runLogin } from "@/src/server/connections";
import { availableModels, NoModelError, resolveModel, runtime } from "@/src/server/llm";
import { SIGN_INS } from "@/src/server/sign-ins";
import { getSettings, saveSettings } from "@/src/server/store";

const ULTRA = "google-ai-ultra";
const auth = path.join(dir, "auth.json");
const signedIn = (provider: string) => ({ [provider]: { type: "oauth", access: "fake", refresh: "fake", expires: Date.now() + 36e5 } });
const start = (stored: object) => {
  fs.writeFileSync(auth, JSON.stringify(stored), { mode: 0o600 });
  (globalThis as { __lhRuntime?: unknown }).__lhRuntime = undefined; // as after a restart
};
beforeEach(() => start({}));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("sign-ins", () => {
  it("offers exactly those listed, though the library has more", async () => {
    const inLibrary = (await runtime()).getProviders().filter((p) => p.auth.oauth).map((p) => p.id);
    expect(inLibrary).toContain(ULTRA); // else this test proves nothing: pick another unlisted one
    const shown = await listProviders();
    expect(shown.filter((p) => p.signIn && !p.claudeCode).map((p) => p.id).sort()).toEqual(Object.keys(SIGN_INS).sort());
    expect(shown.some((p) => p.id === ULTRA)).toBe(false);
  });

  it.each([ULTRA, "anthropic"])("refuses to start one that isn't: %s", async (provider) => {
    const events: unknown[] = [];
    await expect(runLogin({ provider, method: "oauth" }, (e) => events.push(e), new AbortController().signal)).rejects.toThrow(provider === ULTRA ? /another app only/ : /Claude Code/);
    expect(events).toEqual([]);
  });

  it("doesn't use one left from 0.10.0, says why, and lets go of it", async () => {
    start(signedIn(ULTRA));
    const model = (await runtime()).getModels(ULTRA)[0];
    saveSettings({ ...getSettings(), model: `${ULTRA}/${model.id}` });
    expect((await (await runtime()).getAvailable()).some((m) => m.provider === ULTRA)).toBe(true); // the library would
    expect(await availableModels()).toEqual([]);
    await expect(resolveModel()).rejects.toThrow(NoModelError);
    expect((await listProviders()).find((p) => p.id === ULTRA)).toMatchObject({ connected: true, via: "oauth", models: 0, signInBlocked: expect.stringMatching(/another app only.*API key/) });
    await disconnect(ULTRA);
    expect(JSON.parse(fs.readFileSync(auth, "utf8"))).toEqual({});
    expect(getSettings().model).toBeUndefined();
    expect((await listProviders()).some((p) => p.id === ULTRA)).toBe(false);
  });

  it("still uses a listed one", async () => {
    start(signedIn("xai"));
    expect((await resolveModel()).provider).toBe("xai");
    expect((await listProviders()).find((p) => p.id === "xai")).toMatchObject({ connected: true, via: "oauth" });
  });
});
