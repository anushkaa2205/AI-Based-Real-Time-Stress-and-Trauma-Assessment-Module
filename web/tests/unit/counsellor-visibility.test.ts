/**
 * A counsellor sees and acts on only the cases assigned to them; supervisors see the pool and assign
 * (task A.6b, AL-D15 to AL-D18, FR-CASE-02; docs/hasini_allocation.md §3A, §12).
 */
import { describe, expect, it } from "vitest";
import { checkCasePatch } from "@/core/cases/assignment";
import { can, listScope, type PolicyResource, type PolicyUser } from "@/core/policies/rbac";
import { staffCanSubscribe } from "@/lib/realtime/authorize";
import { ONCALL, QUEUE_NATIONAL, SUPERVISORS, parseChannel, queueChannel, queueChannelsFor, userChannel } from "@/lib/realtime/channels";
import type { StaffUser } from "@/lib/staff-session";

const ME = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbbbbbbbbbbbbbb";
const DISTRICT = "dddddddddddddddddddddddd";
const counsellor: PolicyUser = { id: ME, role: "COUNSELLOR", districtId: DISTRICT, stateId: "s1", isOnDuty: true };
const supervisor: PolicyUser = { id: "cccccccccccccccccccccccc", role: "NHAA_SUPERVISOR", districtId: null, stateId: null, isOnDuty: true };
const mine: PolicyResource = { assignedCounsellorId: ME, shareWithCounsellor: true, districtId: DISTRICT };
const theirs: PolicyResource = { assignedCounsellorId: OTHER, shareWithCounsellor: true, districtId: DISTRICT };
const pool: PolicyResource = { assignedCounsellorId: null, shareWithCounsellor: true, districtId: DISTRICT };
const staff = (u: PolicyUser): StaffUser => ({ ...u, name: "Test", email: "test@example.test", languages: ["en"], isOnDuty: u.isOnDuty === true, mustChangePassword: false });

describe("a counsellor cannot list, open or read the transcript of a case that isn't theirs", () => {
  it("lists only their own cases (list scope 'own', which the queue, Approvals, follow-ups, alerts and referrals filter on)", () => {
    for (const action of ["case.list", "recommendation.decide", "followup.manage", "alert.read", "referral.list"] as const) {
      expect(listScope(counsellor, action)).toEqual({ kind: "own", userId: ME });
    }
  });
  it("cannot open someone else's case or an unassigned one, even on duty; can open their own", () => {
    expect(can(counsellor, "case.read", theirs)).toBe(false);
    expect(can(counsellor, "case.read", pool)).toBe(false);
    expect(can(counsellor, "case.read", mine)).toBe(true);
  });
  it("cannot read the transcript or the assessments of a case that isn't theirs", () => {
    for (const action of ["case.transcript.read", "case.assessment.read"] as const) {
      expect(can(counsellor, action, theirs)).toBe(false);
      expect(can(counsellor, action, pool)).toBe(false);
      expect(can(counsellor, action, mine)).toBe(true);
    }
  });
});

describe("a counsellor cannot act on a case that isn't theirs (AL-D16, AL-D17)", () => {
  it("cannot approve support, review indicators or notes, schedule a follow-up, or acknowledge the alert", () => {
    for (const action of ["recommendation.decide", "case.review", "followup.manage", "alert.read", "referral.list"] as const) {
      expect(can(counsellor, action, theirs)).toBe(false);
      expect(can(counsellor, action, pool)).toBe(false);
      expect(can(counsellor, action, mine)).toBe(true);
    }
  });
});

describe("assigning", () => {
  it("a counsellor cannot assign a case, or assign one to themselves", () => {
    expect(checkCasePatch("COUNSELLOR", { assignedCounsellorId: OTHER }).ok).toBe(false);
    expect(checkCasePatch("COUNSELLOR", { assignedCounsellorId: ME }).ok).toBe(false);
  });
  it("a counsellor can still change the stage of their own case (and not of someone else's)", () => {
    expect(checkCasePatch("COUNSELLOR", { status: "ACTION_TAKEN" } as { assignedCounsellorId?: string | null }).ok).toBe(true);
    expect(can(counsellor, "case.review", mine)).toBe(true);
    expect(can(counsellor, "case.review", theirs)).toBe(false);
  });
  it("a supervisor can assign, and sees the whole pool", () => {
    expect(checkCasePatch("NHAA_SUPERVISOR", { assignedCounsellorId: ME }).ok).toBe(true);
    expect(listScope(supervisor, "case.list")).toEqual({ kind: "all" });
    for (const r of [mine, theirs, pool]) expect(can(supervisor, "case.read", r)).toBe(true);
  });
  it("after a blocked self-assignment, identity.read is still denied", () => {
    expect(checkCasePatch("COUNSELLOR", { assignedCounsellorId: ME }).ok).toBe(false);
    expect(can(counsellor, "identity.read", theirs)).toBe(false);
    expect(can(counsellor, "identity.read", pool)).toBe(false);
  });
});

describe("real-time channels (AL-D17, AL-D18)", () => {
  it("a counsellor may join only their own channel: not someone else's, not the queues", async () => {
    expect(await staffCanSubscribe(staff(counsellor), userChannel(ME))).toBe(true);
    expect(await staffCanSubscribe(staff(counsellor), userChannel(OTHER))).toBe(false);
    expect(await staffCanSubscribe(staff(counsellor), QUEUE_NATIONAL)).toBe(false);
    expect(await staffCanSubscribe(staff(counsellor), queueChannel(DISTRICT))).toBe(false);
    expect(await staffCanSubscribe(staff(counsellor), SUPERVISORS)).toBe(false);
  });
  it("a supervisor keeps the queues and the supervisors' channel", async () => {
    expect(await staffCanSubscribe(staff(supervisor), QUEUE_NATIONAL)).toBe(true);
    expect(await staffCanSubscribe(staff(supervisor), SUPERVISORS)).toBe(true);
    expect(await staffCanSubscribe(staff(supervisor), userChannel(ME))).toBe(false);
  });
  it("the personal channel name is recognised, and a case update also goes to its assignee", () => {
    expect(parseChannel(userChannel(ME))).toEqual({ kind: "user", userId: ME });
    expect(parseChannel("private-user-not-an-id")).toBeNull();
    expect(queueChannelsFor(DISTRICT, ME)).toEqual([queueChannel(DISTRICT), QUEUE_NATIONAL, userChannel(ME)]);
    expect(queueChannelsFor(null)).toEqual([QUEUE_NATIONAL]);
  });
  it("the old on-call channel name still parses (nothing is published on it for alerts any more)", () => {
    expect(parseChannel(ONCALL)).toEqual({ kind: "oncall" });
  });
});
