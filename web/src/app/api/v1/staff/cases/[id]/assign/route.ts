/**
 * POST /api/v1/staff/cases/{id}/assign (task A.8, AL-D1(b), FR-CASE-02): a supervisor assigns, reassigns or unassigns
 * (counsellorId null) a case. A manual choice always wins (AL-D13). Audited. Never changes the stage.
 * Supervisor portal part 6: a reason is required; it is saved as an encrypted case note, never in the audit.
 */
import { AssignRequest } from "@/contracts/shifts";
import { assignmentView, manualAssign } from "@/core/allocation/service";
import { addReasonNote } from "@/core/cases/oversight";
import { loadCaseResource } from "@/core/cases/resource";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "case.assign", body: AssignRequest }, async ({ user, params, body, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  const id = String(loaded.caseDoc._id);
  if (await manualAssign(id, body.counsellorId, user.id)) await addReasonNote(id, user.id, "ASSIGNMENT", body.reason);
  return assignmentView(id, true);
});
