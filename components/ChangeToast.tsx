"use client";
// "Rescued today · Undo": shown for a while after a quick change, wherever it was made.
import { useEffect, useState } from "react";
import { postJson } from "@/lib/api";
import { refreshSidebar } from "./Shell";

interface Note {
  text: string;
  undo?: string | null;
}

/** Say what was done (with its undo id, if it can be taken back) and refresh what's on screen. */
export function announce(text: string, undo?: string | null) {
  window.dispatchEvent(new CustomEvent<Note>("lh:done", { detail: { text, undo } }));
  refreshSidebar();
}

export default function ChangeToast() {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      setNote((e as CustomEvent<Note>).detail);
      clearTimeout(t);
      t = setTimeout(() => setNote(null), 12_000);
    };
    window.addEventListener("lh:done", show);
    return () => {
      clearTimeout(t);
      window.removeEventListener("lh:done", show);
    };
  }, []);
  if (!note) return null;
  const undo = async () => {
    try {
      const r = await postJson<{ undone: string }>("/api/day", { undo: note.undo });
      announce(`Undone: ${r.undone}`);
    } catch (e) {
      announce((e as Error).message);
    }
  };
  return (
    <div role="status" data-lh="toast" className="lh-rise fixed bottom-5 left-1/2 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-4 rounded-xl border border-line bg-panel px-4 py-2.5 text-[14px] text-ink shadow-[0_18px_50px_-24px_rgba(0,0,0,0.55)]">
      <span className="min-w-0 truncate">{note.text}</span>
      {note.undo && (
        <button type="button" onClick={undo} data-lh="undo" className="lh-mono shrink-0 text-[11.5px] uppercase tracking-[0.07em] text-accent hover:underline">
          Undo
        </button>
      )}
    </div>
  );
}
