// "Start fresh": an empty week from today, when life changed (a new term, the exams are over).
// Nothing is thrown away blindly:
//   - past days keep the plan version that was in force then, with their marks (plans are versioned);
//   - a new, empty plan version applies from today on;
//   - what else is cleared is the person's choice (goals and tasks, fixed commitments, marks, or
//     everything they told the coach);
//   - the three files are copied to data/backups/fresh-<time>/ first, and "undo" puts them back.
import fs from "node:fs";
import path from "node:path";
import { snapshotOf } from "../core/profile";
import type { Plan, Profile } from "../core/types";
import { DATA_DIR, getPlans, getProfile, readJson, saveProfile, savePlans, saveTracking, writeJson } from "./store";

export interface FreshChoice {
  /** Goals, daily tasks, deadlines and if-then plans: what they were working on. */
  work?: boolean;
  /** Fixed commitments: lectures, work hours, exams. */
  fixed?: boolean;
  /** Their ✓ ½ ✗ marks (the history behind the review and streaks). */
  tracking?: boolean;
  /** Everything they told the coach, down to values and lessons: the interview starts again.
   *  Location, time zone, week start and the faith module stay (they're settings, not story). */
  everything?: boolean;
}

export interface FreshResult {
  version: number;
  backup: string;
  cleared: string[];
}

const FILES = ["profile.json", "plans.json", "tracking.json"] as const;
const KEEP_BACKUPS = 5;
const backupsDir = () => path.join(/*turbopackIgnore: true*/ DATA_DIR, "backups");

/** The newest start-fresh backup, if any: what "undo" would restore. */
export function lastFreshBackup(): { name: string; at: string } | null {
  const dir = backupsDir();
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return null;
  const names = fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((n) => /^fresh-\d{8}T\d{6}Z$/.test(n))
    .sort();
  const name = names[names.length - 1];
  if (!name) return null;
  const m = name.match(/^fresh-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/)!;
  return { name, at: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` };
}

function backUp(now: Date): string {
  const name = `fresh-${now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`;
  const dir = path.join(/*turbopackIgnore: true*/ backupsDir(), name);
  fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true, mode: 0o700 });
  for (const f of FILES) {
    const src = path.join(/*turbopackIgnore: true*/ DATA_DIR, f);
    if (fs.existsSync(/*turbopackIgnore: true*/ src)) fs.copyFileSync(/*turbopackIgnore: true*/ src, path.join(/*turbopackIgnore: true*/ dir, f));
  }
  // Keep the newest few: each is small, but there's no reason to keep them forever.
  const all = fs
    .readdirSync(/*turbopackIgnore: true*/ backupsDir())
    .filter((n) => /^fresh-\d{8}T\d{6}Z$/.test(n))
    .sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) {
    const d = path.join(/*turbopackIgnore: true*/ backupsDir(), old);
    for (const f of FILES) fs.rmSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ d, f), { force: true });
    fs.rmdirSync(/*turbopackIgnore: true*/ d);
  }
  return name;
}

/** What remains of the life map after the choice. */
export function clearedProfile(p: Profile, c: FreshChoice): { profile: Profile; cleared: string[] } {
  const cleared: string[] = ["the week's plan"];
  if (c.everything) {
    const { timezone, location, weekStart, faith } = p;
    return { profile: { timezone, location, weekStart, faith }, cleared: [...cleared, "everything you told the coach"] };
  }
  const next: Profile = { ...p };
  if (c.work) {
    next.goals = [];
    next.tasks = [];
    next.deadlines = [];
    next.ifThen = [];
    next.goalsConfirmed = false;
    cleared.push("goals, daily tasks and deadlines");
  }
  if (c.fixed) {
    next.fixed = [];
    next.fixedConfirmed = false;
    cleared.push("fixed commitments");
  }
  return { profile: next, cleared };
}

export function startFresh(c: FreshChoice, now = new Date()): FreshResult {
  const backup = backUp(now);
  const { profile, cleared } = clearedProfile(getProfile(), c);
  saveProfile(profile);
  if (c.tracking) {
    saveTracking({});
    cleared.push("your marks");
  }
  const plans = getPlans();
  const version = (plans[plans.length - 1]?.version ?? 0) + 1;
  const plan: Plan = {
    version,
    createdAt: now.toISOString(),
    adoptedAt: now.toISOString(),
    approach: `Started fresh on ${now.toISOString().slice(0, 10)}: an empty week, to be planned again.`,
    goals: [],
    blocks: [],
    snapshot: snapshotOf(profile),
    cleared: true,
  };
  savePlans([...plans, plan]);
  return { version, backup, cleared };
}

/** Puts back the files from the newest start-fresh backup (anything changed since is replaced). */
export function undoFresh(): { restored: string } | null {
  const last = lastFreshBackup();
  if (!last) return null;
  const dir = path.join(/*turbopackIgnore: true*/ backupsDir(), last.name);
  for (const f of FILES) {
    const src = path.join(/*turbopackIgnore: true*/ dir, f);
    const dst = path.join(/*turbopackIgnore: true*/ DATA_DIR, f);
    if (fs.existsSync(/*turbopackIgnore: true*/ src)) {
      // Through the store's own writer (atomic, private) rather than a raw copy.
      const value = readJson<unknown>(path.join("backups", last.name, f), null);
      if (value !== null) writeJson(f, value);
    } else fs.rmSync(/*turbopackIgnore: true*/ dst, { force: true }); // it didn't exist before
  }
  for (const f of FILES) fs.rmSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, f), { force: true });
  fs.rmdirSync(/*turbopackIgnore: true*/ dir);
  return { restored: last.at };
}
