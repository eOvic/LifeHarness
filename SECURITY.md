# Security

LifeHarness keeps your life map, plans and AI sign-ins on your computer, so security problems matter.

## Reporting a problem

**Please don't report security problems in public issues.** Report them privately through GitHub: on this repository, open **Security → Report a vulnerability** ([direct link](https://github.com/eOvic/LifeHarness/security/advisories/new)).

Include what you found, how to reproduce it, and which version and system you used. You'll get an answer as soon as possible. Once a fix is released, you'll be credited if you want to be.

## Supported versions

Only the [latest release](https://github.com/eOvic/LifeHarness/releases/latest) gets security fixes. Update to it before reporting.

## How LifeHarness protects you

- **The local server answers only this computer and only LifeHarness.** It listens on 127.0.0.1, rejects other host names (DNS rebinding) and cross-site requests, and requires a secret: the desktop app sends a new one for every server it starts, and checks the server's identity with a signed challenge before trusting it; browser mode needs the key printed when it starts.
- **The window stays LifeHarness.** Sandboxed, with no Node.js access; only LifeHarness's own address loads inside it, and links to other sites ask before opening in your browser, showing the full address.
- **The AI can't escape its role.** Its text is shown as plain Markdown (no HTML, no remote images); it can only change your life map through the app's own tools, with size limits; Claude Code runs with no built-in tools (no files, no shell), and your plan's history is kept so a wrong change can be undone.
- **Your data and keys stay private.** Files are readable by you only, written atomically, kept as a copy if one can't be read, and backed up before Start fresh. Keys and sign-ins never reach the page or the logs.
- **You can see what leaves.** When you talk to the coach, the conversation, your life map, your plan and a summary of what you tracked go to the AI provider you chose. **Settings → Data & privacy → See what the AI receives** previews the coach's context. The command bar works locally unless you activate **Ask the AI**. That separate request includes your text, current date and time, the next 14 days of your schedule and measured goal names, IDs and units. LifeHarness has no server of its own online and no analytics.
- **The installed app is locked down.** Electron fuses turn off outside debugging and NODE_OPTIONS; build actions are pinned to exact commits; shipped dependencies have no known vulnerabilities at release time.

The last full review was in December 2026 (server and API, the desktop shell, the AI and Claude Code bridge, build and dependencies).

## What's in scope

Examples: another program or website reaching LifeHarness's local server; your sign-ins, API keys or life data leaking out of the app's private folder; the AI or a web page making the app do something you didn't ask for.
