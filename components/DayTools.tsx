"use client";
// Changing one day: the Rescue my day dialog, the editor for one block (move, length, let go), the
// confirmation after dragging, and the row of day actions on Today. Each shows what it will do first,
// or can be undone from the toast. The server does the work (app/api/day).
import { ArrowRight, LifeBuoy, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { announce } from "./ChangeToast";
import Dialog from "./Dialog";
import { Button, cx, Label, Segmented, Spinner } from "./ui";
import { postJson } from "@/lib/api";
import { editable, minimumOf, type DayAction, type DayPreview, type Effect, type Energy } from "@/src/core/day-changes";
import { fmt, fmtDuration, isHM, toMin } from "@/src/core/time";
import { ONCE_PREFIX, type BlockSpec, type DaySchedule, type ScheduledBlock } from "@/src/core/types";

interface Preview {
  previewId: string;
  label: string;
  days: DayPreview[];
  notes: string[];
}

/** Apply an action and say so, with Undo. Returns the error to show, or null. */
export async function applyDay(action: DayAction, previewId?: string): Promise<string | null> {
  try {
    const r = await postJson<{ label: string; undo: { id: string } | null }>("/api/day", { action, apply: true, previewId });
    announce(r.label, r.undo?.id);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** What an action would do, asked again whenever it changes. */
function usePreview(action: DayAction | null) {
  const [state, setState] = useState<{ for: string; preview?: Preview; error?: string } | null>(null);
  const key = action ? JSON.stringify(action) : "";
  const [revision, setRevision] = useState(0);
  const refresh = () => {
    setState(null);
    setRevision((n) => n + 1);
  };
  useEffect(() => {
    if (!key) return;
    let live = true;
    const t = setTimeout(() => {
      postJson<Preview>("/api/day", { action: JSON.parse(key) as DayAction })
        .then((preview) => live && setState({ for: key, preview }))
        .catch((e) => live && setState({ for: key, error: (e as Error).message }));
    }, 120);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key, revision]);
  const fresh = state?.for === key ? state : null;
  return { preview: fresh?.preview, error: fresh?.error, loading: !!key && !fresh, refresh };
}

const span = (s: { start: number; end: number }) => `${fmt(s.start)}–${fmt(s.end)}`;
const WORD: Record<Effect["kind"], string> = { kept: "", moved: "moved", shorter: "shorter", longer: "longer", letgo: "let go", added: "added", back: "back" };

/** One line per block that changes: old time → new time. */
export function EffectList({ effects, className }: { effects: Effect[]; className?: string }) {
  if (!effects.length) return null;
  return (
    <ul className={cx("divide-y divide-line-soft", className)} data-lh="effects">
      {effects.map((e) => (
        <li key={e.key} className="flex items-baseline gap-3 py-1.5 text-[14px]">
          <span className="lh-mono w-[88px] shrink-0 text-[12px] text-muted">{e.to ? span(e.to) : "—"}</span>
          <span className={cx("min-w-0 flex-1 truncate", e.kind === "letgo" ? "text-muted" : "text-ink")}>
            {e.core && <span className="mr-1 text-accent">★</span>}
            {e.title}
          </span>
          <span className="lh-mono shrink-0 text-[11px] text-muted">
            {WORD[e.kind]}
            {e.from && ` · was ${span(e.from)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

const Notes = ({ items }: { items: string[] }) =>
  items.length ? (
    <div className="mt-2 space-y-1">
      {items.map((n) => (
        <p key={n} className="text-[13px] leading-snug text-muted">
          {n}
        </p>
      ))}
    </div>
  ) : null;

// ---- Rescue my day ---------------------------------------------------------------------------------------

export function RescueDialog({ onClose, nowMin }: { onClose: () => void; nowMin: number }) {
  const [energy, setEnergy] = useState<Energy>("normal");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { preview, error, refresh } = usePreview({ do: "rescue", energy });
  const p = preview?.days[0];
  const moved = new Map(p?.effects.map((e) => [e.key, e]));
  const ahead = p?.day.blocks.filter((b) => b.source !== "sleep" && !b.overlay && b.end > nowMin && !b.key.startsWith("travel:")) ?? [];
  const mine = ahead.filter((b) => b.source === "block");
  const gone = p?.effects.filter((e) => e.kind === "letgo") ?? [];
  const bed = p ? Math.min(p.day.bed, 1440) : 0;
  const go = async () => {
    setBusy(true);
    const e = await applyDay({ do: "rescue", energy }, preview?.previewId);
    if (e) {
      refresh();
      setErr(e);
      setBusy(false);
    } else onClose();
  };
  return (
    <Dialog title="Make the rest of today useful" onClose={onClose} width={560} data-lh="rescue">
      <p className="text-[14px] leading-relaxed text-muted">
        {p && bed > nowMin ? `${fmtDuration(bed - nowMin)} until bedtime. ` : ""}
        What you missed gets a new time, the most important first. When it doesn&apos;t all fit, everything gets shorter before anything is let go.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="text-[14px] text-ink">Your energy</span>
        <Segmented<Energy>
          value={energy}
          onChange={setEnergy}
          options={[
            { value: "low", label: "Low" },
            { value: "normal", label: "Normal" },
            { value: "high", label: "High" },
          ]}
        />
      </div>
      <div className="mt-4 min-h-[180px]" aria-live="polite">
        {!p && !error && (
          <div className="grid h-[180px] place-items-center">
            <Spinner />
          </div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        {p && !mine.length && <p className="py-6 text-[14.5px] text-ink">There&apos;s nothing left to place today: it&apos;s marked, or there&apos;s no time before bed. Rest, and start tomorrow as planned.</p>}
        {p && mine.length > 0 && (
          <ul className="divide-y divide-line-soft border-y border-line-soft" data-lh="rescue-plan">
            {ahead.map((b) => {
              const e = moved.get(b.key);
              const own = b.source === "block";
              return (
                <li key={b.key} className={cx("flex items-baseline gap-3 py-2 text-[14.5px]", !own && "opacity-60")}>
                  <span className="lh-mono w-[88px] shrink-0 text-[12px] text-muted">{span(b)}</span>
                  <span className="min-w-0 flex-1 truncate text-ink">
                    {own && b.core && <span className="mr-1 text-accent">★</span>}
                    {b.title}
                  </span>
                  <span className="lh-mono shrink-0 text-[11px] text-muted">
                    {fmtDuration(b.end - b.start)}
                    {e?.from && e.to && e.from.end - e.from.start !== e.to.end - e.to.start ? ` of ${fmtDuration(e.from.end - e.from.start)}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {gone.length > 0 && <p className="mt-3 text-[13.5px] text-muted">Let go today: {gone.map((e) => e.title).join(", ")}. That&apos;s a choice, not a miss: it won&apos;t count as skipped.</p>}
      </div>
      {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[12.5px] text-muted">Prayers, commitments, sleep and what&apos;s marked don&apos;t move.</span>
        <span className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            Keep the day as it is
          </Button>
          <Button variant="accent" onClick={go} disabled={busy || !p || !p.effects.length} data-lh="rescue-apply" data-autofocus>
            {p && !p.effects.length ? "Already set" : "Use this today"}
          </Button>
        </span>
      </div>
    </Dialog>
  );
}

// ---- one block ---------------------------------------------------------------------------------------------

const time = "lh-mono h-9 rounded-lg border border-line bg-canvas px-2.5 text-[13.5px] text-ink outline-none transition focus:border-muted";

/** Move it, change its length, or let it go, for this day or every week. */
export function BlockEditor({ date, today, block, spec, marked, onDone }: { date: string; today: string; block: ScheduledBlock; spec?: BlockSpec; marked?: boolean; onDone?: () => void }) {
  const len = block.end - block.start;
  const [day, setDay] = useState(date);
  const [start, setStart] = useState(fmt(block.start));
  const [dur, setDur] = useState(len);
  const [every, setEvery] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setDay(date);
    setStart(fmt(block.start));
    setDur(block.end - block.start);
    setEvery(false);
    setErr(null);
  }, [date, block.key, block.start, block.end]);
  const inPlan = !!spec && !block.key.startsWith(ONCE_PREFIX);
  const full = block.changed?.was ? block.changed.was.end - block.changed.was.start : (spec?.durationMin ?? len);
  const small = minimumOf(full, spec);
  const s = isHM(start) ? toMin(start) : null;
  const differs = s != null && (s !== block.start || dur !== len || day !== date);
  const action: DayAction | null =
    s != null && (differs || every) && !marked ? { do: "move", date, key: block.key, start: s, end: Math.min(1440, s + dur), ...(day !== date ? { toDate: day } : every ? { every: true } : {}) } : null;
  const { preview, error, loading, refresh } = usePreview(action);
  const run = async (a: DayAction) => {
    setBusy(true);
    const e = await applyDay(a, a === action ? preview?.previewId : undefined);
    if (e) refresh();
    setBusy(false);
    setErr(e);
    if (!e) onDone?.();
  };
  if (marked) return <p className="text-[13.5px] text-muted">It&apos;s marked. Clear its mark on Today to change its time.</p>;
  const others = preview?.days.flatMap((d) => d.effects.filter((e) => e.key !== block.key)) ?? [];
  return (
    <div className="space-y-3" data-lh="block-editor">
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="block">
          <span className="mb-1 block text-[12px] text-muted">Day</span>
          <input type="date" min={today} value={day} disabled={block.source === "fixed" || every} onChange={(e) => setDay(e.target.value || date)} className={time} />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] text-muted">Starts</span>
          <input type="time" step={300} value={start} onChange={(e) => setStart(e.target.value)} className={time} data-lh="editor-start" />
        </label>
        <div>
          <span className="mb-1 block text-[12px] text-muted">Length</span>
          <span className="flex h-9 items-center rounded-lg border border-line bg-canvas">
            <button type="button" aria-label="Shorter" onClick={() => setDur((d) => Math.max(5, d - 5))} className="grid h-full w-8 place-items-center text-muted hover:text-ink">
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="lh-mono min-w-[58px] text-center text-[13px] text-ink">{fmtDuration(dur)}</span>
            <button type="button" aria-label="Longer" onClick={() => setDur((d) => Math.min(600, d + 5))} className="grid h-full w-8 place-items-center text-muted hover:text-ink">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {inPlan && small < dur && (
          <Button size="sm" onClick={() => setDur(small)}>
            Small version · {fmtDuration(small)}
          </Button>
        )}
        {inPlan && dur !== full && (
          <Button size="sm" onClick={() => setDur(full)}>
            Usual · {fmtDuration(full)}
          </Button>
        )}
        <Button size="sm" onClick={() => run({ do: "drop", date, key: block.key })} disabled={busy} data-lh="editor-drop">
          Let go {date === today ? "today" : "that day"}
        </Button>
      </div>
      {inPlan && day === date && (
        <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink">
          <input type="checkbox" checked={every} onChange={(e) => setEvery(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" data-lh="editor-every" />
          Every week, not only this day
        </label>
      )}
      <div aria-live="polite">
        {error && <p className="text-[13.5px] text-danger">{error}</p>}
        {preview && others.length > 0 && (
          <div>
            <Label>Also changes</Label>
            <EffectList effects={others} className="mt-1" />
          </div>
        )}
        {preview && <Notes items={[...preview.days.flatMap((d) => d.warnings), ...preview.notes]} />}
        {err && <p className="mt-1 text-[13.5px] text-danger">{err}</p>}
      </div>
      {action && (
        <Button variant="accent" size="sm" onClick={() => run(action)} disabled={busy || loading || !preview} data-lh="editor-apply">
          {every ? "Change every week" : "Change this day"}
        </Button>
      )}
    </div>
  );
}

export function BlockDialog(p: Parameters<typeof BlockEditor>[0] & { onClose: () => void }) {
  const { onClose, ...rest } = p;
  return (
    <Dialog title={rest.block.title} onClose={onClose} width={480} data-lh="block-dialog">
      <BlockEditor {...rest} onDone={onClose} />
    </Dialog>
  );
}

/** After dragging a block on the Week page: only this day, or every week? */
export function MoveDialog({ from, block, to, spec, onClose }: { from: string; block: ScheduledBlock; to: { date: string; start: number; end: number }; spec?: BlockSpec; onClose: () => void }) {
  const base = useMemo<DayAction>(() => ({ do: "move", date: from, key: block.key, start: to.start, end: to.end, ...(to.date !== from ? { toDate: to.date } : {}) }), [from, block.key, to.start, to.end, to.date]);
  const resized = to.date === from && to.start === block.start;
  const canEvery = !!spec && to.date === from && !block.key.startsWith(ONCE_PREFIX);
  const [every, setEvery] = useState(false);
  const action: DayAction = every ? { ...base, every: true } as DayAction : base;
  const { preview, error, refresh } = usePreview(action);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const go = async () => {
    if (!preview || busy) return;
    setBusy(true);
    const e = await applyDay(action, preview.previewId);
    if (e) {
      refresh();
      setErr(e);
      setBusy(false);
    } else onClose();
  };
  const others = preview?.days.flatMap((d) => d.effects.filter((e) => e.key !== block.key)) ?? [];
  const actual = preview?.days.find((d) => d.date === to.date)?.day.blocks.find((b) => b.key === block.key);
  return (
    <Dialog title={block.title} onClose={onClose} width={480} data-lh="move-dialog">
      <p className="lh-mono flex flex-wrap items-center gap-2 text-[13px] text-ink">
        <span className="text-muted">
          {dayName(from)} {span(block)}
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-muted" />
        {dayName(to.date)} {preview && !actual ? "not scheduled" : span(actual ?? to)}
      </p>
      {canEvery && (
        <Segmented
          className="mt-4"
          value={every ? "every" : "day"}
          onChange={(v) => setEvery(v === "every")}
          options={[
            { value: "day", label: "Only this day" },
            { value: "every", label: "Every week" },
          ]}
        />
      )}
      <div className="mt-4 min-h-[44px]" aria-live="polite">
        {!preview && !error && <Spinner />}
        {error && <p className="text-[14px] text-danger">{error}</p>}
        {others.length > 0 && (
          <>
            <Label>Makes room</Label>
            <EffectList effects={others} className="mt-1" />
          </>
        )}
        {preview && <Notes items={[...preview.days.flatMap((d) => d.warnings), ...preview.notes]} />}
        {preview && !others.length && !preview.notes.length && <p className="text-[13.5px] text-muted">Nothing else changes.</p>}
        {err && <p className="mt-2 text-sm text-danger">{err}</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="accent" onClick={go} disabled={busy || !preview} data-lh="move-apply" data-autofocus>
          {resized ? "Change it" : "Move it"}
          {every ? " every week" : ""}
        </Button>
      </div>
    </Dialog>
  );
}

// ---- the row of day actions on Today ------------------------------------------------------------------------

export function DayActions({ day, today, nowMin, marks }: { day: DaySchedule; today: string; nowMin: number; marks: Record<string, unknown> }) {
  const [rescue, setRescue] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (day.date < today || !day.planVersion) return null;
  const isToday = day.date === today;
  const mine = day.blocks.filter((b) => editable(b) && b.source === "block" && !b.key.startsWith(ONCE_PREFIX));
  if (!mine.length && !day.changed) return null;
  const ahead = mine.some((b) => !marks[b.key] && (!isToday || b.start > nowMin));
  const open = mine.some((b) => !marks[b.key]);
  const run = async (a: DayAction) => setErr(await applyDay(a));
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5" data-lh="day-actions">
        {isToday && open && (
          <Button size="sm" variant="secondary" onClick={() => setRescue(true)} data-lh="rescue-open">
            <LifeBuoy className="h-3.5 w-3.5 text-accent" /> Rescue my day
          </Button>
        )}
        {ahead && (
          <>
            <Button size="sm" variant="ghost" onClick={() => run({ do: "size", date: day.date, size: "min" })} title="The small version of every block still to come" data-lh="day-lighter">
              Lighter day
            </Button>
            <Button size="sm" variant="ghost" onClick={() => run({ do: "size", date: day.date, size: "stretch" })} title="Longer blocks where there's room">
              Fuller day
            </Button>
          </>
        )}
        {(day.letGo || day.blocks.some((b) => b.changed?.was)) && (
          <Button size="sm" variant="ghost" onClick={() => run({ do: "reset", date: day.date })} title="The plan's own times and lengths again. What you added to the day stays." data-lh="day-reset">
            <RotateCcw className="h-3.5 w-3.5" /> Back to the plan
          </Button>
        )}
      </div>
      {err && <p className="mt-1.5 text-sm text-danger">{err}</p>}
      {rescue && <RescueDialog nowMin={nowMin} onClose={() => setRescue(false)} />}
    </div>
  );
}
