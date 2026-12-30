"use client";
// The example week on /demo: an invented person's days, with the real scheduler and the real "Rescue my
// day" rules running here in the browser. Everything lives in this component's state: it calls no API,
// so it can't read or change the person's own data, and leaving the page forgets it.
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { applyDayChange, effectText, rescueDay, type Energy } from "@/src/core/day-changes";
import { DEMO_NAME, DEMO_NOW, demoMark, demoWeek } from "@/src/core/demo";
import { nowAndNext } from "@/src/core/now";
import { DAY_NAMES } from "@/src/core/quick-start";
import { fmt, fmtDuration } from "@/src/core/time";
import { CATEGORIES, type DayChange, type DaySchedule, type MarkStatus, type ScheduledBlock, type Tracking } from "@/src/core/types";
import PageHeader from "./PageHeader";
import { FOCUS_RING } from "./QuickStartFields";
import { Button, cx, Label, Pill, Segmented } from "./ui";
import WeekGrid, { Legend, tint } from "./WeekGrid";

const MARKS: { s: MarkStatus; label: string; on: string; word: string }[] = [
  { s: "done", label: "✓", on: "border-ok bg-ok text-canvas", word: "Done" },
  { s: "half", label: "½", on: "border-warn bg-warn text-canvas", word: "Half" },
  { s: "skip", label: "✗", on: "border-danger bg-danger text-canvas", word: "Skipped" },
];
const ENERGIES: { value: Energy; label: string; hint: string }[] = [
  { value: "low", label: "Low", hint: "The small versions" },
  { value: "normal", label: "Normal", hint: "A little shorter" },
  { value: "high", label: "High", hint: "Full length, if it fits" },
];

export default function Demo({ today: date }: { today: string }) {
  const router = useRouter();
  const demo = useMemo(() => demoWeek(date), [date]);
  const [view, setView] = useState<"week" | "today">("week");
  const [marks, setMarks] = useState<Tracking>(demo.marks);
  const [change, setChange] = useState<DayChange | null>(null);
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [sel, setSel] = useState({ date: demo.today, key: "block:study" });

  const goals = Object.fromEntries(demo.goals.map((g) => [g.id, g.title]));
  const base = demo.week.days.find((d) => d.date === demo.today)!;
  const today = applyDayChange(base, change);
  const days = demo.week.days.map((d) => (d.date === demo.today ? today : d));
  const day = days.find((d) => d.date === sel.date)!;
  const block = day.blocks.find((b) => b.key === sel.key);
  const start = () => router.push("/start?quick=1");

  const mark = (b: ScheduledBlock, s: MarkStatus) => {
    const now = { ...(marks[demo.today] ?? {}) };
    if (now[b.key]?.status === s) delete now[b.key];
    else now[b.key] = demoMark(b, s);
    setMarks({ ...marks, [demo.today]: now });
  };

  return (
    <>
      <PageHeader
        title="Example week"
        right={
          <Button size="sm" variant="ghost" onClick={() => router.push("/start")}>
            ← Back
          </Button>
        }
      />
      <div className={cx("min-h-0 flex-1 overflow-y-auto", FOCUS_RING)}>
        <div className="mx-auto max-w-[1040px] px-6 pb-14 pt-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-3 ring-1 ring-accent/60" data-lh="demo-banner">
            <Pill tone="accent">Example</Pill>
            <p className="min-w-[240px] flex-1 text-[14.5px] leading-relaxed text-ink">
              {DEMO_NAME} is invented. She works in an office, studies for an exam and runs. Click anything: nothing here is saved.
            </p>
            <Button variant="accent" onClick={start}>
              Start with your own week
            </Button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-4">
            <Segmented
              className="whitespace-nowrap"
              value={view}
              onChange={setView}
              options={[
                { value: "week", label: "Her week" },
                { value: "today", label: "Today, 14:30" },
              ]}
            />
            <p className="text-[14px] text-muted">{view === "week" ? "Click a block to see what it's for." : "Mark what happened, then rescue the rest of the day."}</p>
          </div>

          {view === "week" ? (
            <div className="mt-5 flex flex-col gap-5 lg:flex-row-reverse">
              {/* Stays in view while the grid scrolls: the block clicked may be far below. */}
              <aside className="sticky top-3 z-40 rounded-xl border border-line bg-panel p-4 lg:w-[270px] lg:shrink-0 lg:self-start" aria-live="polite">
                {block ? <Details day={day} block={block} goals={goals} /> : <p className="text-[14px] text-muted">That block isn&apos;t on this day any more.</p>}
              </aside>
              <div className="min-w-0 flex-1">
                <WeekGrid days={days} compact today={demo.today} nowMin={DEMO_NOW} marks={marks} goalTitles={goals} selectedKey={`${sel.date}|${sel.key}`} onSelect={(d, b) => setSel({ date: d.date, key: b.key })} />
                <div className="mt-4 border-t border-line pt-3">
                  <Legend days={days} />
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-5 grid items-start gap-6 lg:grid-cols-[1fr_330px]">
              <div className="min-w-0 lg:order-2">
                <Rescue
                  base={base}
                  day={today}
                  marks={marks[demo.today] ?? {}}
                  specs={demo.specs}
                  energy={energy}
                  onEnergy={setEnergy}
                  applied={!!change}
                  onApply={(c) => {
                    setChange(c);
                    setEnergy(null);
                  }}
                />
              </div>
              <TodayList day={today} marks={marks[demo.today] ?? {}} goals={goals} onMark={mark} />
            </div>
          )}

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
            <p className="max-w-[520px] text-[15px] leading-relaxed text-muted">Your own week takes about two minutes: what you want time for, when you sleep, what is already fixed.</p>
            <Button variant="accent" size="lg" onClick={start}>
              Start with your own week →
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

function Details({ day, block: b, goals }: { day: DaySchedule; block: ScheduledBlock; goals: Record<string, string> }) {
  return (
    <>
      <Label>
        {DAY_NAMES[day.day]} · {fmt(b.start)}–{fmt(b.end)}
      </Label>
      <div className="mt-2 rounded-lg px-3 py-2" style={tint(CATEGORIES[b.category].color, 16)}>
        <div className="text-[15px] font-semibold text-ink">
          {b.core && b.source !== "sleep" && <span className="mr-1 text-accent">★</span>}
          {b.title}
        </div>
        <div className="lh-mono text-[11px] text-muted">{CATEGORIES[b.category].label}</div>
      </div>
      {b.goalId && goals[b.goalId] && <p className="mt-3 text-[14px] text-ink">Serves: {goals[b.goalId]}</p>}
      {b.ifThen && <p className="mt-2 text-[14px] text-ink">{b.ifThen}</p>}
      {b.note && <p className="mt-2 text-[14px] text-muted">{b.note}</p>}
      {b.source === "fixed" && <p className="mt-2 text-[14px] text-muted">A fixed commitment. The plan goes around it.</p>}
      {b.changed?.was && (
        <p className="mt-2 text-[14px] text-muted">
          Moved for today only. The plan has it at {fmt(b.changed.was.start)}–{fmt(b.changed.was.end)}.
        </p>
      )}
    </>
  );
}

function TodayList({ day, marks, goals, onMark }: { day: DaySchedule; marks: Tracking[string]; goals: Record<string, string>; onMark: (b: ScheduledBlock, s: MarkStatus) => void }) {
  const visible = day.blocks.filter((b) => b.source !== "sleep");
  const { current, next } = nowAndNext(day, DEMO_NOW);
  const count = (s: MarkStatus) => visible.filter((b) => b.tracked && marks[b.key]?.status === s).length;
  const [done, half, skip] = [count("done"), count("half"), count("skip")];
  const total = done + half + skip;
  return (
    <section aria-label="Today" className="min-w-0">
      <div className="flex items-baseline gap-4 border-b border-line pb-3">
        <Label>
          <span className="text-ok">{done} done</span> · <span className="text-warn">{half} half</span> · <span className="text-danger">{skip} skipped</span>
        </Label>
        {total > 0 && <span className="lh-title ml-auto text-xl">{Math.round(((done + half / 2) / total) * 100)}%</span>}
      </div>
      <p className="mt-3 text-[14px] text-muted">
        Now: <span className="text-ink">{current ? `${current.title}, ${fmtDuration(current.end - DEMO_NOW)} left` : "free time"}</span>
        {next && (
          <>
            {" "}
            · Next: <span className="text-ink">{next.title}</span> at {fmt(next.start)}
          </>
        )}
      </p>
      <ol className="mt-2 space-y-1">
        {visible.map((b) => {
          const m = marks[b.key]?.status;
          return (
            <li key={b.key} className={cx("flex items-center gap-3 rounded-xl px-3 py-2 transition", b === current ? "bg-selected ring-1 ring-accent/50" : "hover:bg-hover", m === "skip" && "opacity-55")}>
              <div className="lh-mono w-[84px] shrink-0 text-[12px] text-muted">
                {fmt(b.start)}–{fmt(b.end)}
              </div>
              <span className="h-8 w-[3px] shrink-0 rounded-full" style={{ background: CATEGORIES[b.category].color }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] text-ink">
                  {b.core && <span className="mr-1 text-accent">★</span>}
                  {b.title}
                </div>
                <div className="truncate text-sm text-muted">{(b.goalId && goals[b.goalId]) || CATEGORIES[b.category].label}</div>
              </div>
              {b.tracked && (
                <div role="group" aria-label={`Mark ${b.title}`} className="flex shrink-0 gap-1">
                  {MARKS.map((x) => (
                    <button
                      type="button"
                      key={x.s}
                      onClick={() => onMark(b, x.s)}
                      title={x.word}
                      aria-label={x.word}
                      aria-pressed={m === x.s}
                      className={cx("lh-mono h-8 w-8 rounded-lg border text-[13px] font-semibold transition", m === x.s ? x.on : "border-line text-muted hover:border-muted hover:text-ink")}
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
    </section>
  );
}

function Rescue({
  base,
  day,
  marks,
  specs,
  energy,
  onEnergy,
  applied,
  onApply,
}: {
  base: DaySchedule;
  day: DaySchedule;
  marks: Tracking[string];
  specs: Parameters<typeof rescueDay>[0]["specs"];
  energy: Energy | null;
  onEnergy: (e: Energy | null) => void;
  applied: boolean;
  onApply: (c: DayChange | null) => void;
}) {
  const missed = day.blocks.filter((b) => b.source === "block" && b.end <= DEMO_NOW && !marks[b.key]).map((b) => b.title);
  const preview = energy ? rescueDay({ base, day, marks, from: DEMO_NOW, specs, at: "" }, energy) : null;
  return (
    <section className="rounded-2xl border border-line bg-panel px-5 py-4" data-lh="demo-rescue">
      <h2 className="lh-title text-[21px]">Rescue my day</h2>
      <p className="mt-1.5 text-[14px] leading-relaxed text-muted">
        It&apos;s 14:30.{missed.length > 0 && ` ${missed.join(" and ")} didn't happen.`} How much energy is left?
      </p>
      <div role="group" aria-label="Energy left" className="mt-3 grid grid-cols-3 gap-2">
        {ENERGIES.map((e) => (
          <button
            type="button"
            key={e.value}
            aria-pressed={energy === e.value}
            onClick={() => onEnergy(energy === e.value ? null : e.value)}
            className={cx("rounded-lg border px-2 py-2 text-left transition", energy === e.value ? "border-accent bg-selected" : "border-line hover:border-muted")}
          >
            <span className="block text-[14px] text-ink">{e.label}</span>
            <span className="block text-[12px] leading-snug text-muted">{e.hint}</span>
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {preview && (
          <>
            {preview.effects.length ? (
              <ul className="mt-4 space-y-1.5 text-[14px] text-ink">
                {preview.effects.map((e) => (
                  <li key={e.key}>{effectText(e)}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-[14px] text-ink">Nothing to change: what&apos;s left already fits.</p>
            )}
            <p className="mt-3 text-[13px] leading-relaxed text-muted">Work, the class and anything marked stay where they are. The plan for other weeks doesn&apos;t change.</p>
          </>
        )}
        {!preview && applied && <p className="mt-4 text-[14px] text-ink">Done. The rest of the day starts again from now.</p>}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {preview && preview.effects.length > 0 && (
          <Button variant="accent" onClick={() => onApply(preview.change)}>
            Use this day
          </Button>
        )}
        {applied && (
          <Button variant="ghost" onClick={() => onApply(null)}>
            Back to the plan
          </Button>
        )}
      </div>
    </section>
  );
}
