/**
 * Four staff roles only (4 Dec 2026, docs/four-roles-plan.md): operator, counsellor, NHAA supervisor, police liaison.
 * The removed roles cannot be created anywhere, and the four portals keep exactly the menus they had on master
 * (`e60ea0e`, captured by running master's own staff-nav.ts) — the supervisor portal in particular is unchanged.
 */
import { describe, expect, it } from "vitest";
import { AdminUserCreate, AdminUserPatch, StaffCreateRequest } from "@/contracts/staff";
import { ACTIONS, can, rolesFor } from "@/core/policies/rbac";
import { isManageableRole, MANAGEABLE_ROLES } from "@/core/staff/manage";
import { caseHrefFor, homeFor, navFor, ROLE_HOME, ROLE_LABEL, STAFF_PAGES } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";
import { User } from "@/models/user";

const FOUR = ["OPERATOR", "NHAA_SUPERVISOR", "COUNSELLOR", "POLICE_LIAISON"];
const REMOVED = ["DISTRICT_OFFICER", "WELFARE_OFFICER", "STATE_ADMIN", "MINISTRY_ADMIN", "SYS_ADMIN", "AUDITOR"];

describe("only four roles exist", () => {
  it("ROLES, the role labels and the home pages list exactly the four roles", () => {
    expect([...ROLES]).toEqual(FOUR);
    expect(Object.keys(ROLE_HOME).sort()).toEqual([...FOUR].sort());
    expect(Object.keys(ROLE_LABEL).sort()).toEqual([...FOUR].sort());
    expect([...MANAGEABLE_ROLES].sort()).toEqual([...FOUR].sort());
  });

  it("no permission, page or staff account can name a removed role", () => {
    for (const action of ACTIONS) for (const role of rolesFor(action)) expect(FOUR, `${action}: ${role}`).toContain(role);
    for (const page of Object.values(STAFF_PAGES)) for (const role of page.roles) expect(FOUR).toContain(role);
    for (const role of REMOVED) {
      expect(isManageableRole(role), role).toBe(false);
      expect(StaffCreateRequest.safeParse({ name: "Synthetic", email: "s@example.test", role, password: "Synthetic-pass-123" }).success, role).toBe(false);
      expect(AdminUserCreate.safeParse({ name: "Synthetic", email: "s@example.test", role }).success, role).toBe(false);
      expect(AdminUserPatch.safeParse({ role }).success, role).toBe(false);
      expect(new User({ name: "Synthetic", email: "s@example.test", passwordHash: "x", role }).validateSync()?.errors.role, role).toBeDefined();
    }
  });

  it("the /district and /welfare portals are gone", () => {
    const addresses = Object.values(STAFF_PAGES).flatMap((p) => [p.href, ...Object.values((p as { byRole?: Record<string, string> }).byRole ?? {})]);
    expect(addresses.filter((a) => a.startsWith("/district") || a.startsWith("/welfare"))).toEqual([]);
  });
});

describe("the four portals are unchanged (menus as on master e60ea0e)", () => {
  const MASTER: Record<string, { home: string; caseHref: string | null; nav: [string, string][] }> = {
    NHAA_SUPERVISOR: {
      home: "/supervisor",
      caseHref: "/supervisor/cases",
      nav: [
        ["dashboard", "/supervisor"],
        ["operator", "/supervisor/operator"],
        ["counsellor", "/supervisor/cases"],
        ["approvals", "/supervisor/approvals"],
        ["rota", "/supervisor/rota"],
        ["staffAccounts", "/supervisor/staff"],
        ["reports", "/supervisor/reports"],
        ["allocationSettings", "/supervisor/settings"],
        ["analytics", "/supervisor/analytics"],
        ["admin", "/supervisor/admin"],
        ["audit", "/supervisor/audit"],
      ],
    },
    OPERATOR: { home: "/operator", caseHref: null, nav: [["operator", "/operator"], ["myShifts", "/operator/my-shifts"]] },
    COUNSELLOR: {
      home: "/counsellor",
      caseHref: "/counsellor/cases",
      nav: [["counsellor", "/counsellor"], ["approvals", "/counsellor/approvals"], ["myShifts", "/counsellor/my-shifts"]],
    },
    POLICE_LIAISON: { home: "/police", caseHref: null, nav: [["police", "/police"]] },
  };

  for (const role of ROLES) {
    it(`${role}: same home, case address and menu`, () => {
      expect(homeFor(role)).toBe(MASTER[role]!.home);
      expect(caseHrefFor(role)).toBe(MASTER[role]!.caseHref);
      expect(navFor(role).map((p) => [p.key, p.href])).toEqual(MASTER[role]!.nav);
    });
  }

  it("supervisors keep every supervisor feature", () => {
    const sup = { id: "s", role: "NHAA_SUPERVISOR" as const };
    for (const action of ACTIONS) expect(can(sup, action), action).toBe(true);
  });
});
