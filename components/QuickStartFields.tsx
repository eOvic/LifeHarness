"use client";
// Small form parts for Quick start, and the focus ring the first pages share.
import type { ReactNode } from "react";
import { DAY_NAMES } from "@/src/core/quick-start";
import { DAYS, type Day } from "@/src/core/types";
import { cx, Label } from "./ui";

/** Put on a container: whatever is reached with the keyboard inside it shows a ring. The app turns the
 *  browser's own outlines off, and a newcomer going through these pages by Tab must see where they are. */
export const FOCUS_RING = "[&_:is(a,button,input,select):focus-visible]:ring-2 [&_:is(a,button,input,select):focus-visible]:ring-accent";

export const field = "h-9 w-full min-w-0 rounded-lg border border-line bg-canvas px-2.5 text-[14px] text-ink outline-none transition placeholder:text-muted/60 focus:border-muted";

/** A labelled input or select. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx("block min-w-0", className)}>
      <Label className="mb-1 block">{label}</Label>
      {children}
    </label>
  );
}

/** Weekdays to switch on and off, in the order of the person's week. */
export function DayPicker({ label, value, weekStart, onChange }: { label: string; value: Day[]; weekStart: Day; onChange: (days: Day[]) => void }) {
  const from = DAYS.indexOf(weekStart);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {[...DAYS.slice(from), ...DAYS.slice(0, from)].map((d) => {
        const on = value.includes(d);
        return (
          <button
            type="button"
            key={d}
            aria-pressed={on}
            aria-label={DAY_NAMES[d]}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
            className={cx("lh-mono h-8 rounded-lg border px-2 text-[11px] uppercase tracking-[0.04em] transition", on ? "border-accent bg-accent text-accent-ink" : "border-line text-muted hover:border-muted hover:text-ink")}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}
