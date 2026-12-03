import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { validSignature } from "./paystack";

const body = JSON.stringify({ event: "charge.success", data: { reference: "abc" } });
const hmac = (key: string, s: string) => createHmac("sha512", key).update(s).digest("hex");

describe("Paystack webhook signatures", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts the current Paystack-Signature, signed with the webhook secret, and any v1 during rotation", () => {
    vi.stubEnv("PAYSTACK_WEBHOOK_SECRET", "whsec_test");
    const now = 1_800_000_000_000;
    const t = String(now / 1000);
    const good = hmac("whsec_test", `${t}.${body}`);
    expect(validSignature(body, null, `t=${t},v1=whk_1:${good}`, now)).toBe(true);
    expect(validSignature(body, null, `t=${t},v1=whk_old:${"0".repeat(128)},v1=whk_new:${good}`, now)).toBe(true);
  });

  it("refuses a changed body, a wrong secret and an old timestamp", () => {
    vi.stubEnv("PAYSTACK_WEBHOOK_SECRET", "whsec_test");
    const now = 1_800_000_000_000;
    const t = String(now / 1000);
    expect(validSignature(body + " ", null, `t=${t},v1=whk_1:${hmac("whsec_test", `${t}.${body}`)}`, now)).toBe(false);
    expect(validSignature(body, null, `t=${t},v1=whk_1:${hmac("whsec_other", `${t}.${body}`)}`, now)).toBe(false);
    const old = String(now / 1000 - 600);
    expect(validSignature(body, null, `t=${old},v1=whk_1:${hmac("whsec_test", `${old}.${body}`)}`, now)).toBe(false);
  });

  it("still accepts the old x-paystack-signature, signed with the secret key", () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_abc");
    expect(validSignature(body, hmac("sk_test_abc", body))).toBe(true);
    expect(validSignature(body, hmac("sk_test_other", body))).toBe(false);
    expect(validSignature(body, null, null)).toBe(false);
  });
});
