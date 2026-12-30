"use client";
// The first page. Three ways in: look at an example, fill in a short form, or do the full interview.
// Only the interview needs an AI model, so the provider list comes after the choice, not before it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import LogoMark from "@/components/LogoMark";
import PageHeader from "@/components/PageHeader";
import Connections from "@/components/Connections";
import QuickStart from "@/components/QuickStart";
import { FOCUS_RING } from "@/components/QuickStartFields";
import { refreshSidebar } from "@/components/Shell";
import { Button, cx, Label, LinkButton } from "@/components/ui";
import { getJson, postJson } from "@/lib/api";
import type { Plan, Profile } from "@/src/core/types";
import type { ModelInfo } from "@/src/server/llm";
import type { ChatSummary } from "@/src/server/store";

type State = { chats: ChatSummary[]; plan: Plan | null; profile: Profile };
type SettingsInfo = { current: ModelInfo | null; error?: string };

const STEPS = [
  { t: "Start", d: "A two-minute form, or an interview of about 15 questions: what you want from life, this year, this month, and how your days really run." },
  { t: "Plan", d: "A time-blocked week placed around your sleep, commitments and energy. Every block serves something you chose." },
  { t: "Live it", d: "Today shows where you are. Mark blocks ✓ ½ ✗ in a second. Export the week to your phone's calendar." },
  { t: "Review", d: "Every week: what held, what didn't, and why. The plan adapts to the evidence, not to guilt." },
];

export default function Start() {
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [model, setModel] = useState<SettingsInfo | null>(null);
  const [quick, setQuick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadModel = () => {
    getJson<SettingsInfo>("/api/settings").then(setModel).catch(() => {});
  };
  useEffect(() => {
    getJson<State>("/api/state").then(setState).catch((e) => setErr(e.message));
    loadModel();
    // "Start with your own week" on the example page opens the form directly.
    if (new URLSearchParams(window.location.search).get("quick")) setQuick(true);
  }, []);

  const onboarding = state?.chats.find((c) => c.kind === "onboarding" && c.proposal !== "adopted");
  // The empty week after Start fresh is a plan version too, but there is nothing in it to go to.
  const plan = state?.plan && !state.plan.cleared ? state.plan : null;
  const open = async (kind: "onboarding" | "replan") => {
    setBusy(true);
    try {
      const c = await postJson<{ id: string }>("/api/chats", { kind });
      refreshSidebar();
      router.push(`/session/${c.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  const begin = () => open("onboarding");

  if (quick && state && !plan) {
    return (
      <>
        <PageHeader title="Welcome" />
        <div className={cx("min-h-0 flex-1 overflow-y-auto", FOCUS_RING)}>
          <div className="mx-auto max-w-[760px] px-8 pb-16 pt-8">
            <QuickStart profile={state.profile} onBack={() => setQuick(false)} />
          </div>
        </div>
      </>
    );
  }

  const continueInterview = onboarding && (
    <>
      <Button variant={plan ? "secondary" : "accent"} size={plan ? "md" : "lg"} onClick={() => router.push(`/session/${onboarding.id}`)}>
        Continue your interview →
      </Button>
      <Button variant="ghost" size={plan ? "md" : "lg"} onClick={begin} disabled={busy}>
        Start over
      </Button>
    </>
  );
  const connectLink = (
    <LinkButton href="#connect" variant="secondary">
      Connect an AI model ↓
    </LinkButton>
  );
  // An interview under way is the main thing to go on with, until there's a plan.
  const resume = !!onboarding && !plan;

  return (
    <>
      <PageHeader title="Welcome" />
      <div className={cx("min-h-0 flex-1 overflow-y-auto", FOCUS_RING)}>
        <div className="mx-auto max-w-[760px] px-8 pb-16 pt-10">
          <LogoMark className="h-10 w-10 text-ink" />
          <Label className="mt-6 block">An agent harness for self-development</Label>
          <h2 className="lh-title mt-3 text-[40px] leading-[1.08]">
            From what you want in life
            <br />
            to a week you can actually live.
          </h2>
          <p className="mt-4 max-w-[620px] text-[17px] leading-relaxed text-muted">
            LifeHarness turns what you care about into a small, realistic week, built around your sleep and your commitments. Then it helps you keep it.
          </p>

          {plan && (
            <section className="mt-8 rounded-2xl bg-panel px-5 py-5 ring-1 ring-accent/60" data-lh="has-plan">
              <h3 className="lh-title text-[22px]">You already have a plan</h3>
              <p className="mt-1.5 max-w-[600px] text-[15px] leading-relaxed text-muted">Plan v{plan.version} is running. Today shows where you are in it. If life changed, the coach can change the plan with you.</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Button variant="accent" size="lg" onClick={() => router.push("/today")}>
                  Go to Today →
                </Button>
                <Button variant="secondary" size="lg" onClick={() => open("replan")} disabled={busy}>
                  Change my plan
                </Button>
              </div>
            </section>
          )}

          {resume && (
            <section className="mt-8 rounded-2xl bg-panel px-5 py-5 ring-1 ring-accent/60" data-lh="interview-open">
              <h3 className="lh-title text-[22px]">Your interview is under way</h3>
              <p className="mt-1.5 max-w-[600px] text-[15px] leading-relaxed text-muted">Your answers are saved. Go on where you stopped.</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">{model && !model.current ? connectLink : continueInterview}</div>
            </section>
          )}

          {(state || err) && (
            <>
              {(plan || resume) && <Label className="mt-9 block">Or</Label>}
              {/* Columns follow the room there is (the sidebar may be open), not the window. */}
              <div className="@container">
                <ul className={cx("grid gap-3", plan || resume ? "mt-3 @lg:grid-cols-2" : "mt-8 @2xl:grid-cols-3")}>
                  <Choice title="Explore a demo" time="1 minute" text="An invented person's week. Click around, mark blocks, rescue an afternoon. Nothing is saved.">
                    <Button onClick={() => router.push("/demo")} data-lh="start-demo">
                      Open the demo
                    </Button>
                  </Choice>
                  {!plan && (
                    <Choice title="Quick start" time="About 2 minutes · no AI" text="A short form: what you want time for, when you sleep, what is fixed. You see the week before you use it.">
                      <Button variant={resume ? "secondary" : "accent"} onClick={() => setQuick(true)} disabled={!state} data-lh="start-quick">
                        Quick start →
                      </Button>
                    </Choice>
                  )}
                  {!resume && (
                    <Choice
                      title="Full interview"
                      time="Often 35 minutes or more · needs an AI model"
                      text={plan ? "The coach asks about your life and goals from the start. Your plan keeps running until you adopt a new one." : "The coach asks about 15 questions, one at a time, then builds the plan with you. The deepest start."}
                    >
                      {model && !model.current ? (
                        connectLink
                      ) : onboarding ? (
                        continueInterview
                      ) : (
                        <Button onClick={begin} disabled={busy || !model?.current} data-lh="start-interview">
                          {busy ? "Starting…" : "Start the interview →"}
                        </Button>
                      )}
                    </Choice>
                  )}
                </ul>
              </div>
            </>
          )}
          {err && (
            <p className="mt-4 text-sm text-danger" role="alert">
              {err}
            </p>
          )}

          {model && !model.current && (
            <div id="connect" className="mt-8 scroll-mt-6 rounded-2xl border border-line bg-panel px-5 pb-3 pt-5" data-lh="connect-first">
              <h3 className="lh-title text-[22px]">For the interview, connect an AI model</h3>
              <p className="mt-1.5 max-w-[600px] text-[15px] leading-relaxed text-muted">
                The coach runs on an AI model from a provider you choose. You only need one: sign in with a plan you already have, or paste an API key. The demo and Quick start work without it.
              </p>
              <div className="mt-5">
                <Connections compact onConnected={loadModel} />
              </div>
            </div>
          )}

          <ol className="mt-10 grid border-t border-line sm:grid-cols-2">
            {STEPS.map((s, i) => (
              <li key={s.t} className="border-b border-line py-5 sm:odd:border-r sm:odd:pr-6 sm:even:pl-6">
                <div className="lh-mono flex items-baseline gap-3 text-[12px] uppercase tracking-[0.08em]">
                  <span className="text-accent">0{i + 1}</span>
                  <span className="text-ink">{s.t}</span>
                </div>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{s.d}</p>
              </li>
            ))}
          </ol>

          {/* What really leaves the computer: src/server/prompts.ts (liveContext) and the conversation. */}
          <div className="mt-6 text-[13px] leading-relaxed text-muted">
            {model?.current && (
              <span className="lh-mono block text-[11px] uppercase tracking-[0.06em]">
                {model.current.name} · {model.current.providerName}
              </span>
            )}
            <p className="mt-1">
              Everything is stored on this computer. There is no LifeHarness server. During a session with the coach, {model?.current ? model.current.providerName : "the AI provider you choose"} receives the conversation, your life map and your current plan. When you plan or
              review, that includes a report on how your weeks went, from your ✓ ½ ✗ marks.{" "}
              {model?.current && (
                <Link href="/settings#models" className="underline decoration-line underline-offset-2 hover:text-ink">
                  Change model
                </Link>
              )}
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function Choice({ title, time, text, children }: { title: string; time: string; text: string; children: ReactNode }) {
  return (
    <li className="flex flex-col rounded-2xl border border-line bg-panel px-4 pb-4 pt-4">
      <h3 className="lh-title text-[20px] leading-tight">{title}</h3>
      <span className="lh-mono mt-1.5 text-[11px] leading-snug text-muted">{time}</span>
      <p className="mb-4 mt-2 text-[14px] leading-relaxed text-muted">{text}</p>
      <div className="mt-auto flex flex-wrap gap-2">{children}</div>
    </li>
  );
}
