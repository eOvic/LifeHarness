# LifeHarness documentation

The full guide: installing LifeHarness, connecting an AI model, using it day to day, and fixing problems. For a short overview, see the [README](README.md).

**Contents**
- [Install](#install): [Windows](#windows) · [macOS](#macos) · [Linux](#linux) · [Build it yourself](#build-the-installers-yourself) · [Run it in a browser](#or-run-it-in-your-browser)
- [First run: connect an AI model](#first-run-connect-an-ai-model)
- [Using LifeHarness](#using-lifeharness): [your first week](#1-your-first-week) · [your plan](#2-your-plan) · [Today](#3-every-day-today) · [the week and your phone's calendar](#4-the-week-and-your-phones-calendar) · [the review](#5-every-week-the-review) · [changing things later](#changing-things-later)
- [Prayer times](#prayer-times-optional)
- [Settings, themes and shortcuts](#settings-themes-and-shortcuts)
- [Your data and privacy](#your-data-and-privacy)
- [Troubleshooting](#troubleshooting)

---

## Install

The latest installers are on the [Releases page](https://github.com/eOvic/LifeHarness/releases/latest). The [README](README.md#download) links to each one directly.

### Windows

Download [LifeHarness-x64-setup.exe](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x64-setup.exe) and run it. It installs for your account only (no administrator needed) and adds LifeHarness to the Start menu.

- **"Windows protected your PC":** the installer isn't code-signed yet, so SmartScreen warns about it. Click **More info → Run anyway**.
- **Updating:** run the newer installer. Your data is kept.
- **Removing:** **Settings → Apps → Installed apps → LifeHarness → Uninstall**. Your data stays in `%APPDATA%\LifeHarness` until you delete it.

### macOS

You need macOS 13 (Ventura) or later. Download the disk image for your Mac's chip:
- **Apple silicon** (M1 or newer): [LifeHarness-arm64.dmg](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-arm64.dmg). **Apple menu → About This Mac** shows "Chip: Apple M…".
- **Intel:** [LifeHarness-x64.dmg](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x64.dmg).

Open the disk image and drag LifeHarness into Applications.
- **First open: "Apple could not verify LifeHarness…".** LifeHarness isn't notarized by Apple yet, so macOS asks once. Click **Done**, open **System Settings → Privacy & Security**, scroll down to the message about LifeHarness, click **Open Anyway**, and confirm with your password. After that it opens normally.
- **Run it from Applications.** Opened from the disk image or Downloads, it offers to move itself there. Starting at login needs it.
- **Reminders:** allow notifications when macOS asks, or later in **System Settings → Notifications → LifeHarness**. To check, use **Settings → Reminders → Send a test reminder**. macOS may refuse notifications from an app that Apple hasn't signed; LifeHarness then says so. In that case, get your reminders from a calendar: [Google Calendar sync](#4-the-week-and-your-phones-calendar), or **Export .ics** into Apple Calendar.
- **Menu bar:** while reminders run in the background, LifeHarness has an icon in the menu bar. **⌘Q** quits.
- **Updating:** drag the newer version into Applications and replace the old one. Your data is kept.
- **Removing:** drag LifeHarness from Applications to the Trash. Your data stays in `~/Library/Application Support/LifeHarness` until you delete it.

### Linux

**Ubuntu / Debian (recommended):** download [lifeharness_amd64.deb](https://github.com/eOvic/LifeHarness/releases/latest/download/lifeharness_amd64.deb), install it, then open **LifeHarness** from your app grid.

```bash
sudo apt install ./lifeharness_amd64.deb
```

- **Updating:** quit LifeHarness, then install the newer `.deb` the same way. Your data is kept.
- **Removing:** `sudo apt remove lifeharness`. Your data stays in `~/.config/LifeHarness` until you delete it.

**Any distribution (no install):** download [LifeHarness-x86_64.AppImage](https://github.com/eOvic/LifeHarness/releases/latest/download/LifeHarness-x86_64.AppImage) and run it.

```bash
chmod +x LifeHarness-x86_64.AppImage
./LifeHarness-x86_64.AppImage --no-sandbox   # Ubuntu 24.04+ needs --no-sandbox for AppImages; the .deb doesn't
```

### Build the installers yourself

You need [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com). Build on the system you're building for:
- **Linux** makes the `.deb` and AppImage.
- **Windows** makes the setup `.exe`.
- **A Mac** makes both `.dmg` files. Without an Apple Developer ID they're signed ad hoc; see [docs/development.md](docs/development.md).

```bash
git clone https://github.com/eOvic/LifeHarness.git && cd LifeHarness
npm install
npm run desktop:build      # installers in dist-desktop/
```

### Or run it in your browser

On any system, in the cloned folder (see above):

```bash
npm install
npm run dev                # then open the link it prints: http://127.0.0.1:3210/?key=…
```

Open the link printed in the terminal. It carries a key that is new at every start: on the first visit it becomes a cookie and leaves the address bar. Without it, the app answers "Open LifeHarness with its key", so other people using the same computer can't read or change your plan.

In browser mode your data goes to the `data/` folder of the project. There are no reminders: those come from the desktop app.

---

## First run: connect an AI model

The coach needs an AI model, from a provider you pick. You can connect one on the Welcome page and change it any time in **Settings → AI models**. You only need **one**.

![Settings → AI models](docs/assets/ai-models.png)

| Option | What you need | How |
|---|---|---|
| **Claude** with your Pro, Max, Ultra, Team or Enterprise plan | [Claude Code](https://code.claude.com/docs/en/setup), Anthropic's own app | Install Claude Code, sign in from a terminal with `claude auth login`, then click **Connect** next to Claude. |
| **ChatGPT** (Plus, Pro, Team) | Your ChatGPT account | Click **Connect**. A sign-in page opens in your browser (or click **Open the sign-in page**): approve it, and LifeHarness connects by itself. |
| **GitHub Copilot** (free for verified students and teachers) | A GitHub account with Copilot | Click **Connect**, copy the code shown, click **Open github.com** and enter the code there. |
| **Grok** (SuperGrok, X Premium) | Your xAI or X account | Click **Connect** and enter the code shown on xAI's page. |
| **An API key**: Anthropic, OpenAI, Google Gemini, OpenRouter and about 35 more | A key from the provider's website | Click **Add key**, paste it, click **Save**. The key is tested with one tiny request before it's saved, so a typo shows up right away. |

**What it costs:**
- **Subscriptions** (Claude, ChatGPT, Copilot, Grok) use your plan's allowance.
- **API keys** are billed per use: a full interview is roughly 20 AI calls, about $1–2 with a mid-range model like Claude Sonnet.
- **Daily tracking and the week view** use no AI at all.
- **Free option:** Google Gemini keys have a free tier ([get a key](https://aistudio.google.com/apikey)).

**Why Claude goes through Claude Code:** Anthropic doesn't allow other apps to handle Claude logins. LifeHarness runs *your* Claude Code, which you signed into yourself, so LifeHarness never sees your Claude password or tokens. Claude Code decides how each request is billed: your plan, if you signed in with it.

LifeHarness picks a strong, balanced model for the provider you connect. Under **Settings → AI models** you can choose another model and set **Reasoning** (low, medium or high): lower is faster and cheaper, higher thinks harder.

---

## Using LifeHarness

### 1. Your first week

The Welcome page offers three ways in:
- **Explore a demo:** an invented person's week to click around in. Mark blocks, rescue an afternoon. Nothing is saved, and no AI is needed.
- **Quick start:** a short form (what you want to make time for, when you sleep, what is fixed) that gives you a week in about two minutes, without an AI. You see it before you use it, and the coach can take it deeper later.
- **Full interview:** the coach asks about you, then builds the plan with you. It takes longer and fits you better.

For the interview, connect an AI model and click **Start the interview**. The coach asks about 15 questions, one at a time, covering:
- what matters to you and where you want to be;
- your goals for the year, this month and this week, with how you'll know you've made it;
- your fixed commitments (work, classes), your sleep, and when your energy peaks;
- what you've tried before, and what usually gets in the way.

![The interview](docs/assets/interview.png)

How to answer:
- **Pick an option** (or several, when allowed), or write your own answer in the box.
- **"Your thinking"** is optional: add doubts, context, or anything that comes to mind. It helps the coach.
- Some questions ask **how sure you are**: drag the slider before answering.
- **Skip** any question you'd rather not answer.
- You can also just type in the message box: the coach treats it as your answer.

Keyboard: **Enter** answers, **Shift+Enter** starts a new line, **1–9** pick an option (outside text boxes).

As you answer, the **Life map** panel on the right fills in with what the coach has learned. You can stop at any time: the session is saved, and the sidebar shows **Your turn** when the coach is waiting for you.

> **Tip:** be honest about what you *actually* kept up last time, not what you hoped. The plan is built on it, and a plan you can keep beats an impressive one.

### 2. Your plan

When it knows enough, the coach builds your plan and explains it. Open the **Plan** tab of the side panel to see:
- **Your goal tree**, from the year down to this week. Goals that wait until later are marked **parked**, so you don't overload yourself.
- **Your week**, with blocks placed around your sleep, commitments, energy and prayers. They never overlap, and at least 15% of your awake time is left free for life.
- **Hours per goal** and anything that didn't fit, with the reason.
- **If-then plans** for your must-do blocks, like "If Fajr is finished, then I sit down and read for 15 minutes." They make starting automatic.

![A plan, presented](docs/assets/desktop-session.png)

**Want changes?** Say so in plain words in the message box: *"move workouts to the evening"*, *"I can't do anything on Fridays"*, *"make the study blocks shorter"*. The coach redraws the plan.

**Happy with it?** Click **Adopt this plan**. If the button is greyed out, a must-do block doesn't fit yet: ask the coach to adjust. Adopting starts the plan from today, and later changes never rewrite your past days.

### 3. Every day: Today

**Today** shows where you are right now (**Now**, with the time left and what's next), **what matters today** (your must-do blocks), then all of today's blocks with their times, plus prayer times if you enabled them.

![Today](docs/assets/today.png)

Mark each block as you go:

| Mark | Meaning |
|---|---|
| **✓** | Done |
| **½** | Partly done |
| **✗** | Skipped |

- **Undo a mark:** click it again.
- **Catch up:** when blocks from the last 7 days ended without a mark, Today says so. Click **Catch up →** for one sheet listing them all: tap ✓ ½ ✗ on each, or **All ✓** for a whole day. The evening check-in opens it too. After a break, **Let them go** stops it asking about everything that has ended so far (those blocks stay unmarked in your history). After **Start fresh** it only asks about blocks from then on.
- **Be honest:** truthful marks are what the weekly review learns from.

**When the day doesn't go as planned.** These change one day only: your plan stays as it is, and **Undo** takes back what you changed today, one step at a time. It won't move or remove a block you've since marked or started focusing on. If the schedule changes while you're looking at a preview, check the refreshed result before confirming.
- **Rescue my day** plans what's left of today. What you missed gets a new time, the most important first. When it doesn't all fit, everything gets shorter before anything is let go, and part of your time stays free. Choose your energy (low, normal, high) and look at the result before you use it.
- **Lighter day** and **Fuller day** switch the blocks still to come to their small or long version. The small version is half, unless you agreed on another one with the coach.
- **Adjust** (on the Now card, or the sliders icon on any block) moves a block, changes its length, or lets it go for the day. Other blocks make room; prayers, commitments and anything you've marked never move by themselves.
- **A block you let go isn't a skip.** The review counts it apart.
- **Back to the plan** restores the plan's own times and lengths for that day. What you added (an appointment, a block from another day) stays, and so does anything you've marked.

**Say it instead.** Press **Ctrl+K** (**⌘K** on a Mac), or click **Change something…** in the sidebar, and type what should change: *"dentist tomorrow at 15:00"*, *"move reading after Asr"*, *"no coding today"*, *"pause reading until Sunday"*, *"essay due Friday"*, *"I read 20 pages"*, *"what should I do now?"* Check the dates and times in the preview. **Enter** in the text box confirms a local suggestion; it never calls an AI. When LifeHarness doesn't understand, click **Ask the AI** (or Tab to it and press Enter) for a suggestion, or start a session with the coach. That works in any language, and in your own words. Each suggestion shows what you didn't say yourself, like a time the AI chose, and nothing changes until you accept it. Without the AI, the command bar understands English.

**Count your progress.** A ✓ says you showed up; a number says how far you got. Click **Track a number for a goal** and give a goal something to count (10 pages, 20 km). Log each day's amount on Today, and you see the total and whether you're on pace. Goals above it that count the same thing add it up too. You can change the target at any time. Changing the word after you've logged something (a spelling mistake) renames it and converts nothing; to count something else, start a separate goal.

**Focus timer.** On the **Now** card, **▶ Start focus** runs a countdown to the end of the block under way. **Stop** asks how it went, with the likely answer highlighted from how much of the block you focused (most of it ✓, a good part ½, little ✗). **+5 min** gives you a little longer, and **End without marking** just stops it. If its block is over, the timer gets a card of its own at the top of Today. When the time is up, LifeHarness asks the same question. It's a start signal for the blocks you chose yourself, which are the easiest to let slide, and it marks the block in the same step.

The **Now** card in the sidebar always shows your current block and what's next, from any page.

**Daily tasks** are things you want to do each day without a time slot, like a prayer, drinking water or reading a page. Add one with **Add a daily task…** on Today, or ask the coach ("add Duha as a daily task"). Tick it when it's done; click again to undo. You can also tick yesterday's. The coach can limit a task to some weekdays ("Kahf on Fridays"). Tasks never enter the schedule or the block score: the weekly review shows them separately, as "done on 5 of 7 days".

**Deadlines** are anything due on a date: an exam, homework, an application. Add one on Today with a title and a date, or just mention it to the coach. Today counts them down (amber within a week, red the day before), and LifeHarness reminds you **a week before, the day before and on the day**, at 09:00. Click **✓** when it's handed in. Deadlines also appear as all-day events in Google Calendar sync and in **Export .ics**, with phone alerts a week and a day before.

**Reminders** (desktop app): a notification when each block starts, with its if-then plan, and an evening check-in at 21:30 if some of the day's blocks aren't marked yet. Clicking one opens Today. Blocks you've already marked are skipped.
- **Buttons on the notifications** (Linux and Windows): **▶ Start focus** or **✗ Skip** when a block starts; **✓ Done**, **½ Half** or **+5 min** when a focus session's time is up. On macOS they need a signed app, so clicking the notification opens Today instead.
- **The tray icon's menu** shows what's on now and how long is left, what's next, **▶ Start focus**, **Mark** (✓ ½ ✗), the focus countdown with **Stop and mark** and **+5 min**, and **Catch up** when blocks are waiting for a mark. On macOS, the menu bar shows the minutes left while you focus.
- **When you close the window,** LifeHarness keeps running in the tray (on macOS, the menu bar), so reminders keep coming. Quit from that icon, or with **⌘Q** on a Mac.
- **To change them, go to Settings → Reminders.** You can get them 5–15 minutes before a block starts, turn on prayer times, move or turn off the check-in, turn off background running, start LifeHarness when you log in, or send a test reminder.
- **Deadlines** get their own reminders, and your **daily tasks** still to tick are listed in the evening check-in.
- **On your phone,** use your calendar: see the next section.

### 4. The week and your phone's calendar

**Week** shows the whole week as a calendar, with each kind of block in its own colour.
- **Click a block** for its details (goal, if-then plan, notes), and to change its time or length.
- **Drag a block** to another time or day, or drag its lower edge to change its length. You choose whether it's **only this day** or **every week**, and see what makes room for it. **Escape** cancels a drag.
- **Right-click a block** to move it or let it go.
- **A dashed outline** marks what differs from your plan that day.
- **The side panel** shows hours per category and your unplanned time.
- **Use the arrows** to move between weeks.

To get your plan on your phone, click **Export .ics** and import the file into Google Calendar, Apple Calendar or Outlook. It contains your next 8 weeks. It's a snapshot, so export again after you change your plan.
- **Reminders on the phone:** Apple Calendar and Outlook use the reminders in the file.
- **Google Calendar ignores them.** Import into a separate calendar (for example "LifeHarness") and give that calendar a default notification, such as 5 minutes before.

**Google Calendar sync (optional)** keeps a separate "LifeHarness" calendar in your Google account up to date with your plan: the next 14 days of blocks, each with a reminder that follows **Settings → Reminders**. Your phone then reminds you even when your computer is off, and you never re-export.
- **What goes to Google:** your blocks and the appointments you add to a day (title, time, note, if-then plan), your deadlines and, with prayer reminders on, prayer times. Nothing else from your life map.
- **LifeHarness only touches its own calendar.** It asks for the narrowest permission Google offers (`calendar.app.created`), so it can't read or change your other calendars.
- **When it updates:** when you adopt a plan, change your profile or reminders, every few hours, and on **Sync now**.

To connect, you register your own free Google client once (about 10 minutes). Google reviews apps before they can share one client with everyone; your own client needs no review for your own account.
1. At [console.cloud.google.com](https://console.cloud.google.com), create a project and enable the **Google Calendar API**.
2. In **Google Auth Platform**:
   - **Branding:** any app name, and your email as the support contact.
   - **Audience:** **External**, then **Publish app**. Without that, the connection ends every 7 days.
   - **Data access:** add only `…/auth/calendar.app.created`.
3. Under **Clients**, create a client of type **Desktop app**.
4. In LifeHarness, go to **Settings → Google Calendar**, paste the Client ID and secret, and click **Connect**. Sign in, then continue past "Google hasn't verified this app": it's your own app.

**Disconnect** withdraws the permission and forgets everything stored for Google. The LifeHarness calendar stays in your Google account; delete it there if you no longer want it.

### 5. Every week: the review

**Review** shows how the week went. Until you've marked something this week, it opens on last week. The arrows go to any other week, and the coach reviews the week you're looking at. Both show goal totals and pace through the last day of that week (today for a week in progress). Later logs don't count towards earlier weeks.
- **What held and what didn't,** with counts.
- **What we've learned about you:** patterns over up to 8 weeks, such as "Reading before 06:00: done 0 of 9; at other times 14 of 20". They only appear when chance is a very unlikely explanation, so expect none in the first weeks. They're counts, not causes. For missed time with family or friends, the first question is what would help you protect that time.
- **One change to test next week.**
- **Your numbers:** the week score and core score (your must-do blocks), how much of the week you marked, what you let go, your progress, results by day and by block, streaks and daily tasks.

The score only counts blocks you marked. When you marked fewer than half, the page says so instead of showing a score: unmarked means unknown, not failed.

Click **Review with the coach →** for a short conversation about it. The coach works through **WOOP** (Wish, Outcome, Obstacle, Plan):
- what you wanted from the block that needs it most;
- what really got in the way;
- one if-then plan to get past it next week.

If the evidence says the *plan* is the problem rather than your willpower (wrong time of day, too long, too ambitious), the coach proposes a better plan for you to adopt.

### Changing things later

- **The + button next to Sessions** in the sidebar starts:
  - **Change my plan**, when something changed or isn't working;
  - **Weekly review**;
  - **New interview**, to start over from scratch.
- **Life map** shows everything the coach knows about you (direction, goals, your fixed times, plan history), with **Change my plan** and **Redo interview** buttons.

![Life map](docs/assets/life-map.png)

- **Start fresh** when a lot changed, for example a new term, or exams that are over. Click **Start fresh** on the Week page (or in Settings) and choose what else to clear:
  - your goals, daily tasks and deadlines;
  - your fixed commitments;
  - your ✓ ½ ✗ marks;
  - or everything you told the coach.

  Your week is empty from today, and past weeks keep the plan they had. Today then offers **Plan my new week**: the coach rebuilds from your life as it is now, reusing what it still knows (values, sleep, lessons). A backup is taken first, and **Undo** on Today puts everything back.
- **One-off and term-limited commitments.** A fixed commitment can have a first and a last date. An exam is on its date only, and lectures stop at the end of term. Just tell the coach ("exam on 13 December, 16:30–19:30"). A new commitment, city or bedtime applies to your current plan from that day on, without a new plan.
- **Delete a session** you started and don't want, such as an unfinished interview or a re-plan you abandoned: click the **🗑** at the top of the session, hover over it in the sidebar and click its **🗑**, or use the **Sessions** page. Only the conversation goes. Anything the coach already saved stays: what you told it (in your life map), adopted plans, lessons and if-then plans. A proposed plan you never adopted goes with the session. While the coach is still replying, wait for the reply to finish first.
- **Sessions** lists every conversation, with where each one stands.

---

## Prayer times (optional)

LifeHarness can plan your day around the five daily prayers.
- **Turning it on:** the coach asks during the interview whether any religious or spiritual practice should anchor your schedule. You can also switch it on yourself under **Settings → Prayer times**.
- **Setup:** enter your **city** and **country**, click **Find**, then choose the **calculation method** and the **Asr** convention (Standard or Hanafi).

What it does:
- **Anchors:** prayers become fixed points in your week, and blocks can follow them ("Quran right after Fajr").
- **Sleep:** your bedtime and wake-up can be set relative to a prayer, e.g. "1 hour after Isha".
- **During work or class:** a prayer that falls inside becomes a short break there. If its time window is still open afterwards, it moves to right after.
- **Fridays:** Dhuhr becomes **Jumu'ah**.

Should your local mosque or app differ by a minute or two, ask the coach to adjust ("shift Fajr by 2 minutes"). It can also change how long each prayer block is and how early it starts.

---

## Settings, themes and shortcuts

**Settings** (bottom of the sidebar, **Ctrl+,**, or **⌘,** on a Mac) holds:
- **AI models:** connect or disconnect providers, and pick the model and reasoning level.
- **Appearance:** eight themes, dark and light. The desktop window's buttons follow the theme.
- **Time:** your timezone and the first day of your week.
- **Prayer times:** see [above](#prayer-times-optional).
- **Reminders:** what to be reminded of and when, running in the background, starting at login, and a test reminder.
- **Google Calendar:** connect, sync now, disconnect (see [above](#4-the-week-and-your-phones-calendar)).
- **Data & privacy:** where your files are, with **Open** buttons in the desktop app, and **See what the AI receives**.

![Themes](docs/assets/themes.png)

| Shortcut | What it does |
|---|---|
| **Ctrl+K** | Change something by typing it |
| **Ctrl+B** | Show or hide the sidebar |
| **Ctrl+,** | Open Settings |
| **Enter** / **Shift+Enter** | Answer a question / new line |
| **1–9** | Pick an answer option |
| **Ctrl+Plus** / **Ctrl+Minus** / **Ctrl+0** | Zoom in / out / reset (desktop app) |
| Right-click | Cut, copy, paste and spelling suggestions (desktop app) |

On a Mac, use **⌘** wherever this table says **Ctrl**.

The sidebar hides itself in narrow windows; **Ctrl+B** brings it back, and LifeHarness remembers your choice.

---

## Your data and privacy

**What is stored on your computer:**
- **Your life map, plans, tracking and conversations:** plain files readable only by your user account. In the desktop app they're in `~/.config/LifeHarness/data` on Linux, `%APPDATA%\LifeHarness\data` on Windows and `~/Library/Application Support/LifeHarness/data` on macOS (**File → Open data folder**); in browser mode, in the project's `data/` folder.
- **Your sign-ins and API keys:** in `auth.json` in the same `LifeHarness` folder, readable only by you, and never shown in the app. Disconnecting a provider removes its key.
- **While Claude Code works:** it reads a copy of the coaching prompt, which includes your life map and plan, from a private folder inside that same `LifeHarness` folder. The copy is deleted when the run ends, and the app clears any leftovers when it starts.

**What leaves it:**
- **The coach:** when you talk to the coach, the conversation, your life map, your plan and a summary of what you tracked (the week's report in a review, patterns in your marks, the numbers you logged) go to the AI provider you chose. To read exactly what it would get now, click **Settings → Data & privacy → See what the AI receives**.
- **The command bar:** what you type goes to that provider only when LifeHarness can't work it out itself and you choose to ask the AI. The current date and time, the next 14 days of your schedule, and measured goal names, IDs and units go with it.
- **Prayer times:** the city you type is looked up once on OpenStreetMap, and coordinates are kept to about 1 km.
- **Google Calendar, only if you connect it:** for the next 14 days, your blocks and the appointments you add to a day (title, time, note and if-then plan), your deadlines (title, date, time and note) and, with prayer reminders on, prayer times go to the "LifeHarness" calendar in your Google account. The client secret and Google's tokens are stored in `google-calendar.json` beside `auth.json`, readable only by you, and never shown in the app.

**What doesn't happen:** LifeHarness has no server of its own online and no analytics. The only thing it sends in the background is the Google Calendar sync, if you connect it. The part of it that runs on your computer only answers your computer.

**Backups and deleting:**
- **Back up:** copy the data folder.
- **Start fresh:** quit LifeHarness and delete the data folder.
- **Delete one conversation:** the 🗑 on the session, in the sidebar, or on the Sessions page.

---

## Troubleshooting

| Problem | What to do |
|---|---|
| "No AI model is connected" | Connect one in **Settings → AI models** (see [above](#first-run-connect-an-ai-model)). Your session waits and continues once you do. |
| "Claude Code isn't signed in" | In a terminal, run `claude auth login`, then click **Retry**. |
| "Claude Code isn't installed", or Claude won't connect | Install it ([guide](https://code.claude.com/docs/en/setup)) and check that `claude --version` works in a terminal (on Windows, PowerShell), then **Check again**. LifeHarness looks in your PATH and in usual places like `~/.local/bin`. On Windows it finds Anthropic's installer, WinGet, Scoop, Bun and npm installs. On a Mac it also finds Homebrew and npm installs, even when LifeHarness is opened from the Dock. |
| "…usage limit is reached" | Your plan's or account's limit for now. The message says when it resets; you can also switch model in Settings. |
| "…rejected that key" | Copy the whole key again, with no spaces. Check that your provider account has billing or credit set up. |
| ChatGPT sign-in says its port is in use | Another sign-in (for example the Codex CLI) is using it: close that, then try again. |
| The browser doesn't return to LifeHarness after signing in | Copy the address the browser ends on and paste it into the box LifeHarness shows. |
| The AppImage doesn't start | Run it with `--no-sandbox`, or install the `.deb` instead. |
| Windows won't run the installer | SmartScreen blocks unsigned installers at first: click **More info → Run anyway**. |
| macOS: "Apple could not verify LifeHarness…" | It isn't notarized yet. Go to **System Settings → Privacy & Security → Open Anyway**; you only do this once. |
| macOS: "LifeHarness is damaged and can't be opened" | macOS rejected the downloaded copy. In Terminal, run `xattr -dr com.apple.quarantine /Applications/LifeHarness.app`, then open LifeHarness again. |
| No notifications | Check **Settings → Reminders** and your system's Do Not Disturb. On Windows, install with the setup `.exe` (the test zip can't show notifications). On Linux, the tray icon needs your desktop's tray (AppIndicator) support, which Ubuntu has. On a Mac, allow LifeHarness in **System Settings → Notifications**. If it isn't listed there, macOS won't let this unsigned copy notify; use Google Calendar sync or Apple Calendar instead. |
| Closing the window doesn't quit | That keeps reminders coming. Quit from the tray icon (the menu bar on a Mac), with **File → Quit** or **⌘Q**, or turn off **Settings → Reminders → Background**. |
| Google: "Google hasn't verified this app" | Expected for your own client. Click **Advanced → Go to LifeHarness**. |
| Google: the connection ends after a week | Your Google project is still in **Testing**: under **Google Auth Platform → Audience**, click **Publish app**, then connect again. |
| Google: "Calendar API has not been used in project…" | Enable the **Google Calendar API** in that Google Cloud project, wait a minute, then **Sync now**. |
| The app seems stuck | It restarts its own engine if it crashes. If not, quit and reopen. Logs are under **File → Open logs folder** (`~/.config/LifeHarness/logs`, `%APPDATA%\LifeHarness\logs` on Windows, `~/Library/Application Support/LifeHarness/logs` on macOS). |
| A session stopped halfway | Click **Continue** or **Retry** under the conversation. Nothing you answered is lost. |

**Still stuck, or found a bug?** Open an issue on [GitHub](https://github.com/eOvic/LifeHarness/issues), saying what you did and what you saw. Leave out personal details: your plans and conversations stay on your computer unless you paste them.
