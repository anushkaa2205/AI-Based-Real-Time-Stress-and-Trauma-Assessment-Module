/**
 * Staff navigation per role (task 1.11). Pure data: which pages exist,
 * who may open them, and where each role lands after sign-in.
 * Page guards use the same lists, so the menu and the server agree.
 *
 * Role addresses (4 Dec 2026): a page several roles share has its own address for each role, so the address bar
 * always says whose portal it is (a supervisor's case queue is /supervisor/cases, a counsellor's is /counsellor).
 * `href` is the address for every role not listed in `byRole`. Opening another role's address sends you to yours.
 */
import { rolesFor } from "@/core/policies/rbac";
import type { Role } from "@/models/enums";

export interface StaffPage {
  href: string;
  /** This page's address for these roles instead of `href` */
  byRole?: Partial<Record<Role, string>>;
  label: string;
  roles: readonly Role[];
}

/** A menu entry for one role: the page's key and its address for that role. */
export interface StaffNavItem {
  key: StaffPageKey;
  href: string;
  label: string;
  roles: readonly Role[];
}

export const STAFF_PAGES = {
  dashboard: { href: "/supervisor", label: "Dashboard", roles: rolesFor("supervisor.dashboard") }, // supervisor portal part 4
  operator: { href: "/operator", byRole: { NHAA_SUPERVISOR: "/supervisor/operator" }, label: "Operator console", roles: ["OPERATOR", "NHAA_SUPERVISOR"] },
  counsellor: { href: "/counsellor", byRole: { NHAA_SUPERVISOR: "/supervisor/cases" }, label: "Case queue", roles: ["COUNSELLOR", "NHAA_SUPERVISOR"] },
  approvals: { href: "/counsellor/approvals", byRole: { NHAA_SUPERVISOR: "/supervisor/approvals" }, label: "Approvals", roles: ["COUNSELLOR", "NHAA_SUPERVISOR"] },
  rota: { href: "/supervisor/rota", label: "Rota", roles: rolesFor("shift.manage") }, // task A.4: the supervisor keeps the rota
  myShifts: { href: "/counsellor/my-shifts", byRole: { OPERATOR: "/operator/my-shifts" }, label: "My shifts", roles: ["COUNSELLOR", "OPERATOR"] }, // supervisor portal 3.3
  staffAccounts: { href: "/staff-accounts", byRole: { NHAA_SUPERVISOR: "/supervisor/staff" }, label: "Staff accounts", roles: rolesFor("staff.manage") }, // staff accounts (2 Dec 2026)
  reports: { href: "/supervisor/reports", label: "Reports", roles: rolesFor("supervisor.reports") }, // supervisor portal part 7
  allocationSettings: { href: "/supervisor/settings", label: "Allocation settings", roles: rolesFor("allocation.settings") }, // supervisor portal part 7
  district: { href: "/district", label: "District dashboard", roles: ["DISTRICT_OFFICER"] },
  police: { href: "/police", label: "Action requests", roles: ["POLICE_LIAISON"] },
  welfare: { href: "/welfare", label: "Referrals", roles: ["WELFARE_OFFICER"] },
  analytics: { href: "/analytics", byRole: { NHAA_SUPERVISOR: "/supervisor/analytics" }, label: "Analytics", roles: rolesFor("analytics.read") },
  admin: { href: "/admin", byRole: { NHAA_SUPERVISOR: "/supervisor/admin" }, label: "Administration", roles: rolesFor("admin.users") },
  audit: { href: "/admin/audit", byRole: { NHAA_SUPERVISOR: "/supervisor/audit" }, label: "Audit log", roles: rolesFor("audit.read") },
} as const satisfies Record<string, StaffPage>;

export type StaffPageKey = keyof typeof STAFF_PAGES;

export const ROLE_HOME: Record<Role, StaffPageKey> = {
  OPERATOR: "operator",
  NHAA_SUPERVISOR: "dashboard", // supervisor portal part 4
  COUNSELLOR: "counsellor",
  DISTRICT_OFFICER: "district",
  POLICE_LIAISON: "police",
  WELFARE_OFFICER: "welfare",
  STATE_ADMIN: "analytics",
  MINISTRY_ADMIN: "analytics",
  SYS_ADMIN: "admin",
  AUDITOR: "audit",
};

/** The page's address for this role. */
export function pageHref(page: StaffPageKey, role: Role): string {
  const p: StaffPage = STAFF_PAGES[page];
  return p.byRole?.[role] ?? p.href;
}

export function homeFor(role: Role): string {
  return pageHref(ROLE_HOME[role], role);
}

export function navFor(role: Role): StaffNavItem[] {
  return (Object.keys(STAFF_PAGES) as StaffPageKey[])
    .filter((key) => canOpen(role, key))
    .map((key) => ({ key, href: pageHref(key, role), label: STAFF_PAGES[key].label, roles: STAFF_PAGES[key].roles }));
}

/** Where a role opens one case (`<address>/<case id>`), or null for a role that cannot open cases. */
export function caseHrefFor(role: Role): string | null {
  if (!canOpen(role, "counsellor")) return null;
  return role === "NHAA_SUPERVISOR" ? "/supervisor/cases" : "/counsellor/cases";
}

/** The page's key (for its translated label, `staff.nav.<key>`), from any of its addresses. */
export function pageKeyOf(href: string): StaffPageKey | null {
  const hit = (Object.entries(STAFF_PAGES) as [StaffPageKey, StaffPage][]).find(([, p]) => p.href === href || Object.values(p.byRole ?? {}).includes(href));
  return hit?.[0] ?? null;
}

export function canOpen(role: Role, page: StaffPageKey): boolean {
  return (STAFF_PAGES[page].roles as readonly Role[]).includes(role);
}

export const ROLE_LABEL: Record<Role, string> = {
  OPERATOR: "Operator",
  NHAA_SUPERVISOR: "NHAA supervisor",
  COUNSELLOR: "Counsellor",
  DISTRICT_OFFICER: "District officer",
  POLICE_LIAISON: "Police liaison",
  WELFARE_OFFICER: "Welfare officer",
  STATE_ADMIN: "State admin",
  MINISTRY_ADMIN: "Ministry admin",
  SYS_ADMIN: "System admin",
  AUDITOR: "Auditor",
};
