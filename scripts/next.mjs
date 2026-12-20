// Runs the Next.js CLI with telemetry off, on any OS (npm scripts can't set an environment variable
// the same way on Linux, macOS and Windows).
//   node scripts/next.mjs dev -H 127.0.0.1 -p 3210
//
// Browser mode gets a key, like the desktop app's per-launch secret: without it, anyone else using this
// computer could read and change your plan through the local server. A random key is made at start
// and printed as a link (open it once: the key becomes a cookie). It is also written, readable by you
// only, to <data>/.web-key, for your own scripts (send it as the x-lifeharness-secret header). Set
// LIFEHARNESS_API_SECRET yourself to choose the key. `build` needs none.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const args = process.argv.slice(2);
const serving = args[0] === "dev" || args[0] === "start";
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
if (serving) {
  env.LIFEHARNESS_API_SECRET ||= randomBytes(24).toString("hex");
  const port = args[args.indexOf("-p") + 1] || "3000";
  const dataDir = process.env.LIFEHARNESS_DATA_DIR || path.join(process.cwd(), "data");
  try {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const keyFile = path.join(dataDir, ".web-key");
    fs.rmSync(keyFile, { force: true });
    fs.writeFileSync(keyFile, env.LIFEHARNESS_API_SECRET, { mode: 0o600, flag: "wx" });
  } catch (e) {
    console.warn(`(couldn't write the key file: ${e.message})`);
  }
  console.log(`\n  LifeHarness: open http://127.0.0.1:${port}/?key=${env.LIFEHARNESS_API_SECRET}\n  (the key keeps other users of this computer out; it becomes a cookie on first visit)\n`);
}
const bin = createRequire(import.meta.url).resolve("next/dist/bin/next");
const child = spawn(process.execPath, [bin, ...args], { stdio: "inherit", env });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
