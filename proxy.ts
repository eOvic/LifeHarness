// Guards the local server (Next 16 "proxy", formerly middleware). LifeHarness only ever serves
// this computer, and it holds your life map and AI credentials, so:
//  1. Host must be a loopback name. A web page can't reach us through a domain it controls
//     (DNS rebinding). LIFEHARNESS_ALLOW_HOSTS=host:port,… opts other names in, e.g. behind a tunnel.
//  2. Writes must come from our own pages: other sites can't forge requests (CSRF).
//  3. Desktop app: every request must carry the per-launch secret the Electron shell injects,
//     so other users and processes on the machine can't use the API either.
import { NextResponse, type NextRequest } from "next/server";

const LOOPBACK = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d{1,5})?$/i;
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

const deny = (why: string) => new NextResponse(why, { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// The page may talk to this server only: no remote images or fetches (so nothing the model writes
// can carry data out, e.g. via an image URL), no framing by other sites (clickjacking), no plugins.
// Next needs inline scripts/styles; dev mode also needs eval and its hot-reload websocket.
const dev = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CSP,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
};

/** Constant-time string comparison (no early exit an attacker could time). */
function same(a: string | null | undefined, b: string): boolean {
  if (typeof a !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const KEY_COOKIE = "lh_key";
const MAX_BODY = 1024 * 1024; // 1 MB: plenty for any request the app makes

const keyPage = () =>
  new NextResponse(
    "<!doctype html><meta charset=utf-8><title>LifeHarness</title><body style=\"font:15px system-ui;margin:3rem;max-width:36rem;color:#ddd;background:#141414\"><h1 style=\"font-size:20px\">Open LifeHarness with its key</h1><p>This LifeHarness only opens with the key it was started with, so other people using this computer can't read your plan. Open the link printed in the terminal where you ran <code>npm run dev</code>: it ends with <code>?key=…</code>.</p>",
    { status: 403, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" } },
  );

export function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const extra = (process.env.LIFEHARNESS_ALLOW_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (!LOOPBACK.test(host) && !extra.includes(host)) return deny("LifeHarness only answers requests from this computer.");

  // The desktop shell sends its per-launch secret as a header. In the browser, the key from the start
  // link (scripts/next.mjs) is swapped for a cookie on first visit. Either one, or nothing gets in.
  const secret = process.env.LIFEHARNESS_API_SECRET;
  if (secret && req.nextUrl.pathname !== "/api/health") {
    if (!same(req.headers.get("x-lifeharness-secret"), secret) && !same(req.cookies.get(KEY_COOKIE)?.value, secret)) {
      const key = req.nextUrl.searchParams.get("key");
      if (req.method === "GET" && same(key, secret)) {
        const clean = req.nextUrl.clone();
        clean.searchParams.delete("key");
        const res = NextResponse.redirect(clean, 303);
        res.cookies.set(KEY_COOKIE, secret, { httpOnly: true, sameSite: "strict", path: "/" });
        return res;
      }
      if (req.method === "GET" && !req.nextUrl.pathname.startsWith("/api/") && (req.headers.get("accept") ?? "").includes("text/html")) return keyPage();
      return deny("Forbidden.");
    }
  }

  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_BODY) return new NextResponse("Request too large.", { status: 413 });

  if (!SAFE.has(req.method)) {
    const site = req.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return deny("Cross-site request blocked.");
    const origin = req.headers.get("origin");
    if (origin) {
      let originHost = "";
      try {
        originHost = new URL(origin).host.toLowerCase();
      } catch {
        /* "null" or garbage */
      }
      if (originHost !== host) return deny("Cross-origin request blocked.");
    }
  }
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg).*)"],
};
