/**
 * Closing leftover test cases (Hasini, 3 Dec 2026): what closing changes, what stays, and that undo restores
 * exactly the changed fields.
 */
import { describe, expect, it } from "vitest";
import { CASE_FIELDS, RELATED_STEPS, caseFilter, caseSet, jobFilter, parseBefore, restoreUpdate } from "@/core/maintenance/close-test-cases";
import { ALERT_STATUSES, FOLLOW_UP_STATUSES, INTERACTION_STATUSES, RECOMMENDATION_STATUSES, REFERRAL_STATUSES } from "@/models/enums";

const NOW = new Date("2026-12-03T12:00:00Z");

describe("which cases", () => {
  it("only open cases first contacted before the cut-off", () => {
    expect(caseFilter(NOW)).toEqual({ status: { $ne: "CLOSED" }, firstContactAt: { $lt: NOW } });
  });
  it("the cut-off is now unless --before gives a date", () => {
    expect(parseBefore(undefined, NOW)).toEqual(NOW);
    expect(parseBefore("2026-12-01", NOW).toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(() => parseBefore("yesterday-ish", NOW)).toThrow(/not a date/);
  });
});

describe("what closing changes", () => {
  it("cases become Closed, marked as test data, with the date", () => {
    expect(caseSet(NOW)).toEqual({ status: "CLOSED", closedAt: NOW, statusChangedAt: NOW, closedAsTestData: true });
    expect([...CASE_FIELDS].sort()).toEqual(Object.keys(caseSet(NOW)).sort());
  });
  it("every related step only changes the fields it lists, to valid states", () => {
    for (const step of RELATED_STEPS) expect(Object.keys(step.set(NOW)).sort(), step.collection).toEqual([...step.fields].sort());
    const set = (c: string) => RELATED_STEPS.find((s) => s.collection === c)!.set(NOW).status;
    expect(ALERT_STATUSES).toContain(set("alerts"));
    expect(RECOMMENDATION_STATUSES).toContain(set("recommendations"));
    expect(REFERRAL_STATUSES).toContain(set("referrals"));
    expect(INTERACTION_STATUSES).toContain(set("interactions"));
    expect(FOLLOW_UP_STATUSES).toContain(set("follow_ups"));
  });
  it("never touches assessments, messages, notes or the audit log", () => {
    const touched = RELATED_STEPS.map((s) => s.collection);
    for (const c of ["assessments", "messages", "case_notes", "audit_logs", "indicators", "subject_identities"]) expect(touched).not.toContain(c);
  });
  it("finds pending jobs by case, alert or follow-up", () => {
    expect(jobFilter({ caseIds: ["c"], alertIds: ["a"], followUpIds: ["f"] })).toEqual({
      doneAt: null,
      $or: [{ "payload.caseId": { $in: ["c"] } }, { "payload.alertId": { $in: ["a"] } }, { "payload.followUpId": { $in: ["f"] } }],
    });
  });
});

describe("undo", () => {
  it("puts back exactly the saved fields and removes ones that were not there", () => {
    const saved = { _id: "x", status: "NEW", statusChangedAt: new Date("2026-11-20T00:00:00Z"), docketNumber: "NHAA-2026-XX-000001" };
    expect(restoreUpdate(saved, CASE_FIELDS)).toEqual({ $set: { status: "NEW", statusChangedAt: saved.statusChangedAt }, $unset: { closedAt: "", closedAsTestData: "" } });
  });
  it("a referral gets its status back and loses the test-data reason", () => {
    const step = RELATED_STEPS.find((s) => s.collection === "referrals")!;
    expect(restoreUpdate({ status: "ACCEPTED" }, step.fields)).toEqual({ $set: { status: "ACCEPTED" }, $unset: { declinedReason: "" } });
  });
});
