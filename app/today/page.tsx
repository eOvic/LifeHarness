"use client";
import { Check, ChevronLeft, ChevronRight, Plus, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openCommandBar } from "@/components/CommandBar";
import { applyDay, BlockDialog, DayActions } from "@/components/DayTools";
import { CatchUpSheet, DetachedFocus, FocusControls, useNow } from "@/components/Focus";
import OutcomeProgress from "@/components/OutcomeProgress";
import PageHeader from "@/components/PageHeader";
import { FreshBanner } from "@/components/StartFresh";
import { DailyTasks, Deadlines, newId } from "@/components/TasksAndDeadlines";
import { refreshSidebar } from "@/components/Shell";
import { Button, cx, Empty, IconButton, Label, Spinner } from "@/components/ui";
import { tint } from "@/components/WeekGrid";
import { getJson, postJson } from "@/lib/api";
import { editable } from "@/src/core/day-changes";
import { addDays, fmt, fmtDuration } from "@/src/core/time";
import { taskKey } from "@/src/core/tasks";
import { CATEGORIES, type Deadline, type Mark, type MarkStatus, type Plan, type Profile, type ScheduledBlock, type Task, type WeekSchedule } from "@/src/core/types";

type Week = WeekSchedule & { today: string; nowMin: number; tz: string; marks: Record<string, Record<string, Mark>> };

const BTN: { s: MarkStatus; label: string; on: string; title: string }[] = [
  { s: "done", label: "✓", on: "border-ok bg-ok text-canvas", title: "Done" },
  { s: "half", label: "½", on: "border-warn bg-warn text-canvas", title: "Half" },
  { s: "skip", label: "✗", on: "border-danger bg-danger text-canvas", title: "Skipped" },
];

export default function Today() {
  const [week, setWeek] = useState<Week | null>(null);
  const [plan, setPlan] = useState<Plan | null | undefined>(undefined);
  const [date, setDate] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [catchUp, setCatchUp] = useState(false);
  const [editing, setEditing] = useState<ScheduledBlock | null>(null);
  const { now: nowState } = useNow(60_000);
  const toMark = nowState?.unmarked.length ?? 0;

  const loadProfile = useCallback(() => getJson<{ profile: Profile }>("/api/profile").then((r) => setProfile(r.profile)).catch(() => {}), []);
  /** Tasks and deadlines live in the life map: edit them with a profile patch. */
  const patchProfile = async (patch: object) => {
    try {
      const r = await postJson<{ profile: Profile }>("/api/profile", patch);
      setProfile(r.profile);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const loadPlan = useCallback(() => getJson<{ plan: Plan | null }>("/api/state").then((s) => setPlan(s.plan)).catch(() => setPlan((p) => p ?? null)), []);
  /** The first day of the week on screen, when it isn't the current one. */
  const shown = useRef<string | undefined>(undefined);
  const load = useCallback(async (start?: string) => {
    shown.current = start;
    try {
      const w = await getJson<Week>(`/api/schedule${start ? `?start=${start}` : ""}`);
      setWeek(w);
      setDate((d) => d ?? w.today);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
    loadProfile();
    loadPlan();
    const t = setInterval(() => load(shown.current), 60_000);
    // Marked or moved from the tray, a notification or the command bar: show it.
    const changed = () => {
      load(shown.current);
      loadProfile();
      loadPlan();
    };
    window.addEventListener("lh:refresh", changed);
    // The evening check-in opens Today with the catch-up sheet.
    if (new URLSearchParams(window.location.search).get("catchup")) setCatchUp(true);
    return () => {
      clearInterval(t);
      window.removeEventListener("lh:refresh", changed);
    };
  }, [load, loadProfile, loadPlan]);

  const day = week?.days.find((d) => d.date === date);
  const goals = useMemo(() => Object.fromEntries((plan?.goals ?? []).map((g) => [g.id, g.title])), [plan]);

  const go = (delta: number) => {
    if (!date || !week) return;
    const next = addDays(date, delta);
    setDate(next);
    if (!week.days.some((d) => d.date === next)) load(addDays(week.start, delta > 0 ? 7 : -7));
  };

  const mark = async (b: ScheduledBlock, s: MarkStatus) => {
    if (!week || !day) return;
    const cur = week.marks[day.date]?.[b.key]?.status;
    const status = cur === s ? null : s;
    const marks = { ...week.marks, [day.date]: { ...(week.marks[day.date] ?? {}) } };
    if (status) marks[day.date][b.key] = { status, at: new Date().toISOString(), title: b.title, core: b.core, category: b.category };
    else delete marks[day.date][b.key];
    setWeek({ ...week, marks });
    try {
      await postJson("/api/track", { date: day.date, key: b.key, status });
      refreshSidebar();
    } catch (e) {
      setErr((e as Error).message);
      load(week.start);
    }
  };

  const tickTask = async (t: Task, done: boolean) => {
    if (!week || !day) return;
    const key = taskKey(t.id);
    const marks = { ...week.marks, [day.date]: { ...(week.marks[day.date] ?? {}) } };
    if (done) marks[day.date][key] = { status: "done", at: new Date().toISOString(), title: t.title, core: false, category: "routine" };
    else delete marks[day.date][key];
    setWeek({ ...week, marks });
    try {
      await postJson("/api/track", { date: day.date, key, status: done ? "done" : null });
    } catch (e) {
      setErr((e as Error).message);
      load(week.start);
    }
  };

  if (plan === null) {
    return (
      <>
        <PageHeader title="Today" />
        <Empty
          title="No plan yet"
          action={
            <Link href="/start">
              <Button variant="accent" size="lg">
                Start the interview →
              </Button>
            </Link>
          }
        >
          Your day appears here once you&apos;ve adopted a plan.
        </Empty>
      </>
    );
  }
  if (!week || !day) {
    return (
      <>
        <PageHeader title="Today" />
        <div className="grid flex-1 place-items-center text-muted">{err ?? <Spinner />}</div>
      </>
    );
  }

  const isToday = day.date === week.today;
  const isPast = day.date < week.today;
  const visible = day.blocks.filter((b) => b.source !== "sleep");
  const now = isToday ? week.nowMin : -1;
  const current = visible.filter((b) => b.start <= now && now < b.end).sort((a, b) => Number(!!a.overlay) - Number(!!b.overlay))[0];
  const next = visible.find((b) => b.start > now && !b.overlay);
  const dm = week.marks[day.date] ?? {};
  const tracked = visible.filter((b) => b.tracked);
  const counted = tracked.filter((b) => isPast || b.start <= now || dm[b.key]);
  const c = { done: 0, half: 0, skip: 0 };
  for (const b of counted) if (dm[b.key]) c[dm[b.key].status === "skip" ? "skip" : dm[b.key].status]++;
  const marked = c.done + c.half + c.skip;
  const toGo = counted.filter((b) => !dm[b.key] && !b.early).length;
  /** Can this block still be moved, made shorter or let go? */
  const canEdit = (b: ScheduledBlock) => !isPast && editable(b) && !dm[b.key];
  const priorities = visible.filter((b) => b.core && b.source === "block" && !b.early);
  const score = marked ? Math.round(((c.done + c.half / 2) / marked) * 100) : null;
  const label = new Date(`${day.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  return (
    <>
      <PageHeader
        title={isToday ? "Today" : label}
        meta={isToday ? `${label} · ${fmt(week.nowMin)}` : isPast ? "past day · still markable" : "upcoming"}
        right={
          <>
            <IconButton onClick={() => go(-1)} title="Previous day">
              <ChevronLeft />
            </IconButton>
            {!isToday && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setDate(week.today);
                  if (!week.days.some((d) => d.date === week.today)) load();
                }}
              >
                Today
              </Button>
            )}
            <IconButton onClick={() => go(1)} title="Next day">
              <ChevronRight />
            </IconButton>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1080px] px-6 pb-12 pt-6">
          {plan?.cleared && (
            <div className="mb-4">
              <FreshBanner interview={!!profile && !profile.values?.length && !profile.vision} />
            </div>
          )}
          {toMark > 0 && (
            <button
              type="button"
              onClick={() => setCatchUp(true)}
              data-lh="catchup-open"
              className="mb-3 flex w-full items-center justify-between rounded-xl border border-warn/40 px-4 py-2.5 text-left text-[14px] text-ink transition hover:bg-hover"
            >
              <span>
                {toMark} {toMark === 1 ? "block" : "blocks"} from the last days {toMark === 1 ? "isn't" : "aren't"} marked yet
              </span>
              <span className="lh-mono text-[11px] uppercase tracking-[0.07em] text-warn">Catch up →</span>
            </button>
          )}
          {catchUp && (
            <CatchUpSheet
              onClose={() => {
                setCatchUp(false);
                if (window.location.search) window.history.replaceState(null, "", "/today");
                load(week.start);
              }}
            />
          )}
          {isToday && (
            <div className="space-y-3">
              <DetachedFocus date={day.date} currentKey={current && hasFocus(current) ? current.key : undefined} />
              <div className={cx("grid grid-cols-1 gap-3", priorities.length > 0 && "md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}>
                <NowCard block={current} next={next} goals={goals} nowMin={week.nowMin} date={day.date} mark={current ? dm[current.key]?.status : undefined} onDone={(b) => mark(b, "done")} onAdjust={current && canEdit(current) ? setEditing : undefined} />
                {priorities.length > 0 && <Priorities blocks={priorities} marks={dm} nowMin={week.nowMin} onDone={(b) => mark(b, "done")} />}
              </div>
            </div>
          )}

          <div className={cx("flex flex-wrap items-center gap-1.5", isToday && "mt-3")}>
            {!isPast && <DayActions day={day} today={week.today} nowMin={week.nowMin} marks={dm} />}
            {!isPast && (
              <Button size="sm" variant="ghost" onClick={() => openCommandBar()} data-lh="quick-add">
                <Plus className="h-3.5 w-3.5" /> Add or change something
              </Button>
            )}
          </div>

          <div className="mt-5 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
            <section>
              <div className="flex items-center gap-4 border-b border-line pb-3">
                <Label>
                  <span className="text-ok">{c.done} done</span> · <span className="text-warn">{c.half} half</span> · <span className="text-danger">{c.skip} skipped</span> · {toGo} to mark
                </Label>
                {score != null && (
                  <span className="ml-auto flex items-baseline gap-2" title="Of what you've marked so far">
                    {toGo > 0 && <span className="lh-mono text-[11px] text-muted">of {marked} marked</span>}
                    <span className="lh-title text-xl">{score}%</span>
                  </span>
                )}
              </div>

              <ol className="mt-3 space-y-1">
                {visible.map((b) => {
                  const m = dm[b.key];
                  const active = b === current;
                  const started = isPast || (isToday && b.start <= now);
                  const color = CATEGORIES[b.category].color;
                  const why = [b.goalId && goals[b.goalId], b.ifThen ? `If-then: ${b.ifThen}` : b.note].filter(Boolean).join(" · ") || CATEGORIES[b.category].label;
                  return (
                    <li
                      key={b.key + b.start}
                      className={cx(
                        "group flex items-center gap-3 rounded-xl px-3 py-2.5 transition",
                        active ? "bg-selected ring-1 ring-accent/50" : "hover:bg-hover",
                        b.overlay && "ml-10",
                        (m?.status === "skip" || (b.early && !m)) && "opacity-55",
                      )}
                    >
                      <div className="lh-mono w-[88px] shrink-0 text-[12px] text-muted">
                        {fmt(b.start)}–{fmt(b.end)}
                      </div>
                      <span className="h-9 w-[3px] shrink-0 rounded-full" style={{ background: color }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] text-ink">
                          {b.core && <span className="mr-1 text-accent">★</span>}
                          {b.title}
                        </div>
                        <div className="truncate text-sm text-muted" title={[b.note, b.ifThen && `If-then: ${b.ifThen}`].filter(Boolean).join("\n")}>
                          {b.changed && <span className="mr-1.5 text-accent">{b.changed.was ? `was ${fmt(b.changed.was.start)}–${fmt(b.changed.was.end)}` : "this day only"}</span>}
                          {b.early && !m ? "Before you adopted this plan" : why}
                        </div>
                      </div>
                      {canEdit(b) && (
                        <IconButton onClick={() => setEditing(b)} title={`Move or change ${b.title}`} data-lh="adjust" className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100">
                          <SlidersHorizontal />
                        </IconButton>
                      )}
                      {b.tracked && (isPast || isToday) && (
                        <div className={cx("flex shrink-0 gap-1", !started && !m && "opacity-35 group-focus-within:opacity-80 group-hover:opacity-80")}>
                          {BTN.map((x) => (
                            <button
                              type="button"
                              key={x.s}
                              onClick={() => mark(b, x.s)}
                              title={x.title}
                              aria-label={`${x.title}: ${b.title}`}
                              aria-pressed={m?.status === x.s}
                              className={cx("lh-mono h-8 w-8 rounded-lg border text-[13px] font-semibold transition", m?.status === x.s ? x.on : "border-line text-muted hover:border-muted hover:text-ink")}
                            >
                              {x.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
              {day.letGo && (
                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-[13.5px] text-muted" data-lh="let-go">
                  Let go {isToday ? "today" : "that day"}:
                  {day.letGo.map((b) => (
                    <span key={b.key} className="inline-flex items-center gap-1.5">
                      {b.title}
                      {b.movedTo && ` (moved to ${new Date(`${b.movedTo}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })})`}
                      {!isPast && (
                        <button type="button" onClick={async () => setErr(await applyDay({ do: "restore", date: day.date, key: b.key }))} className="text-accent hover:underline">
                          bring back
                        </button>
                      )}
                    </span>
                  ))}
                </p>
              )}
              <p className="lh-mono mt-6 text-[11px] text-muted">
                Awake {fmt(day.wake)}–{fmt(day.bed)} · planned {fmtDuration(visible.filter((b) => !b.overlay).reduce((s, b) => s + b.end - b.start, 0))} · honest marks beat perfect ones
              </p>
            </section>

            {profile && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {/* First once a goal counts something; until then it's only a link, and goes last. */}
                <div className="order-last has-[[data-lh=outcome-amount]]:order-first">
                  <OutcomeProgress date={day.date} compact />
                </div>
                <DailyTasks
                  tasks={profile.tasks ?? []}
                  date={day.date}
                  today={week.today}
                  marks={dm}
                  onTick={tickTask}
                  onAdd={(title) => patchProfile({ tasks: [{ id: newId(title), title }] })}
                  onRemove={(t) => patchProfile({ remove: { tasks: [t.id] } })}
                />
                <Deadlines
                  deadlines={profile.deadlines ?? []}
                  today={week.today}
                  onAdd={(d) => patchProfile({ deadlines: [{ id: newId(d.title), ...d }] })}
                  onDone={(d: Deadline) => patchProfile({ deadlines: [{ id: d.id, done: true }] })}
                  onRemove={(d: Deadline) => patchProfile({ remove: { deadlines: [d.id] } })}
                />
              </div>
            )}
          </div>
          {editing && <BlockDialog date={day.date} today={week.today} block={editing} spec={plan?.blocks.find((x) => `block:${x.id}` === editing.key)} onClose={() => setEditing(null)} />}
          {err && <p className="mt-2 text-sm text-danger">{err}</p>}
        </div>
      </div>
    </>
  );
}

/** The current block has its own focus controls (tracked, and not a prayer inside a class). */
const hasFocus = (b: ScheduledBlock) => b.tracked && !b.overlay;

/** What's on now, what to do about it, and what comes next. */
function NowCard({
  block,
  next,
  goals,
  nowMin,
  date,
  mark,
  onDone,
  onAdjust,
}: {
  block?: ScheduledBlock;
  next?: ScheduledBlock;
  goals: Record<string, string>;
  nowMin: number;
  date: string;
  mark?: MarkStatus;
  onDone: (b: ScheduledBlock) => void;
  /** Missing when it can't be changed (a prayer, or already marked). */
  onAdjust?: (b: ScheduledBlock) => void;
}) {
  const after = next && (
    <div className="lh-mono mt-3 truncate border-t border-line-soft pt-2.5 text-[11.5px] text-muted">
      Next {fmt(next.start)} · {next.title} · in {fmtDuration(next.start - nowMin)}
    </div>
  );
  if (!block) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-5 py-4" data-lh="now">
        <Label>Now</Label>
        <div className="mt-1.5 text-lg text-muted">Free time</div>
        {after ?? <div className="lh-mono mt-3 text-[11.5px] text-muted">Nothing else today</div>}
      </div>
    );
  }
  const color = CATEGORIES[block.category].color;
  return (
    <div className="rounded-2xl border border-line bg-panel px-5 py-4" data-lh="now">
      <div className="flex items-center justify-between">
        <Label className="text-accent">Now</Label>
        <span className="lh-mono text-[11px] text-muted">{fmtDuration(block.end - nowMin)} left</span>
      </div>
      <div className="mt-2 flex items-center gap-2.5">
        <span className="h-6 w-[3px] shrink-0 rounded-full" style={{ background: color }} />
        <span className="lh-title min-w-0 truncate text-[23px] leading-tight text-ink">
          {block.core && <span className="mr-1.5 text-[18px] text-accent">★</span>}
          {block.title}
        </span>
      </div>
      <div className="lh-mono mt-1.5 text-[11.5px] text-muted">
        {fmt(block.start)}–{fmt(block.end)}
        {block.goalId && goals[block.goalId] ? ` · ${goals[block.goalId]}` : ""}
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-hover">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(((nowMin - block.start) / (block.end - block.start)) * 100)}%` }} />
      </div>
      {block.ifThen && (
        <div className="mt-3 rounded-lg px-3 py-2 text-sm text-ink" style={tint(color, 14)}>
          <span className="lh-mono mr-1 text-[10.5px] uppercase tracking-[0.07em] text-muted">if-then</span>
          {block.ifThen}
        </div>
      )}
      {!block.ifThen && block.note && <div className="mt-2 text-sm text-muted">{block.note}</div>}
      {hasFocus(block) && <FocusControls date={date} blockKey={block.key} marked={mark} />}
      {(block.tracked || onAdjust) && !mark && (
        <div className="mt-2 flex gap-1.5">
          {block.tracked && (
            <Button size="sm" variant="ghost" onClick={() => onDone(block)} data-lh="now-done">
              <Check className="h-3.5 w-3.5" /> Done
            </Button>
          )}
          {onAdjust && (
            <Button size="sm" variant="ghost" onClick={() => onAdjust(block)} data-lh="now-adjust">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Adjust
            </Button>
          )}
        </div>
      )}
      {after}
    </div>
  );
}

/** The day's must-dos, whatever else happens. */
function Priorities({ blocks, marks, nowMin, onDone }: { blocks: ScheduledBlock[]; marks: Record<string, Mark>; nowMin: number; onDone: (b: ScheduledBlock) => void }) {
  const done = blocks.filter((b) => marks[b.key]?.status === "done").length;
  return (
    <section className="rounded-2xl border border-line bg-panel px-5 py-4" data-lh="priorities">
      <div className="flex items-center justify-between">
        <Label>What matters today</Label>
        <span className="lh-mono text-[11px] text-muted">
          {done} of {blocks.length}
        </span>
      </div>
      <ul className="mt-2.5 space-y-0.5">
        {blocks.map((b) => {
          const m = marks[b.key]?.status;
          return (
            <li key={b.key} className="flex items-center gap-2.5 py-1">
              <button
                type="button"
                onClick={() => onDone(b)}
                aria-pressed={m === "done"}
                aria-label={`Done: ${b.title}`}
                className={cx("lh-mono grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] transition", m === "done" ? "border-ok bg-ok text-canvas" : m === "half" ? "border-warn text-warn" : "border-line text-muted hover:border-ok")}
              >
                {m === "done" ? <Check className="h-3 w-3" /> : m === "half" ? "½" : m === "skip" ? "✗" : ""}
              </button>
              <span className={cx("min-w-0 flex-1 truncate text-[14.5px]", m ? "text-muted" : "text-ink")}>{b.title}</span>
              <span className={cx("lh-mono shrink-0 text-[11px]", !m && b.end <= nowMin ? "text-warn" : "text-muted")}>{!m && b.end <= nowMin ? "not yet" : fmt(b.start)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
