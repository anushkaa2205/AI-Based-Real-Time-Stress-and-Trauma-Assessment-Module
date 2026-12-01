import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LoginResponse } from "@/contracts/staff";
import { hashPassword, verifyPassword } from "@/core/auth/password";
import { ERROR_CODES } from "@/lib/problem";

describe("sign-in is e-mail + password only (TOTP removed 1 Dec 2026)", () => {
  it("the login reply carries the signed-in user, with no second step", () => {
    const ok = LoginResponse.safeParse({ user: { id: "0123456789abcdef01234567", name: "Nivara Supervisor", role: "NHAA_SUPERVISOR", districtId: null, stateId: null } });
    expect(ok.success).toBe(true);
    expect(LoginResponse.safeParse({ requiresTotp: true }).success).toBe(false);
  });

  it("the authenticator route, the pending-login token and the TOTP error are gone", () => {
    const web = resolve(__dirname, "../..");
    expect(existsSync(resolve(web, "src/app/api/v1/staff/auth/totp/route.ts"))).toBe(false);
    expect(existsSync(resolve(web, "src/core/auth/pending.ts"))).toBe(false);
    expect(existsSync(resolve(web, "src/core/auth/totp.ts"))).toBe(false);
    expect(Object.keys(ERROR_CODES)).not.toContain("TOTP_REQUIRED");
  });
});

describe("passwords", () => {
  it("hashes with bcrypt and verifies", async () => {
    const hash = await hashPassword("synthetic-demo-password");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("synthetic-demo-password", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  it("returns false (not an error) for unknown users", async () => {
    expect(await verifyPassword("anything", null)).toBe(false);
  });
});
