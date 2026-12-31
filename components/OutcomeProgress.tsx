"use client";
// Goals with a number: "6 / 10 pages", the day's own number to type or step, and the pace. Compact on
// Today (only the goals that take a number), full on the Life map and Review (the goals they add up to
// as well, and changing or removing the number). The rules are in src/core/outcomes.ts.
import { Minus, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getJson, postJson } from "@/lib/api";
import { AMOUNT_MAX, num, parseAmount, shortDate, UNIT_MAX, type GoalProgress, sameUnit } from "@/src/core/outcomes";
import type { Outcomes } from "@/src/server/outcomes";
import { refreshSidebar } from "./Shell";
import { Button, cx, IconButton, Label } from "./ui";

const field = "h-8 min-w-0 rounded-lg border border-line bg-canvas px-2.5 text-[13.5px] text-ink outline-none transition placeholder:text-muted/60 focus:border-muted";
const step = "grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line text-muted transition hover:border-muted hover:text-ink focus-visible:border-muted focus-visible:text-ink disabled:opacity-40";
const quiet = "text-[13px] text-muted underline-offset-2 transition hover:text-ink hover:underline focus-visible:text-ink focus-visible:underline";

/** Which form is open: a goal's id, or NEW for a goal that doesn't count anything yet. */
const NEW = "+";

export default function OutcomeProgress({ date, reviewStart, compact, onChange }: { date?: string; reviewStart?: string; compact?: boolean; onChange?: () => void }) {
  const [data, setData] = useState<Outcomes | null>(null);
  const [err, setErr] = useState("");
  const [form, setForm] = useState<string | null>(null);

  // Stepping through days quickly: only the last one asked for may show.
  const asked = useRef(0);
  const load = useCallback(async () => {
    const n = ++asked.current;
    try {
      const query = reviewStart ? `?reviewStart=${reviewStart}` : date ? `?date=${date}` : "";
      const x = await getJson<Outcomes>(`/api/outcomes${query}`);
      if (n !== asked.current) return;
      setData(x);
      setErr("");
    } catch (e) {
      if (n === asked.current) setErr((e as Error).message);
    }
  }, [date, reviewStart]);
  useEffect(() => {
    load();
    window.addEventListener("lh:refresh", load);
    return () => window.removeEventListener("lh:refresh", load);
  }, [load]);

  /** Shows the new count before the day's number stops being a draft, so it never flickers back. */
  const send = async (body: object) => {
    await postJson("/api/outcomes", body);
    await load();
    refreshSidebar();
    onChange?.();
  };

  if (!data) return err ? <p className="text-[13px] text-muted">Couldn&apos;t load your goal numbers: {err}</p> : null;

  const shown = compact ? data.goals.filter((g) => g.loggable) : data.goals;
  const add =
    form === NEW ? (
      <TargetForm choices={data.choices} onSave={send} onClose={() => setForm(null)} />
    ) : data.choices.length > 0 ? (
      <button type="button" onClick={() => setForm(NEW)} data-lh="outcome-add" className={quiet}>
        {shown.length ? "Track another goal" : "Track a number for a goal"}
      </button>
    ) : null;

  if (!shown.length) {
    if (!add) return null;
    if (compact && form !== NEW) return <div data-lh="outcomes">{add}</div>;
    return (
      <section data-lh="outcomes" className="rounded-2xl border border-line bg-panel px-5 py-4">
        <Label>Progress</Label>
        {form !== NEW && <p className="mt-2 text-sm text-muted">Some goals can be counted, like 10 pages or 20 km. Give one a number and log what you do.</p>}
        <div className="mt-2">{add}</div>
      </section>
    );
  }

  const day = data.date === data.today ? "today" : shortDate(data.date);
  return (
    <section data-lh="outcomes" className="rounded-2xl border border-line bg-panel px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <Label>Progress{reviewStart && data.date < data.today ? ` as of ${day}` : ""}</Label>
        {data.open && <span className="lh-mono text-[11px] text-muted">done {day}</span>}
      </div>
      <ul className="mt-1">
        {shown.map((g) => (
          <li key={g.id} data-lh="outcome-row" className="border-b border-line-soft py-2.5 last:border-0" style={compact || !g.depth ? undefined : { marginLeft: Math.min(g.depth, 4) * 16 }}>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[14.5px] text-ink" title={g.title}>
                {g.title}
              </span>
              {!compact && (
                <>
                  <span className="lh-mono shrink-0 text-[10.5px] uppercase tracking-[0.06em] text-muted">{g.horizon}</span>
                  <IconButton onClick={() => setForm(form === g.id ? null : g.id)} active={form === g.id} title={`Change the number for ${g.title}`} aria-label={`Change the number for ${g.title}`} aria-expanded={form === g.id} data-lh="outcome-edit" className="!h-7 !w-7 [&_svg]:!h-3.5 [&_svg]:!w-3.5">
                    <Pencil />
                  </IconButton>
                </>
              )}
            </div>
            <div className="mt-1 flex min-h-7 items-center justify-between gap-2">
              <span className="lh-mono min-w-0 break-words text-[11.5px] text-muted">
                <span className="text-ink">{num(g.total)}</span> / {num(g.target)} {g.unit}
              </span>
              <DayNumber key={`${g.id}|${data.date}|${g.unit}`} g={g} date={data.date} day={day} open={data.open} onSave={(amount) => send({ log: { goalId: g.id, date: data.date, amount, unit: g.unit } })} />
            </div>
            <div
              role="progressbar"
              aria-label={g.title}
              aria-valuemin={0}
              aria-valuemax={g.target}
              aria-valuenow={Math.min(g.total, g.target)}
              aria-valuetext={`${num(g.total)} of ${num(g.target)} ${g.unit}`.trim()}
              className="mt-2 h-1 overflow-hidden rounded-full bg-hover"
            >
              <div className={cx("h-full rounded-full transition-all", g.state === "done" ? "bg-ok" : "bg-accent")} style={{ width: `${Math.min(100, (g.total / g.target) * 100)}%` }} />
            </div>
            {g.pace && <p className="mt-1.5 text-[12.5px] leading-snug text-muted">{g.pace}</p>}
            {!compact && form === g.id && (
              <div className="mt-2">
                <TargetForm goal={g} choices={[]} onSave={send} onClose={() => setForm(null)} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {add && <div className="mt-2">{add}</div>}
      {err && <p className="mt-2 text-xs text-danger">{err}</p>}
    </section>
  );
}

/** That day's number: − / +, or typed. Steps are saved together a moment after the last one; what's typed
 *  is saved on Enter or on leaving the field. */
function DayNumber({ g, date, day, open, onSave }: { g: GoalProgress; date: string; day: string; open: boolean; onSave: (amount: number) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null); // null: the saved number shows
  const [err, setErr] = useState("");
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const change = (text: string) => {
    setDraft(text);
    setErr("");
    unsaved.current = text;
    clearTimeout(timer.current);
  };
  const save = async () => {
    clearTimeout(timer.current);
    const text = unsaved.current;
    if (text === null) return;
    unsaved.current = null;
    const n = parseAmount(text);
    if (n === null) return setErr(`A number from 0 to ${num(AMOUNT_MAX)}, with at most 2 decimals.`);
    try {
      // One after the other: two quick saves arriving in the wrong order would keep the older number.
      const sent = queue.current.then(() => onSave(n));
      queue.current = sent.catch(() => {});
      await sent;
      if (unsaved.current === null) setDraft(null);
    } catch (e) {
      setErr((e as Error).message); // the number stays in the field, to try again
    }
  };
  const latest = useRef(save);
  useEffect(() => {
    latest.current = save;
  });
  useEffect(() => () => void latest.current(), []); // leaving the page or the day just after a step

  if (!g.loggable) return <span className="shrink-0 text-right text-[12.5px] text-muted">adds up from the goals under it</span>;
  if (!open) return null;
  if (g.horizon !== "week" && g.from && date < g.from) return <span className="shrink-0 text-[12.5px] text-muted">counts from {shortDate(g.from)}</span>;

  const value = draft ?? (g.amount ? String(g.amount) : "");
  const by = Number.isInteger(g.target) ? 1 : 0.5;
  const now = parseAmount(value) ?? g.amount;
  const stepTo = (n: number) => {
    change(String(Math.round(Math.min(AMOUNT_MAX, Math.max(0, n)) * 100) / 100));
    timer.current = setTimeout(() => latest.current(), 500);
  };
  const what = `${g.unit || "Number"} done ${day === "today" ? day : `on ${day}`}, ${g.title}`;
  return (
    <div className="flex shrink-0 flex-col items-end">
      <div className="flex items-center gap-1" role="group" aria-label={what}>
        <button type="button" onClick={() => stepTo(now - by)} disabled={now <= 0} title={`${by} less`} aria-label={`${by} less`} className={step}>
          <Minus className="h-3.5 w-3.5" />
        </button>
        <input
          value={value}
          onChange={(e) => change(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            unsaved.current ??= draft; // Enter again after a failed save tries again
            save();
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-label={what}
          aria-invalid={!!err}
          data-lh="outcome-amount"
          className={cx(field, "lh-mono !h-7 w-12 !px-1 text-center !text-[12.5px]", err && "border-danger")}
        />
        <button type="button" onClick={() => stepTo(now + by)} title={`${by} more`} aria-label={`${by} more`} className={step}>
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
      {err && (
        <p role="alert" className="mt-1 max-w-[180px] text-right text-xs text-danger">
          {err}
        </p>
      )}
    </div>
  );
}

/** What a goal counts: a number and a word for it. With `goal`, changes that goal's. */
function TargetForm({ goal, choices, onSave, onClose }: { goal?: Outcomes["goals"][number]; choices: Outcomes["choices"]; onSave: (body: object) => Promise<void>; onClose: () => void }) {
  const [id, setId] = useState(goal?.id ?? choices[0]?.id ?? "");
  const [target, setTarget] = useState(goal ? String(goal.target) : "");
  const [unit, setUnit] = useState<string | null>(goal ? goal.unit : null); // null: the goal's earlier unit, if it had one
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const picked = goal ?? choices.find((c) => c.id === id) ?? choices[0];
  if (!picked) return null;
  const word = unit ?? picked.unit ?? "";
  const hasUnit = !!word.trim() || (picked.unitLocked && !picked.unit);
  const renames = picked.unitLocked && !!word.trim() && !sameUnit(word, picked.unit);
  const n = parseAmount(target);
  const weekly = picked.horizon === "week";

  const send = async (body: object) => {
    setBusy(true);
    setErr("");
    try {
      await onSave({ target: { goalId: picked.id, ...body } });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  const remove = () => {
    if (confirm(`Stop counting for “${picked.title}”? The numbers you logged are kept.${weekly ? "" : " If you set a number again later, it counts from that day."}`)) send({ target: null });
  };
  return (
    <form
      data-lh="outcome-form"
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!n || !hasUnit) return;
        if (renames && !confirm(`Rename “${picked.unit || "no unit"}” to “${word.trim()}”? Nothing is converted: a logged 30 stays 30, now read as 30 ${word.trim()}.`)) return;
        send({ target: n, unit: word, ...(renames ? { rename: true } : {}) });
      }}
    >
      {!goal && (
        <label className="block">
          <span className="text-[12.5px] text-muted">Goal</span>
          <select
            value={picked.id}
            onChange={(e) => {
              setId(e.target.value);
              setUnit(null);
              setErr("");
            }}
            className={cx(field, "mt-0.5 block w-full")}
            data-lh="outcome-goal"
          >
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-[92px_minmax(0,1fr)] gap-2">
        <label className="block">
          <span className="text-[12.5px] text-muted">How many</span>
          <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" autoComplete="off" autoFocus placeholder="10" className={cx(field, "mt-0.5 block w-full")} data-lh="outcome-target" />
        </label>
        <label className="block">
          <span className="text-[12.5px] text-muted">Of what</span>
          <input value={word} onChange={(e) => setUnit(e.target.value)} maxLength={UNIT_MAX} autoComplete="off" placeholder="pages" className={cx(field, "mt-0.5 block w-full")} data-lh="outcome-unit" />
        </label>
      </div>
      <p className="text-[12.5px] leading-snug text-muted">
        {weekly ? "Counts one week at a time." : goal ? "What you've logged so far still counts." : "Counts what you log from today on."}
        {picked.unitLocked && " Another word renames what you logged, it doesn't convert it. To count something else, use a new goal."}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="submit" size="sm" variant="primary" disabled={busy || !n || !hasUnit} data-lh="outcome-save">
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {goal && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={remove} className="ml-auto hover:!text-danger" data-lh="outcome-remove">
            Stop counting
          </Button>
        )}
      </div>
      {err && (
        <p role="alert" className="text-xs text-danger">
          {err}
        </p>
      )}
    </form>
  );
}
