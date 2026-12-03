/**
 * Supervisor portal (Hasini, 3 Dec 2026): Admin and Auditor functions folded into Supervisor, the never-zero-
 * supervisors guard, and the test-database setting.
 */
import { describe, expect, it } from "vitest";
import { wouldLeaveNoSupervisor } from "@/core/admin/users";
import { can } from "@/core/policies/rbac";
import { navFor } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";

const u = (role: (typeof ROLES)[number]) => ({ id: "u", role, districtId: null, stateId: null });

describe("Admin folded into Supervisor", () => {
  it("supervisors manage staff, API clients and settings, and read the audit log", () => {
    for (const action of ["admin.users", "scoringConfig.read", "scoringConfig.write", "audit.read", "staff.manage", "shift.manage", "case.assign"] as const) {
      expect(can(u("NHAA_SUPERVISOR"), action), action).toBe(true);
    }
    const hrefs = navFor("NHAA_SUPERVISOR").map((p) => p.href);
    expect(hrefs).toEqual(expect.arrayContaining(["/admin", "/admin/audit", "/staff-accounts", "/rota"]));
  });
  it("counsellors, operators and police get none of it", () => {
    for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON"] as const) {
      for (const action of ["admin.users", "scoringConfig.write", "audit.read", "staff.manage", "shift.manage", "case.assign"] as const) {
        expect(can(u(role), action), `${role} ${action}`).toBe(false);
      }
    }
  });
});

describe("never zero active supervisors", () => {
  it("refuses a change that would leave no other active supervisor", () => {
    expect(wouldLeaveNoSupervisor(0)).toBe(true);
    expect(wouldLeaveNoSupervisor(1)).toBe(false);
  });
});

describe("test database setting", () => {
  it("defaults to the shared names; the test helper uses the _test databases", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const env = readFileSync(resolve(__dirname, "../../src/lib/env.ts"), "utf8");
    expect(env).toMatch(/MONGODB_DB: z\.string\(\)[^\n]*\.default\("nhaa_assess"\)/);
    expect(env).toMatch(/MONGODB_PII_DB: z\.string\(\)[^\n]*\.default\("nhaa_pii"\)/);
    const helper = readFileSync(resolve(__dirname, "../../scripts/with-test-db.mjs"), "utf8");
    expect(helper).toContain('MONGODB_DB: "nhaa_assess_test"');
    expect(helper).toContain('MONGODB_PII_DB: "nhaa_pii_test"');
  });
});
