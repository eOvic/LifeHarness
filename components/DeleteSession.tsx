"use client";
// Deleting a session (interview, re-plan or review), from the sidebar, the session page or Sessions.
// Only the conversation goes: what the coach saved along the way (life map, adopted plans, lessons,
// if-then plans) lives elsewhere and stays.
import { Trash2 } from "lucide-react";
import type { ChatSummary } from "@/src/server/store";
import { IconButton } from "./ui";

type Deletable = Pick<ChatSummary, "id" | "kind" | "phase" | "proposal" | "adoptedVersion">;

/** What deleting this session keeps and loses, in one sentence for the confirmation. */
export function deleteQuestion(c: Deletable): string {
  if (c.proposal === "adopted") return `Delete this conversation? Your adopted plan (v${c.adoptedVersion}) and your life map stay.`;
  if (c.proposal === "proposed") return "Delete this session? Its proposed plan was never adopted, so it goes too. Your current plan and life map stay.";
  if (c.kind === "review") return "Delete this weekly review? Any lessons and if-then plans it saved stay.";
  if (c.phase === "intake") return "Delete this unfinished interview? What you already told the coach stays in your life map. You can start a new interview any time.";
  return "Delete this unfinished session? Your current plan and life map stay.";
}

/** Asks, deletes, and says why not when the coach is still replying. Resolves true once deleted. */
export async function deleteSession(c: Deletable): Promise<boolean> {
  if (!confirm(deleteQuestion(c))) return false;
  const r = await fetch(`/api/chats/${c.id}`, { method: "DELETE" });
  if (r.ok) return true;
  const { error } = (await r.json().catch(() => ({}))) as { error?: string };
  alert(error || "Couldn't delete this session.");
  return false;
}

export function DeleteSessionButton({ chat, onDeleted, className }: { chat: Deletable; onDeleted: () => void; className?: string }) {
  return (
    <IconButton
      title="Delete this session"
      data-lh="delete-session"
      className={className}
      onClick={async (e) => {
        e.preventDefault(); // inside a link in the sidebar: don't open the session
        e.stopPropagation();
        if (await deleteSession(chat)) onDeleted();
      }}
    >
      <Trash2 />
    </IconButton>
  );
}
