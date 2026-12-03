/** Supervisor "Assign to" and the "decided by" line (task A.8, FR-CASE-02; docs/hasini_allocation.md §3.5, §6.4–6.5). */
import { describe, expect, it } from "vitest";
import { decidedByLine } from "@/components/staff/assignment-panel";
import { AssignRequest, type AssignmentViewDto } from "@/contracts/shifts";
import { can, type PolicyUser } from "@/core/policies/rbac";
import { ALLOCATION_RULES, ROLES } from "@/models/enums";
import en from "../../messages/en.json";

const view = (over: Partial<AssignmentViewDto> = {}): AssignmentViewDto => ({
  assignedTo: { id: "c1", name: "Priya" },
  rule: "FEWEST_OPEN",
  tiedBefore: 3,
  languageMatch: "EXACT",
  manual: false,
  byName: null,
  at: "2026-11-27T05:00:00.000Z",
  waitingReason: null,
  canAssign: false,
  options: [],
  ...over,
});

describe("decided-by line", () => {
  it("an automatic assignment names the rule and how many were tied", () => {
    expect(decidedByLine(view())).toEqual({ key: "rules.FEWEST_OPEN", values: { n: 3 } });
    expect(decidedByLine(view({ rule: "RANDOM", tiedBefore: 2 }))).toEqual({ key: "rules.RANDOM", values: { n: 2 } });
  });
  it("a manual assignment names the supervisor", () => {
    expect(decidedByLine(view({ manual: true, rule: "MANUAL", byName: "Nivara Supervisor" }))).toEqual({ key: "byManual", values: { name: "Nivara Supervisor" } });
  });
  it("an unassigned case says why it is waiting, or just that it is waiting", () => {
    expect(decidedByLine(view({ assignedTo: null, rule: null, waitingReason: "NO_ONE_ON_DUTY" }))).toEqual({ key: "waiting", values: { reason: "NO_ONE_ON_DUTY" } });
    expect(decidedByLine(view({ assignedTo: null, rule: null }))).toEqual({ key: "unassignedPool", values: {} });
  });
  it("a case assigned before automatic allocation existed shows no line", () => {
    expect(decidedByLine(view({ rule: null }))).toBeNull();
  });
  it("every automatic rule has text (MANUAL uses its own line)", () => {
    const rules = (en.staff as unknown as { assign: { rules: Record<string, string> } }).assign.rules;
    for (const r of ALLOCATION_RULES.filter((x) => x !== "MANUAL")) expect(rules[r]).toBeTruthy();
  });
});

describe("who may assign", () => {
  const u = (role: (typeof ROLES)[number]): PolicyUser => ({ id: "u1", role, districtId: "d1", stateId: "s1" });
  it("only a supervisor holds case.assign, so a counsellor gets 403 on POST /cases/{id}/assign", () => {
    for (const role of ROLES) expect(can(u(role), "case.assign")).toBe(role === "NHAA_SUPERVISOR");
  });
  it("the request takes a counsellor id, or null to unassign", () => {
    const reason = "Language match for the caller";
    expect(AssignRequest.safeParse({ counsellorId: "6aff27710542c5ad231f3e07", reason }).success).toBe(true);
    expect(AssignRequest.safeParse({ counsellorId: null, reason }).success).toBe(true);
    expect(AssignRequest.safeParse({ counsellorId: "me", reason }).success).toBe(false);
    expect(AssignRequest.safeParse({}).success).toBe(false);
    // Supervisor portal part 6: a reason is required (at least 5 characters).
    expect(AssignRequest.safeParse({ counsellorId: null }).success).toBe(false);
    expect(AssignRequest.safeParse({ counsellorId: null, reason: "  ok  " }).success).toBe(false);
  });
});

describe("the decided-by line refreshes live", () => {
  it("reloads only for this case's case.updated or allocation.unassigned", async () => {
    const { concernsAssignment } = await import("@/components/staff/assignment-panel");
    const id = "0123456789abcdef01234567";
    expect(concernsAssignment({ event: "case.updated", data: { caseId: id } }, id)).toBe(true);
    expect(concernsAssignment({ event: "allocation.unassigned", data: { caseId: id } }, id)).toBe(true);
    expect(concernsAssignment({ event: "case.updated", data: { caseId: "fedcba9876543210fedcba98" } }, id)).toBe(false);
    expect(concernsAssignment({ event: "alert.created", data: { caseId: id } }, id)).toBe(false);
    expect(concernsAssignment({ event: "case.updated", data: null }, id)).toBe(false);
  });
});
