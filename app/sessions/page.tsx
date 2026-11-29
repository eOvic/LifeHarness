"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import { refreshSidebar } from "@/components/Shell";
import { DeleteSessionButton } from "@/components/DeleteSession";
import { status } from "@/components/Sidebar";
import { Label } from "@/components/ui";
import { getJson } from "@/lib/api";
import type { ChatSummary } from "@/src/server/store";
import { fmtDateTime } from "@/lib/format";

const KIND: Record<string, string> = { onboarding: "Interview + plan", review: "Weekly review", replan: "Re-plan" };

export default function Sessions() {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const load = () => getJson<ChatSummary[]>("/api/chats").then(setChats).catch(() => setChats([]));
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <PageHeader title="Sessions" meta="every conversation with your coach; delete the ones you don't need" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="mx-auto max-w-[760px] px-6 pb-12 pt-6">
          {chats?.map((c) => (
            <li key={c.id} className="group flex items-center gap-4 border-b border-line-soft py-3">
              <div className="min-w-0 flex-1">
                <Link href={`/session/${c.id}`} className="text-[16px] text-ink hover:text-accent">
                  {c.title}
                </Link>
                <div className="lh-mono mt-0.5 text-[11px] uppercase tracking-[0.06em] text-muted">
                  {KIND[c.kind] ?? c.kind} · {status(c)} · {c.questions} questions · {fmtDateTime(c.updatedAt)}
                </div>
              </div>
              <DeleteSessionButton
                chat={c}
                onDeleted={() => {
                  load();
                  refreshSidebar();
                }}
              />
            </li>
          ))}
          {chats && !chats.length && (
            <li className="py-10 text-center">
              <Label>No sessions yet</Label>
            </li>
          )}
        </ul>
      </div>
    </>
  );
}
