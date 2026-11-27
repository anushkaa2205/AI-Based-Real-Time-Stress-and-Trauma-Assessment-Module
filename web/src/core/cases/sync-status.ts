/**
 * Moves a case forward after a real staff action (task H.2, FR-CASE-05; docs/hasini_portals.md §3.2–3.3).
 * The rules live in `lifecycle.ts` (pure); this file reads the facts, saves the change, writes the
 * audit entry and returns the `case.updated` event for the caller to publish AFTER its commit.
 *
 * - Forward only, Closed stays Closed, nothing here closes a case or approves anything (rule 7).
 * - The audit entry holds stages and the trigger only, never case text (rule 9).
 */
import type { ClientSession, HydratedDocument, Types } from "mongoose";
import { record } from "@/core/audit/record";
import type { AuditEntryInput } from "@/core/audit/chain";
import { autoStatus } from "@/core/cases/lifecycle";
import { queueChannelsFor, type OutboundEvent } from "@/lib/realtime/channels";
import { Case, FollowUp, Recommendation, type ActorType, type CaseDoc } from "@/models";
import { RECOMMENDATION_STATUSES, SUPPORT_TYPES, type CaseStatus } from "@/models/enums";

/** The real staff actions that can move a case (plan §3.2). */
export type StageTrigger = "CASE_OPENED" | "ALERT_ACKNOWLEDGED" | "CALL_TAKEN" | "SUPPORT_DECIDED" | "FOLLOW_UP_SCHEDULED" | "SCORING";

const APPROVED = RECOMMENDATION_STATUSES[1];
const AUTO_TRIGGERED = RECOMMENDATION_STATUSES[3];
const EMERGENCY_SUPPORT = SUPPORT_TYPES[5];

/**
 * What moves a case to "Support arranged" (D9, option A): support a person approved (any type), or
 * emergency support the rules auto-trigger for a Critical case. The automatic Low-band information is
 * not "support arranged": it would move almost every case before staff see it. (The tracking page
 * still lists that information; this only decides the stage.)
 */
export function countsAsSupportArranged(r: { type: string; status: string }): boolean {
  return r.status === APPROVED || (r.status === AUTO_TRIGGERED && r.type === EMERGENCY_SUPPORT);
}

/** The same rule as a database filter (kept next to `countsAsSupportArranged`; tests check they agree). */
export const SUPPORT_ARRANGED_FILTER = { $or: [{ status: APPROVED }, { status: AUTO_TRIGGERED, type: EMERGENCY_SUPPORT }] };

export interface StageActor {
  type: ActorType;
  id: string;
}

export interface StagePlan {
  from: CaseStatus;
  to: CaseStatus;
  changed: boolean;
}

/** Pure: where the case should go, given what is true now and whether staff have just seen it. */
export function planStage(f: { current: CaseStatus; seenByStaff: boolean; supportArranged: boolean; followUpScheduled: boolean }): StagePlan {
  const to = autoStatus(f);
  return { from: f.current, to, changed: to !== f.current };
}

/** Pure: the audit entry for an automatic change. Stages and trigger only (rule 9). */
export function stageAuditEntry(caseId: string, plan: StagePlan, trigger: StageTrigger, actor: StageActor): AuditEntryInput {
  return {
    actorType: actor.type,
    actorId: actor.id,
    action: "case.stage.auto",
    entityType: "case",
    entityId: caseId,
    metadata: { fromStatus: plan.from, toStatus: plan.to, trigger },
  };
}

/** Reads the two facts from the database (one after the other: a transaction session runs one operation at a time). */
async function readFacts(caseId: Types.ObjectId, session: ClientSession | null): Promise<{ supportArranged: boolean; followUpScheduled: boolean }> {
  const support = await Recommendation.exists({ caseId, ...SUPPORT_ARRANGED_FILTER }).session(session);
  const followUp = await FollowUp.exists({ caseId, status: "SCHEDULED" }).session(session);
  return { supportArranged: !!support, followUpScheduled: !!followUp };
}

interface StageOptions {
  trigger: StageTrigger;
  actor: StageActor;
  /** Opened by a counsellor or supervisor, call taken, or alert acknowledged. */
  seenByStaff?: boolean;
  session?: ClientSession;
  now?: Date;
}

/**
 * For the scoring pipeline: updates the case document it already holds (the pipeline saves it in its
 * own transaction and already queues `case.updated` with the case's status).
 */
export async function applyCaseStatus(caseDoc: HydratedDocument<CaseDoc>, opts: StageOptions & { session: ClientSession }): Promise<StagePlan> {
  const facts = await readFacts(caseDoc._id, opts.session);
  const plan = planStage({ current: caseDoc.status as CaseStatus, seenByStaff: !!opts.seenByStaff, ...facts });
  if (!plan.changed) return plan;
  caseDoc.status = plan.to;
  caseDoc.statusChangedAt = opts.now ?? new Date();
  await record(stageAuditEntry(String(caseDoc._id), plan, opts.trigger, opts.actor), opts.session);
  return plan;
}

/**
 * For staff actions: re-reads the case, moves it if the facts say so, and returns the `case.updated`
 * events to publish after the caller's commit (empty when nothing changed). The update is conditional
 * on the stage it read, so two people acting at once cannot overwrite each other.
 */
export async function syncCaseStatus(caseId: Types.ObjectId | string, opts: StageOptions): Promise<StagePlan & { events: OutboundEvent<"case.updated">[] }> {
  const session = opts.session ?? null;
  const c = await Case.findById(caseId).session(session);
  if (!c) return { from: "NEW", to: "NEW", changed: false, events: [] };
  const facts = await readFacts(c._id, session);
  const plan = planStage({ current: c.status as CaseStatus, seenByStaff: !!opts.seenByStaff, ...facts });
  if (!plan.changed) return { ...plan, events: [] };

  const now = opts.now ?? new Date();
  const res = await Case.updateOne({ _id: c._id, status: plan.from }, { $set: { status: plan.to, statusChangedAt: now } }, { session: opts.session });
  if (res.modifiedCount !== 1) return { ...plan, changed: false, events: [] }; // someone changed it first; their change stands
  await record(stageAuditEntry(String(c._id), plan, opts.trigger, opts.actor), opts.session);

  c.status = plan.to;
  c.statusChangedAt = now;
  // Loaded here, not at the top: the pipeline imports this file, so a top-level import would be circular.
  const { caseEventData } = await import("@/core/pipeline/score");
  const data = caseEventData(c.toObject());
  return { ...plan, events: queueChannelsFor(c.districtId ? String(c.districtId) : null, c.assignedCounsellorId ? String(c.assignedCounsellorId) : null).map((channel) => ({ channel, event: "case.updated" as const, data })) };
}
