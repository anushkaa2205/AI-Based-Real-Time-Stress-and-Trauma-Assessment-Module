/**
 * URGENT: only a supervisor assigns a case (task A.U, doubt AL-D0, FR-CASE-02;
 * docs/hasini_allocation.md §3A.4). Without this, a counsellor could assign a case to themselves
 * through PATCH /cases/{id} and then read the victim's identity (identity.read follows the assignment).
 */
import { describe, expect, it } from "vitest";
import { ASSIGNING_ROLES, canAssign, checkCasePatch } from "@/core/cases/assignment";
import { can, type PolicyResource, type PolicyUser } from "@/core/policies/rbac";
import { ROLES, type Role } from "@/models/enums";

const me = "c1";
const other = "c2";
const user = (role: Role, id = me): PolicyUser => ({ id, role, districtId: "d1", stateId: "s1", isOnDuty: true });
const SOMEONE = "6aff27710542c5ad231f3e07";

/** What the PATCH route does: refuse first, otherwise apply the body to the case. */
function patch(u: PolicyUser, caseBefore: PolicyResource, body: { status?: string; assignedCounsellorId?: string | null }) {
  const check = checkCasePatch(u.role, body);
  if (!check.ok) return { status: 403 as const, code: check.code, caseAfter: caseBefore };
  const caseAfter = body.assignedCounsellorId !== undefined ? { ...caseBefore, assignedCounsellorId: body.assignedCounsellorId } : caseBefore;
  return { status: 200 as const, caseAfter };
}

describe("only a supervisor assigns", () => {
  it("the supervisor is the only assigning role", () => {
    expect(ASSIGNING_ROLES).toEqual(["NHAA_SUPERVISOR"]);
    for (const role of ROLES) expect(canAssign(role)).toBe(role === "NHAA_SUPERVISOR");
  });

  it("a counsellor cannot assign a case to someone else (403, not ignored)", () => {
    expect(checkCasePatch("COUNSELLOR", { assignedCounsellorId: SOMEONE })).toEqual({ ok: false, code: "FORBIDDEN", detail: expect.any(String) });
  });

  it("a counsellor cannot assign a case to themselves", () => {
    const r = patch(user("COUNSELLOR"), { assignedCounsellorId: other, shareWithCounsellor: true }, { assignedCounsellorId: me });
    expect(r.status).toBe(403);
    expect(r.caseAfter.assignedCounsellorId).toBe(other);
  });

  it("a counsellor cannot unassign a case either (null counts as an assignment change)", () => {
    expect(checkCasePatch("COUNSELLOR", { assignedCounsellorId: null }).ok).toBe(false);
  });

  it("the whole request is refused when it also changes the stage: nothing is applied", () => {
    const r = patch(user("COUNSELLOR"), { assignedCounsellorId: other }, { status: "UNDER_REVIEW", assignedCounsellorId: me });
    expect(r.status).toBe(403);
  });

  it("a counsellor can still change the stage of a case (stage-only body)", () => {
    expect(checkCasePatch("COUNSELLOR", { status: "ACTION_TAKEN" } as { assignedCounsellorId?: string | null })).toEqual({ ok: true });
    expect(patch(user("COUNSELLOR"), { assignedCounsellorId: me }, { status: "ACTION_TAKEN" }).status).toBe(200);
  });

  it("a supervisor can assign, reassign and unassign", () => {
    expect(checkCasePatch("NHAA_SUPERVISOR", { assignedCounsellorId: SOMEONE })).toEqual({ ok: true });
    expect(checkCasePatch("NHAA_SUPERVISOR", { assignedCounsellorId: null })).toEqual({ ok: true });
    expect(patch(user("NHAA_SUPERVISOR", "s1"), { assignedCounsellorId: other }, { assignedCounsellorId: me }).caseAfter.assignedCounsellorId).toBe(me);
  });

  it("no other role can assign (operator, district officer, police, welfare, admins, auditor)", () => {
    for (const role of ROLES.filter((r) => r !== "NHAA_SUPERVISOR")) expect(checkCasePatch(role, { assignedCounsellorId: SOMEONE }).ok).toBe(false);
  });
});

describe("after a blocked self-assignment, identity stays closed", () => {
  it("identity.read is still denied, because the case is still someone else's", () => {
    const c = user("COUNSELLOR");
    const before: PolicyResource = { assignedCounsellorId: other, shareWithCounsellor: true };
    expect(can(c, "identity.read", before)).toBe(false);
    const r = patch(c, before, { assignedCounsellorId: me });
    expect(r.status).toBe(403);
    expect(can(c, "identity.read", r.caseAfter)).toBe(false);
  });

  it("identity.read is still denied for an unassigned case after a blocked self-assignment", () => {
    const c = user("COUNSELLOR");
    const before: PolicyResource = { assignedCounsellorId: null, shareWithCounsellor: true };
    const r = patch(c, before, { assignedCounsellorId: me });
    expect(r.status).toBe(403);
    expect(can(c, "identity.read", r.caseAfter)).toBe(false);
  });

  it("only when a supervisor assigns the case does the counsellor (with consent) get identity", () => {
    const c = user("COUNSELLOR");
    const assigned = patch(user("NHAA_SUPERVISOR", "s1"), { assignedCounsellorId: null, shareWithCounsellor: true }, { assignedCounsellorId: me }).caseAfter;
    expect(can(c, "identity.read", assigned)).toBe(true);
  });
});
