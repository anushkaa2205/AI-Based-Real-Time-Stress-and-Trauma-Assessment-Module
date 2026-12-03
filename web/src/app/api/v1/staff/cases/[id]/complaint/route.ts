/**
 * GET /api/v1/staff/cases/{id}/complaint (4 Dec 2026, API_CONTRACTS §5.2): the complaint the person
 * registered on the portal, or `{ complaint: null }`. It is the person's own account, so it follows the
 * transcript rule exactly (`case.transcript.read`, §4 rule 3: counsellors need the person's sharing
 * consent; police and welfare never, rule 8). Contact details are not here: they stay behind
 * `GET …/identity`. Every read is audited as complaint.view.
 */
import { StoredComplaint } from "@/contracts/complaint";
import { record } from "@/core/audit/record";
import { loadCaseResource } from "@/core/cases/resource";
import { decrypt } from "@/core/privacy/crypto";
import { route } from "@/lib/route";
import { Case } from "@/models";

export const GET = route({ auth: "staff", action: "case.transcript.read" }, async ({ user, params, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.transcript.read", loaded.resource);
  const c = await Case.findById(loaded.caseDoc._id).select("complaintEnc").lean();
  if (!c?.complaintEnc) return { complaint: null };
  let complaint: StoredComplaint | null = null;
  try {
    const parsed = StoredComplaint.safeParse(JSON.parse(decrypt(c.complaintEnc)));
    complaint = parsed.success ? parsed.data : null;
  } catch {
    complaint = null;
  }
  await record({ actorType: "USER", actorId: user.id, action: "complaint.view", entityType: "case", entityId: String(loaded.caseDoc._id) });
  return { complaint };
});
