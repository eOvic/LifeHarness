// The tray as a control surface and the notification buttons, end to end in the desktop shell.
// Notifications are captured inside the app (nothing pops up); tray menus are read from the shell.
// Checks: the tray menu shows the block under way and starts focus from it; a focus session's
// "time's up" notification has Done / Half / +5 buttons, and pressing Half marks the block and ends
// the session; the page's own IPC still works with the sender check.
//   Dev:      LIFEHARNESS_DATA_DIR=<demo copy> npm run dev   (then)
//             npx tsx scripts/qa-focus.ts --dev http://127.0.0.1:3210 --data <same demo copy>
//   Packaged: npx tsx scripts/qa-focus.ts --exe dist-desktop/linux-unpacked/lifeharness --data <demo copy>
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright-core";
import { webKey } from "./web-key";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const exe = arg("--exe");
const dev = arg("--dev");
const data = arg("--data");
if ((!exe && !dev) || !data) {
  console.error("usage: npx tsx scripts/qa-focus.ts (--exe <packaged app> | --dev <next dev url>) --data <demo data copy>");
  process.exit(2);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const lines: string[] = [];
let failed = false;
const check = (ok: boolean, what: string, detail = "") => {
  lines.push(`${ok ? "✓" : "✗"} ${what}${detail ? `: ${detail}` : ""}`);
  if (!ok) failed = true;
};

const config = fs.mkdtempSync(path.join(os.tmpdir(), "lh-qa-focus-config-"));
const electronBin = exe ?? path.join(process.cwd(), "node_modules", "electron", "dist", process.platform === "win32" ? "electron.exe" : "electron");
const app = await electron.launch({
  executablePath: electronBin,
  args: [...(exe ? [] : [path.join(process.cwd(), "electron", "main.cjs")]), ...(process.platform === "linux" ? ["--no-sandbox"] : [])],
  env: { ...process.env, LIFEHARNESS_DATA_DIR: data, XDG_CONFIG_HOME: config, ...(dev ? { LIFEHARNESS_DEV_URL: dev, LIFEHARNESS_DEV_SECRET: webKey(data) } : {}) } as Record<string, string>,
  timeout: 60_000,
});
try {
  const page = await app.firstWindow();
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:\d+\//, { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  // Capture notifications and tray menus in the main process.
  await app.evaluate(({ Notification, Tray }) => {
    const g = globalThis as unknown as { __shown: Electron.Notification[]; __menu: Electron.Menu | null };
    g.__shown = [];
    g.__menu = null;
    Notification.prototype.show = function (this: Electron.Notification) {
      g.__shown.push(this);
    };
    const set = Tray.prototype.setContextMenu;
    Tray.prototype.setContextMenu = function (this: Electron.Tray, m: Electron.Menu | null) {
      g.__menu = m;
      return set.call(this, m);
    };
  });
  const api = <T>(p: string, body?: object) =>
    page.evaluate(
      async ([p, body]) => {
        const r = await fetch(p as string, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
        return r.json();
      },
      [p, body] as const,
    ) as Promise<T>;
  const refreshShell = () => page.evaluate(() => (window as unknown as { lifeharness: { refreshShell: () => void } }).lifeharness.refreshShell());
  const menu = () => app.evaluate(() => ((globalThis as unknown as { __menu: Electron.Menu | null }).__menu?.items ?? []).map((i) => i.label));
  const clickMenu = (label: string) =>
    app.evaluate((_e, label) => {
      const item = (globalThis as unknown as { __menu: Electron.Menu }).__menu.items.find((i) => i.label.startsWith(label));
      if (!item) return false;
      item.click();
      return true;
    }, label);
  type Now = { date: string; nowMin: number; current: { key: string; title: string; tracked: boolean; mark: string | null } | null; focus: { key: string; endsAt: string } | null };

  // Free the block under way so it can be focused.
  const now0 = await api<Now>("/api/now");
  if (now0.focus) await api("/api/focus", { action: "stop", status: null });
  if (now0.current?.mark) await api("/api/track", { date: now0.date, key: now0.current.key, status: null });
  // Nothing to focus on at this hour? Add something to today: the check works at any time of day.
  if (!now0.current?.tracked) await api("/api/day", { apply: true, action: { do: "add", date: now0.date, title: "Something to focus on", start: Math.max(0, now0.nowMin - 10), end: Math.min(1440, now0.nowMin + 60), tracked: true } });
  const cur = (await api<Now>("/api/now")).current;
  check(!!cur?.tracked, "a tracked block is under way in the demo day", cur ? cur.title : "none");

  // 1) The tray menu shows it (the page's refreshShell reaches the shell: the IPC sender check lets our page through).
  await refreshShell();
  let labels: string[] = [];
  for (let i = 0; i < 20 && !labels.some((l) => l.startsWith("▶ Start focus")); i++) {
    await sleep(500);
    labels = await menu();
  }
  check(labels.some((l) => l.startsWith(`Now: ${cur?.title}`)), "the tray menu shows the block under way", labels.find((l) => l.startsWith("Now:")) ?? labels.join(" | "));
  check(labels.includes("▶ Start focus") && labels.includes("Mark"), "the tray menu offers Start focus and Mark");

  // 2) Start focus from the tray.
  check(await clickMenu("▶ Start focus"), "clicking Start focus in the tray");
  await sleep(1500);
  const now1 = await api<Now>("/api/now");
  check(now1.focus?.key === cur?.key, "a focus session runs on that block", now1.focus ? `until ${now1.focus.endsAt}` : "none");
  await refreshShell();
  await sleep(1500);
  labels = await menu();
  check(labels.some((l) => l.startsWith("Focus: ")) && labels.includes("Stop and mark"), "the tray menu now shows the countdown and Stop and mark", labels.find((l) => l.startsWith("Focus:")) ?? "");

  // 3) Time's up: bring the session's end to ~20 s from now, and let the shell show its notification.
  const f = path.join(data, "focus.json");
  const session = JSON.parse(fs.readFileSync(f, "utf8"));
  fs.writeFileSync(f, JSON.stringify({ ...session, endsAt: new Date(Date.now() + 20_000).toISOString() }));
  await refreshShell();
  type Shown = { title: string; actions: string[] };
  let got: Shown | undefined;
  for (let i = 0; i < 60 && !got; i++) {
    await sleep(1000);
    got = ((await app.evaluate(() => (globalThis as unknown as { __shown: Electron.Notification[] }).__shown.map((n) => ({ title: n.title, actions: n.actions.map((a) => a.text ?? "") })))) as Shown[]).find((n) =>
      n.title.startsWith("Time's up"),
    );
  }
  check(!!got, "the shell shows \"Time's up\" when the focus session ends", got?.title ?? "never shown");
  const wantButtons = process.platform === "darwin" ? [] : ["✓ Done", "½ Half", "+5 min"];
  check(JSON.stringify(got?.actions) === JSON.stringify(wantButtons), "with the buttons", (got?.actions ?? []).join(" · ") || "(none: macOS without signing)");

  // 4) Press "½ Half" on it: the block is marked half and the session ends.
  if (got && wantButtons.length) {
    await app.evaluate(() => {
      const n = (globalThis as unknown as { __shown: Electron.Notification[] }).__shown.find((x) => x.title.startsWith("Time's up"))!;
      n.emit("action", { actionIndex: 1, selectionIndex: -1 }, 1);
    });
    await sleep(1500);
    const now2 = await api<Now & { current: { mark: string | null } }>("/api/now");
    check(now2.focus === null, "pressing a button ends the focus session");
    const t = await api<{ marks: Record<string, Record<string, { status: string }>> }>("/api/schedule");
    check(t.marks[now1.date]?.[cur!.key]?.status === "half", "and marks the block half", t.marks[now1.date]?.[cur!.key]?.status ?? "unmarked");
  }
} catch (err) {
  check(false, "the run", (err as Error).message.split("\n")[0]);
} finally {
  await app.close().catch(() => {});
  fs.rmSync(config, { recursive: true, force: true });
}
console.log(lines.join("\n"));
process.exit(failed ? 1 : 0);
