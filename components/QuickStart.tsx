"use client";
// Quick start on /start: a two-minute form, a real preview of the week (nothing saved), then
// "Use this plan". No AI. The rules are in src/core/quick-start.ts; the server checks everything again.
import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { postJson } from "@/lib/api";
import { categoryLabel, DAY_NAMES, QUICK_CATEGORIES, QUICK_FIXED_CATEGORIES, QUICK_LIMITS, type QuickPart, type QuickPlan, type QuickStartInput } from "@/src/core/quick-start";
import { isHM } from "@/src/core/time";
import { DAYS, type Category, type Day, type Profile } from "@/src/core/types";
import { ruleText } from "./LifeMap";
import { DayPicker, Field, field } from "./QuickStartFields";
import { refreshSidebar } from "./Shell";
import { Button, cx, IconButton, Label, Switch } from "./ui";
import WeekGrid, { Legend } from "./WeekGrid";

interface Thing {
  key: number;
  title: string;
  category: Category;
  minutes: number;
  /** "1" to "7" times a week, or "days" for exact ones. */
  often: string;
  days: Day[];
  part: QuickPart;
}
interface Commitment {
  key: number;
  title: string;
  category: Category;
  days: Day[];
  start: string;
  end: string;
}
type Preview = Omit<QuickPlan, "profile">;

const MINUTES = [10, 15, 20, 30, 45, 60, 90, 120, 180];
const OFTEN: [string, string][] = [["7", "Every day"], ["6", "6 times a week"], ["5", "5 times a week"], ["4", "4 times a week"], ["3", "3 times a week"], ["2", "Twice a week"], ["1", "Once a week"], ["days", "On certain days"]];
// The scheduler's own windows (WINDOW_RANGES), so the words promise what it does.
const PARTS: [QuickPart, string][] = [["any", "Any time"], ["morning", "Morning, before 12:00"], ["midday", "Midday, 11:00–14:30"], ["afternoon", "Afternoon, 13:00–18:00"], ["evening", "Evening, from 17:00"]];
const EXAMPLES = ["Study for my exam", "Exercise", "Read"];

/** The first weekday where this browser's language is spoken; Monday when it doesn't say. */
function browserWeekStart(): Day {
  try {
    const l = new Intl.Locale(navigator.language) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const first = (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay; // 1 = Monday … 7 = Sunday
    return first ? DAYS[first % 7] : "mon";
  } catch {
    return "mon";
  }
}

const blank = (key: number): Thing => ({ key, title: "", category: "learn", minutes: 30, often: "5", days: [], part: "any" });

export default function QuickStart({ profile, onBack }: { profile: Profile; onBack: () => void }) {
  const router = useRouter();
  const nextKey = useRef(1);
  const [things, setThings] = useState<Thing[]>([blank(0)]);
  const [main, setMain] = useState(0);
  const [fixed, setFixed] = useState<Commitment[]>([]);
  // A life map that was saved before (Start fresh) knows better than the browser.
  const saved = !!profile.updatedAt;
  const [timezone, setTimezone] = useState(() => (saved && profile.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const [weekStart, setWeekStart] = useState<Day>(() => profile.weekStart ?? browserWeekStart());
  // Sleep rules the coach made ("90 minutes after Isha") don't fit two time fields: null keeps them.
  const plain = !profile.sleep || (isHM(profile.sleep.bed) && isHM(profile.sleep.wake));
  const [sleep, setSleep] = useState<{ bed: string; wake: string } | null>(() => (plain ? { bed: String(profile.sleep?.bed ?? "23:00").padStart(5, "0"), wake: String(profile.sleep?.wake ?? "07:00").padStart(5, "0") } : null));
  const [prayers, setPrayers] = useState(!!profile.faith?.enabled);
  const [city, setCity] = useState(profile.location?.city ?? "");
  const [country, setCountry] = useState(profile.location?.country ?? "");

  const [shown, setShown] = useState<{ input: QuickStartInput; plan: Preview } | null>(null);
  const [busy, setBusy] = useState<"preview" | "adopt" | "city" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cityMissing, setCityMissing] = useState<string | null>(null);
  const sending = useRef(false);
  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf("timeZone");
    return all.includes(timezone) ? all : [timezone, ...all];
  }, [timezone]);

  const setThing = (key: number, p: Partial<Thing>) => setThings((all) => all.map((t) => (t.key === key ? { ...t, ...p } : t)));
  const setCommitment = (key: number, p: Partial<Commitment>) => setFixed((all) => all.map((f) => (f.key === key ? { ...f, ...p } : f)));
  const removeThing = (key: number) => {
    const left = things.filter((t) => t.key !== key);
    setThings(left);
    if (main === key) setMain(left[0].key);
  };

  const preview = async () => {
    const input: QuickStartInput = {
      items: things.map(({ title, category, minutes, often, days, part }) => ({ title, category, minutes, part, ...(often === "days" ? { days } : { timesPerWeek: Number(often) }) })),
      main: Math.max(0, things.findIndex((t) => t.key === main)),
      fixed: fixed.map(({ key: _k, ...f }) => f),
      ...(sleep ? { sleep } : {}),
      timezone,
      weekStart,
      ...(prayers ? { prayers: { city, country } } : profile.faith?.enabled ? { prayers: false as const } : {}),
    };
    setBusy("preview");
    setErr(null);
    try {
      setShown({ input, plan: await postJson<Preview>("/api/quick-start", { input }) });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(null);
  };

  const adopt = async () => {
    if (!shown || sending.current) return; // a double click sends it once
    sending.current = true;
    setBusy("adopt");
    setErr(null);
    try {
      const { lookUp } = await postJson<{ lookUp: Preview["lookUp"] }>("/api/quick-start", { input: shown.input, apply: true });
      refreshSidebar();
      if (lookUp) {
        // The plan is saved already: without a connection only the prayer times wait.
        setBusy("city");
        const found = await postJson<{ profile: Profile }>("/api/profile", { location: lookUp }).then((r) => typeof r.profile.location?.lat === "number").catch(() => false);
        refreshSidebar();
        if (!found) return setCityMissing(lookUp.city);
      }
      router.push("/today");
    } catch (e) {
      sending.current = false;
      setBusy(null);
      setErr((e as Error).message);
    }
  };

  const top = useRef<HTMLHeadingElement>(null);
  const step = cityMissing ? "city" : shown ? "preview" : "form";
  // Each step replaces the last one: start reading (and tabbing) from its title.
  useEffect(() => {
    top.current?.focus();
    top.current?.scrollIntoView({ block: "center" });
  }, [step]);

  if (cityMissing) {
    return (
      <section>
        <h2 ref={top} tabIndex={-1} className="lh-title text-[32px] leading-tight">
          Your plan is in place
        </h2>
        <p className="mt-3 max-w-[600px] text-[16px] leading-relaxed text-muted" role="status">
          We couldn&apos;t find “{cityMissing}”, or there&apos;s no internet right now. Your week works without it. Prayer times appear once the city is found: try again in Settings, under Prayer times.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="accent" size="lg" onClick={() => router.push("/today")}>
            Go to Today →
          </Button>
          <Button variant="ghost" size="lg" onClick={() => router.push("/settings")}>
            Open Settings
          </Button>
        </div>
      </section>
    );
  }

  if (shown) {
    const { week, goals, notes, today, nowMin } = shown.plan;
    return (
      <section aria-busy={!!busy}>
        <h2 ref={top} tabIndex={-1} className="lh-title text-[32px] leading-tight">
          Your week, before you use it
        </h2>
        <p className="mt-3 max-w-[620px] text-[16px] leading-relaxed text-muted">
          Nothing is saved yet. The plan starts today, and blocks from earlier today don&apos;t count. {week.stats.freePct}% of your waking time stays free.
        </p>

        {week.unplaced.length > 0 && (
          <div className="mt-5 rounded-xl px-4 py-3 text-[14px] text-ink ring-1 ring-warn/50" role="status">
            <div className="font-semibold">Not everything fits</div>
            <ul className="mt-1.5 space-y-1.5">
              {week.unplaced.map((u) => (
                <li key={u.blockId}>
                  {u.title}: {u.placed} of {u.wanted} a week. <span className="text-muted">{u.reasons[0]?.replace(/^(\w{3}): /, (_, d: Day) => `${DAY_NAMES[d] ?? d}: `)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-muted">Try fewer minutes, fewer days, or another part of the day. You can also use the plan as it is.</p>
          </div>
        )}
        {notes.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-[14px] leading-relaxed text-ink">
            {notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span className="text-warn">!</span>
                {n}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button variant="accent" size="lg" onClick={adopt} disabled={!!busy} data-lh="quick-adopt">
            {busy === "adopt" ? "Saving…" : busy === "city" ? "Finding your city…" : "Use this plan"}
          </Button>
          <Button variant="ghost" size="lg" onClick={() => setShown(null)} disabled={!!busy}>
            Change something
          </Button>
        </div>
        {err && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {err}
          </p>
        )}
        <p className="mt-3 text-[13.5px] text-muted">Later, the coach can take this deeper: it asks what you want and what gets in the way, then improves the plan with you.</p>

        <div className="mt-7">
          <WeekGrid days={week.days} compact today={today} nowMin={nowMin} goalTitles={Object.fromEntries(goals.map((g) => [g.id, g.title]))} />
          <div className="mt-3 border-t border-line pt-3">
            <Legend days={week.days} />
          </div>
        </div>
      </section>
    );
  }

  const kept = [...new Set([...(profile.goals ?? []).filter((g) => (g.status ?? "active") === "active"), ...(profile.fixed ?? [])].map((x) => x.title))];
  const heading = "lh-title text-[21px]";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void preview();
      }}
    >
      <button type="button" onClick={onBack} className="lh-mono rounded text-[11px] uppercase tracking-[0.07em] text-muted hover:text-ink">
        ← Other ways to start
      </button>
      <h2 ref={top} tabIndex={-1} className="lh-title mt-4 text-[32px] leading-tight">
        Quick start
      </h2>
      <p className="mt-2 max-w-[600px] text-[16px] leading-relaxed text-muted">Fill in four short parts, look at the week they give, then decide. No AI is used.</p>
      {kept.length > 0 && (
        <p className="mt-4 rounded-xl border border-line px-4 py-3 text-[14px] leading-relaxed text-muted">
          <span className="text-ink">Already in your life map, and kept:</span> {kept.join(", ")}. What you add here comes on top.
        </p>
      )}

      <fieldset className="mt-8 border-t border-line pt-5">
        <legend className="sr-only">What to make time for</legend>
        <h3 className={heading}>What do you want to make time for?</h3>
        <p className="mt-1 text-[14px] text-muted">One is enough. Up to {QUICK_LIMITS.items}.</p>
        <div className="mt-4 space-y-3">
          {things.map((t, i) => (
            <div key={t.key} className="rounded-2xl border border-line bg-panel px-4 pb-4 pt-3.5">
              <div className="flex items-end gap-2">
                <Field label={things.length > 1 ? `Thing ${i + 1}` : "Name"} className="flex-1">
                  <input required value={t.title} maxLength={QUICK_LIMITS.title} onChange={(e) => setThing(t.key, { title: e.target.value })} placeholder={EXAMPLES[i]} className={field} />
                </Field>
                {things.length > 1 && (
                  <IconButton onClick={() => removeThing(t.key)} title={`Remove ${t.title || `thing ${i + 1}`}`} aria-label={`Remove ${t.title || `thing ${i + 1}`}`}>
                    <X />
                  </IconButton>
                )}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label="Kind">
                  <select value={t.category} onChange={(e) => setThing(t.key, { category: e.target.value as Category })} className={field}>
                    {QUICK_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Minutes a day">
                  <select value={t.minutes} onChange={(e) => setThing(t.key, { minutes: Number(e.target.value) })} className={field}>
                    {MINUTES.map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="How often">
                  <select value={t.often} onChange={(e) => setThing(t.key, { often: e.target.value })} className={field}>
                    {OFTEN.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Best part of the day">
                  <select value={t.part} onChange={(e) => setThing(t.key, { part: e.target.value as QuickPart })} className={field}>
                    {PARTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {t.often === "days" && (
                <div className="mt-3">
                  <DayPicker label={`Days for ${t.title || `thing ${i + 1}`}`} value={t.days} weekStart={weekStart} onChange={(days) => setThing(t.key, { days })} />
                </div>
              )}
              {things.length > 1 && (
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-[14px] text-ink">
                  <input type="radio" name="quick-main" checked={main === t.key} onChange={() => setMain(t.key)} className="h-4 w-4 rounded-full accent-[var(--accent)]" />
                  This one matters most <span className="text-accent">★</span>
                </label>
              )}
            </div>
          ))}
        </div>
        {things.length < QUICK_LIMITS.items && (
          <Button size="md" variant="ghost" className="mt-2" onClick={() => setThings([...things, blank(nextKey.current++)])}>
            <Plus className="h-4 w-4" /> Add another
          </Button>
        )}
      </fieldset>

      <fieldset className="mt-8 border-t border-line pt-5">
        <legend className="sr-only">Sleep</legend>
        <h3 className={heading}>When do you sleep?</h3>
        {sleep ? (
          <div className="mt-4 grid max-w-[320px] grid-cols-2 gap-3">
            <Field label="Go to bed">
              <input type="time" required value={sleep.bed} onChange={(e) => setSleep({ ...sleep, bed: e.target.value })} className={field} />
            </Field>
            <Field label="Wake up">
              <input type="time" required value={sleep.wake} onChange={(e) => setSleep({ ...sleep, wake: e.target.value })} className={field} />
            </Field>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px] text-ink">
            <span>
              From your life map: bed {ruleText(profile.sleep?.bed)}, {profile.sleep?.wake != null ? `up ${ruleText(profile.sleep.wake)}` : `${profile.sleep?.hours ?? 8} hours`}
            </span>
            <Button size="sm" onClick={() => setSleep({ bed: "23:00", wake: "07:00" })}>
              Use other times
            </Button>
          </div>
        )}
      </fieldset>

      <fieldset className="mt-8 border-t border-line pt-5">
        <legend className="sr-only">Fixed commitments</legend>
        <h3 className={heading}>What is already fixed? <span className="text-[15px] font-normal text-muted">Optional</span></h3>
        <p className="mt-1 text-[14px] text-muted">Work, classes, a weekly training. Your blocks go around them.</p>
        <div className="mt-4 space-y-3">
          {fixed.map((f, i) => (
            <div key={f.key} className="rounded-2xl border border-line bg-panel px-4 pb-4 pt-3.5">
              <div className="flex items-end gap-2">
                <Field label="Name" className="flex-1">
                  <input required value={f.title} maxLength={QUICK_LIMITS.title} onChange={(e) => setCommitment(f.key, { title: e.target.value })} placeholder="Work" className={field} />
                </Field>
                <IconButton onClick={() => setFixed((all) => all.filter((x) => x.key !== f.key))} title={`Remove ${f.title || `commitment ${i + 1}`}`} aria-label={`Remove ${f.title || `commitment ${i + 1}`}`}>
                  <X />
                </IconButton>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="From">
                  <input type="time" required value={f.start} onChange={(e) => setCommitment(f.key, { start: e.target.value })} className={field} />
                </Field>
                <Field label="Until">
                  <input type="time" required value={f.end} onChange={(e) => setCommitment(f.key, { end: e.target.value })} className={field} />
                </Field>
                <Field label="Kind" className="col-span-2 sm:col-span-1">
                  <select value={f.category} onChange={(e) => setCommitment(f.key, { category: e.target.value as Category })} className={field}>
                    {QUICK_FIXED_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {categoryLabel(c)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-3">
                <DayPicker label={`Days for ${f.title || `commitment ${i + 1}`}`} value={f.days} weekStart={weekStart} onChange={(days) => setCommitment(f.key, { days })} />
              </div>
            </div>
          ))}
        </div>
        {fixed.length < QUICK_LIMITS.fixed && (
          <Button
            size="md"
            variant="ghost"
            className="mt-2"
            onClick={() => setFixed([...fixed, { key: nextKey.current++, title: "", category: "work", days: fixed.length ? [] : ["mon", "tue", "wed", "thu", "fri"], start: "09:00", end: "17:00" }])}
          >
            <Plus className="h-4 w-4" /> Add a commitment
          </Button>
        )}
      </fieldset>

      <fieldset className="mt-8 border-t border-line pt-5">
        <legend className="sr-only">Your week</legend>
        <h3 className={heading}>Your week</h3>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Time zone">
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={field}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </Field>
          <Field label="First day of the week">
            <select value={weekStart} onChange={(e) => setWeekStart(e.target.value as Day)} className={field}>
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {DAY_NAMES[d]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <Switch on={prayers} onChange={setPrayers} label="Prayer times" />
          <span className="text-[15px] text-ink">
            Prayer times <span className="text-muted">· optional: the five daily prayers, with your blocks around them</span>
          </span>
        </div>
        {prayers && (
          <>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="City">
                <input required value={city} maxLength={QUICK_LIMITS.place} onChange={(e) => setCity(e.target.value)} className={field} />
              </Field>
              <Field label="Country (optional)">
                <input value={country} maxLength={QUICK_LIMITS.place} onChange={(e) => setCountry(e.target.value)} className={field} />
              </Field>
            </div>
            <p className="mt-2 text-[13px] text-muted">When you use the plan, the city&apos;s name is looked up at OpenStreetMap. Prayer times appear once it&apos;s found.</p>
          </>
        )}
      </fieldset>

      <div className={cx("mt-8 border-t border-line pt-6", busy && "opacity-80")}>
        {err && (
          <p className="mb-3 text-[14px] text-danger" role="alert">
            {err}
          </p>
        )}
        <Button type="submit" variant="accent" size="lg" disabled={!!busy} data-lh="quick-preview">
          {busy ? "Building your week…" : "See my week →"}
        </Button>
        <span className="ml-3 text-[13px] text-muted">Nothing is saved yet.</span>
      </div>
    </form>
  );
}
