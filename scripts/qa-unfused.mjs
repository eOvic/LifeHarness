// The installed app has its debugging fuse off (electron-builder.yml: electronFuses), which is also how
// Playwright drives Electron. For the QA scripts, make a COPY of the unpacked build with only that fuse
// back on; every other fuse and all the code stay as shipped. Never ship the copy.
//   node scripts/qa-unfused.mjs [dist-desktop/linux-unpacked] [/dev/shm/lh-qa-app]
//   npx tsx scripts/qa-focus.ts --exe /dev/shm/lh-qa-app/lifeharness --data <demo copy>
import fs from "node:fs";
import path from "node:path";
import { FuseV1Options, FuseVersion, flipFuses } from "@electron/fuses";

const src = path.resolve(process.argv[2] || "dist-desktop/linux-unpacked");
const dst = path.resolve(process.argv[3] || "/dev/shm/lh-qa-app");
if (!fs.existsSync(src)) throw new Error(`no build at ${src}: run npm run desktop:build first`);
if (fs.existsSync(dst)) throw new Error(`${dst} exists: remove it first (this script never deletes anything)`);
fs.cpSync(src, dst, { recursive: true, verbatimSymlinks: true });
const exe = path.join(dst, process.platform === "win32" ? "LifeHarness.exe" : "lifeharness");
await flipFuses(exe, { version: FuseVersion.V1, [FuseV1Options.EnableNodeCliInspectArguments]: true });
console.log(`QA copy (debugging fuse on, nothing else changed): ${exe}`);
