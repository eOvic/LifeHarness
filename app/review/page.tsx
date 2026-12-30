"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import OutcomeProgress from "@/components/OutcomeProgress";
import PageHeader from "@/components/PageHeader";
import { refreshSidebar } from "@/components/Shell";
import { Button, Card, cx, IconButton, Label, Spinner } from "@/components/ui";
import { getJson, postJson } from "@/lib/api";
import { HELD, MIN_COVERAGE, streakText, tooLittle, weekLabel, type BlockStat } from "@/src/core/report";
import { addDays } from "@/src/core/time";
import { CATEGORIES } from "@/src/core/types";
import type { Review as ReviewData } from "@/src/server/insights";

export default function Review() {
  const router = useRouter();
  const [r, setR] = useState<ReviewData | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Clicking through weeks quickly: only the last one asked for may show, or the coach would get
  // another week than the one on screen.
  const asked = useRef(0);
  const load = useCallback((start?: string) => {
    const n = ++asked.current;
    getJson<ReviewData>(`/api/report${start ? `?start=${start}` : ""}`)
      .then((x) => {
        if (n !== asked.current) return;
        setR(x);
        setErr(null);
      })
      .catch((e) => n === asked.current && setErr(e.message));
  }, []);
  useEffect(() => load(), [load]);

  const startReview = async () => {
    setBusy(true);
    try {
      const c = await postJson<{ id: string }>("/api/chats", { kind: "review", weekStart: r?.start });
      refreshSidebar();
      router.push(`/session/${c.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  if (!r) {
    return (
      <>
        <PageHeader title="Weekly review" />
        <div className="grid flex-1 place-items-center text-muted">{err ?? <Spinner />}</div>
      </>
    );
  }
  const empty = r.marked === 0 && r.unmarked === 0;
  const thin = tooLittle(r);
  const when = r.start === r.thisWeek ? "this week, so far" : r.start === addDays(r.thisWeek, -7) ? "last week" : null;
  const { findings, note } = r.insights;
  return (
    <>
      <PageHeader
        title="Weekly review"
        meta={weekLabel(r.start)}
        right={
          <>
            <IconButton onClick={() => load(addDays(r.start, -7))} title="Previous week">
              <ChevronLeft />
            </IconButton>
            <IconButton onClick={() => load(addDays(r.start, 7))} disabled={r.start >= r.thisWeek} title="Next week">
              <ChevronRight />
            </IconButton>
            <Button variant="accent" size="sm" disabled={busy} onClick={startReview} className="ml-1">
              {busy ? "Starting…" : "Review with the coach →"}
            </Button>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[920px] px-6 pb-12 pt-6">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="lh-title text-2xl">{weekLabel(r.start)}</h2>
            {when && <Label>{when}</Label>}
          </div>
          {!empty && <p className={cx("mt-1.5 text-[15px] leading-relaxed", thin ? "text-ink" : "text-muted")}>{summary(r)}</p>}

          {empty ? (
            <div className="mt-5 rounded-xl border border-dashed border-line px-6 py-10 text-center text-[15px] text-muted">
              {r.start === r.thisWeek ? (
                <>
                  Nothing tracked this week yet. Mark blocks on{" "}
                  <Link href="/today" className="text-accent hover:underline">
                    Today
                  </Link>
                  : the review learns from those marks.
                </>
              ) : (
                "Nothing was marked that week."
              )}
            </div>
          ) : (
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Card className="px-5 py-4">
                <Label>What held</Label>
                <BlockList blocks={r.blocks.filter((b) => b.score != null && b.score >= HELD).sort((a, b) => b.done - a.done)} none={r.marked ? "Nothing you marked held this time." : "Nothing is marked yet."} />
              </Card>
              <Card className="px-5 py-4">
                <Label>What didn&apos;t</Label>
                <BlockList blocks={r.blocks.filter((b) => b.score != null && b.score < HELD)} none={r.marked ? "Nothing you marked fell short." : "Nothing is marked yet."} />
              </Card>
            </div>
          )}

          {(!empty || findings.length > 0) && (
            <section className="mt-6" data-lh="review-patterns">
              <Label>What we&apos;ve learned about you</Label>
              {findings.length > 0 ? (
                <ul className="mt-2 space-y-2.5">
                  {findings.map((f) => (
                    <li key={f.key} className="border-l-2 border-accent/60! pl-4 text-[15px] leading-relaxed">
                      {f.text}
                      {f.try && f.try !== r.change?.text && <div className="text-[14px] text-muted">To try another time: {f.try}</div>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{note}</p>
              )}
              {findings.length > 0 && <p className="mt-2 text-[13px] text-muted">From your marks over up to 8 weeks. These are counts: they don&apos;t say why.</p>}
            </section>
          )}

          {r.change && (
            // "!": globals.css sets every border's and label's color outside Tailwind's layers, which wins otherwise.
            <section className="mt-6 rounded-xl border border-accent/50! px-5 py-4" data-lh="review-change">
              <Label className="text-accent!">One change to test next week</Label>
              <p className="mt-1.5 text-lg leading-relaxed text-ink">{r.change.text}</p>
              {r.change.why !== findings.find((f) => f.try === r.change?.text)?.text && <p className="mt-1 text-[14px] leading-relaxed text-muted">{r.change.why}</p>}
              <Button size="sm" disabled={busy} onClick={startReview} className="mt-3">
                {busy ? "Starting…" : "Work on it with the coach"}
              </Button>
            </section>
          )}

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {/* Too few marks: the score moves to the small print, so a "100%" over three marks can't pass for a good week. */}
            <Tile label="Week score" value={r.score != null && !thin ? `${r.score}%` : "—"} note={scoreNote(r.score, r.marked, thin)} />
            <Tile label="Core ★" value={r.coreScore != null && !thin ? `${r.coreScore}%` : "—"} note={scoreNote(r.coreScore, r.coreMarked, thin)} />
            <Tile label="Marked" value={`${r.marked} of ${r.marked + r.unmarked}`} note={r.coverage != null ? `${r.coverage}% coverage` : "nothing has started yet"} />
            <Tile label="Let go" value={String(r.letGo)} note="on purpose, not skips" />
          </div>
          <p className="lh-mono mt-2 text-[11px] text-muted">score = done 1 · half ½ · skipped 0, over marked blocks only · unmarked is unknown, not failed</p>

          {/* How far they got, beside how often they showed up. As of that week's last day, or today. */}
          <div className="mt-8">
            <OutcomeProgress date={r.start === r.thisWeek ? undefined : r.end} />
          </div>

          {!empty && (
            <>
              <section className="mt-8">
                <Label>By day</Label>
                <div className="mt-3 flex items-start gap-2">
                  {r.days.map((d) => (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                      <div className="lh-mono text-[11px] text-ink">{d.score != null ? `${d.score}%` : "—"}</div>
                      <div className="flex h-28 w-full items-end overflow-hidden rounded-lg bg-panel">
                        {/* Faint when under half of the day is marked: that height rests on little. */}
                        <div className={cx("w-full rounded-lg transition-all", (d.done + d.half + d.skip) * 100 < MIN_COVERAGE * (d.done + d.half + d.skip + d.unmarked) ? "bg-accent/30" : "bg-accent/80")} style={{ height: `${d.score ?? 0}%` }} />
                      </div>
                      <div className="lh-label">{new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</div>
                      {d.unmarked > 0 && <div className="lh-mono text-[10px] text-muted">{d.unmarked} open</div>}
                      {d.letGo > 0 && <div className="lh-mono text-[10px] text-muted">{d.letGo} let go</div>}
                    </div>
                  ))}
                </div>
              </section>

              <section className="mt-8">
                <Label>By block</Label>
                <table className="mt-3 w-full text-[14px]">
                  <thead>
                    <tr className="lh-label border-b border-line text-left">
                      <th className="py-2 font-normal">Block</th>
                      <th className="w-12 py-2 text-center font-normal">✓</th>
                      <th className="w-12 py-2 text-center font-normal">½</th>
                      <th className="w-12 py-2 text-center font-normal">✗</th>
                      <th className="w-16 py-2 text-center font-normal">open</th>
                      {r.letGo > 0 && <th className="w-16 py-2 text-center font-normal">let go</th>}
                      <th className="w-16 py-2 text-right font-normal">score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.blocks.map((b) => (
                      <tr key={`${b.core}:${b.title}`} className="border-b border-line-soft">
                        <td className="py-2.5">
                          <span className="mr-2.5 inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: CATEGORIES[b.category]?.color }} />
                          {b.core && <span className="mr-1 text-accent">★</span>}
                          {b.title}
                        </td>
                        <td className="lh-mono text-center text-[12.5px]">{b.done}</td>
                        <td className="lh-mono text-center text-[12.5px]">{b.half}</td>
                        <td className="lh-mono text-center text-[12.5px]">{b.skip}</td>
                        <td className="lh-mono text-center text-[12.5px] text-muted">{b.unmarked}</td>
                        {r.letGo > 0 && <td className="lh-mono text-center text-[12.5px] text-muted">{b.letGo}</td>}
                        <td className={cx("lh-mono text-right text-[12.5px]", (b.score ?? 100) < HELD ? "text-warn" : "text-ink")}>{b.score != null ? `${b.score}%` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              {r.streaks.some((s) => s.days > 0) && (
                <section className="mt-8">
                  <Label>Core streaks · times in a row</Label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.streaks
                      .filter((s) => s.days > 0)
                      .map((s) => (
                        <span key={s.key} className="rounded-full border border-line px-3 py-1 text-[13px]">
                          {s.title} <span className="lh-mono ml-1 text-[11px] text-accent">{streakText(s)}</span>
                        </span>
                      ))}
                  </div>
                </section>
              )}

              {(r.tasks ?? []).some((t) => t.due > 0) && (
                <section className="mt-8" data-lh="review-tasks">
                  <Label>Daily tasks</Label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {r.tasks
                      .filter((t) => t.due > 0)
                      .map((t) => (
                        <span key={t.id} className="rounded-full border border-line px-3 py-1 text-[13px]">
                          {t.title}{" "}
                          <span className={cx("lh-mono ml-1 text-[11px]", t.done === t.due ? "text-ok" : t.done * 2 >= t.due ? "text-warn" : "text-danger")}>
                            {t.done}/{t.due} days
                          </span>
                        </span>
                      ))}
                  </div>
                </section>
              )}
            </>
          )}
          {err && <p className="mt-4 text-sm text-danger">{err}</p>}
        </div>
      </div>
    </>
  );
}

/** The week in a sentence or two, starting with how much of it the marks speak for. */
function summary(r: ReviewData): string {
  const of = r.marked + r.unmarked;
  const letGo = r.letGo ? ` You let ${r.letGo} go on purpose: ${r.letGo === 1 ? "it isn't a skip" : "they aren't skips"}.` : "";
  if (!r.marked) return `None of the ${of} blocks so far is marked, so this week can't say anything yet.${letGo}`;
  if (tooLittle(r)) return `${r.marked} of ${of} blocks are marked (${r.coverage}%). That's too little to judge the week: take what follows as notes, not a result.${letGo}`;
  return `You marked ${r.marked} of ${of} blocks (${r.coverage}%), and they came to ${r.score}%.${letGo}`;
}

const scoreNote = (score: number | null, marked: number, thin: boolean) => (score == null ? "nothing marked" : thin ? `${score}% of only ${marked} marked` : `over ${marked} marked`);

const SHOWN = 5;
function BlockList({ blocks, none }: { blocks: BlockStat[]; none: ReactNode }) {
  if (!blocks.length) return <p className="mt-1.5 text-[15px] text-muted">{none}</p>;
  return (
    <ul className="mt-2 space-y-1.5">
      {blocks.slice(0, SHOWN).map((b) => (
        <li key={`${b.core}:${b.title}`} className="flex items-baseline gap-2 text-[15px]">
          <span className="min-w-0 truncate">
            {b.core && <span className="mr-1 text-accent">★</span>}
            {b.title}
          </span>
          <span className="lh-mono ml-auto shrink-0 text-[12px] text-muted">
            {b.done} of {b.done + b.half + b.skip}
            {b.half > 0 && ` · ${b.half} half`}
          </span>
        </li>
      ))}
      {blocks.length > SHOWN && <li className="text-[13px] text-muted">and {blocks.length - SHOWN} more, below</li>}
    </ul>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-line px-4 py-3.5">
      <div className="lh-title text-3xl">{value}</div>
      <div className="lh-label mt-1">{label}</div>
      {note && <div className="mt-0.5 text-[12.5px] text-muted">{note}</div>}
    </div>
  );
}
