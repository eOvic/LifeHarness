// What a package installs belongs to root: the build must notice anything only its owner can read.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { privateEntries, privateInListing } from "@/scripts/permissions.mjs";

it.skipIf(process.platform === "win32")("finds what only the owner can open", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-modes-"));
  try {
    const at = (p: string) => path.join(dir, p);
    fs.mkdirSync(at("open/shut"), { recursive: true });
    fs.writeFileSync(at("open/app.asar"), "");
    fs.writeFileSync(at("open/server.js"), "");
    for (const [p, mode] of [["", 0o755], ["open", 0o755], ["open/shut", 0o700], ["open/app.asar", 0o600], ["open/server.js", 0o644]] as const) fs.chmodSync(at(p), mode);
    expect(privateEntries(dir).sort()).toEqual([at("open/app.asar"), `${at("open/shut")}/`]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("reads the same from a .deb's listing", () => {
  const listing = [
    "drwx------ 0/0               0 2026-12-31 11:19 ./opt/LifeHarness/",
    "drwxr-xr-x 0/0               0 2026-12-31 11:19 ./usr/share/",
    "-rw------- 0/0           80825 2026-12-31 11:19 ./opt/LifeHarness/resources/app.asar",
    "-rwxr-xr-x 0/0           15216 2026-12-31 11:19 ./opt/LifeHarness/chrome-sandbox",
    "lrwxrwxrwx 0/0               0 2026-12-31 11:19 ./opt/link -> x",
    "",
  ].join("\n");
  expect(privateInListing(listing)).toEqual(["./opt/LifeHarness/", "./opt/LifeHarness/resources/app.asar"]);
});
