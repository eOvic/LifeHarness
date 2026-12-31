// An installed app belongs to root, so what only the owner may read is unreadable to the person who uses it.
// A build made with a private umask (077) packs exactly that, and it works fine for whoever built it.
import fs from "node:fs";
import path from "node:path";

/** Files and folders under `dir` (and `dir` itself) that other users couldn't open. */
export function privateEntries(dir, found = []) {
  const mode = fs.statSync(dir).mode;
  if ((mode & 0o005) !== 0o005) found.push(`${dir}/`);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) privateEntries(p, found);
    else if (e.isFile() && !(fs.statSync(p).mode & 0o004)) found.push(p);
  }
  return found;
}

/** The same, from the listing of a .deb (`dpkg-deb --contents`): "drwxr-xr-x root/root 0 2026-12-31 11:19 ./opt/". */
export const privateInListing = (listing) =>
  listing
    .split("\n")
    .filter((l) => (l[0] === "d" && (l[7] !== "r" || !/[xt]/.test(l[9]))) || (l[0] === "-" && l[7] !== "r"))
    .map((l) => l.trim().split(/\s+/).slice(5).join(" "));
