/**
 * POST /api/v1/staff/cases/{id}/assign (task A.8, AL-D1(b), FR-CASE-02): a supervisor assigns, reassigns or unassigns
 * (counsellorId null) a case. A manual choice always wins (AL-D13). Audited. Never changes the stage.
 */
import { AssignRequest } from "@/contracts/shifts";
import { assignmentView, manualAssign } from "@/core/allocation/service";
import { loadCaseResource } from "@/core/cases/resource";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "case.assign", body: AssignRequest }, async ({ user, params, body, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  await manualAssign(String(loaded.caseDoc._id), body.counsellorId, user.id);
  return assignmentView(String(loaded.caseDoc._id), true);
});
