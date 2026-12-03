/**
 * POST /api/v1/integration/interactions/{id}/complaint/draft (4 Dec 2026, API_CONTRACTS §6.6):
 * `{ messageIds }` → 200 `ComplaintDraft`. Organises the person's account (messages already sent on
 * this interaction) into complaint fields of their own words. Never fails because of the AI: without
 * text-analysis consent or a model, every field comes back MISSING (`organised: false`).
 */
import { ComplaintDraftRequest } from "@/contracts/complaint";
import { draftComplaint } from "@/core/complaint/service";
import { loadOwned } from "@/core/integration/owned";
import { ApiError } from "@/lib/problem";
import { route } from "@/lib/route";

export const POST = route({ auth: "api", scope: "interactions:write", body: ComplaintDraftRequest }, async ({ client, params, body }) => {
  const own = await loadOwned(String(params.id), client.id);
  if (own.status !== "ACTIVE") throw new ApiError("INTERACTION_ENDED");
  return draftComplaint(own.id, body.messageIds, { type: "API_CLIENT", id: client.id });
});
