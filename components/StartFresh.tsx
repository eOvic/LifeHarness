"use client";
// "Start fresh": clear the week (and, by choice, what you were working on) when life changed.
// Past days and their marks stay as history unless you choose otherwise; a backup is taken first and
// "Undo" restores it.
import { Eraser, RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { refreshSidebar } from "./Shell";
import { Button, cx, Label } from "./ui";
import { getJson, postJson } from "@/lib/api";

type Choice = { work: boolean; fixed: boolean; tracking: boolean; everything: boolean };

const OPTIONS: { key: keyof Choice; title: string; body: string }[] = [
  { key: "work", title: "Goals, daily tasks and deadlines", body: "What you were working on. The coach asks again." },
  { key: "fixed", title: "Fixed commitments", body: "Lectures, work hours, exams: when the term or job changed." },
  { key: "tracking", title: "Your ✓ ½ ✗ marks", body: "Off: past weeks stay in the review as history." },
  { key: "everything", title: "Everything you told the coach", body: "Values, vision, sleep, energy, lessons: the full interview again. Location and prayer settings stay." },
];

export function StartFreshButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} className={className} data-lh="start-fresh" title="Clear the week and plan again from empty">
        <Eraser className="h-3.5 w-3.5" /> Start fresh
      </Button>
      {open && <StartFreshDialog onClose={() => setOpen(false)} />}
    </>
  );
}

export function StartFreshDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [c, setC] = useState<Choice>({ work: true, fixed: true, tracking: false, everything: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const go = async () => {
    setBusy(true);
    try {
      await postJson("/api/plan/fresh", c);
      refreshSidebar();
      onClose();
      router.push("/today");
      router.refresh();
      window.dispatchEvent(new Event("lh:refresh"));
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="fresh-title" data-lh="fresh-dialog" className="lh-rise w-full max-w-[520px] rounded-2xl border border-line bg-panel p-6 shadow-[0_18px_50px_-24px_rgba(0,0,0,0.55)]">
        <h2 id="fresh-title" className="lh-title text-[22px]">Start fresh</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          Your week becomes empty from today, so you can plan it again from scratch with the coach. Past weeks keep the plan they had. A backup is taken first, and you can undo.
        </p>
        <Label className="mt-5 block">Also clear</Label>
        <div className="mt-2 space-y-1">
          {OPTIONS.map((o) => {
            const forced = c.everything && (o.key === "work" || o.key === "fixed");
            const on = c[o.key] || forced;
            return (
              <label key={o.key} className={cx("flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-hover", forced && "cursor-default opacity-60")}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={forced || busy}
                  onChange={(e) => setC({ ...c, [o.key]: e.target.checked })}
                  className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-accent,#e7b43c)]"
                  data-lh={`fresh-${o.key}`}
                />
                <span>
                  <span className="block text-[14.5px] text-ink">{o.title}</span>
                  <span className="block text-[13px] text-muted">{o.body}</span>
                </span>
              </label>
            );
          })}
        </div>
        {err && <p className="mt-3 text-sm text-danger">{err}</p>}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="accent" onClick={go} disabled={busy} data-lh="fresh-confirm">
            Clear my week
          </Button>
        </div>
      </div>
    </div>
  );
}

/** On Today when the week is empty after Start fresh: plan again, or undo. */
export function FreshBanner({ interview }: { interview: boolean }) {
  const router = useRouter();
  const [undo, setUndo] = useState<{ at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getJson<{ undo: { at: string } | null }>("/api/plan/fresh").then((r) => setUndo(r.undo)).catch(() => {});
  }, []);
  const plan = async () => {
    setBusy(true);
    const c = await postJson<{ id: string }>("/api/chats", { kind: interview ? "onboarding" : "replan" });
    refreshSidebar();
    router.push(`/session/${c.id}`);
  };
  const restore = async () => {
    if (!confirm("Undo Start fresh? Your plan, life map and marks go back to how they were just before it. Anything you changed since is replaced.")) return;
    setBusy(true);
    await postJson("/api/plan/fresh", { undo: true });
    window.location.reload();
  };
  return (
    <section data-lh="fresh-banner" className="rounded-2xl border border-accent/40 bg-panel px-5 py-4">
      <div className="text-[15px] text-ink">Your week is empty: a fresh start.</div>
      <p className="mt-1 text-[13.5px] text-muted">
        {interview
          ? "The coach will get to know you again, then build a new week with you."
          : "Tell the coach what your weeks look like now and what you're working on; it builds a new plan with you."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="accent" onClick={plan} disabled={busy} data-lh="fresh-plan">
          {interview ? "Start the interview →" : "Plan my new week →"}
        </Button>
        {undo && (
          <Button variant="ghost" onClick={restore} disabled={busy} data-lh="fresh-undo">
            <RotateCcw className="h-3.5 w-3.5" /> Undo
          </Button>
        )}
      </div>
    </section>
  );
}
