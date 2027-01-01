// The sign-ins LifeHarness offers, by name. pi's library brings others, and a new version can add more,
// but an app's own approval doesn't pass to the apps built on its library: Google approved pi's client for
// its AI Ultra plan for pi alone. So nothing is offered, started or used until it's listed here.
// Before adding one: may an app other than pi use it? Read the provider's terms, and pi's source for the
// sign-in (pi-ai/dist/auth/oauth, pi-coding-agent/dist/core/client-identity.js).

/** Featured ones are shown up front; the rest sit under "More sign-ins". */
export const SIGN_INS: Record<string, { label: string; blurb: string; rank: number; featured?: boolean }> = {
  openai: { label: "ChatGPT", blurb: "Plus, Pro or Team plan", rank: 1, featured: true },
  "github-copilot": { label: "GitHub Copilot", blurb: "free for verified students and teachers", rank: 2, featured: true },
  xai: { label: "Grok", blurb: "SuperGrok or X Premium", rank: 3, featured: true },
  openrouter: { label: "OpenRouter", blurb: "pay as you go, one account for every model", rank: 10 },
  "openai-codex": { label: "ChatGPT via Codex", blurb: "uses your plan's Codex limits", rank: 11 },
  "kimi-coding": { label: "Kimi Code", blurb: "Kimi subscription", rank: 12 },
  meta: { label: "Meta AI", blurb: "Muse subscription", rank: 13 },
  radius: { label: "Radius", blurb: "Earendil's AI gateway", rank: 14 },
};

export const signInOffered = (provider: string) => Object.hasOwn(SIGN_INS, provider);

const WHY_NOT: Record<string, string> = {
  anthropic:
    "Claude with your Pro or Max plan: use the Claude row under Subscriptions. It runs through Claude Code, Anthropic's own app, which you sign in to yourself; Anthropic doesn't allow other apps to handle Claude logins directly.",
  // Offered by mistake in 0.10.0.
  "google-ai-ultra": "Google AI Ultra: Google approved this sign-in for another app only, so LifeHarness doesn't use it. Google Gemini works with an API key, which has a free tier.",
};
/** Said wherever a sign-in that isn't offered is asked for. */
export const whyNotOffered = (provider: string, name = provider) => WHY_NOT[provider] ?? `${name}: LifeHarness doesn't offer this sign-in. Use an API key, or another provider.`;
