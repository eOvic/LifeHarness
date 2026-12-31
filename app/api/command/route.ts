import { askAi, interpret, runCommand, suggest } from "@/src/server/command";
import { DayChangeError } from "@/src/server/day-changes";
import { describeModelError } from "@/src/server/errors";
import { syncSoon } from "@/src/server/google-calendar";
import { defaultStream, displayProviderName, NoModelError, resolveModel } from "@/src/server/llm";
import { MarkError } from "@/src/server/track";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** { text }: what the words would change (no AI). { text, ask: true }: ask the connected AI. Both only
 *  propose. { run: command, previewId? }: confirm one proposal (day changes and Undo require its previewId).
 *  { again: commands, text }: the AI's suggestions as they stand now, after one was done or the day
 *  changed. Asks nobody. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { text?: unknown; ask?: unknown; run?: unknown; previewId?: unknown; again?: unknown } | null;
  try {
    if (b?.run) {
      const r = runCommand(b.run, typeof b.previewId === "string" ? b.previewId : undefined);
      syncSoon(); // the phone's calendar follows
      return Response.json(r);
    }
    if (typeof b?.text !== "string" || !b.text.trim()) return Response.json({ error: "text required" }, { status: 400 });
    if (b.text.length > 500) return Response.json({ error: "That's long for one change. Start a session with the coach instead." }, { status: 400 });
    if (Array.isArray(b.again)) return Response.json(suggest(b.again, b.text));
    if (b.ask !== true) return Response.json(interpret(b.text));
  } catch (e) {
    if (e instanceof DayChangeError || e instanceof MarkError) return Response.json({ error: e.message }, { status: 409 });
    if ((e as { status?: unknown }).status) return Response.json({ error: (e as Error).message }, { status: 400 });
    throw e;
  }
  let provider: string | undefined;
  try {
    const model = await resolveModel();
    provider = await displayProviderName(model.provider);
    return Response.json(await askAi(b.text as string, { stream: await defaultStream(), model, signal: req.signal }));
  } catch (e) {
    const f = e instanceof NoModelError ? { message: e.message, action: "connect" as const } : describeModelError((e as Error).message, provider);
    return Response.json({ error: f.message, action: f.action }, { status: 503 });
  }
}
