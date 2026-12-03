/**
 * Supervisor reports (supervisor portal part 7, 3 Dec 2026): work per counsellor and shift coverage (hours
 * scheduled on the rota against hours actually on duty), for a date range in India time, with CSV export.
 * Counts, ids and names of staff only: never case text, never anything about the people who contacted NHAA.
 *
 * Definitions (logged in hasini_updates.md):
 * - Cases assigned: distinct cases handed to the counsellor in the range (automatic or manual).
 * - Response time: from an assignment to the counsellor's first opening of that case (audit `case.view`).
 * - Open now: cases they hold today. Closed: cases closed in the range that they held.
 * - Escalations: referrals (police or welfare) created from actions they approved in the range.
 * - Actual on duty: built from the on/off duty audit entries (`staff.duty`, and the switch-offs done by a
 *   supervisor: force logout, deactivation, role change).
 */
import { Types } from "mongoose";
import { rotaFor } from "@/core/shifts/service";
import { addDays, indiaDate, indiaMidnight, type ShiftWindow } from "@/core/shifts/times";
import { ApiError } from "@/lib/problem";
import { AuditLog, Case, CaseAssignment, Recommendation, User } from "@/models";
import { OPEN_CASE_STATUSES, SHIFT_ROLES } from "@/models/enums";

const MIN = 60_000;
/** Longest range one report covers (the rota and audit reads grow with it). */
export const MAX_REPORT_DAYS = 31;
export const DEFAULT_REPORT_DAYS = 7;

export interface ReportRange {
  from: string;
  to: string;
  start: Date;
  end: Date;
  days: number;
}

/** Pure: the range from India dates (inclusive), default the last 7 days; the end never passes `now`. */
export function reportRange(from: string | undefined, to: string | undefined, now: Date): ReportRange {
  const today = indiaDate(now);
  const t = to ?? today;
  const f = from ?? addDays(t, -(DEFAULT_REPORT_DAYS - 1));
  if (f > t) throw new ApiError("VALIDATION_FAILED", "The start date is after the end date");
  const start = indiaMidnight(f);
  const days = Math.round((indiaMidnight(addDays(t, 1)).getTime() - start.getTime()) / 86_400_000);
  if (days > MAX_REPORT_DAYS) throw new ApiError("VALIDATION_FAILED", `A report covers at most ${MAX_REPORT_DAYS} days`);
  const end = new Date(Math.min(indiaMidnight(addDays(t, 1)).getTime(), now.getTime()));
  return { from: f, to: t, start, end, days };
}

/** Pure: minutes covered by the intervals inside [from, to), overlaps counted once. */
export function coveredMinutes(intervals: readonly { start: Date; end: Date }[], from: Date, to: Date): number {
  const clipped = intervals
    .map((i) => ({ s: Math.max(i.start.getTime(), from.getTime()), e: Math.min(i.end.getTime(), to.getTime()) }))
    .filter((i) => i.e > i.s)
    .sort((a, b) => a.s - b.s);
  let total = 0;
  let curS = -1;
  let curE = -1;
  for (const i of clipped) {
    if (i.s > curE) {
      total += curE - curS;
      curS = i.s;
      curE = i.e;
    } else curE = Math.max(curE, i.e);
  }
  total += curE - curS;
  return Math.round(total / MIN);
}

/** Pure: on-duty intervals from on/off events (sorted or not), given whether the person was on duty at `from`. */
export function dutyIntervals(events: readonly { at: Date; on: boolean }[], onAtStart: boolean, from: Date, to: Date): { start: Date; end: Date }[] {
  const out: { start: Date; end: Date }[] = [];
  let since: Date | null = onAtStart ? from : null;
  for (const e of [...events].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (e.at < from || e.at >= to) continue;
    if (e.on && !since) since = e.at;
    else if (!e.on && since) {
      out.push({ start: since, end: e.at });
      since = null;
    }
  }
  if (since) out.push({ start: since, end: to });
  return out;
}

/** Pure: is this audit entry a switch on (true), a switch off (false) or neither (null)? */
export function dutyEventOf(a: { action: string; metadata?: unknown }): boolean | null {
  const m = (a.metadata ?? {}) as { isOnDuty?: unknown; fields?: unknown };
  if (a.action === "staff.duty") return m.isOnDuty === true;
  if (a.action === "staff.forceLogout" || a.action === "staff.deactivate") return false;
  if (a.action === "staff.update" && Array.isArray(m.fields) && m.fields.includes("role")) return false;
  return null;
}
const DUTY_ACTIONS = ["staff.duty", "staff.forceLogout", "staff.deactivate", "staff.update"];

/** Pure: response minutes for each assignment that was opened (first view by the same person, at or after it). */
export function responseTimes(
  assignments: readonly { caseId: string; counsellorId: string; at: Date }[],
  views: readonly { caseId: string; userId: string; at: Date }[],
): { counsellorId: string; minutes: number | null }[] {
  return assignments.map((a) => {
    const first = views
      .filter((v) => v.caseId === a.caseId && v.userId === a.counsellorId && v.at >= a.at)
      .reduce<Date | null>((m, v) => (!m || v.at < m ? v.at : m), null);
    return { counsellorId: a.counsellorId, minutes: first ? Math.round((first.getTime() - a.at.getTime()) / MIN) : null };
  });
}

export interface CounsellorReportRow {
  id: string;
  name: string;
  isActive: boolean;
  casesAssigned: number;
  /** Average minutes to first open; null when none was opened */
  avgResponseMin: number | null;
  notOpened: number;
  openNow: number;
  closed: number;
  escalations: number;
}

export interface CoverageReportRow {
  id: string;
  name: string;
  role: string;
  /** Has a weekly rota pattern (without one, scheduled hours are 0: the legacy rule lets them go on duty any time) */
  hasPattern: boolean;
  scheduledMin: number;
  actualMin: number;
  /** On duty while scheduled */
  actualInShiftMin: number;
}

export interface SupervisorReports {
  from: string;
  to: string;
  counsellors: CounsellorReportRow[];
  coverage: CoverageReportRow[];
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);

export async function supervisorReports(range: ReportRange): Promise<SupervisorReports> {
  const { start, end } = range;
  const staff = await User.find({ role: { $in: SHIFT_ROLES } }).select("name role isActive").sort({ role: 1, name: 1 }).lean();
  const counsellors = staff.filter((u) => u.role === "COUNSELLOR");
  const cIds = counsellors.map((u) => u._id as Types.ObjectId);
  const sIds = staff.map((u) => u._id as Types.ObjectId);

  const [assignments, openNow, closedCases, escalations, rota, dutyIn, dutyBefore] = await Promise.all([
    CaseAssignment.find({ counsellorId: { $in: cIds }, at: { $gte: start, $lt: end } }).select("caseId counsellorId at").lean(),
    Case.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { assignedCounsellorId: { $in: cIds }, status: { $in: [...OPEN_CASE_STATUSES] } } }, { $group: { _id: "$assignedCounsellorId", n: { $sum: 1 } } }]),
    Case.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { assignedCounsellorId: { $in: cIds }, status: "CLOSED", closedAt: { $gte: start, $lt: end } } }, { $group: { _id: "$assignedCounsellorId", n: { $sum: 1 } } }]),
    Recommendation.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { "decision.byUserId": { $in: cIds }, "decision.at": { $gte: start, $lt: end }, referralId: { $exists: true, $ne: null } } },
      { $group: { _id: "$decision.byUserId", n: { $sum: 1 } } },
    ]),
    rotaFor(sIds, start, range.days),
    AuditLog.find({ entityType: "user", entityId: { $in: sIds.map(String) }, action: { $in: DUTY_ACTIONS }, createdAt: { $gte: start, $lt: end } }).select("action entityId metadata createdAt").lean(),
    // The last duty entry before the range says whether they were already on duty when it began.
    AuditLog.aggregate<{ _id: string; action: string; metadata?: unknown }>([
      { $match: { entityType: "user", entityId: { $in: sIds.map(String) }, action: { $in: DUTY_ACTIONS }, createdAt: { $lt: start } } },
      { $sort: { createdAt: -1 } },
      { $group: { _id: "$entityId", action: { $first: "$action" }, metadata: { $first: "$metadata" } } },
    ]),
  ]);

  const views = assignments.length
    ? await AuditLog.find({ action: "case.view", entityType: "case", entityId: { $in: [...new Set(assignments.map((a) => String(a.caseId)))] }, actorId: { $in: cIds.map(String) }, createdAt: { $gte: start } })
        .select("entityId actorId createdAt")
        .lean()
    : [];
  const times = responseTimes(
    assignments.map((a) => ({ caseId: String(a.caseId), counsellorId: String(a.counsellorId), at: a.at })),
    views.map((v) => ({ caseId: v.entityId, userId: String(v.actorId), at: new Date(v.createdAt as unknown as Date) })),
  );
  const countOf = (rows: { _id: Types.ObjectId; n: number }[], id: string) => rows.find((r) => String(r._id) === id)?.n ?? 0;

  const counsellorRows: CounsellorReportRow[] = counsellors.map((u) => {
    const id = String(u._id);
    const mine = times.filter((t) => t.counsellorId === id);
    const opened = mine.flatMap((t) => (t.minutes === null ? [] : [t.minutes]));
    return {
      id,
      name: u.name,
      isActive: u.isActive !== false,
      casesAssigned: new Set(assignments.filter((a) => String(a.counsellorId) === id).map((a) => String(a.caseId))).size,
      avgResponseMin: avg(opened),
      notOpened: mine.length - opened.length,
      openNow: countOf(openNow, id),
      closed: countOf(closedCases, id),
      escalations: countOf(escalations, id),
    };
  });

  const coverage: CoverageReportRow[] = staff.map((u) => {
    const id = String(u._id);
    const r = rota.get(id);
    const planned: ShiftWindow[] = r?.planned ?? [];
    const before = dutyBefore.find((d) => d._id === id);
    const onAtStart = before ? dutyEventOf(before) === true : false;
    const events = dutyIn
      .filter((a) => a.entityId === id)
      .flatMap((a) => {
        const on = dutyEventOf(a);
        return on === null ? [] : [{ at: new Date(a.createdAt as unknown as Date), on }];
      });
    const intervals = dutyIntervals(events, onAtStart, start, end);
    // On duty while scheduled: each duty interval clipped to each shift window.
    const inShift = intervals.flatMap((i) => planned.map((w) => ({ start: new Date(Math.max(i.start.getTime(), w.start.getTime())), end: new Date(Math.min(i.end.getTime(), w.end.getTime())) })));
    return {
      id,
      name: u.name,
      role: u.role,
      hasPattern: r?.hasPattern ?? false,
      // Up to the same end as actual (now, for a range that includes today), so the two compare fairly.
      scheduledMin: coveredMinutes(planned, start, end),
      actualMin: coveredMinutes(intervals, start, end),
      actualInShiftMin: coveredMinutes(inShift, start, end),
    };
  });

  return { from: range.from, to: range.to, counsellors: counsellorRows, coverage };
}

// ---- CSV -----------------------------------------------------------------------------------------

/** Pure: one CSV cell; quotes text and stops spreadsheet formulas (a name starting with = + - @). */
export function csvCell(v: string | number | boolean | null): string {
  if (v === null) return "";
  if (typeof v !== "string") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n']/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

const hours = (min: number) => (min / 60).toFixed(1);

/** Pure: the report as CSV (both tables, one after the other). */
export function reportsCsv(r: SupervisorReports): string {
  const rows: (string | number | boolean | null)[][] = [
    ["report", "counsellors", "from", r.from, "to", r.to],
    ["counsellor", "active", "cases_assigned", "avg_response_min", "not_opened", "open_now", "closed", "escalations"],
    ...r.counsellors.map((c) => [c.name, c.isActive, c.casesAssigned, c.avgResponseMin, c.notOpened, c.openNow, c.closed, c.escalations]),
    [],
    ["report", "coverage", "from", r.from, "to", r.to],
    ["name", "role", "has_rota", "scheduled_hours", "actual_hours", "actual_in_shift_hours"],
    ...r.coverage.map((c) => [c.name, c.role, c.hasPattern, hours(c.scheduledMin), hours(c.actualMin), hours(c.actualInShiftMin)]),
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
