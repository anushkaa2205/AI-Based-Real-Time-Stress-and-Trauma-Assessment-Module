/**
 * Case oversight (supervisor portal part 6, 3 Dec 2026): a supervisor's reasons for moving a case, flagging a case
 * as high-risk for attention, and escalating a case to the police.
 *
 * - Reasons are staff wording that may mention the case, so they are saved as encrypted case notes (with a kind),
 *   never in the audit metadata or the assignment history.
 * - The flag is for attention only: it never changes the SVI or the band (rules 3 and 5).
 * - "Escalate to police" creates the same minimal referral police already see (an approved police recommendation
 *   plus its referral, in one transaction). Police never see the case itself (rule 8). The supervisor's decision is
 *   the human approval (rule 7).
 */
import mongoose, { Types } from "mongoose";
import { record } from "@/core/audit/record";
import { encrypt } from "@/core/privacy/crypto";
import { checkReferralText, contactRoute, isOpenReferral, referralDueAt } from "@/core/referrals/rules";
import { ApiError } from "@/lib/problem";
import { Assessment, Case, CaseNote, Recommendation, Referral, User, type CaseNoteKind, type ReferralStatus, type Urgency } from "@/models";

/** A reason must say something: at least this many characters (same as other reasons in the portal). */
export const MIN_REASON = 5;

/** Pure: the reason, trimmed, or a REASON_REQUIRED error. */
export function requireReason(reason: string | null | undefined): string {
  const r = (reason ?? "").trim();
  if (r.length < MIN_REASON) throw new ApiError("REASON_REQUIRED", `Give a reason of at least ${MIN_REASON} characters`);
  return r;
}

/** Saves a supervisor's reason as an encrypted case note of the given kind. */
export async function addReasonNote(caseId: string, authorId: string, kind: CaseNoteKind, reason: string): Promise<void> {
  await CaseNote.create({ caseId, authorId, kind, bodyEnc: encrypt(reason) });
}

export interface OversightView {
  flagged: boolean;
  flaggedAt: string | null;
  flaggedBy: string | null;
  /** The latest police referral for this case, if any (its status only) */
  police: { status: ReferralStatus; createdAt: string } | null;
  hasDistrict: boolean;
}

export async function oversightView(caseId: string): Promise<OversightView> {
  const c = await Case.findById(caseId).select("flaggedAt flaggedById districtId").lean();
  if (!c) throw new ApiError("NOT_FOUND");
  const [by, ref] = await Promise.all([
    c.flaggedById ? User.findById(c.flaggedById).select("name").lean() : null,
    Referral.findOne({ caseId, targetRole: "POLICE_LIAISON" }).sort({ createdAt: -1 }).select("status createdAt").lean(),
  ]);
  return {
    flagged: !!c.flaggedAt,
    flaggedAt: c.flaggedAt ? new Date(c.flaggedAt).toISOString() : null,
    flaggedBy: by?.name ?? null,
    police: ref ? { status: ref.status as ReferralStatus, createdAt: new Date((ref as { createdAt: Date }).createdAt).toISOString() } : null,
    hasDistrict: !!c.districtId,
  };
}

/** Flag or unflag a case as high-risk (attention only). The reason is a note; the audit has no text. */
export async function setHighRiskFlag(supervisorId: string, caseId: string, flagged: boolean, reason: string): Promise<OversightView> {
  const why = requireReason(reason);
  const c = await Case.findById(caseId).select("flaggedAt status").lean();
  if (!c) throw new ApiError("NOT_FOUND");
  if (flagged === !!c.flaggedAt) return oversightView(caseId);
  if (flagged && c.status === "CLOSED") throw new ApiError("INVALID_TRANSITION", "A closed case cannot be flagged");
  await Case.updateOne({ _id: caseId }, flagged ? { $set: { flaggedAt: new Date(), flaggedById: new Types.ObjectId(supervisorId) } } : { $unset: { flaggedAt: "", flaggedById: "" } });
  await addReasonNote(caseId, supervisorId, flagged ? "FLAG" : "UNFLAG", why);
  await record({ actorType: "USER", actorId: supervisorId, action: flagged ? "case.flag" : "case.unflag", entityType: "case", entityId: caseId });
  return oversightView(caseId);
}

export interface PoliceEscalation {
  actionRequested: string;
  locationHint?: string;
  urgency: Urgency;
  reason: string;
}

/** Escalate to police: an approved police recommendation and its referral, in one transaction. */
export async function escalateToPolice(supervisorId: string, caseId: string, body: PoliceEscalation): Promise<OversightView> {
  const why = requireReason(body.reason);
  const c = await Case.findById(caseId).select("docketNumber districtId status isPortal").lean();
  if (!c) throw new ApiError("NOT_FOUND");
  if (c.status === "CLOSED") throw new ApiError("INVALID_TRANSITION", "A closed case cannot be escalated");
  // Police see referrals per district: without one, nobody would receive it.
  if (!c.districtId) throw new ApiError("VALIDATION_FAILED", "This case has no district yet, so no police liaison would receive the referral");
  const open = await Referral.find({ caseId, targetRole: "POLICE_LIAISON" }).select("status").lean();
  if (open.some((r) => isOpenReferral(r.status as ReferralStatus))) throw new ApiError("INVALID_TRANSITION", "A police referral for this case is already open");
  const text = checkReferralText("POLICE_INTERVENTION", { actionRequested: body.actionRequested, locationHint: body.locationHint });
  if (!text.ok) throw new ApiError("REFERRAL_TOO_DETAILED", text.detail);
  // A recommendation needs the assessment it came from: the latest one for this case.
  const assessment = await Assessment.findOne({ caseId }).sort({ createdAt: -1 }).select("interactionId").lean();
  if (!assessment) throw new ApiError("VALIDATION_FAILED", "This case has no assessment yet");

  const now = new Date();
  const recId = new Types.ObjectId();
  const refId = new Types.ObjectId();
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Recommendation.create(
        [
          {
            _id: recId,
            caseId,
            interactionId: assessment.interactionId,
            assessmentId: assessment._id,
            type: "POLICE_INTERVENTION",
            ruleId: "SUP-ESCALATE-POLICE",
            reason: "Escalated to the police by a supervisor",
            urgency: body.urgency,
            responsibleRole: "POLICE_LIAISON",
            status: "APPROVED",
            decision: { byUserId: supervisorId, at: now },
            referralId: refId,
          },
        ],
        { session },
      );
      await Referral.collection.insertOne(
        {
          _id: refId,
          recommendationId: recId,
          caseId: new Types.ObjectId(caseId),
          docketNumber: c.docketNumber,
          isPortal: c.isPortal === true,
          type: "POLICE_INTERVENTION",
          targetRole: "POLICE_LIAISON",
          districtId: c.districtId,
          actionRequested: text.actionRequested,
          ...(text.locationHint ? { locationHint: text.locationHint } : {}),
          contactRoute: contactRoute(c.docketNumber),
          urgency: body.urgency,
          dueAt: referralDueAt(body.urgency, null, now),
          status: "PENDING",
          history: [{ status: "PENDING", byUserId: new Types.ObjectId(supervisorId), at: now }],
          createdAt: now,
          updatedAt: now,
        },
        { session },
      );
      await CaseNote.create([{ caseId, authorId: supervisorId, kind: "POLICE", bodyEnc: encrypt(why) }], { session });
      await record(
        { actorType: "USER", actorId: supervisorId, action: "case.escalatePolice", entityType: "case", entityId: caseId, metadata: { referralId: String(refId), urgency: body.urgency } },
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  return oversightView(caseId);
}
