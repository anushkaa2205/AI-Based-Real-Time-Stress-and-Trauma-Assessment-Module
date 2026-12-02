/**
 * Who may change a case's assignment (task A.U, URGENT; docs/hasini_allocation.md §3A.4, doubt AL-D0;
 * FR-CASE-02). Pure: role and request body in, decision out.
 *
 * `identity.read` lets the ASSIGNED counsellor read the victim's identity, so assigning must never be
 * open to counsellors: otherwise a counsellor could assign a case to themselves and read it. Only a
 * supervisor assigns. A request that tries anyway is refused (403), not quietly ignored, so the
 * attempt is visible.
 */
import type { Role } from "@/models/enums";

/** Roles allowed to assign, reassign or unassign a case. */
export const ASSIGNING_ROLES: readonly Role[] = ["NHAA_SUPERVISOR"];

export function canAssign(role: Role): boolean {
  return ASSIGNING_ROLES.includes(role);
}

/**
 * For `PATCH /cases/{id}`: whether this body may be applied by this role. A body that carries
 * `assignedCounsellorId` (any value, `null` included) needs an assigning role. Stage-only bodies
 * are not affected (the existing `case.review` check still applies).
 */
export function checkCasePatch(role: Role, body: { assignedCounsellorId?: string | null }): { ok: true } | { ok: false; code: "FORBIDDEN"; detail: string } {
  if (body.assignedCounsellorId !== undefined && !canAssign(role)) {
    return { ok: false, code: "FORBIDDEN", detail: "Only a supervisor can assign or reassign a case" };
  }
  return { ok: true };
}
