// Domain types. Pure data, no IO. The scheduler, tracking and export all work from these.

export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];

// Mid-saturation hues that read on dark AND light themes: the UI draws blocks as a tint
// (colored left edge + soft fill) with the theme's own text color on top.
export const CATEGORIES = {
  deep: { color: "#8b8cf8", label: "Deep work" },
  learn: { color: "#45b4f0", label: "Learning / study" },
  work: { color: "#94a3b8", label: "Work" },
  class: { color: "#f27c6c", label: "Class / lecture" },
  health: { color: "#4fcf86", label: "Health / exercise" },
  prayer: { color: "#38c9b4", label: "Prayer" },
  faith: { color: "#e7b43c", label: "Faith / spiritual" },
  relationships: { color: "#ef7fb6", label: "Family / friends" },
  personal: { color: "#f59a52", label: "Personal projects" },
  admin: { color: "#b88cf5", label: "Plan / review / admin" },
  routine: { color: "#9ca3af", label: "Meals / routine" },
  rest: { color: "#7c8591", label: "Rest / free" },
  sleep: { color: "#5b6170", label: "Sleep" },
} as const;
export type Category = keyof typeof CATEGORIES;
export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

export type Horizon = "life" | "year" | "quarter" | "month" | "week";
export const HORIZONS: Horizon[] = ["life", "year", "quarter", "month", "week"];

export interface Goal {
  id: string;
  horizon: Horizon;
  title: string;
  /** How they will know it is done (specific outcome or measure). */
  measure?: string;
  /** YYYY-MM-DD, or free text ("end of June"). */
  deadline?: string;
  /** The value it serves, in their words. */
  why?: string;
  parentId?: string;
  area?: string;
  /** outcome = hit a result; learning = discover a method/skill; habit = keep a behaviour. */
  kind?: "outcome" | "learning" | "habit";
  /** Self-efficacy 0-100: how sure they are they can do it. */
  confidence?: number;
  status?: "active" | "paused" | "done" | "dropped";
  /** Measurable progress (optional): "10" "pages". What's logged counts from `progressFrom`; a goal
   *  for the week counts the current week only. */
  target?: number;
  unit?: string;
  /** YYYY-MM-DD the target was set: progress and pace are measured from here. */
  progressFrom?: string;
}

export const PRAYERS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerName = (typeof PRAYERS)[number];
export type SalahName = Exclude<PrayerName, "sunrise">;

/** "HH:MM", or relative to a prayer time (only resolvable when the faith module is on). */
export type TimeRule = string | { anchor: PrayerName; offsetMin: number };

export interface SleepRule {
  bed: TimeRule;
  wake?: TimeRule;
  /** Used to derive wake when wake is not given: wake = bed + hours. */
  hours?: number;
  /** Optional different times on some days (e.g. weekend). Applies to the night starting that day for `bed`, the morning of that day for `wake`. */
  override?: { days: Day[]; bed?: TimeRule; wake?: TimeRule };
}

export interface FixedCommitment {
  id: string;
  title: string;
  days: Day[];
  start: string; // HH:MM
  end: string; // HH:MM
  category?: Category;
  /** Travel time blocked before and after. */
  travelMin?: number;
  note?: string;
  /** First and last date it applies (YYYY-MM-DD, inclusive). A one-off, like an exam, has both on its
   *  date; a term's lectures end on the last day of term. Unset: every week, for good. */
  from?: string;
  until?: string;
}

export type PrayerMethod =
  | "UmmAlQura"
  | "MuslimWorldLeague"
  | "Egyptian"
  | "Karachi"
  | "Dubai"
  | "Kuwait"
  | "Qatar"
  | "Singapore"
  | "Turkey"
  | "Tehran"
  | "NorthAmerica"
  | "MoonsightingCommittee";

export interface FaithSettings {
  enabled: boolean;
  prayers?: {
    method?: PrayerMethod;
    madhab?: "shafi" | "hanafi";
    /** Minute offsets per prayer, e.g. to match a local app. */
    adjustments?: Partial<Record<PrayerName, number>>;
    /** Block length per prayer (default 20). */
    durations?: Partial<Record<SalahName, number>>;
    /** The block starts this many minutes before the adhan (default 5). */
    preMin?: number;
    /** Replace Friday Dhuhr with Jumu'ah (default true). */
    jumuah?: boolean;
  };
  notes?: string;
}

export interface Profile {
  name?: string;
  about?: string;
  timezone?: string; // IANA, e.g. "Europe/Berlin"
  location?: { city?: string; country?: string; lat?: number; lon?: number };
  weekStart?: Day;
  values?: { name: string; why?: string }[];
  vision?: string;
  goals?: Goal[];
  /** True once they confirmed their list of goals for the year is complete and ranked. */
  goalsConfirmed?: boolean;
  sleep?: SleepRule;
  fixed?: FixedCommitment[];
  /** True once they confirmed the fixed-commitment list is complete (possibly empty). */
  fixedConfirmed?: boolean;
  constraintsNotes?: string[];
  energy?: {
    chronotype?: "morning" | "evening" | "neither";
    peak?: { start: string; end: string };
    low?: { start: string; end: string };
    focusMaxMin?: number;
    notes?: string;
  };
  capacity?: { weeklyFreeHours?: number; notes?: string };
  habits?: { running?: string[]; wanted?: string[] };
  obstacles?: string[];
  /** Track record: past attempts and what really happened. */
  history?: string[];
  preferences?: string[];
  faith?: FaithSettings;
  ifThen?: IfThen[];
  lessons?: Lesson[];
  /** Daily tasks: untimed things to tick on Today ("Pray Duha"), never placed in the schedule. */
  tasks?: Task[];
  /** Dated deadlines (exams, homework, applications), counted down on Today and reminded before. */
  deadlines?: Deadline[];
  updatedAt?: string;
}

export interface Task {
  id: string;
  title: string;
  /** Only on these days; every day when empty. */
  days?: Day[];
  goalId?: string;
  note?: string;
  /** YYYY-MM-DD it was added: earlier days don't count it as missed. */
  since?: string;
}

export interface Deadline {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** "HH:MM", when it's due at a time of day. */
  time?: string;
  goalId?: string;
  note?: string;
  done?: boolean;
}

/** Tracking key of a daily task (block keys never start with it). */
export const TASK_PREFIX = "task:";
/** Tracking key of a goal's logged amount for a day ("goal:<goalId>", in Mark.amount). */
export const PROGRESS_PREFIX = "goal:";
/** Block key of something added to one day only (an appointment): "once:<id>". */
export const ONCE_PREFIX = "once:";

export interface IfThen {
  id: string;
  if: string;
  then: string;
  blockId?: string;
  createdAt?: string;
}

export interface Lesson {
  id: string;
  text: string;
  evidence?: string;
  date: string;
}

export type BlockWindow = "peak" | "morning" | "midday" | "afternoon" | "evening" | "any";
/** "wake" | "bed" | a prayer | "block:<id>" | "fixed:<id>" */
export type AnchorRef = string;

export interface BlockSpec {
  id: string;
  title: string;
  category: Category;
  goalId?: string;
  durationMin: number;
  /** The small version that still counts, for a bad day (default: half, at least 10 minutes). */
  minMin?: number;
  /** The long version, for a day with room (default: one and a half times). */
  stretchMin?: number;
  /** Exact days. Otherwise timesPerWeek (default: every day). */
  days?: Day[];
  timesPerWeek?: number;
  /** "HH:MM" the person put it at themselves (dragged on the Week page). It wins over the window and
   *  the anchors; if something stands there one day, the nearest free time within 90 minutes. */
  at?: string;
  window?: BlockWindow;
  earliest?: string;
  latest?: string;
  after?: { ref: AnchorRef; gapMin?: number; maxDelayMin?: number };
  before?: { ref: AnchorRef; gapMin?: number };
  /** Span the whole free gap between after and before (durationMin = minimum). */
  fill?: boolean;
  priority?: 1 | 2 | 3;
  core?: boolean;
  energy?: "high" | "medium" | "low";
  ifThen?: string;
  note?: string;
}

/** The scheduling-relevant parts of the profile, frozen into each adopted plan version. */
export type ProfileSnapshot = Pick<
  Profile,
  "timezone" | "location" | "weekStart" | "sleep" | "fixed" | "energy" | "faith"
>;

export interface Plan {
  version: number;
  createdAt: string;
  adoptedAt?: string;
  approach: string;
  goals: Goal[];
  blocks: BlockSpec[];
  snapshot?: ProfileSnapshot;
  /** What changed in the person's life since adoption (city, sleep, a new exam), oldest first. Each
   *  applies from its date on, so earlier days keep the schedule they had. */
  updates?: { at: string; snapshot: ProfileSnapshot }[];
  chatId?: string;
  /** An empty week from "Start fresh": no blocks until the person plans again. */
  cleared?: boolean;
}

export type BlockSource = "block" | "fixed" | "prayer" | "sleep";

export interface ScheduledBlock {
  /** Stable per day: "block:deep-thesis", "prayer:fajr", "fixed:lectures", "sleep:night"... */
  key: string;
  start: number; // minutes from 00:00
  end: number;
  title: string;
  category: Category;
  source: BlockSource;
  refId?: string;
  goalId?: string;
  core: boolean;
  tracked: boolean;
  note?: string;
  ifThen?: string;
  /** Sits inside another block (e.g. a prayer break during work); not counted as separate time. */
  overlay?: boolean;
  /** It started before the plan was adopted that day: it can be marked, but nobody asks about it. */
  early?: boolean;
  /** Changed for this day only: the plan's own time, or `once` when it isn't in the plan that day. */
  changed?: { was?: { start: number; end: number }; once?: boolean };
}

/** Something on one day that the plan doesn't have there: an appointment, or a block moved in from
 *  another day. */
export interface DayBlock {
  key: string;
  title: string;
  category: Category;
  start: number;
  end: number;
  goalId?: string;
  core?: boolean;
  tracked?: boolean;
  note?: string;
  ifThen?: string;
  /** The day a block of the plan was moved here from. */
  from?: string;
}

/** One day's differences from the plan. The plan itself stays as it is. */
export interface DayChange {
  at: string;
  /** Block key -> its time that day (minutes from 00:00). */
  moved?: Record<string, { start: number; end: number }>;
  /** Block keys let go that day (also one moved in from another day: it stays in `added`). */
  dropped?: string[];
  /** Of those, the ones that went to another day: key -> that date. */
  away?: Record<string, string>;
  added?: DayBlock[];
}
/** date -> what differs from the plan */
export type DayChanges = Record<string, DayChange>;

export interface DaySchedule {
  date: string; // YYYY-MM-DD
  day: Day;
  wake: number;
  /** Minutes from this day's 00:00; > 1440 when bedtime is after midnight. */
  bed: number;
  prayers?: Partial<Record<PrayerName, number>>;
  blocks: ScheduledBlock[];
  warnings: string[];
  planVersion?: number;
  /** Changed for this day only (src/core/day-changes.ts). */
  changed?: boolean;
  /** Plan blocks let go that day, with the time they had. */
  letGo?: { key: string; title: string; start: number; end: number; core: boolean; movedTo?: string }[];
}

export interface Unplaced {
  blockId: string;
  title: string;
  wanted: number;
  placed: number;
  reasons: string[];
}

export interface WeekStats {
  awakeMin: number;
  scheduledMin: number; // planned non-sleep minutes (blocks + fixed + prayers)
  freeMin: number;
  freePct: number;
  byCategory: Partial<Record<Category, number>>;
  byGoal: Record<string, number>;
  freeByDay: Record<string, number>;
}

export interface WeekSchedule {
  start: string;
  days: DaySchedule[];
  unplaced: Unplaced[];
  stats: WeekStats;
  warnings: string[];
}

export type MarkStatus = "done" | "half" | "skip";

export interface Mark {
  status: MarkStatus;
  at: string;
  title: string;
  core: boolean;
  category: Category;
  /** When it was scheduled that day (minutes from 00:00) and for how long. */
  start?: number;
  min?: number;
  /** The plan's own length, when that day's was shorter or longer. */
  fullMin?: number;
  /** For "goal:<id>" keys: how much was done that day, in the goal's unit. */
  amount?: number;
}

/** date -> block key -> mark */
export type Tracking = Record<string, Record<string, Mark>>;
