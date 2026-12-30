"use client";
// The focus timer (on Today's "Now" card, or on a card of its own once its block isn't the current one),
// and the catch-up sheet for blocks that ended unmarked.
// Both read /api/now; the tray and the notification buttons change the same state (data/focus.json,
// tracking.json), and the shell tells the page ("lh:refresh") so everything stays in step.
import { Check, Play, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button, cx, Label } from "./ui";
import { type ApiError, getJson, postJson } from "@/lib/api";
import type { NowState } from "@/src/server/focus";
import { suggestMark, type Unmarked } from "@/src/core/now";
import { fmt } from "@/src/core/time";
import type { MarkStatus } from "@/src/core/types";

const MARKS: { s: MarkStatus; label: string; icon: string }[] = [
  { s: "done", label: "Done", icon: "✓" },
  { s: "half", label: "Half", icon: "½" },
  { s: "skip", label: "Skipped", icon: "✗" },
];

/** /api/now, kept fresh: every `ms`, and whenever the shell or another card says something changed. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState<NowState | null>(null);
  const load = useCallback(() => getJson<NowState>("/api/now").then(setNow).catch(() => {}), []);
  useEffect(() => {
    load();
    const t = setInterval(load, ms);
    window.addEventListener("lh:refresh", load);
    return () => {
      clearInterval(t);
      window.removeEventListener("lh:refresh", load);
    };
  }, [load, ms]);
  return { now, reload: load };
}

const changed = () => window.dispatchEvent(new Event("lh:refresh"));

function clock(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

type Session = NonNullable<NowState["focus"]>;

/** Whose controls go where: the Now card shows the session of its own block, DetachedFocus every other. */
const isFor = (f: Session, date: string, key?: string) => f.date === date && f.key === key;

function useFocusAction() {
  const [err, setErr] = useState("");
  const call = async (body: object) => {
    setErr("");
    try {
      await postJson("/api/focus", body);
      changed();
    } catch (e) {
      setErr((e as Error).message);
      if ((e as ApiError).status === 409) changed(); // stopped or started elsewhere: show how it is now
    }
  };
  return { call, err };
}

/** Start / countdown / stop-and-mark for the block under way. */
export function FocusControls({ date, blockKey, marked }: { date: string; blockKey: string; marked?: MarkStatus }) {
  const { now } = useNow(15_000);
  const f = now?.focus;
  if (f && isFor(f, date, blockKey)) return <Timer key={f.id} f={f} />; // also when it's already marked: it must be possible to stop it
  if (marked) return null;
  if (f && f.minLeft > 0) return <p className="lh-mono mt-3 text-[11px] text-muted">Focusing on {f.title}</p>;
  return <StartFocus date={date} blockKey={blockKey} />;
}

/** The session when it isn't for the current block: its block has ended (perhaps yesterday), was moved or
 *  let go, or it was extended into the next one. `date` is today; `currentKey` is the block whose
 *  FocusControls are on the page (leave it out when there are none, so the session always has controls). */
export function DetachedFocus({ currentKey, date }: { currentKey?: string; date: string }) {
  const { now } = useNow(15_000);
  const f = now?.focus;
  if (!f || isFor(f, date, currentKey)) return null;
  return <Timer key={f.id} f={f} detached={f.date === date ? f.title : `${f.title} · ${dayLabel(f.date)}`} />;
}

function StartFocus({ date, blockKey }: { date: string; blockKey: string }) {
  const { call, err } = useFocusAction();
  return (
    <div className="mt-3">
      <Button size="sm" variant="secondary" onClick={() => call({ action: "start", date, key: blockKey })} data-lh="focus-start">
        <Play className="h-3.5 w-3.5" /> Start focus
      </Button>
      {err && <p className="mt-2 text-xs text-danger">{err}</p>}
    </div>
  );
}

/** The running session: countdown, then how it went. `detached`: its title, for a card of its own, which
 *  shows every button at once. */
function Timer({ f, detached }: { f: Session; detached?: string }) {
  const [tick, setTick] = useState(() => Date.now());
  const [stopping, setStopping] = useState(false);
  const { call, err } = useFocusAction();
  useEffect(() => {
    const t = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const act = (body: object) => call({ ...body, id: f.id }); // this session only, whatever runs by the time it's clicked
  const extend = () => {
    setStopping(false);
    act({ action: "extend", min: 5 });
  };
  const msLeft = Date.parse(f.endsAt) - tick;
  const total = Date.parse(f.endsAt) - Date.parse(f.startedAt);
  const focused = Math.round((Math.min(tick, Date.parse(f.endsAt)) - Date.parse(f.startedAt)) / 60_000);
  const planned = Math.round(total / 60_000);
  const suggested = suggestMark(focused, planned);
  const over = msLeft <= 0;
  const more = (
    <Button size="sm" variant="ghost" onClick={extend} data-lh="focus-extend">
      <Plus className="h-3.5 w-3.5" /> 5 min
    </Button>
  );
  return (
    <div className={cx("border border-accent/40", detached ? "rounded-2xl bg-panel px-5 py-4" : "mt-3 rounded-xl px-3 py-2.5")} data-lh={detached ? "focus-detached" : "focus"}>
      {detached && <div className="mb-2 truncate text-lg font-semibold text-ink">{detached}</div>}
      <div className="flex items-center justify-between">
        <Label className="text-accent">{over ? "Time's up" : "Focus"}</Label>
        <span className="lh-mono text-[11px] text-muted">
          {focused} of {planned} min
        </span>
      </div>
      {!over && <div className="lh-mono mt-1 text-[28px] leading-none text-ink">{clock(msLeft)}</div>}
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-hover">
        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.round(((total - Math.max(0, msLeft)) / total) * 100))}%` }} />
      </div>
      {over || stopping || detached ? (
        <div className="mt-2.5">
          <div className="text-[13px] text-muted">{over || stopping ? "How did it go?" : "Stop and mark it:"}</div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {MARKS.map((m) => (
              <Button key={m.s} size="sm" variant={m.s === suggested ? "accent" : "secondary"} onClick={() => act({ action: "stop", status: m.s })} data-lh={`focus-mark-${m.s}`}>
                {m.icon} {m.label}
              </Button>
            ))}
            {(over || detached) && more}
            {!over && stopping && (
              <Button size="sm" variant="ghost" onClick={() => setStopping(false)}>
                Keep going
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => act({ action: "stop", status: null })} data-lh="focus-end">
              End without marking
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2.5 flex gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setStopping(true)} data-lh="focus-stop">
            Stop
          </Button>
          {more}
        </div>
      )}
      {err && <p className="mt-2 text-xs text-danger">{err}</p>}
    </div>
  );
}

const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });

/** Every tracked block of the last 7 days that ended unmarked, to mark in a few taps. */
export function CatchUpSheet({ onClose }: { onClose: () => void }) {
  const { now, reload } = useNow(60_000);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const id = (u: Unmarked) => `${u.date}|${u.key}`;
  const items = (now?.unmarked ?? []).filter((u) => !gone.has(id(u)));
  const mark = async (us: Unmarked[], status: MarkStatus) => {
    setErr(null);
    setGone((g) => new Set([...g, ...us.map(id)]));
    try {
      await postJson("/api/track", { marks: us.map((u) => ({ date: u.date, key: u.key, status })) });
      changed();
    } catch (e) {
      setErr((e as Error).message);
      reload();
    }
  };
  const letGo = async () => {
    setErr(null);
    try {
      await postJson("/api/now", { letGo: true });
      changed();
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const byDay = new Map<string, Unmarked[]>();
  for (const u of items) byDay.set(u.date, [...(byDay.get(u.date) ?? []), u]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="catchup-title" data-lh="catchup" className="lh-rise flex max-h-[85vh] w-full max-w-[560px] flex-col rounded-2xl border border-line bg-panel shadow-[0_18px_50px_-24px_rgba(0,0,0,0.55)]">
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <h2 id="catchup-title" className="lh-title text-[22px]">
            Catch up
          </h2>
          <button type="button" onClick={onClose} title="Close" className="text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="px-6 text-[13.5px] text-muted">Blocks of the last 7 days that ended without a mark. A quick honest mark beats a perfect late one.</p>
        {items.length > 0 && (
          <div className="mt-2 flex items-center justify-between gap-3 px-6">
            <span className="text-[12.5px] text-muted">{items.length > 15 ? "Too many to remember? " : ""}Let them go: they stay unmarked in your history, and the sheet stops asking.</span>
            <Button size="sm" variant="secondary" onClick={letGo} data-lh="catchup-letgo">
              Let them go
            </Button>
          </div>
        )}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-6 pb-5">
          {!now && <p className="py-6 text-center text-sm text-muted">Loading…</p>}
          {now && !items.length && (
            <div className="py-8 text-center">
              <Check className="mx-auto h-6 w-6 text-ok" />
              <p className="mt-2 text-[14.5px] text-ink">All marked. Nothing to catch up.</p>
            </div>
          )}
          {[...byDay.entries()].map(([date, us]) => (
            <section key={date} className="mt-3 first:mt-0">
              <div className="flex items-center justify-between">
                <Label>{date === now?.date ? "Today" : dayLabel(date)}</Label>
                <Button size="sm" variant="ghost" onClick={() => mark(us, "done")} title="Mark every block of this day as done" data-lh="catchup-all">
                  All ✓
                </Button>
              </div>
              <ul className="mt-1">
                {us.map((u) => (
                  <li key={id(u)} className="flex items-center gap-3 border-b border-line-soft py-2 last:border-0" data-lh="catchup-row">
                    <span className="lh-mono w-[86px] shrink-0 text-[11.5px] text-muted">
                      {fmt(u.start)}–{fmt(u.end)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[14.5px] text-ink">
                      {u.core && <span className="mr-1 text-accent">★</span>}
                      {u.title}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      {MARKS.map((m) => (
                        <button
                          key={m.s}
                          type="button"
                          title={m.label}
                          onClick={() => mark([u], m.s)}
                          data-lh={`catchup-${m.s}`}
                          className={cx(
                            "grid h-8 w-8 place-items-center rounded-lg border border-line text-[14px] text-muted transition",
                            m.s === "done" ? "hover:border-ok hover:text-ok" : m.s === "half" ? "hover:border-warn hover:text-warn" : "hover:border-danger hover:text-danger",
                          )}
                        >
                          {m.icon}
                        </button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {err && <p className="mt-3 text-sm text-danger">{err}</p>}
        </div>
      </div>
    </div>
  );
}
