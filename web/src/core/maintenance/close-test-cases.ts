/**
 * Closing leftover test cases (Hasini, 3 Dec 2026). The shared database fills with cases from end-to-end test runs
 * and portal tries that nobody closes. This module is pure: it says which records count as "still open" for each
 * related collection, which fields closing changes, and how to put them back from a backup. The script
 * `scripts/close-test-cases.ts` does the reading, the backup, the one transaction and the audit entries.
 *
 * Nothing is deleted: assessments, messages and history stay. Every field it changes is listed here, so `--undo`
 * restores exactly those fields from the backup.
 */

export const TEST_DATA_REASON = "test data";

/** One related collection: which of its records belong to the cases, which are still open, and what closing sets. */
export interface CloseStep {
  collection: string;
  /** The field that links a record to a case */
  caseField: string;
  /** Only records in this state are changed */
  openFilter: Record<string, unknown>;
  /** The fields this step changes (restored by undo) */
  fields: readonly string[];
  /** What closing sets */
  set: (now: Date) => Record<string, unknown>;
}

export const CASE_FIELDS = ["status", "closedAt", "statusChangedAt", "closedAsTestData"] as const;

/** Open cases before the cut-off (first contact before `before`). */
export function caseFilter(before: Date): Record<string, unknown> {
  return { status: { $ne: "CLOSED" }, firstContactAt: { $lt: before } };
}

export function caseSet(now: Date): Record<string, unknown> {
  return { status: "CLOSED", closedAt: now, statusChangedAt: now, closedAsTestData: true };
}

/** Related records that would otherwise keep showing (alert banner, approvals inbox, police and welfare lists). */
export const RELATED_STEPS: readonly CloseStep[] = [
  { collection: "alerts", caseField: "caseId", openFilter: { status: { $in: ["OPEN", "ACKNOWLEDGED"] } }, fields: ["status", "resolvedAt"], set: (now) => ({ status: "RESOLVED", resolvedAt: now }) },
  { collection: "recommendations", caseField: "caseId", openFilter: { status: "PROPOSED" }, fields: ["status"], set: () => ({ status: "SUPERSEDED" }) },
  { collection: "referrals", caseField: "caseId", openFilter: { status: { $in: ["PENDING", "ACCEPTED", "IN_PROGRESS"] } }, fields: ["status", "declinedReason"], set: () => ({ status: "DECLINED", declinedReason: TEST_DATA_REASON }) },
  { collection: "interactions", caseField: "caseId", openFilter: { status: "ACTIVE" }, fields: ["status", "endedAt"], set: (now) => ({ status: "ENDED", endedAt: now }) },
  { collection: "case_assignments", caseField: "caseId", openFilter: { endedAt: null }, fields: ["endedAt", "endReason"], set: (now) => ({ endedAt: now, endReason: "CLOSED" }) },
  { collection: "follow_ups", caseField: "caseId", openFilter: { status: "SCHEDULED" }, fields: ["status"], set: () => ({ status: "CANCELLED" }) },
];

/** Pending background jobs that point at these cases or their alerts / follow-ups (removed on apply, re-inserted on undo). */
export function jobFilter(ids: { caseIds: string[]; alertIds: string[]; followUpIds: string[] }): Record<string, unknown> {
  return {
    doneAt: null,
    $or: [{ "payload.caseId": { $in: ids.caseIds } }, { "payload.alertId": { $in: ids.alertIds } }, { "payload.followUpId": { $in: ids.followUpIds } }],
  };
}

/** Undo: the update that puts back exactly the listed fields of one saved record (missing fields are removed again). */
export function restoreUpdate(saved: Record<string, unknown>, fields: readonly string[]): { $set?: Record<string, unknown>; $unset?: Record<string, ""> } {
  const $set: Record<string, unknown> = {};
  const $unset: Record<string, ""> = {};
  for (const f of fields) {
    if (Object.prototype.hasOwnProperty.call(saved, f) && saved[f] !== undefined) $set[f] = saved[f];
    else $unset[f] = "";
  }
  return { ...(Object.keys($set).length ? { $set } : {}), ...(Object.keys($unset).length ? { $unset } : {}) };
}

/** The cut-off from `--before` (an ISO date or date-time), or now. Refuses anything that is not a date. */
export function parseBefore(arg: string | undefined, now: Date): Date {
  if (!arg) return now;
  const d = new Date(arg);
  if (Number.isNaN(d.getTime())) throw new Error(`--before is not a date: ${arg}`);
  return d;
}
