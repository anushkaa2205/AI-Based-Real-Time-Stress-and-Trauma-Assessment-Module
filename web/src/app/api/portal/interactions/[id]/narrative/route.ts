/**
 * POST /api/portal/interactions/{id}/narrative (4 Dec 2026, plan §6.3 "Tell us what happened"). The
 * person's account, sent only when they press Continue (never while they type). The relay sends it to
 * `POST /api/v1/integration/…/messages` as the person's own words, in parts of at most 2,000
 * characters, so the safety check and analysis read it like any message (rules 4 and 6). Returns the
 * message ids (for organising and submitting) and the one allowed risk signal (rule 1).
 * Public: only this browser's own cases.
 */
import { PortalNarrative, type PortalNarrativeReceipt } from "@/contracts/portal";
import { splitAccount } from "@/core/complaint/draft";
import { openCase, passThrough } from "@/core/portal/assistant";
import { callModule } from "@/core/portal/client";
import { MAX_MESSAGES_PER_CASE, publicPortalRoute } from "@/core/portal/public";
import { originOf } from "@/core/portal/route";
import { ApiError } from "@/lib/problem";
import { Message } from "@/models";

interface MessageReply {
  messageId?: string;
  showEmergencyPanel?: boolean;
  emergency?: PortalNarrativeReceipt["emergency"];
  code?: string;
}

export const POST = publicPortalRoute({ body: PortalNarrative, limit: "message", owned: true }, async ({ req, params, body }) => {
  const id = String(params.id);
  await openCase(id, Date.now());
  const parts = splitAccount(body.text);
  const typed = await Message.countDocuments({ interactionId: id, sender: "VICTIM", modality: "TEXT" });
  if (typed + parts.length > MAX_MESSAGES_PER_CASE) throw new ApiError("RATE_LIMITED", "This case has reached its message limit");
  const receipt: PortalNarrativeReceipt = { ok: true, messageIds: [], showEmergencyPanel: false, emergency: null };
  for (const text of parts) {
    const r = await callModule<MessageReply>(originOf(req), `/interactions/${id}/messages`, { json: { text, sender: "VICTIM", inputMethod: "TEXT" } });
    if ((r.status !== 201 && r.status !== 200) || !r.body?.messageId) passThrough(r.status, r.body?.code);
    receipt.messageIds.push(r.body.messageId);
    if (r.body.showEmergencyPanel) {
      receipt.showEmergencyPanel = true;
      receipt.emergency = r.body.emergency ?? receipt.emergency;
    }
  }
  return receipt;
});
