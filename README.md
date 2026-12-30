# LifeHarness

**A coach that turns what you want from life into a week you can actually live.**

[![Latest version](https://img.shields.io/github/v/release/eOvic/LifeHarness?label=version&color=e2b24a)](https://github.com/eOvic/LifeHarness/releases/latest)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
[![Windows, macOS, Linux](https://img.shields.io/badge/desktop-Windows%20%7C%20macOS%20%7C%20Linux-555)](#download)

<p>
  <a href="https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x64-setup.exe"><img src="docs/assets/download-windows.svg" alt="Download for Windows" height="52"></a>
  <a href="https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-arm64.dmg"><img src="docs/assets/download-macos.svg" alt="Download for macOS (Apple silicon)" height="52"></a>
  <a href="https://github.com/eOvic/LifeHarness/releases/latest/download/lifeharness_amd64.deb"><img src="docs/assets/download-linux.svg" alt="Download for Linux (.deb)" height="52"></a>
</p>

Intel Mac, AppImage and other options: [all downloads](#download).

LifeHarness interviews you, one question at a time, about what matters to you, your goals and how your days really go. Then it builds a realistic weekly plan around your sleep, your work or classes, your energy and, if you want, your prayer times. Each day you tick off what you did; each week it reviews what held and adjusts the plan.

It runs on your own computer. Your plans and history are stored there. When you talk to the coach, the conversation, your life map, your plan and a summary of what you tracked go to the AI provider you choose, and [you can read exactly what](DOCUMENTATION.md#your-data-and-privacy). LifeHarness has no server of its own online and no analytics.

![A tour: the interview, the plan, Today and the week](docs/assets/tour.gif)

## Download

| System | Download |
|---|---|
| **Windows** 10 or 11 (64-bit) | [LifeHarness-x64-setup.exe](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x64-setup.exe) |
| **macOS** 13 or later, Apple silicon (M1 and newer) | [LifeHarness-arm64.dmg](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-arm64.dmg) |
| **macOS** 13 or later, Intel | [LifeHarness-x64.dmg](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x64.dmg) |
| **Linux**: Ubuntu, Debian | [lifeharness_amd64.deb](https://github.com/eOvic/LifeHarness/releases/latest/download/lifeharness_amd64.deb) |
| **Linux**: any distribution | [LifeHarness-x86_64.AppImage](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x86_64.AppImage) |

Older versions and release notes are on the [Releases page](https://github.com/eOvic/LifeHarness/releases). The installers aren't code-signed yet, so Windows and macOS ask you to confirm the first time you open LifeHarness. The steps for each system are in [Install](DOCUMENTATION.md#install).

## How it works

1. **Interview:** about 15 questions about your values, your goals for the year, month and week, your fixed commitments, sleep and energy, and what got in the way before.
2. **Plan:** a goal tree and a time-blocked week that fits your real life. Free time is left on purpose, and your must-do blocks get if-then plans. Ask for changes in plain words, then adopt the plan.
3. **Every day:** mark each block **✓** done, **½** partly or **✗** skipped. Reminders tell you when a block starts, on your computer or through your phone's calendar.
4. **Every week:** a review with your scores and your weakest block, then a short conversation that fixes the plan for next week.

## Features

- **Plans you can keep:** the AI decides what matters, and a fixed scheduler places it. Blocks never overlap, and part of every day stays free.
- **For days that go wrong:** **Rescue my day** replans what's left of it, most important first. Move, shorten or let go of a block for one day, with undo; your plan stays as it is.
- **Change it by typing:** press Ctrl+K and write "dentist tomorrow at 15:00" or "no coding today". Most of it works without an AI.
- **Learns what works for you:** patterns from your own marks, shown only when they're more than chance, and one change to test each week.
- **Built around your day:** sleep, work or classes and energy peaks, plus optional prayer times calculated for your city.
- **Progress in numbers:** count pages, kilometres or lessons toward a goal, and see if you're on pace.
- **Daily tasks and deadlines:** tick untimed habits each day, and count down to exams and due dates with reminders a week and a day before.
- **Reminders:** desktop notifications, an evening check-in, an export to any calendar, and optional Google Calendar sync for your phone.
- **The AI you already have:** Claude (through Claude Code), ChatGPT, GitHub Copilot, Grok, or an API key from about 40 providers, including Google Gemini's free tier.
- **Private:** your data is stored on your computer, and you can see exactly what the AI receives. No account, no analytics, no subscription.
- **Free and open source,** for Windows, macOS and Linux.

## Quick start

1. [Download](#download) and install LifeHarness.
2. Look around the demo, or use **Quick start** for a week in about two minutes. Neither needs an AI.
3. For a plan built around you, connect an AI model and start the interview.

## Documentation

**[DOCUMENTATION.md](DOCUMENTATION.md)** is the full guide:
- [Install](DOCUMENTATION.md#install): Windows, macOS and Linux, building it yourself, running it in a browser.
- [Connecting an AI model](DOCUMENTATION.md#first-run-connect-an-ai-model), and what it costs.
- [Using LifeHarness](DOCUMENTATION.md#using-lifeharness): the interview, your plan, Today, the week and your phone's calendar, the weekly review.
- [Prayer times](DOCUMENTATION.md#prayer-times-optional).
- [Settings, themes and shortcuts](DOCUMENTATION.md#settings-themes-and-shortcuts).
- [Your data and privacy](DOCUMENTATION.md#your-data-and-privacy).
- [Troubleshooting](DOCUMENTATION.md#troubleshooting).

**For developers:**
- [docs/development.md](docs/development.md): building, testing and packaging.
- [docs/METHODOLOGY.md](docs/METHODOLOGY.md): the coaching method and the research behind it.
- [docs/sources/](docs/sources/): what the coach takes from books on self-discipline, from *Atomic Habits* to Ibn al-Qayyim, with exact references.
- [docs/architecture.md](docs/architecture.md): how it works inside.
- [docs/DESIGN.md](docs/DESIGN.md): the design system.
- [docs/ROADMAP.md](docs/ROADMAP.md): what's next.

**Questions and ideas:** [Discussions](https://github.com/eOvic/LifeHarness/discussions). **Bugs:** [open an issue](https://github.com/eOvic/LifeHarness/issues/new/choose). **Want to help?** See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

LifeHarness is free software under the [GNU AGPL v3](LICENSE). You may use, study, change and share it, including commercially. If you share a changed version, or run one as a service for other people, you must publish its source code under the same license. It comes with no warranty.

LifeHarness's design follows [LearnHarness](https://github.com/amosblomqvist/learnharness), an AI tutor by Amos Blomqvist, and parts of its Claude Code provider are adapted from LearnHarness's (also AGPL v3). The desktop app includes open-source packages and fonts under their own licenses. Their notices open from **Settings → About → Licenses**.
