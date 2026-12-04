import { describe, expect, it } from "vitest";
import { activeHref } from "@/app/(staff)/staff-nav-links";
import { STAFF_PAGES, canOpen, caseHrefFor, homeFor, navFor, pageHref, pageKeyOf, ROLE_HOME, type StaffPageKey } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";

describe("staff navigation (task 1.11)", () => {
  it("lands every role on a page it may open", () => {
    for (const role of ROLES) {
      expect(canOpen(role, ROLE_HOME[role]), role).toBe(true);
      expect(navFor(role).map((p) => p.href)).toContain(homeFor(role));
    }
  });

  it("never shows a page a role may not open", () => {
    for (const role of ROLES) {
      for (const page of navFor(role)) expect(page.roles).toContain(role);
    }
  });

  it("keeps the police away from case pages", () => {
    expect(canOpen("POLICE_LIAISON", "counsellor")).toBe(false);
    expect(canOpen("POLICE_LIAISON", "operator")).toBe(false);
    expect(navFor("POLICE_LIAISON")).toHaveLength(1);
  });

  it("analytics, administration and the audit log are the supervisor's (four roles, 4 Dec 2026)", () => {
    for (const page of ["analytics", "admin", "audit", "staffAccounts"] as const) expect(STAFF_PAGES[page].roles).toEqual(["NHAA_SUPERVISOR"]);
  });
});

describe("role addresses (4 Dec 2026)", () => {
  it("each role's pages live under its own address", () => {
    const own: Record<(typeof ROLES)[number], string> = { NHAA_SUPERVISOR: "/supervisor", COUNSELLOR: "/counsellor", OPERATOR: "/operator", POLICE_LIAISON: "/police" };
    for (const [role, prefix] of Object.entries(own) as [(typeof ROLES)[number], string][]) {
      expect(homeFor(role), role).toBe(prefix);
      for (const p of navFor(role)) {
        expect(p.href === prefix || p.href.startsWith(`${prefix}/`), `${role} ${p.key}: ${p.href}`).toBe(true);
      }
    }
  });
  it("the shared pages have a different address per role", () => {
    expect(pageHref("counsellor", "COUNSELLOR")).toBe("/counsellor");
    expect(pageHref("counsellor", "NHAA_SUPERVISOR")).toBe("/supervisor/cases");
    expect(pageHref("approvals", "COUNSELLOR")).toBe("/counsellor/approvals");
    expect(pageHref("approvals", "NHAA_SUPERVISOR")).toBe("/supervisor/approvals");
    expect(pageHref("myShifts", "OPERATOR")).toBe("/operator/my-shifts");
    expect(pageHref("operator", "NHAA_SUPERVISOR")).toBe("/supervisor/operator");
    // The removed roles' old addresses stay, and only forward a supervisor to their own address.
    expect(STAFF_PAGES.admin.href).toBe("/admin");
    expect(STAFF_PAGES.audit.href).toBe("/admin/audit");
    expect(STAFF_PAGES.analytics.href).toBe("/analytics");
    expect(pageHref("admin", "NHAA_SUPERVISOR")).toBe("/supervisor/admin");
    expect(pageHref("audit", "NHAA_SUPERVISOR")).toBe("/supervisor/audit");
    expect(pageHref("analytics", "NHAA_SUPERVISOR")).toBe("/supervisor/analytics");
  });
  it("cases open under the role's own address; the police cannot open cases", () => {
    expect(caseHrefFor("COUNSELLOR")).toBe("/counsellor/cases");
    expect(caseHrefFor("NHAA_SUPERVISOR")).toBe("/supervisor/cases");
    expect(caseHrefFor("POLICE_LIAISON")).toBeNull();
  });
  it("finds a page's key from any of its addresses", () => {
    for (const [key, page] of Object.entries(STAFF_PAGES) as [StaffPageKey, (typeof STAFF_PAGES)[StaffPageKey]][]) {
      expect(pageKeyOf(page.href)).toBe(key);
      for (const href of Object.values((page as { byRole?: Record<string, string> }).byRole ?? {})) expect(pageKeyOf(href)).toBe(key);
    }
  });
  it("no two pages share an address", () => {
    const all = Object.values(STAFF_PAGES).flatMap((p) => [p.href, ...Object.values((p as { byRole?: Record<string, string> }).byRole ?? {})]);
    expect(new Set(all).size).toBe(all.length);
  });
  it("the menu marks the most specific page (the dashboard is not lit up on every supervisor page)", () => {
    const items = navFor("NHAA_SUPERVISOR");
    expect(activeHref(items, "/supervisor")).toBe("/supervisor");
    expect(activeHref(items, "/supervisor/cases/abc")).toBe("/supervisor/cases");
    expect(activeHref(items, "/supervisor/audit")).toBe("/supervisor/audit");
    expect(activeHref([{ href: "/admin" }], "/admin/audit")).toBe("/admin"); // no entry of its own: the parent page
    expect(activeHref([{ href: "/admin" }, { href: "/admin/audit" }], "/admin/audit")).toBe("/admin/audit");
    expect(activeHref(items, "/elsewhere")).toBeNull();
  });
});
