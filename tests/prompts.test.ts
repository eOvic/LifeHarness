// The coach's doctrine: the books' principles go to everyone; the scholars' own words only to someone
// with the faith module on. Every Arabic quotation must stay inside the faith fragment.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { doctrine, FAITH_FRAGMENT } from "@/src/server/prompts";

const ARABIC = /[\u0600-\u06FF]/;

describe("doctrine", () => {
  it("gives every phase the books' principles", () => {
    for (const phase of ["intake", "plan", "review"] as const) expect(doctrine(phase, {})).toContain("# What the books agree on");
  });

  it("adds the scholars' words only when the faith module is on", () => {
    const off = doctrine("review", { faith: { enabled: false } });
    const on = doctrine("review", { faith: { enabled: true } });
    expect(off).not.toContain("For a Muslim");
    expect(doctrine("plan", {})).not.toContain("For a Muslim"); // not known yet: leave it out
    expect(on).toContain("For a Muslim");
    expect(on.startsWith(off)).toBe(true); // the same doctrine, with one fragment at the end
  });

  it("plans the shape of the day from the classical works; the prayer-built day only with the faith module", () => {
    expect(doctrine("plan", {})).toContain("## The shape of the day");
    expect(doctrine("plan", {})).not.toContain("Building the day around the prayers");
    expect(doctrine("plan", { faith: { enabled: true } })).toContain("Building the day around the prayers");
  });

  it("keeps Arabic out of what everyone gets", () => {
    expect(ARABIC.test(doctrine("intake", {}))).toBe(false);
    expect(ARABIC.test(fs.readFileSync(`prompts/${FAITH_FRAGMENT}`, "utf8"))).toBe(true);
  });
});
