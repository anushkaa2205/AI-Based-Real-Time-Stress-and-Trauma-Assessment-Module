/**
 * The "Unassigned cases" safety net (FR-CASE-02; docs/hasini_allocation.md §3.6): every open case with no
 * counsellor, for supervisors, so no case is ever lost. A case is saved before allocation is tried and stays in
 * this list until someone holds it; the every-minute sweep keeps retrying (A.7) and a supervisor can assign by hand.
 *
 * Pure rules first (threshold, waiting time, order), then the one database read.
 */
import { Types } from "mongoose";
import type { UnassignedListDto } from "@/contracts/shifts";
import { Case, CaseAssignment, OPEN_CASE_STATUSES, User, type RiskBand } from "@/models";
import { BAND_RANK } from "@/models/enums";

/** A case waiting longer than this is highlighted for supervisors (one place to change it). */
export const UNASSIGNED_ALERT_MIN = 15;
/** Rows the list returns at most; the total is always given. */
export const UNASSIGNED_LIST_MAX = 100;

/** When the case entered the pool: its last assignment's end, or when it was created. */
export function pooledSince(createdAt: Date, lastEndedAt: Date | null | undefined): Date {
  return lastEndedAt && lastEndedAt > createdAt ? lastEndedAt : createdAt;
}

/** Whole minutes waiting, never negative. */
export function waitingMinutes(since: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - since.getTime()) / 60_000));
}

export function isOverdue(waitingMin: number, alertMin = UNASSIGNED_ALERT_MIN): boolean {
  return waitingMin > alertMin;
}

/** Highest risk first, then the longest waiting (oldest first), then id for a stable order. */
export function compareUnassigned(a: { band: RiskBand | null; since: Date; id: string }, b: { band: RiskBand | null; since: Date; id: string }): number {
  const ra = a.band ? BAND_RANK[a.band] : 0;
  const rb = b.band ? BAND_RANK[b.band] : 0;
  if (ra !== rb) return rb - ra;
  if (a.since.getTime() !== b.since.getTime()) return a.since.getTime() - b.since.getTime();
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Open and held by nobody, including cases held for a supervisor (autoAssign false). */
export const UNASSIGNED_FILTER = { assignedCounsellorId: null, status: { $ne: "CLOSED" } } as const;

/** Active counsellors for the "Assign" menu: on duty first, with their open cases and languages. */
export async function counsellorOptions(): Promise<UnassignedListDto["counsellors"]> {
  const counsellors = await User.find({ role: "COUNSELLOR", isActive: true }).select("name isOnDuty languages").sort({ isOnDuty: -1, name: 1 }).lean();
  const open = await Case.aggregate<{ _id: Types.ObjectId; n: number }>([
    { $match: { assignedCounsellorId: { $in: counsellors.map((x) => x._id) }, status: { $in: OPEN_CASE_STATUSES } } },
    { $group: { _id: "$assignedCounsellorId", n: { $sum: 1 } } },
  ]);
  const openBy = new Map(open.map((o) => [String(o._id), o.n]));
  return counsellors.map((x) => ({ id: String(x._id), name: x.name, isOnDuty: x.isOnDuty === true, languages: x.languages ?? [], openCases: openBy.get(String(x._id)) ?? 0 }));
}

/**
 * The supervisor's list: total, how many are over the threshold, the first `limit` rows (risk, then longest
 * waiting) and the counsellor options. Docket, times, band and the waiting reason only: never case content.
 */
export async function unassignedCases(opts: { limit?: number; withCounsellors?: boolean; now?: Date } = {}): Promise<UnassignedListDto> {
  const now = opts.now ?? new Date();
  const limit = Math.min(Math.max(opts.limit ?? UNASSIGNED_LIST_MAX, 0), UNASSIGNED_LIST_MAX);
  const rows = await Case.find(UNASSIGNED_FILTER).select("docketNumber currentBand firstContactAt createdAt assignment.waitingReason autoAssign").lean();
  const ids = rows.map((r) => r._id);
  const ended = await CaseAssignment.aggregate<{ _id: Types.ObjectId; at: Date }>([
    { $match: { caseId: { $in: ids }, endedAt: { $ne: null } } },
    { $group: { _id: "$caseId", at: { $max: "$endedAt" } } },
  ]);
  const endedBy = new Map(ended.map((e) => [String(e._id), e.at]));
  const all = rows
    .map((r) => {
      const createdAt = new Date(r.firstContactAt ?? (r as { createdAt?: Date }).createdAt ?? now);
      const since = pooledSince(createdAt, endedBy.get(String(r._id)));
      const waitingMin = waitingMinutes(since, now);
      return {
        id: String(r._id),
        docketNumber: r.docketNumber,
        band: (r.currentBand ?? null) as RiskBand | null,
        createdAt,
        since,
        waitingMin,
        overdue: isOverdue(waitingMin),
        reason: r.assignment?.waitingReason ?? null,
        held: r.autoAssign === false,
      };
    })
    .sort(compareUnassigned);
  return {
    total: all.length,
    overdue: all.filter((r) => r.overdue).length,
    alertMin: UNASSIGNED_ALERT_MIN,
    items: all.slice(0, limit).map((r) => ({
      id: r.id,
      docketNumber: r.docketNumber,
      band: r.band,
      createdAt: r.createdAt.toISOString(),
      waitingSince: r.since.toISOString(),
      waitingMin: r.waitingMin,
      overdue: r.overdue,
      reason: r.reason,
      held: r.held,
    })),
    counsellors: opts.withCounsellors === false ? [] : await counsellorOptions(),
  };
}
