// Local-first storage: plain JSON files under DATA_DIR (default ./data), like LearnHarness.
// One server process owns the data directory. Writes go to a temp file and are renamed into place.
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Message } from "@earendil-works/pi-ai";
import { weekLabel } from "../core/report";
import { systemTimezone } from "../core/time";
import type { BlockSpec, DayChanges, Goal, Plan, Profile, Tracking, WeekSchedule } from "../core/types";
import type { ReminderSettings } from "../core/reminders";
import { isWindows } from "./platform";

export const DATA_DIR = process.env.LIFEHARNESS_DATA_DIR || path.join(process.cwd(), "data");

function file(...p: string[]) {
  return path.join(/*turbopackIgnore: true*/ DATA_DIR, ...p);
}

export function readJson<T>(rel: string, fallback: T): T {
  ensurePrivate();
  const f = file(rel);
  let text: string;
  try {
    text = fs.readFileSync(/*turbopackIgnore: true*/ f, "utf8");
  } catch {
    return fallback; // not there yet
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    preserveUnreadable(f, text);
    return fallback;
  }
}

/** A file that exists but doesn't parse (hand-edited, cut short by a crash) would be replaced by
 *  defaults on the next save, losing the life map. Keep a copy first, once per version of the file:
 *  `profile.json.unreadable-<time>` next to it. (The same lesson as LearnHarness's auth store.) */
const preserved = new Set<string>();
function preserveUnreadable(f: string, text: string) {
  const key = `${f}:${text.length}:${text.slice(0, 64)}`;
  if (preserved.has(key) || !text.trim()) return;
  preserved.add(key);
  try {
    const copy = `${f}.unreadable-${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`;
    fs.writeFileSync(/*turbopackIgnore: true*/ copy, text, { mode: 0o600, flag: "wx" });
    console.error(`[store] ${path.basename(f)} couldn't be read; kept a copy as ${path.basename(copy)}`);
  } catch {
    /* already kept this second */
  }
}

// Life data is private: files 0600, folders 0700 (readable by you only, whatever the umask).
let privateChecked = false;
function ensurePrivate() {
  if (privateChecked) return;
  privateChecked = true;
  for (const d of [DATA_DIR, file("chats")]) {
    try {
      if ((fs.statSync(/*turbopackIgnore: true*/ d).mode & 0o077) !== 0) fs.chmodSync(/*turbopackIgnore: true*/ d, 0o700);
    } catch {
      /* not created yet */
    }
  }
}

export function writeJson(rel: string, value: unknown) {
  const f = file(rel);
  fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(f), { recursive: true, mode: 0o700 });
  ensurePrivate();
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(value, null, 1), { mode: 0o600 });
  replaceFile(tmp, f);
}

/** Atomically replace `target` with `tmp`. Found on a Windows PC: there a rename over a file fails
 *  (EPERM, EACCES, EBUSY) while another program briefly holds it (antivirus, the search indexer, a sync
 *  tool, an editor), which made saving fail and left a .tmp file. Retry for about 2 s; on failure,
 *  remove the temporary file. Never fall back to a non-atomic copy: a crash midway could truncate
 *  profile.json, and losing the life map is worse than one save the person can retry. */
export function replaceFile(tmp: string, target: string, rename: (from: string, to: string) => void = fs.renameSync): void {
  for (let attempt = 0; ; attempt++) {
    try {
      rename(tmp, target);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (!isWindows() || attempt >= 24 || !["EPERM", "EACCES", "EBUSY"].includes(code)) {
        try {
          fs.rmSync(/*turbopackIgnore: true*/ tmp, { force: true });
        } catch {
          /* best effort */
        }
        throw err;
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(10 * (attempt + 1), 100)); // 10, 20 … 100 ms: about 2 s in all
    }
  }
}

// ---- settings ---------------------------------------------------------------------------
export interface Settings {
  /** "provider/modelId" */
  model?: string;
  reasoning?: "minimal" | "low" | "medium" | "high";
  /** Theme id (src/core/themes.ts) */
  theme?: string;
  /** Use Claude through the person's own Claude Code sign-in (see claude-code.ts). */
  claudeCode?: boolean;
  /** What to be reminded of (src/core/reminders.ts); missing fields take the defaults. */
  reminders?: Partial<ReminderSettings>;
  /** Desktop: keep running in the tray when the window closes, so reminders still come (default on). */
  background?: boolean;
  /** Catch-up doesn't ask about blocks that ended before this instant (ISO): "Let them go". */
  catchUpAfter?: string;
  /** Desktop: start in the background when you log in (default off). */
  atLogin?: boolean;
}
export const getSettings = () => readJson<Settings>("settings.json", {});
export const saveSettings = (s: Settings) => writeJson("settings.json", s);

// ---- profile (the life map) -------------------------------------------------------------
export function getProfile(): Profile {
  const p = readJson<Profile | null>("profile.json", null);
  return p ?? { timezone: systemTimezone() };
}
/** Keeps versions saved within the same millisecond in order. */
let row = 0;
const nextInRow = () => (row++ % 0x10000).toString(16).padStart(4, "0");
/** Saving keeps the previous version in history/ (the newest 20), so a wrong change, by the AI or by
 *  anyone, can be undone by hand. */
export function saveProfile(p: Profile) {
  const cur = file("profile.json");
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ cur)) {
      const dir = file("history");
      fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true, mode: 0o700 });
      const stamp = new Date().toISOString().replace(/[-:.]/g, "");
      fs.writeFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, `profile-${stamp}-${nextInRow()}.json`), fs.readFileSync(/*turbopackIgnore: true*/ cur), { mode: 0o600, flag: "wx" });
      const all = fs
        .readdirSync(/*turbopackIgnore: true*/ dir)
        .filter((n) => /^profile-\d{8}T\d{9}Z-[0-9a-f]{4}\.json$/.test(n))
        .sort();
      for (const old of all.slice(0, Math.max(0, all.length - 20))) fs.rmSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, old), { force: true });
    }
  } catch (e) {
    console.error(`[store] profile history: ${(e as Error).message}`); // never blocks the save itself
  }
  writeJson("profile.json", p);
}

// ---- plans (versioned; each adopted version applies from its adoption date) --------------
export const getPlans = () => readJson<Plan[]>("plans.json", []);
export const savePlans = (p: Plan[]) => writeJson("plans.json", p);
export function currentPlan(): Plan | null {
  const adopted = getPlans().filter((p) => p.adoptedAt);
  return adopted.length ? adopted[adopted.length - 1] : null;
}

// ---- tracking -------------------------------------------------------------------------------
export const getTracking = () => readJson<Tracking>("tracking.json", {});
export const saveTracking = (t: Tracking) => writeJson("tracking.json", t);

// ---- one-day changes (src/server/day-changes.ts) ------------------------------------------------
export const getDayChanges = () => readJson<DayChanges>("day-changes.json", {});
export const saveDayChanges = (c: DayChanges) => writeJson("day-changes.json", c);

// ---- chats ------------------------------------------------------------------------------------
export type ChatKind = "onboarding" | "review" | "replan";
export type Phase = "intake" | "plan" | "review";

export interface AskQuestionArgs {
  question: string;
  why?: string;
  kind?: "single" | "multi" | "text";
  options?: { label: string; description?: string }[];
  askConfidence?: boolean;
  confidenceLabel?: string;
  placeholder?: string;
}

export interface QuestionAnswer {
  selected?: string[];
  other?: string;
  thinking?: string;
  confidence?: number;
  skipped?: boolean;
}

export interface Proposal {
  toolCallId: string;
  proposedAt: string;
  approach: string;
  goals: Goal[];
  blocks: BlockSpec[];
  preview: WeekSchedule;
  adoptedVersion?: number;
}

export interface ChatRecord {
  id: string;
  kind: ChatKind;
  title: string;
  phase: Phase;
  /** kind "review": first day (YYYY-MM-DD) of the week it's about, for every turn. Older sessions
   *  don't have it (see reviewStartOf in insights.ts). */
  weekStart?: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
  /** The open ask_question call, waiting for the user's answer. */
  pending: { toolCallId: string; args: AskQuestionArgs } | null;
  questions: Record<string, AskQuestionArgs>;
  answers: Record<string, QuestionAnswer>;
  proposal: Proposal | null;
  intakeSummary?: { summary: string; strands?: { name: string; current?: string; target?: string; notes?: string }[]; risks?: string[] };
  usage: { cost: number; input: number; output: number; calls: number; billing?: "subscription" | "api" | "cli" };
  /** The model of the latest call. */
  model?: { ref: string; name: string; provider: string };
  /** Friendly message + what the page should offer; the raw provider text is kept as detail. */
  lastError?: string;
  lastErrorAction?: "connect" | "retry";
  lastErrorDetail?: string;
}

/** `weekStart`: the week a review is about. */
export function newChat(kind: ChatKind, weekStart?: string): ChatRecord {
  const now = new Date().toISOString();
  const week = kind === "review" ? weekStart : undefined;
  const rec: ChatRecord = {
    id: `chat_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`,
    kind,
    title: kind === "onboarding" ? "Getting to know you" : kind === "review" ? `Weekly review${week ? ` · ${weekLabel(week)}` : ""}` : "Re-plan",
    phase: kind === "review" ? "review" : kind === "replan" ? "plan" : "intake",
    ...(week ? { weekStart: week } : {}),
    createdAt: now,
    updatedAt: now,
    messages: [],
    pending: null,
    questions: {},
    answers: {},
    proposal: null,
    usage: { cost: 0, input: 0, output: 0, calls: 0 },
  };
  saveChat(rec);
  return rec;
}

export function getChat(id: string): ChatRecord | null {
  if (!/^chat_[a-z0-9_]+$/i.test(id)) return null;
  return readJson<ChatRecord | null>(`chats/${id}.json`, null);
}

export function saveChat(rec: ChatRecord) {
  rec.updatedAt = new Date().toISOString();
  writeJson(`chats/${rec.id}.json`, rec);
}

export interface ChatSummary extends Pick<ChatRecord, "id" | "kind" | "title" | "phase" | "createdAt" | "updatedAt"> {
  waiting: boolean; // an open question for the person
  proposal: "none" | "proposed" | "adopted";
  adoptedVersion?: number;
  questions: number;
}

export function listChats(): ChatSummary[] {
  const dir = file("chats");
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return [];
  return fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<ChatRecord | null>(`chats/${f}`, null))
    .filter((c): c is ChatRecord => !!c)
    .map((c) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      phase: c.phase,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      waiting: !!c.pending,
      proposal: c.proposal ? (c.proposal.adoptedVersion ? ("adopted" as const) : ("proposed" as const)) : ("none" as const),
      adoptedVersion: c.proposal?.adoptedVersion,
      questions: Object.keys(c.questions ?? {}).length,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function deleteChat(id: string) {
  if (!/^chat_[a-z0-9_]+$/i.test(id)) return;
  fs.rmSync(/*turbopackIgnore: true*/ file("chats", `${id}.json`), { force: true });
}
