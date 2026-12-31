// The day in the browser: demo and quick start on an empty install; then, on demo data, Rescue my day,
// a lighter day, undo, the command bar, dragging on the Week page (one day and every week), the review
// of the week on screen, goal amounts. Writes to scratch data only. No AI and no network.
//   npx tsx scripts/qa-day.ts --url http://127.0.0.1:3210 --data <demo data copy> --empty-url http://127.0.0.1:3211 --empty-data <empty folder> [--shots <folder>]
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { keyHeaders } from "./web-key";

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const [url, data, emptyUrl, emptyData, shots] = ["--url", "--data", "--empty-url", "--empty-data", "--shots"].map(arg);
if (!url || !data) {
  console.error("usage: npx tsx scripts/qa-day.ts --url <server> --data <demo copy> [--empty-url <server> --empty-data <folder>] [--shots <folder>]");
  process.exit(2);
}
let failed = 0;
const check = (ok: unknown, what: string, detail: unknown = "") => {
  console.log(`${ok ? "✓" : "✗"} ${what}${ok || detail === "" ? "" : `: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  if (!ok) failed++;
};
const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", args: ["--disable-background-networking"] });
const open = async (origin: string, dir: string, size = { width: 1360, height: 860 }) => {
  const page = await browser.newPage({ viewport: size, ...keyHeaders(dir) });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => check(false, "no page errors", e.message.slice(0, 200)));
  page.on("console", (m) => m.type() === "error" && !/409|400|404/.test(m.text()) && check(false, "no console errors", m.text().slice(0, 200)));
  await page.route("**/*", (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
  return page;
};
const shot = async (page: Page, name: string) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });
const el = (page: Page, name: string) => page.locator(`[data-lh="${name}"]`);
const read = (dir: string, f: string) => (fs.existsSync(path.join(dir, f)) ? JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) : null);

try {
  if (emptyUrl && emptyData) {
    const page = await open(emptyUrl, emptyData);
    await page.goto(`${emptyUrl}/start`, { waitUntil: "networkidle" });
    await shot(page, "start");
    await el(page, "start-demo").first().click();
    await page.waitForURL(/\/demo/);
    await page.waitForLoadState("networkidle");
    await shot(page, "demo");
    const realFiles = () => ["profile", "plans", "tracking", "day-changes", "undo"].map((n) => read(emptyData, `${n}.json`));
    const beforeDemo = JSON.stringify(realFiles());
    await page.keyboard.press("Control+k");
    await page.keyboard.press("Control+b");
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("lh:command", { detail: "every day: drink water" })));
    await page.getByRole("tab", { name: "Today, 14:30" }).click();
    check(!(await el(page, "command").count()) && !(await page.getByText("Change something…").count()), "demo shortcuts and sidebar cannot reach the real command bar");
    await el(page, "demo-rescue").getByRole("button", { name: /^Low/ }).click();
    await el(page, "demo-rescue").getByRole("button", { name: "Use this day" }).click();
    await page.locator('[aria-label^="Mark "] button').first().click();
    await page.reload({ waitUntil: "networkidle" });
    check(beforeDemo === JSON.stringify(realFiles()) && realFiles().every((x) => x == null), "demo rescue, marks and shortcuts write no real profile, plan or marks");
    await page.goto(`${emptyUrl}/start`, { waitUntil: "networkidle" });
    await el(page, "start-quick").first().click();
    await page.waitForTimeout(400);
    await shot(page, "quick");
    await page.getByPlaceholder("Study for my exam").fill("Practise guitar");
    await el(page, "quick-preview").click();
    await el(page, "quick-adopt").waitFor();
    check(read(emptyData, "plans.json") == null, "the Quick start preview writes nothing");
    await shot(page, "quick-preview");
    await el(page, "quick-adopt").dblclick();
    await page.waitForURL(/\/today/);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    const plans = read(emptyData, "plans.json") as { version: number; blocks: { title: string }[] }[];
    check(plans?.length === 1 && plans[0].blocks.some((b) => b.title === "Practise guitar"), "Quick start adopts one plan, even on a double click", plans?.map((p) => p.version));
    check((await el(page, "catchup-open").count()) === 0, "a plan adopted now asks nothing about earlier today");
    await shot(page, "quick-today");
  }

  const page = await open(url, data);
  await page.goto(`${url}/today`, { waitUntil: "networkidle" });
  await shot(page, "today");
  const today = (await page.evaluate(async () => (await (await fetch("/api/now")).json()).date)) as string;
  const changes = () => read(data, "day-changes.json") ?? {};

  // Lighter day, then undo from the toast.
  if (await el(page, "day-lighter").count()) {
    await el(page, "day-lighter").click();
    await el(page, "undo").waitFor();
    check(Object.keys(changes()).includes(today), "a lighter day is saved for today only", changes());
    await el(page, "undo").click();
    await page.getByText(/^Undone/).waitFor();
    check(!changes()[today], "undo takes it back", changes());
  } else console.log("· nothing left today to lighten");

  // Rescue my day.
  if (await el(page, "rescue-open").count()) {
    await el(page, "rescue-open").click();
    await el(page, "rescue").getByRole("tab", { name: "Low" }).click();
    await page.waitForTimeout(700);
    await shot(page, "rescue");
    check(!changes()[today], "the rescue preview saves nothing", changes());
    const apply = el(page, "rescue-apply");
    if (await apply.isEnabled()) {
      await apply.click();
      await el(page, "undo").waitFor();
      check(changes()[today], "the rescued day is saved");
      await shot(page, "today-rescued");
      await el(page, "undo").click();
      await page.getByText(/^Undone/).waitFor();
    } else await page.keyboard.press("Escape");
  } else console.log("· nothing left today to rescue");

  // A focus session left over from yesterday: it has controls, and doesn't block today.
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  fs.writeFileSync(path.join(data, "focus.json"), JSON.stringify({ id: "left-over", date: yesterday, key: "block:board-study", title: "Board exam study", startedAt: `${yesterday}T04:00:00Z`, endsAt: `${yesterday}T05:00:00Z` }));
  await page.reload({ waitUntil: "networkidle" });
  await el(page, "focus-detached").waitFor();
  await shot(page, "focus-left-over");
  await el(page, "focus-detached").locator('[data-lh="focus-end"]').click();
  await el(page, "focus-detached").waitFor({ state: "detached" });
  check(read(data, "focus.json") == null, "a focus session left over from yesterday can be ended");

  // Count something: 20 of 100 pages.
  await el(page, "outcome-add").first().click();
  await shot(page, "outcome-form");
  const goal = (await page.evaluate(async () => (await (await fetch("/api/outcomes")).json()).choices[0]?.id)) as string;
  await page.evaluate(async (goalId) => fetch("/api/outcomes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ target: { goalId, target: 100, unit: "pages" } }) }), goal);
  await page.reload({ waitUntil: "networkidle" });
  await page.keyboard.press("Control+k");
  await el(page, "command-input").fill("I read 20 pages");
  await el(page, "command-row").filter({ hasText: "Log 20 pages" }).first().waitFor();
  await page.keyboard.press("Enter");
  await el(page, "toast").filter({ hasText: "Logged 20" }).waitFor();
  await page.waitForTimeout(400);
  check((read(data, "tracking.json") ?? {})[today]?.[`goal:${goal}`]?.amount === 20, "“I read 20 pages” is logged on the goal");
  await shot(page, "today-outcome");

  // The command bar, by keyboard only.
  await page.keyboard.press("Control+k");
  await el(page, "command-input").fill("dentist tomorrow at 15:00");
  await el(page, "command-row").filter({ hasText: "Dentist" }).first().waitFor();
  await shot(page, "command");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // an impatient second one
  await el(page, "toast").filter({ hasText: "Dentist" }).waitFor();
  const added = Object.values(changes() as Record<string, { added?: { title: string; start: number }[] }>).flatMap((c) => c.added ?? []);
  check(added.length === 1 && added[0].title === "Dentist" && added[0].start === 900, "“dentist tomorrow at 15:00” adds it, once", added);
  await page.keyboard.press("Control+k");
  await el(page, "command-input").fill("what should I do now?");
  await el(page, "command-answer").waitFor();
  check((await el(page, "command-answer").innerText()).length > 10, "“what should I do now?” answers");
  let requests = 0;
  let two: object[] | null = null;
  await page.route("**/api/command", (r) => {
    if (r.request().postDataJSON()?.ask !== true) return r.continue();
    requests++;
    if (!two) return r.fulfill({ json: { choices: [], problem: "Intercepted locally by QA." } });
    // What a model would answer, through the server's own checks: two changes, one with a time nobody wrote.
    return r.continue({ postData: JSON.stringify({ text: r.request().postDataJSON().text, again: two }) });
  });
  await el(page, "command-input").fill("help me find a new job that suits me");
  const ask = el(page, "command-row").filter({ hasText: "Ask the AI" });
  await ask.waitFor();
  await ask.hover();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForLoadState("networkidle");
  check(requests === 0 && (await ask.innerText()).includes("measured goal"), "plain Enter cannot ask the AI; the button discloses goal data");
  await page.keyboard.press("Tab");
  check(await ask.evaluate((b) => b === document.activeElement), "the AI button can be selected explicitly by keyboard");
  await page.keyboard.press("Enter");
  await page.getByText("Intercepted locally by QA.").waitFor();
  check(requests === 1, "explicit activation asks once (intercepted before the server)");
  // Two suggestions: each is its own change, and what wasn't said is pointed out.
  const later = new Date(Date.parse(`${today}T00:00:00Z`) + 3 * 864e5).toISOString().slice(0, 10);
  const visit = (title: string, start: string, end: string) => ({ kind: "day", action: { do: "add", date: later, title, start, end } });
  two = [visit("Plumber", "11:00", "11:30"), visit("Call the bank", "12:00", "12:30")];
  await el(page, "command-input").fill("get the plumber round at 11:00 and sort out the bank sometime");
  await ask.waitFor();
  await ask.click();
  await page.getByText("Each one is a separate change").waitFor();
  const warned = await el(page, "command-check").allInnerTexts();
  check(warned.length === 1 && warned[0].includes("12:00"), "only the time nobody wrote is pointed out", warned);
  await shot(page, "command-ai");
  const count = () => Object.values(changes() as Record<string, { added?: { title: string }[] }>).flatMap((c) => c.added ?? []).filter((a) => /Plumber|bank/.test(a.title)).length;
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter"); // an impatient second one must not take the next suggestion
  await el(page, "command-row").filter({ hasText: "Plumber" }).waitFor({ state: "detached" });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  check(count() === 1 && (await el(page, "command-row").filter({ hasText: "Call the bank" }).count()) === 1, "doing one leaves the other to confirm", count());
  await el(page, "command-row").filter({ hasText: "Call the bank" }).click();
  await el(page, "command").waitFor({ state: "detached" });
  check(count() === 2 && requests === 2, "both done, the AI asked once for them", { count: count(), requests });
  two = null;
  await page.keyboard.press("Control+k");
  await page.keyboard.press("Escape");
  check((await el(page, "command").count()) === 0, "Escape closes it");

  // Drag on the Week page: next week, so every day can change.
  await page.goto(`${url}/week`, { waitUntil: "networkidle" });
  await page.getByTitle("Next week").click();
  await page.waitForTimeout(500);
  await shot(page, "week");
  type W = { days: { date: string; blocks: { key: string; source: string; start: number; end: number }[] }[] };
  const week = async (start: string) => (await page.evaluate(async (s) => (await fetch(`/api/schedule?start=${s}`)).json(), start)) as W;
  const first = (await page.locator("[data-date]").first().getAttribute("data-date"))!;
  const w0 = await week(first);
  const from = w0.days.find((d) => d.blocks.some((b) => b.source === "block" && b.end - b.start >= 45))!;
  const block = from.blocks.find((b) => b.source === "block" && b.end - b.start >= 45)!;
  const at = async (date: string, key: string) => page.locator(`[data-date="${date}"] [data-key="${key}"]`).first();
  const drag = async (dy: number, edge = false) => {
    const target = await at(from.date, block.key);
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, edge ? box.y + box.height - 3 : box.y + 12];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy / 2, { steps: 4 });
    await page.mouse.move(x, y + dy, { steps: 4 });
  };
  await drag(33);
  await shot(page, "dragging");
  check((await el(page, "drag-ghost").count()) === 1, "dragging shows where it would land");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  check((await el(page, "move-dialog").count()) === 0, "Escape cancels a drag");
  await drag(-22, true);
  await page.mouse.up();
  await el(page, "move-dialog").waitFor();
  await page.waitForTimeout(500);
  await shot(page, "move-dialog");
  await el(page, "move-apply").click();
  await el(page, "toast").filter({ hasText: "Changed" }).waitFor();
  const w1 = await week(first);
  const now = w1.days.find((d) => d.date === from.date)!.blocks.find((b) => b.key === block.key)!;
  check(Math.abs(block.end - now.end - 20) < 5 && now.end % 5 === 0 && now.start === block.start, "dragging the lower edge shortens it, that day only", { was: block, now });
  check(w1.days.filter((d) => d.date !== from.date).every((d) => JSON.stringify(d.blocks) === JSON.stringify(w0.days.find((x) => x.date === d.date)!.blocks)), "the other days don't change");
  await (await at(from.date, block.key)).click();
  await el(page, "block-editor").first().waitFor();
  await shot(page, "week-editor");

  // A one-off appointment made in another tab after the weekly preview must invalidate it.
  const weeklyPreview = () => page.waitForResponse((r) => {
    if (!r.url().endsWith("/api/day") || r.request().method() !== "POST" || !r.ok()) return false;
    const body = r.request().postDataJSON();
    return body.action?.every && !body.apply;
  });
  const editor = el(page, "editor-apply").first();
  const originalPreview = weeklyPreview();
  await el(page, "editor-every").first().check();
  await originalPreview;
  const inserted = await page.evaluate(async ({ date, start }) => {
    const r = await fetch("/api/day", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: { do: "add", title: "Appointment", date, start, end: start + 30 }, apply: true }) });
    return r.ok;
  }, { date: from.date, start: block.start });
  check(inserted, "added a competing appointment while the weekly preview was open");
  const refreshed = weeklyPreview();
  await editor.click();
  await page.getByText(/schedule changed.*updated preview/).first().waitFor();
  const revised = (await (await refreshed).json()).days[0].day as W["days"][number];
  const landing = revised.blocks.find((b) => b.key === block.key);
  check(landing && landing.start >= block.start + 30 && (await el(page, "block-editor").first().innerText()).includes("Exceptions"), "stale confirmation stops and shows where the block actually lands", landing);
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/day") && r.request().method() === "POST" && r.request().postDataJSON()?.apply && r.ok());
  await editor.click();
  await saved;
  const actual = (await week(first)).days.find((d) => d.date === from.date)!;
  check(JSON.stringify(actual.blocks) === JSON.stringify(revised.blocks), "the saved week matches the refreshed preview, appointment included");

  // The review on screen is the one the coach gets.
  await page.goto(`${url}/review`, { waitUntil: "networkidle" });
  await shot(page, "review");
  await page.getByTitle("Previous week").click();
  await page.waitForTimeout(500);
  const progress = el(page, "outcome-row").first().getByRole("progressbar");
  check((await progress.getAttribute("aria-valuenow")) === "0", "last week's review excludes the 20 pages just logged today");
  await el(page, "outcome-edit").first().click();
  let asked = "";
  page.once("dialog", (d) => ((asked = d.message()), void d.dismiss()));
  await el(page, "outcome-unit").first().fill("chapters");
  await el(page, "outcome-save").first().click();
  await page.waitForTimeout(300);
  const unit = (read(data, "profile.json").goals as { id: string; unit?: string }[]).find((g) => g.id === goal)?.unit;
  check(/Nothing is converted/.test(asked) && unit === "pages", "another unit is only a rename, and only when confirmed", { asked, unit });
  let sent = "";
  await page.route("**/api/chats", (r) => (r.request().method() === "POST" ? ((sent = r.request().postData() ?? ""), r.fulfill({ status: 400, json: { error: "Stopped by the check." } })) : r.continue()));
  await page.getByRole("button", { name: "Review with the coach →" }).click();
  await page.getByText("Stopped by the check.").waitFor();
  const shown = await page.evaluate(async (s) => (await (await fetch(`/api/report?start=${s}`)).json()).start, JSON.parse(sent).weekStart);
  check(shown === JSON.parse(sent).weekStart && shown < today, "the coach gets the week on screen", sent);

  for (const [name, p] of [["map", "/map"], ["settings", "/settings"]]) {
    await page.goto(url + p, { waitUntil: "networkidle" });
    await shot(page, name);
  }
  await el(page, "ai-preview-open").click();
  await page.waitForFunction(() => /Life map/.test(document.querySelector('[data-lh="ai-preview-text"]')?.textContent ?? ""));
  await shot(page, "ai-preview");
  await page.keyboard.press("Escape");
  check((await el(page, "ai-preview").count()) === 0, "what the AI receives can be read, and Escape closes it");
  // Changing the first day of the week moves nothing.
  const daysOf = async () => (await page.evaluate(async () => (await Promise.all(["", ...[7, 14].map((n) => n)].map(async (n) => { const w = await (await fetch("/api/schedule")).json(); if (!n) return w.days; const d = new Date(`${w.start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + Number(n)); return (await (await fetch(`/api/schedule?start=${d.toISOString().slice(0, 10)}`)).json()).days; }))).flat())) as W["days"];
  const inBoth = (a: W["days"], b: W["days"]) => a.filter((d) => b.some((x) => x.date === d.date)).map((d) => `${d.date} ${d.blocks.map((x) => `${x.key}@${x.start}`).join()}`);
  const before = await daysOf();
  await page.evaluate(async () => fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ weekStart: "mon" }) }));
  const after = await daysOf();
  check(JSON.stringify(inBoth(before, after)) === JSON.stringify(inBoth(after, before)), "changing the first day of the week moves nothing");
  // Narrow, like half a laptop screen.
  await page.setViewportSize({ width: 760, height: 860 });
  for (const p of ["today", "week", "review", "start"]) {
    await page.goto(`${url}/${p}`, { waitUntil: "networkidle" });
    // Any box that scrolls sideways, not only the page: the pages scroll inside their own box.
    const wide = await page.evaluate(() => Math.max(0, ...[document.documentElement, ...document.querySelectorAll("main, div")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) || e === document.documentElement).map((e) => e.scrollWidth - e.clientWidth)));
    check(wide <= 0, `${p} fits 760 px`, `${wide} px too wide`);
    await shot(page, `narrow-${p}`);
  }
} catch (e) {
  check(false, "ran to the end", (e as Error).message.slice(0, 600));
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
