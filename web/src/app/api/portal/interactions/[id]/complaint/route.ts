/**
 * POST /api/portal/interactions/{id}/complaint (4 Dec 2026, plan §6.3 "Review your complaint"). After
 * the person confirms on Review: (1) what they typed beyond their account (`added`) goes to the module as
 * their own message, so the safety check reads it; (2) the complaint goes to
 * `PUT /api/v1/integration/…/complaint`. The page then calls `/end` for the docket number. Allowed after
 * the input time cap (like Submit); refused once the case has ended. Sending it again replaces the
 * stored complaint, so a retried submit never registers twice.
 * Public: only this browser's own cases.
 */
import { PortalComplaint, type PortalComplaintReceipt } from "@/contracts/portal";
import { passThrough } from "@/core/portal/assistant";
import { callModule } from "@/core/portal/client";
import { publicPortalRoute } from "@/core/portal/public";
import { originOf } from "@/core/portal/route";
import { ApiError } from "@/lib/problem";

interface Reply {
  showEmergencyPanel?: boolean;
  emergency?: PortalComplaintReceipt["emergency"];
  code?: string;
}

export const POST = publicPortalRoute({ body: PortalComplaint, limit: "other", owned: true }, async ({ req, params, body }) => {
  const id = String(params.id);
  const { added, ...complaint } = body;
  const receipt: PortalComplaintReceipt = { ok: true, showEmergencyPanel: false, emergency: null };
  if (added) {
    const m = await callModule<Reply>(originOf(req), `/interactions/${id}/messages`, { json: { text: added, sender: "VICTIM", inputMethod: "TEXT" } });
    if (m.status !== 201 && m.status !== 200) passThrough(m.status, m.body?.code);
    if (m.body?.showEmergencyPanel) Object.assign(receipt, { showEmergencyPanel: true, emergency: m.body.emergency ?? null });
  }
  const r = await callModule<Reply>(originOf(req), `/interactions/${id}/complaint`, { method: "PUT", json: complaint });
  if (r.status === 400) throw new ApiError("VALIDATION_FAILED", "Please check the details and try again");
  if (r.status !== 200) passThrough(r.status, r.body?.code);
  return receipt;
});
