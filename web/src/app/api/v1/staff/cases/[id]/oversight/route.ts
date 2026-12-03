/**
 * Case oversight (supervisor portal part 6). Supervisors only (`case.oversee`).
 * GET: flag state and the latest police referral status. POST: flag or unflag high-risk (reason required).
 */
import { CaseFlagRequest } from "@/contracts/staff";
import { oversightView, setHighRiskFlag } from "@/core/cases/oversight";
import { loadCaseResource } from "@/core/cases/resource";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "case.oversee" }, async ({ params, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  return oversightView(String(loaded.caseDoc._id));
});

export const POST = route({ auth: "staff", action: "case.oversee", body: CaseFlagRequest }, async ({ user, params, body, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  return setHighRiskFlag(user.id, String(loaded.caseDoc._id), body.flagged, body.reason);
});
