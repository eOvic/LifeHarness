// The command bar's grammar: what everyday phrases turn into, without an AI.
import { describe, expect, it } from "vitest";
import { findDate, findTime, hasNumber, matchBlocks, parseCommand, timesIn, type Command, type CommandContext } from "@/src/core/command";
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
    ["did 45 min of coding", "mark code done"],
    ["I finished 3 chapters", "problem: None of your goals counts chapters yet. “Track a number for a goal” on Today adds one."],
    ["coding done", "mark code done"],
    ["half of reading", "mark read half"],
    ["I skipped the reading", "mark read skip"],
    ["finished quran", "mark new done / mark old done"],
    ["finished quran revision", "mark old done"],
    ["finished coding this morning", "mark code done"],
    ["finally finished the reading early", "mark read done"],
    ["skipped reading this afternoon", "mark read skip"],
    ["I only did half of the reading", "mark read half"],
    ["didn't get to the reading today", "mark read skip"],
    ["I read this evening", "mark read done"],
    ["read for an hour", "mark read done"],
    ["halfway through coding", "mark code half"],
    ["read 12 pgs of my book last night", "progress book 12 12-29"],
    ["ran 5k", "progress km 5 12-30"],
    ["ran 5 kilometers", "progress km 5 12-30"],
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

// Found by a reviewer trying to be misunderstood. Reading a sentence wrong is worse than not reading it.
describe("the command bar doesn't misread", () => {
  const table: [string, string][] = [
    // a length isn't a time, and evenings are in the evening
    ["study 2h tomorrow at 9:00", "add Study | 12-31 09:00-11:00"],
    ["gym class tomorrow for 1h at 18:00", "add Gym class | 12-31 18:00-19:00"],
    ["yoga tomorrow 1h30 at 18:00", "add Yoga | 12-31 18:00-19:30"],
    ["dinner tonight at 8", "add Dinner | 12-30 20:00-21:00"],
    ["dentist tomorrow at 3:30", "add Dentist | 12-31 15:30-16:30"],
    ["train tomorrow at 03:30", "add Train | 12-31 03:30-04:30"],
    ["meeting tomorrow 2-4pm", "add Meeting | 12-31 14:00-16:00"],
    ["meeting tomorrow 11-1pm", "add Meeting | 12-31 11:00-13:00"],
    ["meeting tomorrow at 15h", "add Meeting | 12-31 15:00-16:00"],
    ["meeting tomorrow 15h30", "add Meeting | 12-31 15:30-16:30"],
    // dates
    ["checkup in 2 weeks at 10:00", "add Checkup | 01-13 10:00-11:00"],
    ["checkup on the 15th at 10:00", "add Checkup | 01-15 10:00-11:00"],
    ["checkup 13/1 at 10:00", "add Checkup | 01-13 10:00-11:00"],
    ["checkup 5/6 at 10:00", "ASK"],
    ["checkup next month at 10:00", "ASK"],
    ["SAT practice tomorrow at 10:00", "add SAT practice | 12-31 10:00-11:00"],
    ["buy sun cream friday at 10:00", "add Buy sun cream | 01-01 10:00-11:00"],
    ["visit the May family saturday at 11:00", "add Visit the May family | 01-02 11:00-12:00"],
    // errands aren't about the whole day
    ["drop off the car friday at 9:00", "add Drop off the car | 01-01 09:00-10:00"],
    ["change the tyres tomorrow at 10:00", "add Change the tyres | 12-31 10:00-11:00"],
    ["stop at the pharmacy tomorrow at 10:00", "add Stop at the pharmacy | 12-31 10:00-11:00"],
    ["fix the bike tomorrow at 10:00", "add Fix the bike | 12-31 10:00-11:00"],
    ["visit my sick aunt friday at 17:00", "add Visit my sick aunt | 01-01 17:00-18:00"],
    ["empty the dishwasher tomorrow", "deadline Empty the dishwasher 12-31"],
    ["buy holiday gifts friday", "deadline Buy holiday gifts 01-01"],
    ["I had a long day", "-"],
    ["I'm not tired", "-"],
    ["clear the garage", "-"],
    // amounts
    ["ran 1,200 km", "progress km 1200 12-30"],
    ["ran 1 200 km", "progress km 1200 12-30"],
    ["ran 5,5 km", "progress km 5.5 12-30"],
    ["read 20 pages tomorrow", "problem: You can log what you did today or yesterday. For another day, use its number on that day's page."],
    ["read chapter 3 at 20:00", "add Read chapter 3 | 12-30 20:00-21:00"],
    ["ran 5 km at 7:00", "progress km 5 12-30"],
    ["wrote 5k words", "problem: None of your goals counts k yet. “Track a number for a goal” on Today adds one."],
    // a plan, a regret and another language aren't something new to add
    ["read tonight", "-"],
    ["never got round to coding today", "-"],
    ["call mum tonight", "deadline Call mum 12-30"],
    ["déplace la lecture à 19h", "problem: I only read English myself. The AI can read other languages."],
    ["موعد الطبيب غدا 15:00", "problem: I only read English myself. The AI can read other languages."],
    ["coffee with Zoë tomorrow at 15:00", "add Coffee with Zoë | 12-31 15:00-16:00"],
    // "by" is a shift, not a length
    ["push coding by 30 min", "move code 12-30 09:30"],
    ["bring coding forward by an hour", "move code 12-30 08:00"],
    ["extend coding by 30 min", "move code 12-30 09:00-11:00"],
    ["shorten coding by 30 min", "move code 12-30 09:00-10:00"],
  ];
  it.each(table)("%s", (phrase, want) => {
    if (want === "ASK") expect(run(phrase)).toMatch(/^problem: I'm not sure which day/);
    else expect(run(phrase)).toBe(want);
  });
});

describe("minutes of a block and minutes of a goal", () => {
  const guitar = { ...blocks[1], id: "guitar", title: "Practise guitar", goalId: "music" };
  const days = buildWeek({ snapshot: profile, plan: { version: 1, blocks: [...blocks, guitar] } }, "2026-12-28").days.filter((d) => d.date >= TODAY);
  const goals = [{ id: "music", title: "Play a whole song", unit: "minutes" }];
  const ask = (s: string) => parseCommand(s, { ...c, days, measured: goals }).commands.map(short).join();
  it("go on the goal the block serves; about another block, they tick it", () => {
    expect(ask("I did 30 mins of guitar")).toBe("progress music 30 12-30");
    expect(ask("practised 30 minutes")).toBe("progress music 30 12-30");
    expect(ask("I did 30 min of coding")).toBe("mark code done");
  });
});

it("a block named after a day is still today's", () => {
  const plan: BlockSpec = { id: "plan", title: "Plan tomorrow", category: "admin", durationMin: 10, earliest: "21:00" };
  const days = buildWeek({ snapshot: profile, plan: { version: 1, blocks: [...blocks, plan] } }, "2026-12-28").days.filter((d) => d.date >= TODAY);
  const ask = (s: string) => parseCommand(s, { ...c, days }).commands.map(short).join();
  expect(["finished plan tomorrow", "I skipped plan tomorrow", "plan tomorrow is half done", "skip plan tomorrow", "clear tomorrow"].map(ask)).toEqual(["mark plan done", "mark plan skip", "mark plan half", "drop plan 12-30", "clear 12-31"]);
});

it("offers the AI beside a long sentence taken as a title, not beside a plain appointment", () => {
  expect(parseCommand("the gym doesn't open until 7pm so do it then", c).guess).toBe(true);
  expect(parseCommand("dentist tomorrow at 15:00", c).guess).toBeUndefined();
});

describe("times and numbers in the person's own words", () => {
  it.each<[string, number[], number[]]>([
    ["reading at 7pm", [1140], [420]],
    ["put it at 7, then the gym", [420, 1140], [480]],
    ["la lecture à 19h, le sport à 18h30", [1140, 1110], [1080]],
    ["القراءة الساعة ١٩:٠٠", [1140], []],
    ["um 7 oder 20 Uhr", [420, 1140, 1200], []],
    ["lunch 1 to 2:30pm", [780, 870], []],
    ["at noon", [720], [0]],
    ["a bit later, after 3 chapters and 20 pages", [], [180, 900, 1200]],
  ])("%s", (text, has, hasNot) => {
    const got = timesIn(text);
    for (const t of has) expect(got.has(t), fmt(t)).toBe(true);
    for (const t of hasNot) expect(got.has(t), fmt(t)).toBe(false);
  });
  it("numbers", () => {
    for (const [s, n] of [["1,200 words", 1200], ["5,5 km", 5.5], ["٢٠ صفحة", 20]] as const) expect(hasNumber(s, n), s).toBe(true);
    expect(hasNumber("120 pages", 20)).toBe(false);
  });
});

describe("dates and scope on destructive changes", () => {
  it.each([
    "clear tomorrow evening", "clear Friday afternoon", "free up this morning", "clear my evening", "empty tonight",
    "day off friday night", "skip everything tomorrow morning", "no plans this evening", "I'm away tomorrow afternoon",
    "clear tomorrow after 16:00", "clear Friday from 3pm to 4pm", "clear from Monday to Friday evening",
    "clear tomorrow today", "clear from 2027-01-03 to 2027-01-02", "clear until Wednesday", "clear for 0 days", "clear now",
  ])("declines instead of clearing a whole day: %s", (phrase) => {
    expect(parseCommand(phrase, c)).toMatchObject({ commands: [], problem: expect.any(String) });
  });

  it.each([
    "finished coding Friday", "I completed coding tomorrow", "tomorrow coding is done", "coding done Friday",
    "coding was half done yesterday", "yesterday I finished coding", "coding was completed tomorrow",
    "I half finished coding next week", "skipped coding 2027-01-01",
    "I missed coding on Thursday", "I didn't do coding last Wednesday", "coding Friday skipped",
    "done coding this week", "done coding tomorrow at 9:00", "finished coding neural networks yesterday",
    "finished coding neural networks 5/6", "finished coding neural networks today and Friday",
  ])("doesn't discard a qualifier and mark today: %s", (phrase) => {
    expect(parseCommand(phrase, c)).toMatchObject({ commands: [], problem: expect.any(String) });
  });

  it("keeps the requested date and units on progress instead of guessing", () => {
    expect(run("yesterday I read 1 page of my book")).toBe("progress book 1 12-29");
    expect(run("log 3 km today")).toBe("progress km 3 12-30");
    for (const text of ["read 20 pages this week", "ran 5 km yesterday and today", "ran 5 km last Wednesday", "ran 5 km 5/6", "read 5 pageviews"]) {
      expect(parseCommand(text, c), text).toMatchObject({ commands: [], problem: expect.any(String) });
    }
  });

  it("keeps explicit today and whole-day ranges", () => {
    expect(parseCommand("finished coding on Wednesday", c).commands).toMatchObject([{ kind: "mark", date: TODAY, status: "done" }]);
    expect(run("coding half done today")).toBe("mark code half");
    expect(run("I didn't do coding today")).toBe("mark code skip");
    expect(run("clear from Friday to Friday")).toBe("clear 01-01..01-01");
    expect(run("clear from Monday to Wednesday")).toBe("clear 01-04..01-06");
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
