// System prompt = base doctrine + phase doctrine + shared fragments (+ the faith fragment, only for
// people with the faith module on) + live context.
// Static text first (cache-friendly), the person's current state last.
import fs from "node:fs";
import path from "node:path";
import { coverageText } from "../core/profile";
import { patternsText } from "../core/insights";
import { goalProgress, progressText, reviewPeriod } from "../core/outcomes";
import { reportText, weekLabel } from "../core/report";
import { fmt, nowIn } from "../core/time";
import type { Plan, Profile } from "../core/types";
import { reviewFor, reviewStartOf } from "./insights";
import { clock } from "./schedule";
import { currentPlan, getProfile, getTracking, type ChatRecord, type Phase } from "./store";

const PROMPTS_DIR = process.env.LIFEHARNESS_PROMPTS_DIR || path.join(process.cwd(), "prompts");
const PHASE_FILE: Record<Phase, string> = { intake: "intake.md", plan: "planner.md", review: "review.md" };

function read(rel: string): string {
  return fs.readFileSync(path.join(/*turbopackIgnore: true*/ PROMPTS_DIR, rel), "utf8").trim();
}

function shared(): string[] {
  const dir = path.join(/*turbopackIgnore: true*/ PROMPTS_DIR, "shared");
  return fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => /^\d+-[\w.-]+\.md$/.test(f))
    .sort()
    .map((f) => read(`shared/${f}`));
}

/** The scholars' own words: only for someone who holds the faith (the faith module is on). */
export const FAITH_FRAGMENT = "faith/islamic-wisdom.md";

export function doctrine(phase: Phase, profile: Profile = getProfile()): string {
  const faith = profile.faith?.enabled ? [read(FAITH_FRAGMENT)] : [];
  return [read("base.md"), read(PHASE_FILE[phase]), ...shared(), ...faith].join("\n\n---\n\n");
}

function planText(plan: Plan, tz: string): string {
  const at = plan.adoptedAt ? nowIn(tz, new Date(plan.adoptedAt)) : null;
  const adopted = at ? `${at.date} ${fmt(at.min)} (${tz})` : undefined;
  return JSON.stringify({ version: plan.version, adopted, approach: plan.approach, goals: plan.goals, blocks: plan.blocks }, null, 1);
}

export function liveContext(rec: ChatRecord, profile: Profile = getProfile()): string {
  const { tz, today, nowMin } = clock(profile);
  const weekday = new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const { updatedAt: _u, ...map } = profile;
  const parts = [
    "# Current context",
    `Now: ${weekday} ${today}, ${fmt(nowMin)} (${tz}).`,
    `Session: ${rec.kind}, phase: ${rec.phase}.`,
    "## Life map (JSON)",
    "```json\n" + JSON.stringify(map, null, 1) + "\n```",
  ];
  if (rec.phase === "intake") parts.push("## Open strands", coverageText(profile));
  const plan = currentPlan();
  if (plan) parts.push(`## Adopted plan (v${plan.version})`, "```json\n" + planText(plan, tz) + "\n```");
  else parts.push("## Adopted plan", "None yet.");
  // The same week for attendance, logged totals and pace on every turn, even weeks later.
  const r = rec.phase === "review" ? reviewFor(reviewStartOf(rec)) : undefined;
  const period = r && reviewPeriod(r.start, today);
  const progress = progressText(goalProgress(profile.goals, getTracking(), today, profile.weekStart, period), period?.start);
  if (progress) parts.push(`## Goals with a number (what they logged themselves${period ? `, as of ${period.date}` : ""})`, progress);
  if (rec.intakeSummary && rec.phase !== "intake") parts.push("## Intake summary", JSON.stringify(rec.intakeSummary, null, 1));
  if (r) {
    const which = r.start === r.thisWeek ? "the current week, not over yet" : "a past week";
    parts.push(`## Tracking report for ${weekLabel(r.start)} (${r.start} to ${r.end}, ${which})`, reportText(r));
    parts.push("## Patterns in their marks (up to 8 weeks, ending with that week)", patternsText(r.insights));
    if (r.change) parts.push("## The one change their review page suggests", `${r.change.text} (${r.change.why})`);
  }
  if (rec.phase === "plan") {
    const { insights } = reviewFor();
    if (insights.findings.length) parts.push("## What their record shows", "From their own marks over the last 8 weeks (counts, not causes). Plan with it.", patternsText(insights));
  }
  return parts.join("\n\n");
}

/** Separates the stable doctrine from the live context (clock, life map, open strands), which
 *  changes on nearly every call. Providers that keep a process alive (Claude Code) use it to tell
 *  "new instructions" from "fresh context". Harmless to every other provider. */
export const LIVE_CONTEXT_MARKER = "<!-- lifeharness:live-context -->";

export function systemPrompt(rec: ChatRecord): string {
  const profile = getProfile();
  return `${doctrine(rec.phase, profile)}\n\n---\n\n${LIVE_CONTEXT_MARKER}\n${liveContext(rec, profile)}`;
}
