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
import { record } from "@/core/audit/record";
import { QUEUE_SORT } from "@/core/cases/queue";
import { caseEventData } from "@/core/pipeline/score";
import { rotaFor } from "@/core/shifts/service";
import { indiaDate, indiaMidnight } from "@/core/shifts/times";
import { queueChannelsFor, userChannel } from "@/lib/realtime/channels";
import { publish } from "@/lib/realtime/publish";
import { Case, CaseAssignment, OPEN_CASE_STATUSES, User, type AllocationRule, type AssignmentEndReason, type AssignmentTrigger, type RiskBand } from "@/models";
import { DEFAULT_ALLOCATION_POLICY, chooseCounsellor, type AllocationPolicy, type Candidate, type CaseFacts, type LanguageMatch, type NoOneReason } from "./choose";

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
  | { assigned: false; reason: NoOneReason | "CLOSED" | "ALREADY_ASSIGNED" | "CASE_TAKEN" | "NOT_FOUND" | "RETRIES_EXHAUSTED" };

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
    policy?: AllocationPolicy;
  },
): Promise<AllocateResult> {
  const policy = opts.policy ?? DEFAULT_ALLOCATION_POLICY;
  const random = opts.random ?? ((n: number) => randomInt(n));
  const expectedHolder = opts.expectedHolder ?? null;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const now = opts.now ?? new Date();
    const c = await Case.findById(caseId).select("status assignedCounsellorId language currentBand districtId").lean();
    if (!c) return { assigned: false, reason: "NOT_FOUND" };
    if (c.status === "CLOSED") return { assigned: false, reason: "CLOSED" };
    const holder = c.assignedCounsellorId ? String(c.assignedCounsellorId) : null;
    if (holder !== expectedHolder) return { assigned: false, reason: expectedHolder ? "CASE_TAKEN" : "ALREADY_ASSIGNED" };

    const exclude = [...(opts.exclude ?? []), ...(expectedHolder ? [expectedHolder] : [])];
    const decision = chooseCounsellor(await caseFacts(c, exclude), await loadCandidates(now), now, random, policy);
    if (decision.counsellorId === null) {
      if (!expectedHolder) await Case.updateOne({ _id: c._id, assignedCounsellorId: null }, { $set: { "assignment.waitingReason": decision.reason } });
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
      await publishCase(caseId, expectedHolder);
      return { assigned: true, counsellorId: decision.counsellorId, rule: decision.decidedBy.rule, tiedBefore: decision.decidedBy.tiedBefore };
    }
    if (result === "CASE_TAKEN") return { assigned: false, reason: "CASE_TAKEN" };
    // COUNSELLOR_FULL or CONFLICT: someone else got that slot first; choose again with fresh counts.
  }
  return { assigned: false, reason: "RETRIES_EXHAUSTED" };
}

/** `case.updated` on the queue channels, after commit, so queues update live (API_CONTRACTS §7). */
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
  const waiting = await Case.find({ assignedCounsellorId: null, status: { $ne: "CLOSED" } }).sort(QUEUE_SORT).limit(limit).select("_id").lean();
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
