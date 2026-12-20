// The key a browser-mode server was started with (scripts/next.mjs), for scripts that drive it:
// LIFEHARNESS_API_SECRET if set, else <data>/.web-key (written by the dev server, readable by you only).
import fs from "node:fs";
import path from "node:path";

export function webKey(dataDir = process.env.LIFEHARNESS_DATA_DIR || path.join(process.cwd(), "data")): string {
  if (process.env.LIFEHARNESS_API_SECRET) return process.env.LIFEHARNESS_API_SECRET;
  try {
    return fs.readFileSync(path.join(dataDir, ".web-key"), "utf8").trim();
  } catch {
    return "";
  }
}

/** Playwright page options that carry the key. */
export const keyHeaders = (dataDir?: string) => {
  const k = webKey(dataDir);
  return k ? { extraHTTPHeaders: { "x-lifeharness-secret": k } } : {};
};
