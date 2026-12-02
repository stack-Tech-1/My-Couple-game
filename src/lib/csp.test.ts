import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, THEME_BOOT_HASH, themeBoot, usesNonce } from "./csp";

describe("content security policy", () => {
  it("has the theme script's current fingerprint", () => {
    expect(THEME_BOOT_HASH).toBe(`sha256-${createHash("sha256").update(themeBoot).digest("base64")}`);
  });

  it("lets only our own scripts run in the signed-in app", () => {
    const csp = contentSecurityPolicy({ nonce: "abc", supabaseUrl: "https://x.supabase.co" });
    const scripts = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toContain("unsafe");
    expect(csp).toContain("wss://x.supabase.co");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("uses a nonce on app pages only", () => {
    expect(usesNonce("/room/abc")).toBe(true);
    expect(usesNonce("/sign-in")).toBe(true);
    expect(usesNonce("/")).toBe(false);
    expect(usesNonce("/roomy")).toBe(false);
    expect(usesNonce("/offline")).toBe(false);
  });
});
