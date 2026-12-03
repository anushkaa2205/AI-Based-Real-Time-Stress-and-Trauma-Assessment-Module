/**
 * POST /api/portal/interactions/{id}/organise (4 Dec 2026, plan §6.3 "Organise your information").
 * Asks the module to organise the person's account (`POST /api/v1/integration/…/complaint/draft`) and
 * returns the draft: per field, a status and the person's own words. If the module cannot organise it,
 * the person still goes on with an empty draft and fills the fields in themselves (rule 4).
 * Public: only this browser's own cases; nothing about the assessment leaves (rule 1).
 */
import { ComplaintDraft } from "@/contracts/complaint";
import { PortalOrganise } from "@/contracts/portal";
import { fallbackDraft } from "@/core/complaint/draft";
import { passThrough } from "@/core/portal/assistant";
import { callModule } from "@/core/portal/client";
import { publicPortalRoute } from "@/core/portal/public";
import { originOf } from "@/core/portal/route";

export const POST = publicPortalRoute({ body: PortalOrganise, limit: "other", owned: true }, async ({ req, params, body }) => {
  const r = await callModule<unknown>(originOf(req), `/interactions/${String(params.id)}/complaint/draft`, { json: body });
  if (r.status === 404 || r.status === 409) passThrough(r.status, (r.body as { code?: string } | null)?.code);
  const parsed = r.status === 200 ? ComplaintDraft.safeParse(r.body) : null;
  return parsed?.success ? parsed.data : fallbackDraft();
});
