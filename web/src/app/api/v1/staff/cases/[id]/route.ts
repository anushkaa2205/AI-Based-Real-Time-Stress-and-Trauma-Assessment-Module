/**
 * GET   /api/v1/staff/cases/{id}: case detail (task 5.3), audited as case.view (FR-AUD-01).
 * PATCH /api/v1/staff/cases/{id}: status and assignment (task 5.5, FR-CASE-02/05).
 */
import { CasePatchRequest } from "@/contracts/staff";
import { record } from "@/core/audit/record";
import { manualAssign } from "@/core/allocation/service";
import { checkCasePatch } from "@/core/cases/assignment";
import { addReasonNote, requireReason } from "@/core/cases/oversight";
import { caseDetail } from "@/core/cases/detail";
import { loadCaseResource } from "@/core/cases/resource";
import { syncCaseStatus } from "@/core/cases/sync-status";
import { caseEventData } from "@/core/pipeline/score";
import { ApiError } from "@/lib/problem";
import { queueChannelsFor } from "@/lib/realtime/channels";
import { publish } from "@/lib/realtime/publish";
import { route } from "@/lib/route";
import { Case, FollowUp } from "@/models";

export const GET = route({ auth: "staff", action: "case.read" }, async ({ user, params, authorize }) => {
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.read", loaded.resource);
  await record({ actorType: "USER", actorId: user.id, action: "case.view", entityType: "case", entityId: String(loaded.caseDoc._id) });
  // A.7 (§3.3): the first time the ASSIGNED counsellor opens the case counts as "opened in time".
  await Case.updateOne({ _id: loaded.caseDoc._id, assignedCounsellorId: user.id, "assignment.openedAt": null }, { $set: { "assignment.openedAt": new Date() } });
  // H.2: a counsellor or supervisor opening the case moves it to Being reviewed (plan §3.2).
  if (user.role === "COUNSELLOR" || user.role === "NHAA_SUPERVISOR") {
    const moved = await syncCaseStatus(loaded.caseDoc._id, { trigger: "CASE_OPENED", seenByStaff: true, actor: { type: "USER", id: user.id } });
    if (moved.changed) {
      await publish(moved.events);
      return caseDetail(user, await loadCaseResource(String(loaded.caseDoc._id)));
    }
  }
  return caseDetail(user, loaded);
});

export const PATCH = route({ auth: "staff", action: "case.review", body: CasePatchRequest }, async ({ user, params, body, authorize }) => {
  // A.U (URGENT, AL-D0): only a supervisor assigns. Checked first, before anything is read or saved.
  const allowed = checkCasePatch(user.role, body);
  if (!allowed.ok) throw new ApiError(allowed.code, allowed.detail);
  // Supervisor portal part 6: a manual (re)assignment needs a reason. Checked before anything is saved.
  const assignReason = body.assignedCounsellorId !== undefined ? requireReason(body.assignReason) : null;
  const loaded = await loadCaseResource(String(params.id));
  authorize("case.review", loaded.resource);
  authorize("case.read", loaded.resource);
  const c = await Case.findById(loaded.caseDoc._id);
  if (!c) throw new ApiError("NOT_FOUND");

  if (body.status === "CLOSED" && (c.currentBand === "HIGH" || c.currentBand === "CRITICAL")) {
    // FR-REC-09: High/Critical cases close with a follow-up, or a written reason.
    const hasFollowUp = await FollowUp.exists({ caseId: c._id, status: "SCHEDULED" });
    if (!hasFollowUp && (body.reason ?? "").length < 5) throw new ApiError("FOLLOW_UP_REQUIRED", "Schedule a follow-up or give a reason for closing");
  }
  const before = { status: c.status, assigned: c.assignedCounsellorId ? String(c.assignedCounsellorId) : null };
  if (body.status) {
    if (body.status !== c.status) c.statusChangedAt = new Date(); // D3: the person's "last updated" moves
    c.status = body.status;
    if (body.status === "CLOSED") c.closedAt = new Date();
  }
  c.waitingSince = new Date(); // a responder acted
  await c.save();
  // A.8: a supervisor's assignment goes through the same service as POST /assign (history, audit, events).
  if (body.assignedCounsellorId !== undefined && (await manualAssign(String(c._id), body.assignedCounsellorId ?? null, user.id)))
    await addReasonNote(String(c._id), user.id, "ASSIGNMENT", assignReason!);
  await record({
    actorType: "USER",
    actorId: user.id,
    action: "case.update",
    entityType: "case",
    entityId: String(c._id),
    metadata: { fromStatus: before.status, toStatus: c.status, assignedChanged: before.assigned !== (c.assignedCounsellorId ? String(c.assignedCounsellorId) : null) },
  });
  await publish(queueChannelsFor(c.districtId ? String(c.districtId) : null, c.assignedCounsellorId ? String(c.assignedCounsellorId) : null).map((channel) => ({ channel, event: "case.updated" as const, data: caseEventData(c.toObject()) })));
  return caseDetail(user, await loadCaseResource(String(c._id)));
});
