/**
 * PUT /api/v1/integration/interactions/{id}/complaint (4 Dec 2026, API_CONTRACTS §6.6):
 * `ComplaintSubmission` → 200 `{ ok, savedAt }`. Stores the complaint the person confirmed: encrypted
 * on the case, contact details in the PII vault only. May be sent again until the interaction ends
 * (the last one wins), so a retried submit never registers twice.
 */
import { ComplaintSubmission } from "@/contracts/complaint";
import { saveComplaint } from "@/core/complaint/service";
import { loadOwned } from "@/core/integration/owned";
import { ApiError } from "@/lib/problem";
import { route } from "@/lib/route";

export const PUT = route({ auth: "api", scope: "interactions:write", body: ComplaintSubmission }, async ({ client, params, body }) => {
  const own = await loadOwned(String(params.id), client.id);
  if (own.status !== "ACTIVE") throw new ApiError("INTERACTION_ENDED");
  const saved = await saveComplaint(own.id, body, { type: "API_CLIENT", id: client.id });
  return { ok: true as const, savedAt: saved.savedAt };
});
