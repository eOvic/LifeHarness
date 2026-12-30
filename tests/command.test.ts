// The command bar's grammar: what everyday phrases turn into, without an AI.
import { describe, expect, it } from "vitest";
import { findDate, findTime, matchBlocks, parseCommand, type Command, type CommandContext } from "@/src/core/command";
import { buildWeek } from "@/src/core/scheduler";
import { addDays, dayOf, fmt } from "@/src/core/time";
import type { BlockSpec, Profile } from "@/src/core/types";

const TODAY = "2026-12-30"; // a Wednesday
const profile: Profile = {
  timezone: "Africa/Cairo",
  weekStart: "mon",
  location: { city: "Cairo", lat: 30.04, lon: 31.24 },
  faith: { enabled: true, prayers: { method: "Egyptian" } },
  sleep: { bed: "22:30", wake: "04:30" },
  fixed: [{ id: "class", title: "Chemistry lecture", days: ["thu"], start: "10:00", end: "12:00", category: "class" }],
};
const blocks: BlockSpec[] = [
  { id: "code", title: "Coding: neural networks", category: "deep", durationMin: 90, earliest: "09:00", core: true },
  { id: "read", title: "Reading", category: "learn", durationMin: 60, after: { ref: "asr" } },
  { id: "new", title: "Quran: new page", category: "faith", durationMin: 30, after: { ref: "fajr" }, core: true },
  { id: "old", title: "Quran: revision", category: "faith", durationMin: 20, after: { ref: "maghrib" } },
  { id: "gym", title: "Gym", category: "health", durationMin: 45, days: ["fri"], earliest: "16:00" },
];
const week = (d: string) => buildWeek({ snapshot: profile, plan: { version: 1, blocks } }, d).days;
const c: CommandContext = {
  today: TODAY,
  nowMin: 8 * 60,
  weekStart: "mon",
  days: [...week("2026-12-28"), ...week("2027-01-04"), ...week("2027-01-11")].filter((d) => d.date >= TODAY),
  measured: [
    { id: "pages", title: "Memorize 10 pages", unit: "pages" },
    { id: "book", title: "Read two books", unit: "pages" },
    { id: "km", title: "Run a 10K", unit: "km" },
  ],
};
const prayer = (name: string, date = TODAY) => c.days.find((d) => d.date === date)!.blocks.find((b) => b.key === `prayer:${name}`)!;
/** A command in short, so a table of phrases stays readable. */
const short = (x: Command): string => {
  if (x.kind === "day") {
    const a = x.action;
    const d = "date" in a ? a.date.slice(5) : "";
    const until = "until" in a && a.until ? `..${a.until.slice(5)}` : "";
    if (a.do === "add") return `add ${a.title} | ${d} ${fmt(a.start)}-${fmt(a.end)}`;
    if (a.do === "move") return `move ${a.key.slice(6)} ${d}${a.toDate ? ` to ${a.toDate.slice(5)}` : ""} ${fmt(a.start)}${a.end != null ? `-${fmt(a.end)}` : ""}${a.every ? " every" : ""}`;
    if (a.do === "drop") return `drop ${a.key.slice(6)} ${d}${until}`;
    if (a.do === "size") return `size ${a.size} ${d}`;
    if (a.do === "rescue") return `rescue ${a.energy}`;
    return `${a.do} ${d}${until}`;
  }
  if (x.kind === "mark") return `mark ${x.key.slice(6)} ${x.status}`;
  if (x.kind === "progress") return `progress ${x.goalId} ${x.amount} ${x.date.slice(5)}`;
  if (x.kind === "deadline") return `deadline ${x.title} ${x.date.slice(5)}${x.time ? ` ${x.time}` : ""}`;
  if (x.kind === "task") return `task ${x.title}`;
  return x.kind;
};
const run = (s: string) => {
  const p = parseCommand(s, c);
  return p.commands.map(short).join(" / ") || (p.problem ? `problem: ${p.problem}` : "-");
};

describe("the command bar understands", () => {
  const readLen = 60;
  const table: [string, string][] = [
    // appointments
    ["I have a dentist appointment tomorrow at 15:00", "add Dentist appointment | 12-31 15:00-16:00"],
    ["Dentist Thursday 15:00", "add Dentist | 12-31 15:00-16:00"],
    ["call with Sara today 3pm for 30 min", "add Call with Sara | 12-30 15:00-15:30"],
    ["physics exam on 13 January 16:30-18:30", "add Physics exam | 01-13 16:30-18:30"],
    ["lunch with family friday from 13:00 to 14:30", "add Lunch with family | 01-01 13:00-14:30"],
    ["Meeting at 5", "add Meeting | 12-30 17:00-18:00"],
    ["busy tomorrow from 2 to 4", "add Busy | 12-31 14:00-16:00"],
    // letting go
    ["no coding today", "drop code 12-30"],
    ["skip reading tomorrow", "drop read 12-31"],
    ["Pause reading until Sunday", "drop read 12-30..01-02"],
    ["pause reading for 3 days", "drop read 12-30..01-01"],
    ["pause coding from monday to wednesday", "drop code 01-04..01-06"],
    ["cancel chemistry lecture tomorrow", "drop class 12-31"],
    ["skip gym this week", "drop gym 12-30..01-03"],
    // moving
    ["Move today's coding session after Asr", `move code 12-30 ${fmt(prayer("asr").end)}`],
    ["move coding before maghrib", `move code 12-30 ${fmt(prayer("maghrib").start - 90)}`],
    ["move reading to 20:00", "move read 12-30 20:00"],
    ["move coding to 10 for 45 min", "move code 12-30 10:00-10:45"],
    ["move coding to tomorrow", "move code 12-30 to 12-31 09:00"],
    ["move coding to friday at 14:00", "move code 12-30 to 01-01 14:00"],
    ["move gym to 18:00 friday", "move gym 01-01 18:00"],
    ["move coding to 10:30 every week", "move code 12-30 10:30 every"],
    ["coding 30 min later", "move code 12-30 09:30"],
    ["make coding 30 min", "move code 12-30 09:00-09:30"],
    ["shorten reading to half an hour tomorrow", "RESIZE"],
    // whole days
    ["Give me a lighter day", "size min 12-30"],
    ["lighter day tomorrow", "size min 12-31"],
    ["I'm travelling next week", "clear 01-04..01-10"],
    ["day off friday", "clear 01-01"],
    ["clear tomorrow", "clear 12-31"],
    ["rescue my day", "rescue normal"],
    ["I overslept", "rescue normal"],
    ["I'm exhausted", "rescue low"],
    ["back to the plan", "reset 12-30"],
    // what was done
    ["I finished 20 pages today", "progress pages 20 12-30 / progress book 20 12-30"],
    ["I read 20 pages of my book", "progress book 20 12-30"],
    ["ran 5.5 km yesterday", "progress km 5.5 12-29"],
    ["done coding", "mark code done"],
    ["coding done", "mark code done"],
    ["half of reading", "mark read half"],
    ["I skipped the reading", "mark read skip"],
    ["finished quran", "mark new done / mark old done"],
    ["finished quran revision", "mark old done"],
    // the rest
    ["What should I do right now?", "now"],
    ["undo", "undo"],
    ["Statistics homework due friday", "deadline Statistics homework 01-01"],
    ["deadline: scholarship application 20 January", "deadline Scholarship application 01-20"],
    ["every day: drink water", "task Drink water"],
    ["pray Duha every day", "task Pray Duha"],
  ];
  it.each(table)("%s", (phrase, want) => {
    const read = c.days[1].blocks.find((b) => b.key === "block:read")!;
    expect(run(phrase)).toBe(want === "RESIZE" ? `move read 12-31 ${fmt(read.start)}-${fmt(read.start + readLen / 2)}` : want);
  });

  it("says what's missing, or leaves it to the AI, instead of guessing", () => {
    expect(run("skip yoga")).toBe("problem: Nothing called “yoga” today.");
    expect(run("move yoga to 10:00")).toMatch(/^problem/);
    expect(run("skip gym today")).toMatch(/^problem/); // it's on Friday
    expect(run("move fajr to 10:00")).toMatch(/^problem/); // prayers aren't moved
    for (const s of ["", "   ", "hello", "how do I become more disciplined", "rebuild everything around my new job", "swap coding and reading", "💥".repeat(50), "a".repeat(5000)]) expect(run(s), s.slice(0, 30)).toBe("-");
  });
});

describe("dates and times", () => {
  const on = (s: string, today = TODAY) => findDate(s, { today, weekStart: "mon" })?.value;
  it("reads dates forward, never into the past", () => {
    expect(on("in 3 days")?.date).toBe("2027-01-02");
    expect(on("wednesday")?.date).toBe(TODAY);
    expect(on("next wednesday")?.date).toBe("2027-01-06");
    expect(on("5 december")?.date).toBe("2027-12-05");
    expect(on("this weekend")).toEqual({ date: "2027-01-02", until: "2027-01-03" });
    expect(on("31 february")).toBeUndefined();
    expect(on("2026-02-31")).toBeUndefined();
    for (let i = 0; i < 7; i++) {
      const t = addDays(TODAY, i);
      for (const d of ["monday", "sunday", "fri"]) {
        const got = on(d, t)!.date;
        expect(got >= t && got < addDays(t, 7) && d.startsWith(dayOf(got))).toBe(true);
      }
    }
  });
  it("reads clock times", () => {
    const at = (s: string) => findTime(s)?.value;
    expect(at("at 15:00")).toEqual({ start: 900 });
    expect(at("15h30")).toEqual({ start: 930 });
    expect(at("12am")).toEqual({ start: 0 });
    expect(at("noon")).toEqual({ start: 720 });
    expect(at("9:00-10:30")).toEqual({ start: 540, end: 630 });
    expect(at("9am to 11am")).toEqual({ start: 540, end: 660 });
    expect(at("25:00")).toBeUndefined();
    expect(at("20 pages")).toBeUndefined();
  });
});

describe("finding a block by name", () => {
  const today = c.days[0].blocks;
  const names = (s: string) => matchBlocks(s, today).map((b) => b.title);
  it("by part of its title and by word forms, and both when it could be either", () => {
    expect(names("code")).toEqual(["Coding: neural networks"]);
    expect(names("the reading session")).toEqual(["Reading"]);
    expect(names("quran")).toHaveLength(2);
    expect(names("new page")).toEqual(["Quran: new page"]);
    expect(names("piano")).toEqual([]);
  });
});
