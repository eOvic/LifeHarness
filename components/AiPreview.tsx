"use client";
// Settings → Data & privacy: exactly what the coach would receive now (GET /api/privacy). Nothing is sent
// to the AI and no session is made.
import { Check, Copy, Eye } from "lucide-react";
import { useEffect, useState } from "react";
import Dialog from "./Dialog";
import { Button, Segmented, Spinner } from "./ui";
import { getJson } from "@/lib/api";

type Phase = "plan" | "review";
type Preview = { phase: Phase; text: string; instructions: string[] };

export function AiPreviewButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} data-lh="ai-preview-open">
        <Eye className="h-3.5 w-3.5" /> See what the AI receives
      </Button>
      {open && <AiPreview onClose={() => setOpen(false)} />}
    </>
  );
}

function AiPreview({ onClose }: { onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>("plan");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  useEffect(() => {
    let current = true; // switched meanwhile: that answer is for the other one
    setPreview(null);
    setError(null);
    setCopied(null);
    getJson<Preview>(`/api/privacy?phase=${phase}`).then(
      (p) => current && setPreview(p),
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [phase]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(preview!.text);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <Dialog title="What the AI receives" onClose={onClose} width={760} data-lh="ai-preview">
      <p className="text-[14px] leading-relaxed text-muted">If you started a session with the coach now, this would go to your AI provider along with everything you write in it.</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented<Phase>
          value={phase}
          onChange={setPhase}
          options={[
            { value: "plan", label: "Planning" },
            { value: "review", label: "Weekly review" },
          ]}
        />
        <Button size="sm" onClick={copy} disabled={!preview} data-lh="ai-preview-copy">
          {copied === "yes" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span aria-live="polite">{copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy" : "Copy"}</span>
        </Button>
      </div>
      {error ? (
        <p className="mt-3 text-[14px] text-danger">{error}</p>
      ) : (
        <pre
          tabIndex={0}
          aria-label="What the AI receives"
          aria-busy={!preview}
          className="lh-mono mt-3 h-[46vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-canvas p-3 text-[12px] leading-relaxed text-ink outline-none focus-visible:border-muted"
          data-lh="ai-preview-text"
        >
          {preview ? preview.text : <Spinner />}
        </pre>
      )}
      {preview && (
        <p className="mt-3 text-[13px] leading-relaxed text-muted">
          The coach&apos;s general instructions go too. They come with LifeHarness and hold nothing about you: <span className="lh-mono text-[12px]">{preview.instructions.join(", ")}</span>.
        </p>
      )}
    </Dialog>
  );
}
