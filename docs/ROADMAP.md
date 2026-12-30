# Roadmap

The approach: start with the easiest thing that's genuinely useful, keep it stable, then package it.

## Phase 1: local web MVP ✅ (this commit series)

- Interview → goal tree → scheduled week → adopt → Today (✓ ½ ✗) → weekly review (WOOP).
- Deterministic scheduler with optional prayer anchors; `.ics` export.
- Tests:
  - the core maths;
  - the agent loop, with a scripted model;
  - a live persona smoke test;
  - a browser e2e test.

## Phase 2: make the daily loop excellent

- ~~Edit without chatting~~: **done in 0.10.0**. Drag or resize a block on the Week page, for one day or every week; the command bar; undo.
- ~~Bad-day mode~~: **done in 0.10.0** as "Rescue my day" and "Lighter day".
- **Mid-week check-in.** A two-question pulse on the weakest block, before the weekly review.
- **Monthly review.** Goal progress against each `measure`, then re-decompose the next month.
- **Ramadan mode.** UmmAlQura Isha at +120 min, suhoor and iftar anchors, Taraweeh. (An open gap in the scheduler today.)
- **Arabic UI and RTL.** Dark mode.
- **Notifications.** Browser notifications at block starts, plus a gentle "mark today" nudge.
- **Prompt evals.** Run `scripts/smoke-agent.ts` over ~10 diverse personas and score each run:
  - questions asked;
  - strands covered;
  - core blocks placed;
  - slack percentage;
  - persona-judged realism.

  Use the scores to A/B the doctrine.

## Phase 3: a desktop app like LearnHarness 🚧 (shell and packaging done)

Done:
- A LearnHarness-style redesign: themes, a mono/sans/serif type system, a sidebar shell with a live **Now** card, tinted week, and the new dock (docs/DESIGN.md).
- An Electron shell: frameless with theme-colored window controls, an embedded standalone server, a hardened renderer, and remembered window state.
- `.deb` and AppImage via electron-builder; the app icon.
- **AI models in the app** (after the first install couldn't reach any model): Settings → AI models with subscription sign-in (ChatGPT, GitHub Copilot, Grok, more) and API keys for ~40 providers, each key tested before it's saved; the app's own credential file; a "connect a model" step on first run and in any session that can't run; plain-language model errors.
- The AI engine ships whole and is verified at build time (lazy imports had been dropped by tracing).
- Hardening: loopback-only, same-origin writes, a per-launch desktop secret; dev servers bound to 127.0.0.1.
- **Claude with your plan, through Claude Code** (0.3.0), modelled on LearnHarness's external-CLI provider: version-only detection, Claude Code's own sign-in and billing, tools admitted only through a token-protected MCP bridge, processes held across turns (even while you think about an answer) with replay as the fallback.
- Desktop polish: right-click menu, server crash recovery, log rotation, "Open folder" buttons, About/version; layouts checked at 1440, 960 (half screen) and 760 px.

Next:
- **Local models** (Ollama / LM Studio / llama.cpp, OpenAI-compatible): the fully private option for a life coach. Needs a model good enough at tool calls for the interview.
- **Auto-update** (electron-updater with a GitHub Releases feed).
- ~~System notifications~~ at block starts and for the evening "mark today": **done in 0.4.0**, with the tray and start on login.
- ~~Google Calendar sync~~: **done in 0.5.0**. LifeHarness's own "LifeHarness" calendar, kept in step with the plan, gives reminders on the phone (narrow `calendar.app.created` scope, with your own Google client). Next: marking blocks from the phone.
- ~~Daily tasks and deadlines~~: **done in 0.7.0**. Untimed tasks ticked on Today (weekly review counts them), and dated deadlines with a countdown, reminders (7, 1, 0 days) and all-day calendar events.
- ~~A coach grounded in books~~: **done in 0.7.1**. Principles from modern books on habits and focus and from classical Muslim works on the self, with verified quotations from the scholars for people who hold the faith ([sources](sources/)).
- ~~Marking with less friction, a focus timer, the tray as a control surface, Start fresh~~: **done in 0.8.0**. A catch-up sheet, buttons on notifications, a focus timer that suggests the mark, a live tray menu, an empty week to plan again (undoable), and dated fixed commitments. Ideas from Super Productivity, Tempus and Tomodoro; bug fixes ported from LearnHarness.
- ~~Security review~~: **done in 0.9.0**. Server and API, desktop shell, AI and Claude Code bridge, build and dependencies: no critical or high findings; every medium fixed (see SECURITY.md). Still to do: run the server as a utilityProcess so the runAsNode fuse can go, asar integrity once tested on a Mac and Windows, and signing in its own CI job.
- ~~Real days~~: **done in 0.10.0**. One-day changes with undo, Rescue my day, small and long versions of blocks, the command bar, goal amounts and pace, patterns with evidence, a review that opens on the right week, a demo and a two-minute quick start. The adopted plan follows a new city, bedtime or exam without a re-plan.
- **Next:** plans with an end date and a gentle question after days of silence, a revision queue for memorising and study, marking and moving blocks from the phone, backup and restore in Settings.
- **Top-bar widget.**
- ~~Windows build~~ (0.3.x). ~~macOS build~~ (**0.6.0**: a `.dmg` for Apple silicon and one for Intel, signed ad hoc).
- **Code signing:** an Apple Developer ID with notarization, so macOS opens LifeHarness without asking and can't refuse its notifications; on Windows, a certificate, so SmartScreen stops warning. The macOS build already signs and notarizes when the secrets are set.

Original plan:

The LearnHarness route:
- Electron launches the Next **standalone** server (`output: "standalone"`) privately on loopback, then loads it in a sandboxed window.
- Package as `.deb`/AppImage with electron-builder, with an in-app updater.
- Data goes in `~/.config/LifeHarness/data`, and credentials stay in the Electron main process.

Desktop extras:
- A **top-bar "now" widget** (e.g. a GNOME Shell extension). It shows the current block, the next one, and ✓ ½ ✗ from the panel.
- Start on login, tray icon, and a "Plan tomorrow" reminder at the evening block.

## Phase 4: on the phone

- **Google Calendar push.** An app-owned calendar under the `calendar.app.created` scope, synced nightly with stable event IDs.
- **PWA.** An installable Today view with offline marks that sync later.
- Possibly a Flutter client later, using the same API.

## Phase 5: other users

- Accounts and a database (SQLite → Postgres). Per-user data directories map cleanly onto rows.
- Credentials: bring-your-own key (as today), or a hosted key with metering.
- Privacy: life maps are sensitive. Encrypt at rest, offer export and delete, and send the model only what each turn needs.
- Onboarding without pi: an API-key entry screen in Settings (`ModelRuntime.setRuntimeApiKey`).
