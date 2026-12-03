/**
 * POST /api/v1/staff/cases/{id}/escalate-police (supervisor portal part 6): a supervisor sends the case to the police
 * as a referral only (an approved police recommendation and its referral). Police see the minimal referral, never the
 * case (CLAUDE.md rule 8). Supervisors only (`case.oversee`). Audited; the reason is an encrypted case note.
 */
import { PoliceEscalationRequest } from "@/contracts/staff";
import { escalateToPolice } from "@/core/cases/oversight";
import { loadCaseResource } from "@/core/cases/resource";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "case.oversee", body: PoliceEscalationRequest }, async ({ user, params, body, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  return Response.json(await escalateToPolice(user.id, String(loaded.caseDoc._id), body), { status: 201 });
});
