/** GET /api/v1/staff/cases/{id}/assignment (task A.8, hasini_allocation.md §5.2): who holds the case and which rule decided; counsellor options for a supervisor. */
import { assignmentView } from "@/core/allocation/service";
import { loadCaseResource } from "@/core/cases/resource";
import { access } from "@/core/policies/rbac";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "case.read" }, async ({ user, params, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  return assignmentView(String(loaded.caseDoc._id), access(user, "case.assign") !== null);
});
