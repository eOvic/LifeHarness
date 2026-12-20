// Size limits for anything that comes from the AI or a request body and gets stored: titles, notes,
// lists. A prompt-injected or confused model could otherwise bloat the life map (all of it goes into
// every later prompt) or create hundreds of calendar events. Generous for real use.

export const LIMITS = {
  string: 4000, // a note, an "about", a lesson
  array: 200, // items in any one list sent at once
  keys: 100, // fields in one object
  depth: 8,
} as const;

/** Lists kept in the life map: past this, new items are refused (the change list says so). */
export const LIST_MAX: Record<string, number> = { goals: 100, tasks: 100, deadlines: 200, fixed: 60, ifThen: 100, lessons: 100, values: 40, obstacles: 60, preferences: 60, history: 60 };

/** A copy with every string, list and object cut to the limits; control characters (but newlines
 *  and tabs) removed; too-deep nesting dropped. Never throws. */
export function clampDeep<T>(v: T, depth = 0): T {
  if (typeof v === "string") return v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").slice(0, LIMITS.string) as T;
  if (v === null || typeof v !== "object") return v;
  if (depth >= LIMITS.depth) return undefined as T;
  if (Array.isArray(v)) return v.slice(0, LIMITS.array).map((x) => clampDeep(x, depth + 1)) as T;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v).slice(0, LIMITS.keys)) {
    if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
    out[k] = clampDeep(x, depth + 1);
  }
  return out as T;
}
