// What the coach would receive right now (Settings → Data & privacy → "See what the AI receives"): the
// same live context a turn sends, for a session that is never saved, and the names of the instruction
// files that go with it.
import fs from "node:fs";
import path from "node:path";
import { FAITH_FRAGMENT, liveContext } from "@/src/server/prompts";
import { getProfile, type ChatRecord } from "@/src/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A session you could start now, in memory only (newChat() would save it). */
function session(phase: "plan" | "review"): ChatRecord {
  const now = new Date().toISOString();
  return {
    id: "preview",
    kind: phase === "review" ? "review" : "replan",
    title: "",
    phase,
    createdAt: now, // a review is about the week it starts in, as on the review page
    updatedAt: now,
    messages: [],
    pending: null,
    questions: {},
    answers: {},
    proposal: null,
    usage: { cost: 0, input: 0, output: 0, calls: 0 },
  };
}

/** The files doctrine() joins, in its order (tests/privacy.test.ts keeps the two in step). */
function instructionFiles(phase: "plan" | "review", faith: boolean): string[] {
  const dir = path.join(/*turbopackIgnore: true*/ process.env.LIFEHARNESS_PROMPTS_DIR || path.join(process.cwd(), "prompts"), "shared");
  const shared = fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => /^\d+-[\w.-]+\.md$/.test(f))
    .sort()
    .map((f) => `shared/${f}`);
  return ["base.md", phase === "review" ? "review.md" : "planner.md", ...shared, ...(faith ? [FAITH_FRAGMENT] : [])];
}

export async function GET(req: Request) {
  const phase = new URL(req.url).searchParams.get("phase");
  if (phase !== "plan" && phase !== "review") return Response.json({ error: "phase must be plan | review" }, { status: 400 });
  const profile = getProfile();
  return Response.json({ phase, text: liveContext(session(phase), profile), instructions: instructionFiles(phase, !!profile.faith?.enabled) });
}
