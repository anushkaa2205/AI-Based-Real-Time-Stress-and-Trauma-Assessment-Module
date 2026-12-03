/**
 * POST /api/portal/interactions/{id}/mic (2 Dec 2026; plan §6.3, §7). One conversation now has both
 * Write and Speak, so the single live microphone line (free tier) is claimed the first time the person
 * taps Speak, instead of when the conversation starts. Busy while someone else spoke or wrote recently;
 * idle holders are released and keep their conversation (they can still write). A signed-in supervisor
 * may take the line over. Public: only this browser's own cases; nothing about the assessment leaves.
 */
import { PortalMic, type PortalMicResult } from "@/contracts/portal";
import { openCase } from "@/core/portal/assistant";
import { LIVE_REF, micClaim, ownedIds, publicPortalRoute, TEXT_REF } from "@/core/portal/public";
import { access } from "@/core/policies/rbac";
import { ApiError } from "@/lib/problem";
import { currentStaff } from "@/lib/staff-session";
import { Interaction } from "@/models";

export const POST = publicPortalRoute({ body: PortalMic, limit: "other", owned: true }, async ({ req, params, body }) => {
  const id = String(params.id);
  const now = Date.now();
  await openCase(id, now);
  const holders = await Interaction.find({ externalRef: LIVE_REF, status: "ACTIVE", isPortal: true }).select("_id updatedAt").limit(10).lean();
  const staff = body.takeover ? await currentStaff() : null;
  const takeover = !!staff && !!access(staff, "portal.takeover");
  const claim = micClaim(
    holders.map((h) => ({ id: String(h._id), updatedAt: h.updatedAt as Date })),
    id,
    now,
    takeover,
    ownedIds(req), // this browser's own earlier cases never block it
  );
  if (!claim.ok) throw new ApiError("LINE_BUSY");
  if (claim.release.length) await Interaction.updateMany({ _id: { $in: claim.release } }, { $set: { externalRef: TEXT_REF } }, { timestamps: false });
  await Interaction.updateOne({ _id: id }, { $set: { externalRef: LIVE_REF } }, { timestamps: false });
  const out: PortalMicResult = { ok: true };
  return out;
});
