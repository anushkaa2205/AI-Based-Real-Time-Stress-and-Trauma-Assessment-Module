/**
 * Automatic case allocation (task A.6, FR-CASE-02; docs/hasini_allocation.md §3.2–3.4, §3.7).
 * Loads the facts, asks the pure `chooseCounsellor` (A.5), and records the assignment race-safely.
 *
 * Race safety (§3.4): one transaction reads the counsellor's `allocationSeq`, counts their open cases
 * (a query, never the stored counter, AL-D5), claims the case only if it is still unassigned (or still
 * held by the expected person), and bumps `allocationSeq` only if it has not changed. A parallel
 * assignment to the same counsellor therefore fails one of the two; it is rolled back and chosen again.
 * Two assignments of the same case: only one claim succeeds.
 *
 * Never changes the case stage (H.2); audit and history carry ids, rule names and numbers only (rule 9);
 * real-time events are published after commit.
 */
import { randomInt } from "node:crypto";
import mongoose, { Types, type ClientSession } from "mongoose";
import type { AssignmentViewDto } from "@/contracts/shifts";
import { record } from "@/core/audit/record";
import { ApiError } from "@/lib/problem";
import { QUEUE_SORT } from "@/core/cases/queue";
import { caseEventData } from "@/core/pipeline/score";
import { rotaFor } from "@/core/shifts/service";
import { indiaDate, indiaMidnight } from "@/core/shifts/times";
import { SUPERVISORS, queueChannelsFor, userChannel, type OutboundEvent } from "@/lib/realtime/channels";
import { publish } from "@/lib/realtime/publish";
import { Case, CaseAssignment, Job, OPEN_CASE_STATUSES, SHIFT_ROLES, User, type AllocationRule, type AssignmentEndReason, type AssignmentTrigger, type RiskBand } from "@/models";
import { openCheckAt, shiftEndedAt, shouldReassignUnopened } from "./timeouts";
import { counsellorOptions } from "./unassigned";
import { activeConfig } from "@/core/scoring/activeConfig";
import type { AllocationPolicyConfig } from "@/core/scoring/types";
import { chooseCounsellor, type Candidate, type CaseFacts, type LanguageMatch, type NoOneReason } from "./choose";

// ---- The commit step, written against a small interface so it can be tested without a database ----

export type CommitResult = "ASSIGNED" | "COUNSELLOR_FULL" | "CASE_TAKEN" | "CONFLICT";

export interface AssignmentFields {
  at: Date;
  rule: AllocationRule;
  tiedBefore: number;
  languageMatch: LanguageMatch | null;
  trigger: AssignmentTrigger;
  manual: boolean;
}

export interface AssignTx {
  readSeq(counsellorId: string): Promise<number | null>;
  countOpen(counsellorId: string): Promise<number>;
  claimCase(caseId: string, expectedHolder: string | null, counsellorId: string, fields: AssignmentFields): Promise<boolean>;
  bumpSeq(counsellorId: string, expected: number | null): Promise<boolean>;
  endPrevious(caseId: string, reason: AssignmentEndReason, at: Date): Promise<void>;
  record(caseId: string, counsellorId: string, fields: AssignmentFields, byUserId: string | null): Promise<void>;
}

class Abort extends Error {
  constructor(readonly result: Exclude<CommitResult, "ASSIGNED">) {
    super(result);
  }
}

export interface CommitArgs {
  caseId: string;
  counsellorId: string;
  /** null: the case must still be unassigned; an id: it must still be held by that person (reassignment) */
  expectedHolder: string | null;
  endReason?: AssignmentEndReason;
  maxOpenCases: number;
  fields: AssignmentFields;
  byUserId?: string | null;
}

/** One assignment, all or nothing. `runTx` runs the callback in a transaction and rolls back if it throws. */
export async function commitAssignment(runTx: (fn: (tx: AssignTx) => Promise<void>) => Promise<void>, a: CommitArgs): Promise<CommitResult> {
  try {
    await runTx(async (tx) => {
      const seq = await tx.readSeq(a.counsellorId);
      if ((await tx.countOpen(a.counsellorId)) >= a.maxOpenCases) throw new Abort("COUNSELLOR_FULL");
      if (!(await tx.claimCase(a.caseId, a.expectedHolder, a.counsellorId, a.fields))) throw new Abort("CASE_TAKEN");
      if (!(await tx.bumpSeq(a.counsellorId, seq))) throw new Abort("CONFLICT");
      if (a.expectedHolder) await tx.endPrevious(a.caseId, a.endReason ?? "MANUAL", a.fields.at);
      await tx.record(a.caseId, a.counsellorId, a.fields, a.byUserId ?? null);
    });
    return "ASSIGNED";
  } catch (err) {
    if (err instanceof Abort) return err.result;
    throw err;
  }
}

// ---- The MongoDB version of the commit step ------------------------------------------------------

function mongoTx(session: ClientSession): AssignTx {
  return {
    async readSeq(counsellorId) {
      const u = await User.findById(counsellorId).select("allocationSeq").session(session).lean();
      return typeof u?.allocationSeq === "number" ? u.allocationSeq : null;
    },
    countOpen(counsellorId) {
      return Case.countDocuments({ assignedCounsellorId: counsellorId, status: { $in: OPEN_CASE_STATUSES } }).session(session);
    },
    async claimCase(caseId, expectedHolder, counsellorId, f) {
      const res = await Case.updateOne(
        { _id: caseId, assignedCounsellorId: expectedHolder ? new Types.ObjectId(expectedHolder) : null, status: { $ne: "CLOSED" } },
        { $set: { assignedCounsellorId: new Types.ObjectId(counsellorId), assignment: { at: f.at, rule: f.rule, tiedBefore: f.tiedBefore, languageMatch: f.languageMatch ?? undefined, trigger: f.trigger, manual: f.manual } } },
        { session },
      );
      return res.modifiedCount === 1;
    },
    async bumpSeq(counsellorId, expected) {
      const res = await User.updateOne({ _id: counsellorId, allocationSeq: expected === null ? { $exists: false } : expected }, { $inc: { allocationSeq: 1 } }, { session });
      return res.modifiedCount === 1;
    },
    async endPrevious(caseId, reason, at) {
      await CaseAssignment.updateMany({ caseId, endedAt: null }, { $set: { endedAt: at, endReason: reason } }, { session });
    },
    async record(caseId, counsellorId, f, byUserId) {
      await CaseAssignment.create(
        [{ caseId, counsellorId, at: f.at, trigger: f.trigger, rule: f.rule, tiedBefore: f.tiedBefore, languageMatch: f.languageMatch ?? undefined, byUserId: byUserId ?? undefined }],
        { session },
      );
      await record(
        {
          actorType: byUserId ? "USER" : "SYSTEM",
          actorId: byUserId ?? "allocation",
          action: "case.assign",
          entityType: "case",
          entityId: caseId,
          metadata: { counsellorId, rule: f.rule, tiedBefore: f.tiedBefore, languageMatch: f.languageMatch ?? "NONE", trigger: f.trigger },
        },
        session,
      );
    },
  };
}

async function runMongoTx(fn: (tx: AssignTx) => Promise<void>): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => fn(mongoTx(session)));
  } finally {
    await session.endSession();
  }
}

// ---- Loading the facts ---------------------------------------------------------------------------

/** Every active counsellor, with shifts and workload (the pure choice filters them). */
export async function loadCandidates(now: Date): Promise<Candidate[]> {
  const users = await User.find({ role: "COUNSELLOR", isActive: true }).select("role isActive isOnDuty languages districtId").lean();
  if (!users.length) return [];
  const ids = users.map((u) => u._id);
  const [rota, open, today, last] = await Promise.all([
    rotaFor(ids, now),
    Case.aggregate<{ _id: Types.ObjectId; open: number; heavy: number }>([
      { $match: { assignedCounsellorId: { $in: ids }, status: { $in: OPEN_CASE_STATUSES } } },
      { $group: { _id: "$assignedCounsellorId", open: { $sum: 1 }, heavy: { $sum: { $cond: [{ $in: ["$currentBand", ["HIGH", "CRITICAL"]] }, 1, 0] } } } },
    ]),
    CaseAssignment.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { counsellorId: { $in: ids }, at: { $gte: indiaMidnight(indiaDate(now)) } } },
      { $group: { _id: "$counsellorId", n: { $sum: 1 } } },
    ]),
    CaseAssignment.aggregate<{ _id: Types.ObjectId; last: Date }>([{ $match: { counsellorId: { $in: ids } } }, { $group: { _id: "$counsellorId", last: { $max: "$at" } } }]),
  ]);
  const by = <T extends { _id: Types.ObjectId }>(rows: T[]) => new Map(rows.map((r) => [String(r._id), r]));
  const openBy = by(open);
  const todayBy = by(today);
  const lastBy = by(last);
  return users.map((u) => {
    const id = String(u._id);
    const r = rota.get(id)!;
    return {
      id,
      role: u.role,
      isActive: u.isActive !== false,
      isOnDuty: u.isOnDuty === true,
      languages: u.languages ?? [],
      districtId: u.districtId ? String(u.districtId) : null,
      hasPattern: r.hasPattern,
      shiftWindows: r.windows,
      openCases: openBy.get(id)?.open ?? 0,
      openHighOrCritical: openBy.get(id)?.heavy ?? 0,
      assignedToday: todayBy.get(id)?.n ?? 0,
      lastAssignedAt: lastBy.get(id)?.last ?? null,
    };
  });
}

async function caseFacts(c: { _id: Types.ObjectId; language?: string | null; currentBand?: string | null; districtId?: Types.ObjectId | null }, exclude: readonly string[]): Promise<CaseFacts> {
  const previous = await CaseAssignment.findOne({ caseId: c._id }).sort({ at: -1 }).select("counsellorId").lean();
  return {
    caseId: String(c._id),
    language: c.language ?? null,
    band: (c.currentBand ?? null) as RiskBand | null,
    districtId: c.districtId ? String(c.districtId) : null,
    previousCounsellorId: previous ? String(previous.counsellorId) : null,
    excludeCounsellorIds: exclude,
  };
}

// ---- Allocation ---------------------------------------------------------------------------------

export type AllocateResult =
  | { assigned: true; counsellorId: string; rule: AllocationRule; tiedBefore: number }
  | { assigned: false; reason: NoOneReason | "HELD" | "CLOSED" | "ALREADY_ASSIGNED" | "CASE_TAKEN" | "NOT_FOUND" | "RETRIES_EXHAUSTED" };

/** A case created with `autoAssign: false` is never assigned automatically; only a supervisor assigns it (§8). */
export function autoAssignAllowed(c: { autoAssign?: boolean | null }): boolean {
  return c.autoAssign !== false;
}

/** Open, unassigned and not held for a supervisor: what automatic allocation may pick up (§3.2). */
export const WAITING_FILTER = { assignedCounsellorId: null, status: { $ne: "CLOSED" }, autoAssign: { $ne: false } } as const;

const MAX_TRIES = 5;

/**
 * Assigns one case. `expectedHolder` null: only if still unassigned. An id: reassigns from that person
 * (A.7: not opened in time, off duty), excluding them. Nobody eligible: the case waits in the pool with a reason.
 */
export async function allocateCase(
  caseId: string,
  opts: {
    trigger: AssignmentTrigger;
    expectedHolder?: string | null;
    endReason?: AssignmentEndReason;
    exclude?: readonly string[];
    now?: Date;
    random?: (n: number) => number;
    policy?: AllocationPolicyConfig;
  },
): Promise<AllocateResult> {
  // AL-D4: the active scoring config's limits (cached 60 s; built-in defaults if none is active).
  const policy = opts.policy ?? (await activeConfig()).allocationPolicy;
  const random = opts.random ?? ((n: number) => randomInt(n));
  const expectedHolder = opts.expectedHolder ?? null;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const now = opts.now ?? new Date();
    const c = await Case.findById(caseId).select("status assignedCounsellorId language currentBand districtId autoAssign").lean();
    if (!c) return { assigned: false, reason: "NOT_FOUND" };
    if (c.status === "CLOSED") return { assigned: false, reason: "CLOSED" };
    if (!autoAssignAllowed(c)) {
      if (!expectedHolder) await Case.updateOne({ _id: c._id, assignedCounsellorId: null }, { $set: { "assignment.waitingReason": "HELD" } });
      return { assigned: false, reason: "HELD" };
    }
    const holder = c.assignedCounsellorId ? String(c.assignedCounsellorId) : null;
    if (holder !== expectedHolder) return { assigned: false, reason: expectedHolder ? "CASE_TAKEN" : "ALREADY_ASSIGNED" };

    const exclude = [...(opts.exclude ?? []), ...(expectedHolder ? [expectedHolder] : [])];
    const decision = chooseCounsellor(await caseFacts(c, exclude), await loadCandidates(now), now, random, policy);
    if (decision.counsellorId === null) {
      if (!expectedHolder) {
        // Only when the reason changes, so the every-minute sweep does not repeat it (AL-D9).
        const res = await Case.updateOne({ _id: c._id, assignedCounsellorId: null, "assignment.waitingReason": { $ne: decision.reason } }, { $set: { "assignment.waitingReason": decision.reason } });
        if (res.modifiedCount === 1) await tellSupervisorsWaiting(caseId, decision.reason, now);
      }
      return { assigned: false, reason: decision.reason };
    }
    const result = await commitAssignment(runMongoTx, {
      caseId,
      counsellorId: decision.counsellorId,
      expectedHolder,
      endReason: opts.endReason,
      maxOpenCases: policy.maxOpenCases,
      fields: { at: now, rule: decision.decidedBy.rule, tiedBefore: decision.decidedBy.tiedBefore, languageMatch: decision.decidedBy.languageMatch, trigger: opts.trigger, manual: false },
    });
    if (result === "ASSIGNED") {
      // A.7 (AL-D2): check later that the new holder opened it in time.
      await Job.create({ type: "case.openCheck", payload: { caseId, counsellorId: decision.counsellorId }, runAt: openCheckAt((c.currentBand ?? null) as RiskBand | null, now, policy.openWithinSec) });
      await publishCase(caseId, expectedHolder);
      return { assigned: true, counsellorId: decision.counsellorId, rule: decision.decidedBy.rule, tiedBefore: decision.decidedBy.tiedBefore };
    }
    if (result === "CASE_TAKEN") return { assigned: false, reason: "CASE_TAKEN" };
    // COUNSELLOR_FULL or CONFLICT: someone else got that slot first; choose again with fresh counts.
  }
  return { assigned: false, reason: "RETRIES_EXHAUSTED" };
}

/** `case.updated` on the queue channels, after commit, so queues update live (API_CONTRACTS §7). */
/**
 * AL-D9: whether supervisors are told that a case is waiting. Yes for a staffing gap (nobody on duty, all at the
 * end of their shift or at the limit, nobody speaks the language, the holder went off duty or did not open it).
 * No when it is deliberate: a supervisor unassigned it (MANUAL) or it is held for a supervisor (HELD).
 */
export function shouldTellSupervisors(reason: string): boolean {
  return reason !== "MANUAL" && reason !== "HELD";
}

/** Publishes `allocation.unassigned` to the supervisors (after any commit). Never throws. */
async function tellSupervisorsWaiting(caseId: string, reason: string, now: Date): Promise<void> {
  if (!shouldTellSupervisors(reason)) return;
  try {
    const c = await Case.findById(caseId).select("docketNumber currentBand").lean();
    if (!c) return;
    await publish([{ channel: SUPERVISORS, event: "allocation.unassigned", data: { caseId, docketNumber: c.docketNumber, band: (c.currentBand ?? null) as RiskBand | null, reason, at: now.toISOString() } }]);
  } catch (err) {
    console.error("[allocation] could not tell supervisors:", (err as Error)?.name ?? "unknown");
  }
}

async function publishCase(caseId: string, previousHolder: string | null = null): Promise<void> {
  const c = await Case.findById(caseId);
  if (!c) return;
  const data = caseEventData(c.toObject());
  const channels = queueChannelsFor(c.districtId ? String(c.districtId) : null, c.assignedCounsellorId ? String(c.assignedCounsellorId) : null);
  // A.6b: the previous holder's queue drops the case live.
  if (previousHolder) channels.push(userChannel(previousHolder));
  await publish(channels.map((channel) => ({ channel, event: "case.updated" as const, data })));
}

/** Reasons after which no further waiting case can be assigned now either. */
const STOP_REASONS: readonly string[] = ["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT"];

/** Assigns waiting unassigned cases, most urgent first (queue order), until nobody eligible is left (§3.2). */
export async function allocateWaiting(trigger: AssignmentTrigger, now = new Date(), limit = 50): Promise<number> {
  const waiting = await Case.find(WAITING_FILTER).sort(QUEUE_SORT).limit(limit).select("_id").lean();
  let assigned = 0;
  for (const w of waiting) {
    const r = await allocateCase(String(w._id), { trigger, now });
    if (r.assigned) assigned++;
    else if (STOP_REASONS.includes(r.reason)) break;
  }
  return assigned;
}

/**
 * Called at the end of `startInteraction` (§3.2): records the person's language on the case (AL-D14) and,
 * if the case is open and unassigned, allocates it. Never throws: starting a conversation must not fail
 * because of allocation (the case simply waits in the pool).
 */
export async function afterInteractionStart(caseId: string, language: string, isNewCase: boolean): Promise<void> {
  try {
    await Case.updateOne({ _id: caseId, language: { $ne: language } }, { $set: { language } });
    await allocateCase(caseId, { trigger: isNewCase ? "NEW_CASE" : "RETURNING" });
  } catch (err) {
    // Codes only: never case or victim text (rule 9).
    console.error("[allocation] could not allocate a new case:", (err as { code?: unknown; name?: string })?.code ?? (err as Error)?.name ?? "unknown");
  }
}

// ---- Task A.7: not opened in time, going off duty, end of shift ---------------------------------

/** Job `case.openCheck`: the holder has not opened the case in time → give it to the next best counsellor (§3.3). */
export async function checkUnopened(payload: { caseId?: string; counsellorId?: string }, now = new Date()): Promise<{ done: true }> {
  if (!payload.caseId || !payload.counsellorId) return { done: true };
  const c = await Case.findById(payload.caseId).select("status assignedCounsellorId assignment").lean();
  if (!c) return { done: true };
  const due = shouldReassignUnopened(
    { status: c.status, holder: c.assignedCounsellorId ? String(c.assignedCounsellorId) : null, openedAt: c.assignment?.openedAt, manual: c.assignment?.manual },
    payload.counsellorId,
  );
  // Nobody else eligible: it stays with the holder (better than nobody); the supervisor sees it in the pool view.
  if (due) await allocateCase(payload.caseId, { trigger: "NOT_OPENED", expectedHolder: payload.counsellorId, endReason: "NOT_OPENED", now });
  return { done: true };
}

/** Takes a case back from its holder into the shared pool (only if they still hold it). Audited. */
export async function unassignToPool(caseId: string, holder: string, reason: "OFF_DUTY" | "NOT_OPENED" | "MANUAL", now = new Date(), byUserId: string | null = null): Promise<boolean> {
  return (await unassignManyToPool([caseId], holder, reason, now, byUserId)) === 1;
}

/**
 * Takes several cases back from one holder into the pool in ONE transaction (only those they still hold), one audit
 * entry each, then one publish for all of them. Returns how many were released.
 */
export async function unassignManyToPool(caseIds: readonly string[], holder: string, reason: "OFF_DUTY" | "NOT_OPENED" | "MANUAL", now = new Date(), byUserId: string | null = null): Promise<number> {
  if (!caseIds.length) return 0;
  const holderId = new Types.ObjectId(holder);
  const session = await mongoose.startSession();
  let released: string[] = [];
  try {
    await session.withTransaction(async () => {
      released = [];
      const held = await Case.find({ _id: { $in: caseIds.map((id) => new Types.ObjectId(id)) }, assignedCounsellorId: holderId }, { _id: 1 }, { session }).lean();
      const ids = held.map((c) => c._id);
      if (!ids.length) return;
      await Case.updateMany({ _id: { $in: ids }, assignedCounsellorId: holderId }, { $unset: { assignedCounsellorId: "" }, $set: { assignment: { waitingReason: reason } } }, { session });
      await CaseAssignment.updateMany({ caseId: { $in: ids }, endedAt: null }, { $set: { endedAt: now, endReason: reason } }, { session });
      for (const id of ids) {
        await record(
          { actorType: byUserId ? "USER" : "SYSTEM", actorId: byUserId ?? "allocation", action: "case.unassign", entityType: "case", entityId: String(id), metadata: { counsellorId: holder, reason } },
          session,
        );
      }
      released = ids.map(String);
    });
  } finally {
    await session.endSession();
  }
  if (released.length) await publishReleased(released, holder, reason, now);
  return released.length;
}

/** After commit: `case.updated` to the queues and the previous holder, and (for a staffing gap) one notice each to supervisors. */
async function publishReleased(caseIds: readonly string[], holder: string, reason: string, now: Date): Promise<void> {
  try {
    const cases = await Case.find({ _id: { $in: caseIds.map((id) => new Types.ObjectId(id)) } });
    const events: OutboundEvent[] = [];
    for (const c of cases) {
      const data = caseEventData(c.toObject());
      for (const channel of [...queueChannelsFor(c.districtId ? String(c.districtId) : null, null), userChannel(holder)]) events.push({ channel, event: "case.updated", data });
      if (shouldTellSupervisors(reason)) {
        events.push({ channel: SUPERVISORS, event: "allocation.unassigned", data: { caseId: String(c._id), docketNumber: c.docketNumber, band: (c.currentBand ?? null) as RiskBand | null, reason, at: now.toISOString() } });
      }
    }
    await publish(events);
  } catch (err) {
    console.error("[allocation] could not publish released cases:", (err as Error)?.name ?? "unknown");
  }
}

/**
 * A counsellor going off duty (by hand or at the end of their shift): cases assigned to them that they have
 * not opened go to someone else, or back to the pool. Cases they opened stay with them (§2.3).
 */
export async function releaseUnopened(counsellorId: string, now = new Date()): Promise<number> {
  const rows = await Case.find({
    assignedCounsellorId: counsellorId,
    status: { $in: OPEN_CASE_STATUSES },
    "assignment.openedAt": null,
    "assignment.manual": { $ne: true },
  })
    .select("_id")
    .lean();
  if (!rows.length) return 0;
  // Nobody else could take them (no other counsellor on duty): release them all at once, not one try each.
  const someoneElse = await User.exists({ role: "COUNSELLOR", isActive: true, isOnDuty: true, _id: { $ne: new Types.ObjectId(counsellorId) } });
  if (!someoneElse) {
    await unassignManyToPool(rows.map((r) => String(r._id)), counsellorId, "OFF_DUTY", now);
    return rows.length;
  }
  for (const r of rows) {
    const id = String(r._id);
    const moved = await allocateCase(id, { trigger: "OFF_DUTY", expectedHolder: counsellorId, endReason: "OFF_DUTY", now });
    if (!moved.assigned && moved.reason !== "CASE_TAKEN") await unassignToPool(id, counsellorId, "OFF_DUTY", now);
  }
  return rows.length;
}


/** How often the shift sweep runs. */
export const SWEEP_EVERY_MS = 60_000;

/**
 * Job `shift.sweep` (every minute): switches people off duty when their shift has ended (unless they have work
 * in hand, up to the hard stop), releases their unopened cases, and retries waiting unassigned cases (§3.2).
 */
/** Tells supervisors that a counsellor whose shift ended, or who went off duty, still holds open cases (supervisor portal 3.1). */
export async function tellSupervisorsAboutOpenCases(userId: string, event: "staff.shiftEnded" | "staff.offDutyWithCases", now = new Date()): Promise<number> {
  const openCases = await Case.countDocuments({ assignedCounsellorId: new Types.ObjectId(userId), status: { $in: OPEN_CASE_STATUSES } });
  if (!openCases) return 0;
  const u = await User.findById(userId).select("name role").lean();
  try {
    await publish([{ channel: SUPERVISORS, event, data: { userId, name: u?.name ?? "", role: u?.role ?? "COUNSELLOR", openCases, at: now.toISOString() } }]);
  } catch {
    /* the next sweep or page load shows it anyway */
  }
  return openCases;
}

export async function shiftSweep(now = new Date()): Promise<{ done: true }> {
  const onDuty = await User.find({ role: { $in: SHIFT_ROLES }, isActive: true, isOnDuty: true }).select("role").lean();
  if (onDuty.length) {
    const rota = await rotaFor(onDuty.map((u) => u._id), now);
    for (const u of onDuty) {
      const id = String(u._id);
      const r = rota.get(id)!;
      if (!r.hasPattern) continue;
      const endedAt = shiftEndedAt({ isOnDuty: true, hasPattern: true, windows: r.windows }, now);
      if (!endedAt) continue;
      // Once per ended shift: they stay on duty (never switched off mid-case) but get no new cases.
      const res = await User.updateOne({ _id: u._id, shiftEndNoticeFor: { $ne: endedAt } }, { $set: { shiftEndNoticeFor: endedAt } });
      if (res.modifiedCount !== 1) continue;
      await record({ actorType: "SYSTEM", actorId: "shifts", action: "staff.shiftEnded", entityType: "user", entityId: id, metadata: { endedAt: endedAt.toISOString() } });
      if (u.role === "COUNSELLOR") {
        await releaseUnopened(id, now);
        await tellSupervisorsAboutOpenCases(id, "staff.shiftEnded", now);
      }
    }
  }
  await allocateWaiting("SWEEP", now, 20);
  await Job.create({ type: "shift.sweep", payload: {}, runAt: new Date(now.getTime() + SWEEP_EVERY_MS) });
  return { done: true };
}

// ---- Task A.8: the supervisor's manual assignment -----------------------------------------------

/**
 * A supervisor assigns, reassigns or (counsellorId null) unassigns a case (section 3.5). A manual choice always
 * wins: no open-case limit, no wind-down check, and the not-opened job does not undo it (AL-D13). Audited with
 * the supervisor as the actor. Never changes the stage.
 */
export async function manualAssign(caseId: string, counsellorId: string | null, supervisorId: string, now = new Date()): Promise<boolean> {
  const c = await Case.findById(caseId).select("status assignedCounsellorId").lean();
  if (!c) throw new ApiError("NOT_FOUND");
  if (c.status === "CLOSED") throw new ApiError("INVALID_TRANSITION", "A closed case cannot be assigned");
  const holder = c.assignedCounsellorId ? String(c.assignedCounsellorId) : null;
  if (counsellorId === null) {
    return holder ? unassignToPool(caseId, holder, "MANUAL", now, supervisorId) : false;
  }
  if (holder === counsellorId) return false;
  const target = await User.findOne({ _id: counsellorId, role: "COUNSELLOR", isActive: true }).select("_id").lean();
  if (!target) throw new ApiError("VALIDATION_FAILED", "Assign to an active counsellor");
  const result = await commitAssignment(runMongoTx, {
    caseId,
    counsellorId,
    expectedHolder: holder,
    endReason: "MANUAL",
    maxOpenCases: Number.POSITIVE_INFINITY,
    fields: { at: now, rule: "MANUAL", tiedBefore: 1, languageMatch: null, trigger: "MANUAL", manual: true },
    byUserId: supervisorId,
  });
  if (result !== "ASSIGNED") throw new ApiError("INVALID_TRANSITION", "The assignment changed meanwhile; please try again");
  await publishCase(caseId, holder);
  return true;
}

/** What the case page shows about the assignment (section 6.5); the counsellor options only for a supervisor. */
export async function assignmentView(caseId: string, canAssign: boolean): Promise<AssignmentViewDto> {
  const c = await Case.findById(caseId).select("assignedCounsellorId assignment").lean();
  if (!c) throw new ApiError("NOT_FOUND");
  const latest = await CaseAssignment.findOne({ caseId, endedAt: null }).sort({ at: -1 }).select("byUserId").lean();
  const ids = [c.assignedCounsellorId, latest?.byUserId].filter(Boolean).map(String);
  const names = new Map((await User.find({ _id: { $in: ids } }).select("name").lean()).map((u) => [String(u._id), u.name]));
  const holder = c.assignedCounsellorId ? String(c.assignedCounsellorId) : null;
  const a = c.assignment;
  const options: AssignmentViewDto["options"] = canAssign ? await counsellorOptions() : [];
  return {
    assignedTo: holder ? { id: holder, name: names.get(holder) ?? "" } : null,
    rule: holder ? (a?.rule ?? null) : null,
    tiedBefore: holder ? (a?.tiedBefore ?? null) : null,
    languageMatch: holder ? ((a?.languageMatch as "EXACT" | "FALLBACK" | undefined) ?? null) : null,
    manual: holder ? a?.manual === true : false,
    byName: holder && latest?.byUserId ? (names.get(String(latest.byUserId)) ?? null) : null,
    at: holder && a?.at ? new Date(a.at).toISOString() : null,
    waitingReason: holder ? null : (a?.waitingReason ?? null),
    canAssign,
    options,
  };
}
