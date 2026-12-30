"use client";
// A modal dialog: Escape and a click outside close it, Tab stays inside, and focus goes back to where
// it was afterwards.
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "./ui";

const FOCUSABLE = "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex='0']";

export default function Dialog({ title, onClose, children, width = 520, top = false, ...p }: { title: string; onClose: () => void; children: ReactNode; width?: number; top?: boolean; "data-lh"?: string }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current!;
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[data-autofocus]") ?? el).focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab") return;
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      const [first, last] = [all[0], all[all.length - 1]];
      if (!first) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      before?.focus?.();
    };
  }, []);
  return (
    <div className={cx("fixed inset-0 z-50 grid justify-items-center bg-black/50 p-6", top ? "items-start pt-[12vh]" : "items-center")} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        {...p}
        className="lh-rise flex max-h-[84vh] w-full flex-col rounded-2xl border border-line bg-panel shadow-[0_18px_50px_-24px_rgba(0,0,0,0.55)] outline-none"
        style={{ maxWidth: width }}
      >
        <div className={cx("flex items-center justify-between gap-4 px-6 pt-5", top && "sr-only")}>
          <h2 id={id} className="lh-title min-w-0 truncate text-[22px]">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-muted hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className={cx("min-h-0 flex-1 overflow-y-auto", !top && "px-6 pb-6 pt-3")}>{children}</div>
      </div>
    </div>
  );
}
