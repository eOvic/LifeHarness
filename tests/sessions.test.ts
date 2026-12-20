// Deleting a session: only the conversation goes, never while the coach is still replying in it
// (the turn would save it again when it ends).
import fs from "node:fs";
// Before any import: the store reads LIFEHARNESS_DATA_DIR when it loads.
vi.hoisted(() => {
  const { mkdtempSync } = require("node:fs") as typeof import("node:fs");
  const { join } = require("node:path") as typeof import("node:path");
  const { tmpdir } = require("node:os") as typeof import("node:os");
  process.env.LIFEHARNESS_DATA_DIR = mkdtempSync(join(tmpdir(), "lh-sessions-"));
});
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { DELETE } from "@/app/api/chats/[id]/route";
import { deleteQuestion } from "@/components/DeleteSession";
import { mergeProfile } from "@/src/core/profile";
import { getChat, getProfile, listChats, newChat, saveProfile } from "@/src/server/store";

afterAll(() => fs.rmSync(process.env.LIFEHARNESS_DATA_DIR!, { recursive: true, force: true }));

const del = (id: string) => DELETE(new Request(`http://x/api/chats/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });

describe("deleting a session", () => {
  it("removes an unfinished interview and keeps what it saved to the life map", async () => {
    const chat = newChat("onboarding");
    saveProfile(mergeProfile(getProfile(), { values: [{ name: "Faith first" }] } as never).profile);
    const r = await del(chat.id);
    expect(r.status).toBe(200);
    expect(getChat(chat.id)).toBeNull();
    expect(listChats().map((c) => c.id)).not.toContain(chat.id);
    expect(getProfile().values?.map((v) => v.name)).toContain("Faith first");
  });

  it("refuses while the coach is still replying, and says why", async () => {
    const chat = newChat("replan");
    const busy = (globalThis as unknown as { __lhBusy?: Set<string> }).__lhBusy ?? new Set<string>();
    (globalThis as unknown as { __lhBusy: Set<string> }).__lhBusy = busy;
    busy.add(chat.id);
    try {
      const r = await del(chat.id);
      expect(r.status).toBe(409);
      expect((await r.json()).error).toMatch(/still replying/);
      expect(getChat(chat.id)).not.toBeNull();
    } finally {
      busy.delete(chat.id);
    }
    expect((await del(chat.id)).status).toBe(200);
  });

  it("answers 404 for a session that isn't there, and ignores odd ids", async () => {
    expect((await del("chat_nothere_123456")).status).toBe(404);
    expect((await del("../profile")).status).toBe(404);
    expect(getProfile().values?.map((v) => v.name)).toContain("Faith first"); // nothing outside chats/ is touched
  });

  it("says what stays and what goes", () => {
    const base = { id: "c", kind: "onboarding" as const, phase: "intake" as const };
    expect(deleteQuestion({ ...base, proposal: "none" })).toMatch(/unfinished interview.*stays in your life map/);
    expect(deleteQuestion({ ...base, phase: "plan", proposal: "adopted", adoptedVersion: 3 })).toMatch(/adopted plan \(v3\)/);
    expect(deleteQuestion({ ...base, kind: "replan", phase: "plan", proposal: "proposed" })).toMatch(/never adopted, so it goes too/);
    expect(deleteQuestion({ ...base, kind: "review", phase: "review", proposal: "none" })).toMatch(/weekly review/);
  });
});
