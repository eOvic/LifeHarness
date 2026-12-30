// What the desktop app should remind you of in the next 36 hours. The shell polls this and shows the
// notifications (electron/main.cjs); the rules are in src/core/reminders.ts.
import { reminderSettings, remindersFor, type Reminder } from "@/src/core/reminders";
import { addDays } from "@/src/core/time";
import { clock, scheduleDays } from "@/src/server/schedule";
import { getFocus } from "@/src/server/focus";
import { getProfile, getSettings, getTracking } from "@/src/server/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const settings = reminderSettings(getSettings().reminders);
  const { today } = clock();
  const { days, tz } = scheduleDays(2); // this week and next: today and tomorrow are always in it
  const window = days.filter((d) => d.date === today || d.date === addDays(today, 1));
  const { tasks, deadlines } = getProfile();
  const items: (Reminder & { focusId?: string })[] = remindersFor(window, getTracking(), settings, tz, new Date(), undefined, { tasks, deadlines });
  // A focus session ending: ask how it went, with the mark buttons (for that session only: focusId).
  // The shell shows each id once, so the end time is part of it: after "+5 min" it asks again.
  const f = getFocus();
  if (f) items.push({ id: `focus-end:${f.id}:${f.endsAt}`, at: f.endsAt, title: `Time's up: ${f.title}`, body: "How did it go?", path: "/today", block: { date: f.date, key: f.key }, kind: "end", focusId: f.id });
  return Response.json({ items, settings });
}
