// The life map: merging the interviewer's partial updates, and measuring what is still unknown.
import { isDate, isHM, isTimeZone, nowIn } from "./time";
import { clampDeep, LIST_MAX } from "./limits";
import { cleanTarget, cleanUnit, GoalUnitError, loggedGoalIds, sameUnit } from "./outcomes";
import { DAYS, type Deadline, type FixedCommitment, type Goal, type Profile, type ProfileSnapshot, type Task, type Tracking } from "./types";

export interface ProfilePatch extends Partial<Omit<Profile, "updatedAt" | "lessons">> {
  remove?: {
    goals?: string[];
    fixed?: string[];
    values?: string[];
    obstacles?: string[];
    history?: string[];
    preferences?: string[];
    constraintsNotes?: string[];
    ifThen?: string[];
    habitsRunning?: string[];
    habitsWanted?: string[];
    tasks?: string[];
    deadlines?: string[];
  };
}

function upsertById<T extends { id: string }>(list: T[] = [], items: T[] = [], label: string, changes: string[], name: (t: T) => string): T[] {
  const out = [...list];
  for (const it of items) {
    if (!it || typeof it.id !== "string" || !it.id) continue;
    const i = out.findIndex((x) => x.id === it.id);
    if (i >= 0) {
      out[i] = { ...out[i], ...stripUndefined(it) };
      changes.push(`${label} ~${it.id}`);
    } else {
      out.push(it);
      changes.push(`${label} +${it.id} "${name(it)}"`);
    }
  }
  return out;
}

function unionStrings(list: string[] = [], items: unknown, label: string, changes: string[]): string[] {
  const out = [...list];
  const arr = Array.isArray(items) ? items : typeof items === "string" ? [items] : [];
  for (const s of arr) {
    if (typeof s !== "string" || !s.trim()) continue;
    if (!out.some((x) => x.toLowerCase() === s.trim().toLowerCase())) {
      out.push(s.trim());
      changes.push(`${label} +"${s.trim().slice(0, 60)}"`);
    }
  }
  return out;
}

function removeStrings(list: string[] | undefined, rm: string[] | undefined): string[] | undefined {
  if (!list || !rm?.length) return list;
  const r = rm.map((s) => s.toLowerCase());
  return list.filter((x) => !r.includes(x.toLowerCase()));
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

/** Without the marks, changing an existing unit isn't safe. Pass tracking to allow corrections before
 *  the first log and to check new ids against logs left behind by removed goals. */
export function mergeProfile(p: Profile, rawPatch: ProfilePatch, tracking?: Tracking): { profile: Profile; changes: string[] } {
  const patch = clampDeep(rawPatch ?? {}); // sizes and nesting bounded: it all goes into every prompt
  const changes: string[] = [];
  const next: Profile = { ...p };
  if (patch.timezone !== undefined && patch.timezone !== null && !isTimeZone(patch.timezone))
    throw new Error(`"${String(patch.timezone).slice(0, 40)}" isn't a time zone. Use an IANA name like "Europe/Paris" or "Africa/Cairo".`);
  if (patch.weekStart != null && !DAYS.includes(patch.weekStart)) throw new Error(`weekStart must be one of ${DAYS.join(", ")}`);
  const scalar = ["name", "about", "timezone", "vision", "weekStart", "fixedConfirmed", "goalsConfirmed"] as const;
  const bools = new Set<string>(["fixedConfirmed", "goalsConfirmed"]);
  for (const k of scalar) {
    const v = patch[k];
    if (v === undefined || v === null) continue;
    if (bools.has(k) ? typeof v !== "boolean" : typeof v !== "string") continue; // wrong type: ignored, never stored
    (next as Record<string, unknown>)[k] = v;
    changes.push(`${k} set`);
  }
  for (const k of ["location", "capacity"] as const) {
    if (patch[k] && typeof patch[k] === "object") {
      next[k] = { ...(p[k] ?? {}), ...stripUndefined(patch[k] as object) } as never;
      // Privacy: ~1 km is plenty for prayer times; never keep (or send the AI) a precise home location.
      if (k === "location" && next.location) {
        for (const c of ["lat", "lon"] as const) if (typeof next.location[c] === "number") next.location[c] = Math.round(next.location[c]! * 100) / 100;
      }
      changes.push(`${k} updated`);
    }
  }
  if (patch.energy && typeof patch.energy === "object") {
    next.energy = { ...(p.energy ?? {}), ...stripUndefined(patch.energy) };
    changes.push("energy updated");
  }
  if (patch.sleep && typeof patch.sleep === "object") {
    next.sleep = { ...(p.sleep ?? { bed: "23:00" }), ...stripUndefined(patch.sleep) };
    changes.push("sleep updated");
  }
  if (patch.faith && typeof patch.faith === "object") {
    next.faith = {
      ...(p.faith ?? { enabled: false }),
      ...stripUndefined(patch.faith),
      prayers: { ...(p.faith?.prayers ?? {}), ...(patch.faith.prayers ?? {}) },
    };
    changes.push(`faith module ${next.faith.enabled ? "on" : "off"}`);
  }
  if (patch.values) {
    const vals = [...(p.values ?? [])];
    for (const v of patch.values) {
      if (!v?.name) continue;
      const i = vals.findIndex((x) => x.name.toLowerCase() === v.name.toLowerCase());
      if (i >= 0) vals[i] = { ...vals[i], ...stripUndefined(v) };
      else {
        vals.push(v);
        changes.push(`value +"${v.name}"`);
      }
    }
    next.values = vals;
  }
  if (patch.goals) {
    const today = nowIn(next.timezone ?? "UTC").date;
    const logged = tracking && loggedGoalIds(tracking);
    const items = patch.goals.map((g) => {
      const was = p.goals?.find((x) => x.id === g?.id);
      const item = normalizeGoal(g, was, today);
      if (!was) {
        if (logged?.has(item.id)) throw new GoalUnitError(`An earlier goal has numbers logged under “${item.id}”. Use a new goal id.`);
        return item;
      }
      const locked = logged ? logged.has(item.id) : was.target !== undefined || !!was.unit;
      if (locked && item.unit && !sameUnit(was.unit, item.unit)) {
        const keep = was.unit ? `Keep the unit “${was.unit}”` : "Keep the numbers unitless";
        throw new GoalUnitError(`Changing the unit for “${was.title}” could relabel logged numbers. ${keep} or use a new goal.`);
      }
      return item;
    });
    next.goals = upsertById<Goal>(p.goals, items, "goal", changes, (g) => g.title);
  }
  if (patch.fixed) next.fixed = upsertById<FixedCommitment>(p.fixed, patch.fixed.map(normalizeFixed), "fixed", changes, (f) => f.title);
  if (patch.ifThen) next.ifThen = upsertById(p.ifThen, patch.ifThen, "if-then", changes, (x) => x.then);
  if (patch.tasks) {
    const today = new Date().toISOString().slice(0, 10);
    const known = new Set((p.tasks ?? []).map((t) => t.id));
    const items = patch.tasks.filter((t) => t?.id && (known.has(t.id) || t.title)).map((t) => normalizeTask(t, known.has(t.id) ? undefined : today));
    next.tasks = upsertById<Task>(p.tasks, items, "task", changes, (t) => t.title);
  }
  if (patch.deadlines) {
    const known = new Set((p.deadlines ?? []).map((d) => d.id));
    const items = patch.deadlines.filter((d) => d?.id && (known.has(d.id) || (d.title && /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? ""))));
    if (items.length < patch.deadlines.length) throw new Error("A new deadline needs an id, a title and a date as YYYY-MM-DD.");
    next.deadlines = upsertById<Deadline>(p.deadlines, items.map(normalizeDeadline), "deadline", changes, (d) => `${d.title} ${d.date}`);
  }
  for (const k of ["obstacles", "history", "preferences", "constraintsNotes"] as const) {
    if (patch[k] !== undefined) next[k] = unionStrings(p[k], patch[k], k, changes);
  }
  if (patch.habits) {
    next.habits = {
      running: unionStrings(p.habits?.running, patch.habits.running, "habit(running)", changes),
      wanted: unionStrings(p.habits?.wanted, patch.habits.wanted, "habit(wanted)", changes),
    };
  }

  const rm = patch.remove;
  if (rm) {
    if (rm.goals?.length) next.goals = next.goals?.filter((g) => !rm.goals!.includes(g.id));
    if (rm.fixed?.length) next.fixed = next.fixed?.filter((f) => !rm.fixed!.includes(f.id));
    if (rm.ifThen?.length) next.ifThen = next.ifThen?.filter((f) => !rm.ifThen!.includes(f.id));
    if (rm.tasks?.length) next.tasks = next.tasks?.filter((t) => !rm.tasks!.includes(t.id));
    if (rm.deadlines?.length) next.deadlines = next.deadlines?.filter((d) => !rm.deadlines!.includes(d.id));
    if (rm.values?.length) {
      const r = rm.values.map((s) => s.toLowerCase());
      next.values = next.values?.filter((v) => !r.includes(v.name.toLowerCase()));
    }
    next.obstacles = removeStrings(next.obstacles, rm.obstacles);
    next.history = removeStrings(next.history, rm.history);
    next.preferences = removeStrings(next.preferences, rm.preferences);
    next.constraintsNotes = removeStrings(next.constraintsNotes, rm.constraintsNotes);
    if (next.habits) {
      next.habits = {
        running: removeStrings(next.habits.running, rm.habitsRunning),
        wanted: removeStrings(next.habits.wanted, rm.habitsWanted),
      };
    }
    changes.push("removed: " + Object.entries(rm).filter(([, v]) => v?.length).map(([k, v]) => `${k}(${v!.length})`).join(", "));
  }
  // List sizes: keep what was there; refuse what goes past the cap (and say so).
  for (const [k, max] of Object.entries(LIST_MAX)) {
    const list = (next as Record<string, unknown>)[k];
    if (Array.isArray(list) && list.length > max) {
      const before = ((p as Record<string, unknown>)[k] as unknown[] | undefined)?.length ?? 0;
      (next as Record<string, unknown>)[k] = list.slice(0, Math.max(max, before));
      changes.push(`${k}: limit of ${max} reached, ${list.length - Math.max(max, before)} not added`);
    }
  }
  next.updatedAt = new Date().toISOString();
  return { profile: next, changes };
}

/** Drops a from/until that isn't a real YYYY-MM-DD date (it would hide the commitment for good). */
function normalizeFixed(f: FixedCommitment): FixedCommitment {
  const out = { ...f };
  for (const k of ["from", "until"] as const) if (out[k] !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(out[k]))) delete out[k];
  return out;
}

function normalizeTask(t: Task, since?: string): Task {
  const out: Task = { ...t };
  if (out.days) out.days = out.days.filter((d) => DAYS.includes(d));
  if (since && !out.since) out.since = since;
  return out;
}

function normalizeDeadline(d: Deadline): Deadline {
  const out: Deadline = { ...d };
  if (out.time !== undefined && !isHM(out.time)) delete out.time;
  return out;
}

/** `was`: the goal as it stands, if there is one. A bad number, unit or date is dropped, which leaves
 *  what was there. A goal counts from the day it first gets a number; changing the number later keeps
 *  that day. */
function normalizeGoal(g: Goal, was: Goal | undefined, today: string): Goal {
  const out = stripUndefined({ ...g, target: cleanTarget(g?.target), unit: cleanUnit(g?.unit), progressFrom: isDate(g?.progressFrom) ? g.progressFrom : undefined });
  if (out.target !== undefined && was?.target === undefined) out.progressFrom ??= today;
  if (out.confidence != null) out.confidence = Math.max(0, Math.min(100, Math.round(Number(out.confidence))));
  if (!out.status) out.status = "active";
  return out;
}

export function snapshotOf(p: Profile): ProfileSnapshot {
  const { timezone, location, weekStart, sleep, fixed, energy, faith } = p;
  return structuredClone({ timezone, location, weekStart, sleep, fixed, energy, faith });
}

export interface Strand {
  id: string;
  label: string;
  done: boolean;
  /** Required before the intake can conclude (the scheduler cannot work without it). */
  critical: boolean;
  hint: string;
}

/** What the life map still lacks. Drives the interviewer's next question and gates `intake_done`. */
export function coverage(p: Profile): Strand[] {
  const active = (p.goals ?? []).filter((g) => (g.status ?? "active") === "active");
  const year = active.filter((g) => g.horizon === "year");
  const near = active.filter((g) => g.horizon === "month" || g.horizon === "week" || g.horizon === "quarter");
  const vague = active.filter((g) => !g.measure);
  const noWhy = year.filter((g) => !g.why);
  const noConf = year.filter((g) => g.confidence == null);
  const faithDecided = typeof p.faith?.enabled === "boolean";
  const needsLoc = !!p.faith?.enabled && (typeof p.location?.lat !== "number" || typeof p.location?.lon !== "number");
  const sleepOk = !!p.sleep && p.sleep.bed != null && (p.sleep.wake != null || !!p.sleep.hours);
  const peakOk = !!p.energy?.peak && isHM(p.energy.peak.start) && isHM(p.energy.peak.end);
  return [
    { id: "direction", label: "Values & life direction", done: !!p.values?.length && !!p.vision, critical: false, hint: "top 3 values in their words, and what a good life looks like in ~3-5 years" },
    { id: "goalList", label: "All goals listed & ranked", done: !!p.goalsConfirmed && year.length > 0, critical: true, hint: "record EVERY want they mention as a year-goal stub immediately; ask if the list is complete and which matters most; then set goalsConfirmed=true" },
    { id: "goals", label: "Concrete goals (measure + deadline)", done: active.some((g) => g.measure) && !vague.length, critical: true, hint: vague.length ? `make concrete (measure/deadline): ${vague.map((g) => g.id).join(", ")}` : "at least one goal with a specific measure" },
    { id: "year", label: "Year goals (max ~3) with why + confidence", done: year.length > 0 && !noWhy.length && !noConf.length, critical: false, hint: !year.length ? "what they want to achieve this year" : `missing why: ${noWhy.map((g) => g.id).join(", ") || "-"}; missing confidence: ${noConf.map((g) => g.id).join(", ") || "-"}` },
    { id: "near", label: "This month / this week", done: near.length > 0, critical: false, hint: "decompose: month milestone and this week's first visible step per year goal" },
    { id: "sleep", label: "Sleep (bed + wake or hours)", done: sleepOk, critical: true, hint: "current vs desired bed/wake; consistency on weekends" },
    { id: "fixed", label: "Fixed commitments", done: !!p.fixedConfirmed, critical: true, hint: "work/classes/family/commute with days + HH:MM; set fixedConfirmed=true when the list is complete (even if empty)" },
    { id: "faith", label: "Faith / spiritual practices", done: faithDecided && !needsLoc, critical: true, hint: needsLoc ? "need their city (lat/lon) for prayer times" : "ask once, neutrally, whether any religious/spiritual practice should anchor the schedule" },
    { id: "weekStart", label: "First day of their week", done: !!p.weekStart, critical: true, hint: "e.g. Sunday in Saudi Arabia, Monday in Europe" },
    { id: "energy", label: "Energy & focus pattern", done: peakOk, critical: false, hint: "peak window (HH:MM-HH:MM), slump, longest focus stretch" },
    { id: "history", label: "Track record", done: !!p.history?.length, critical: false, hint: "what they tried before for the main goal and what they actually sustained" },
    { id: "obstacles", label: "Main obstacles", done: !!p.obstacles?.length, critical: false, hint: "the inner obstacle that usually wins, and what derails a day" },
    { id: "capacity", label: "Capacity edge", done: !!p.capacity?.weeklyFreeHours || !!p.capacity?.notes, critical: false, hint: "the weekly load for the top goal they'd keep even on a bad week" },
  ];
}

export function coverageText(p: Profile): string {
  const c = coverage(p);
  const open = c.filter((s) => !s.done);
  if (!open.length) return "All strands covered.";
  return open.map((s) => `- [${s.critical ? "required" : "open"}] ${s.label}: ${s.hint}`).join("\n");
}
