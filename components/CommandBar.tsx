"use client";
// The command bar (Ctrl+K, ⌘K on a Mac): type a small change in plain words, see what it would do,
// press Enter. Most phrases are read on this computer; the AI is asked only when you choose it.
import { CornerDownLeft, MessageCircle, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { announce } from "./ChangeToast";
import Dialog from "./Dialog";
import { refreshSidebar } from "./Shell";
import { cx, Kbd, Spinner } from "./ui";
import { ApiError, postJson } from "@/lib/api";
import type { CommandChoice, CommandReply } from "@/src/server/command";

/** Open it from anywhere, with some words already in it. */
export const openCommandBar = (text = "") => window.dispatchEvent(new CustomEvent("lh:command", { detail: text }));

const EXAMPLES = ["Dentist tomorrow at 15:00", "Move reading after lunch", "Skip the gym today", "Give me a lighter day", "What should I do now?"];
const PAGES: [string, string][] = [
  ["today", "/today"],
  ["week", "/week"],
  ["review", "/review"],
  ["life map", "/map"],
  ["sessions", "/sessions"],
  ["settings", "/settings"],
];

export default function CommandBar() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    const show = (e: Event) => setOpen(String((e as CustomEvent).detail ?? ""));
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => (o == null ? "" : null));
      }
    };
    window.addEventListener("lh:command", show);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("lh:command", show);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const close = useCallback(() => setOpen(null), []);
  return open == null ? null : <Bar initial={open} onClose={close} />;
}

type Row = { label: string; details?: string[]; check?: string[]; problem?: string; icon?: "ask" | "coach"; run: () => void | Promise<void> };

function Bar({ initial, onClose }: { initial: string; onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(initial);
  const [reply, setReply] = useState<(CommandReply & { for: string }) | null>(null);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState<{ text: string; connect?: boolean } | null>(null);
  const [at, setAt] = useState(0);
  const newest = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const words = text.trim();

  const read = useCallback(async (t: string, ask = false) => {
    const id = ++newest.current;
    setErr(null);
    if (ask) {
      input.current?.focus(); // the button disappears while we wait
      setAsking(true);
    }
    try {
      const r = await postJson<CommandReply>("/api/command", { text: t, ask });
      if (id !== newest.current) return; // typed on since
      setReply({ ...r, for: t });
      setAt(0);
    } catch (e) {
      if (id === newest.current) setErr({ text: (e as Error).message, connect: (e as ApiError).action === "connect" });
    } finally {
      if (ask && id === newest.current) setAsking(false);
    }
  }, []);
  useEffect(() => {
    newest.current++; // an answer still on its way is for older words
    setAsking(false);
    if (!words) {
      setReply(null);
      setErr(null);
      return;
    }
    const t = setTimeout(() => void read(words), 180);
    return () => clearTimeout(t);
  }, [words, read]);

  const running = useRef(false); // a second Enter while the first is on its way must not do it twice
  // The AI's other suggestions, shown again as the day stands now. Asks nobody.
  const again = async (left: CommandChoice[]) => {
    const id = ++newest.current;
    const r = await postJson<CommandReply>("/api/command", { again: left.map((c) => c.command), text: words });
    if (id !== newest.current) return;
    setReply({ ...r, for: words });
    setAt(-1); // none picked: a second, impatient Enter mustn't do the next one
  };
  const doIt = async (c: CommandChoice) => {
    if (running.current) return;
    running.current = true;
    const ai = current?.ai ? current.choices : [];
    try {
      const r = await postJson<{ done: string; undo: string | null }>("/api/command", { run: c.command, previewId: c.previewId });
      announce(r.done, r.undo);
      const left = ai.filter((x) => x !== c && !x.problem);
      if (!left.length) return onClose();
      setErr(null);
      await again(left).catch(onClose);
      running.current = false;
    } catch (e) {
      if ((c.previewId || c.command.kind === "progress") && (e as ApiError).status === 409 && input.current?.value.trim() === words) {
        setReply(null);
        void (ai.length ? again(ai) : read(words)).catch(() => {}); // another AI request always needs a new opt-in
      }
      setErr({ text: (e as Error).message });
      running.current = false;
    }
  };
  const coach = async () => {
    if (running.current) return;
    running.current = true;
    const c = await postJson<{ id: string }>("/api/chats", { kind: "replan" });
    refreshSidebar();
    onClose();
    router.push(`/session/${c.id}`);
  };
  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const current = reply && reply.for === words ? reply : null;
  const page = words && PAGES.find(([name]) => name.startsWith(words.toLowerCase().replace(/^(?:go to|open|show) /, "")));
  const rows: Row[] = !words
    ? EXAMPLES.map((x) => ({ label: x, run: () => setText(x) }))
    : [
        ...(current?.choices ?? []).map((c): Row => ({ label: c.label, details: c.details, check: c.check, problem: c.problem, run: () => (c.problem ? undefined : doIt(c)) })),
        ...(page ? [{ label: `Go to ${page[0].charAt(0).toUpperCase()}${page[0].slice(1)}`, run: () => go(page[1]) }] : []),
      ];
  // Enter in the input is for local choices only. These require activating the button itself,
  // even after hovering it, using the arrow keys, or pressing Enter as a preview arrives.
  const fallback: Row[] = current?.canAsk && words.length > 3
    ? [
        {
          label: "Ask the AI to work it out",
          details: ["Sends your request, current date and time, 14-day schedule and measured goal titles, IDs and units to your AI. Keyboard: Tab, then Enter."],
          icon: "ask",
          run: () => read(words, true),
        },
        ...(rows.length ? [] : [{ label: "Talk it through with the coach", details: ["For new goals or a different routine."], icon: "coach" as const, run: coach }]),
      ]
    : [];
  const pick = Math.min(at, rows.length - 1);

  return (
    <Dialog title="Change something" onClose={onClose} width={620} top data-lh="command">
      <div className="flex items-center gap-3 border-b border-line px-5">
        <input
          ref={input}
          data-autofocus
          data-lh="command-input"
          aria-label="What should change?"
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (rows.length) setAt((pick + (e.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!asking && !e.repeat) void rows[pick]?.run();
            }
          }}
          placeholder="What should change?"
          className="h-14 min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-muted/60"
        />
        {asking ? <Spinner /> : <Kbd>esc</Kbd>}
      </div>
      <div className="px-2 py-2" aria-live="polite">
        {!words && <p className="px-3 pb-1 pt-1.5 text-[12.5px] text-muted">Say it in your own words. For example:</p>}
        {asking && <p className="px-3 py-2 text-[14px] text-muted">Asking the AI…</p>}
        {current?.answer && (
          <p className="px-3 py-2 text-[15px] leading-relaxed text-ink" data-lh="command-answer">
            {current.answer}
          </p>
        )}
        {current?.problem && <p className="px-3 py-2 text-[14px] text-warn">{current.problem}</p>}
        {err && (
          <p className="px-3 py-2 text-[14px] text-danger">
            {err.text}
            {err.connect && (
              <button type="button" onClick={() => go("/settings#models")} className="ml-2 text-accent hover:underline">
                Connect one
              </button>
            )}
          </p>
        )}
        {(current?.choices.length ?? 0) > 1 && <p className="px-3 pb-1 pt-1.5 text-[12.5px] text-muted">{current?.ai ? "Each one is a separate change. Do the ones you want." : "Which one?"}</p>}
        <ul>
          {!asking &&
            [...rows, ...fallback].map((r, i) => (
              <li key={`${i}${r.label}`}>
                <button
                  type="button"
                  onMouseMove={i < rows.length ? () => setAt(i) : undefined}
                  onClick={() => void r.run()}
                  aria-disabled={!!r.problem}
                  data-lh="command-row"
                  className={cx("flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left transition hover:bg-hover focus-visible:bg-hover focus-visible:ring-1 focus-visible:ring-accent", i === pick && "bg-hover")}
                >
                  {r.icon && (r.icon === "ask" ? <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> : <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent" />)}
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-[15px]", r.problem ? "text-muted" : "text-ink")}>{r.label}</span>
                    {r.problem && <span className="block text-[13.5px] text-warn">{r.problem}</span>}
                    {r.check?.map((d) => (
                      <span key={d} className="block text-[13.5px] leading-snug text-warn" data-lh="command-check">
                        {d}
                      </span>
                    ))}
                    {r.details?.map((d) => (
                      <span key={d} className="block text-[13px] leading-snug text-muted">
                        {d}
                      </span>
                    ))}
                  </span>
                  {i === pick && words && !r.problem && <CornerDownLeft className="mt-1 h-3.5 w-3.5 shrink-0 text-muted" />}
                </button>
              </li>
            ))}
        </ul>
      </div>
    </Dialog>
  );
}
