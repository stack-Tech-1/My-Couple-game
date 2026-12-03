// Applies the saved theme before first paint so night mode never flashes paper.
// Its fingerprint is below: after any change here, csp.test.ts says what to put there.
export const themeBoot = `try{var t=localStorage.getItem("amah-theme")||"auto";if(t==="night"||(t==="auto"&&matchMedia("(prefers-color-scheme: dark)").matches)){document.documentElement.dataset.theme="night"}}catch(e){}`;
export const THEME_BOOT_HASH = "sha256-z7tKdi8F4QtMVx/7ZAKXugUsHsvCSzln6ESZBGIQ3FQ=";

const TURNSTILE = "https://challenges.cloudflare.com";

/**
 * What a page may load and talk to. With a nonce (the signed-in app), only scripts we put there
 * run, so a script smuggled into a page does nothing. Pages without one are built once and shared,
 * so they can't carry a per-visit nonce; those hold no private data, and still refuse other sites.
 */
export function contentSecurityPolicy(opts: { nonce?: string; supabaseUrl?: string; dev?: boolean; plausible?: boolean; tankUrl?: string }): string {
  const { nonce, supabaseUrl, dev, plausible, tankUrl } = opts;
  // Tank Clash's game server, for live matches.
  let tank = "";
  try {
    tank = tankUrl ? ` ${new URL(tankUrl).origin}` : "";
  } catch {
    tank = "";
  }
  const db = supabaseUrl ? new URL(supabaseUrl).origin : "";
  const stats = plausible ? " https://plausible.io" : "";
  const scripts = nonce ? `'self' 'nonce-${nonce}' '${THEME_BOOT_HASH}' 'strict-dynamic'` : `'self' 'unsafe-inline' ${TURNSTILE}${stats}`;
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${db}`,
    `media-src 'self' data: blob: ${db}`,
    "font-src 'self' data:",
    `connect-src 'self' data: blob: ${db} ${db.replace(/^http/, "ws")} https://*.sentry.io ${TURNSTILE}${stats}${tank}${dev ? " ws:" : ""}`,
    `frame-src ${TURNSTILE}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ]
    .map((d) => d.replace(/ +/g, " ").trim())
    .join("; ");
}

/** Pages drawn fresh for each person: the ones a nonce works on. */
export const usesNonce = (path: string) => /^\/(room|account|admin|solo|onboarding|join|sign-in)(\/|$)/.test(path);
