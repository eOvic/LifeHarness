import { createHmac } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Readiness, and proof of identity for the desktop shell: it sends a random challenge, and only the
 *  server it started (which knows this launch's secret) can sign it. Something else that grabbed the
 *  port can answer 200 but not the proof, so the shell never trusts it with the secret. */
export function GET(req: Request) {
  const secret = process.env.LIFEHARNESS_API_SECRET;
  const challenge = req.headers.get("x-lifeharness-challenge");
  const proof = secret && challenge && /^[0-9a-f]{16,128}$/.test(challenge) ? createHmac("sha256", secret).update(challenge).digest("hex") : undefined;
  return Response.json({ ok: true, app: "lifeharness", ...(proof ? { proof } : {}) });
}
