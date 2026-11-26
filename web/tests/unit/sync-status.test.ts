/** Automatic case stages after staff actions (task H.2, FR-CASE-05; docs/hasini_portals.md §3.2). */
import { describe, expect, it } from "vitest";
import { SUPPORT_ARRANGED_FILTER, countsAsSupportArranged, planStage, stageAuditEntry, type StageTrigger } from "@/core/cases/sync-status";
import { RECOMMENDATION_STATUSES, SUPPORT_TYPES } from "@/models/enums";

const at = (over: Partial<Parameters<typeof planStage>[0]> = {}) =>
  planStage({ current: "NEW", seenByStaff: false, supportArranged: false, followUpScheduled: false, ...over });

describe("planStage: the events in §3.2", () => {
  it("opening the case, acknowledging its alert or taking the call: Registered → Being reviewed", () => {
    expect(at({ seenByStaff: true })).toEqual({ from: "NEW", to: "UNDER_REVIEW", changed: true });
  });
  it("support approved: Being reviewed → Support arranged", () => {
    expect(at({ current: "UNDER_REVIEW", supportArranged: true })).toEqual({ from: "UNDER_REVIEW", to: "ACTION_TAKEN", changed: true });
  });
  it("emergency support auto-triggered on a new case: Registered → Support arranged", () => {
    expect(at({ supportArranged: true }).to).toBe("ACTION_TAKEN");
  });
  it("support approved when a follow-up is already planned: straight to Follow-up planned", () => {
    expect(at({ current: "UNDER_REVIEW", supportArranged: true, followUpScheduled: true }).to).toBe("FOLLOW_UP_SCHEDULED");
  });
  it("follow-up scheduled after support: Support arranged → Follow-up planned", () => {
    expect(at({ current: "ACTION_TAKEN", supportArranged: true, followUpScheduled: true }).to).toBe("FOLLOW_UP_SCHEDULED");
  });
  it("follow-up scheduled without arranged support does not tick Support arranged", () => {
    expect(at({ current: "UNDER_REVIEW", followUpScheduled: true })).toEqual({ from: "UNDER_REVIEW", to: "UNDER_REVIEW", changed: false });
  });
  it("a rejected proposal (no support arranged) changes nothing", () => {
    expect(at({ current: "UNDER_REVIEW" }).changed).toBe(false);
  });
  it("opening an already-reviewed case again changes nothing", () => {
    expect(at({ current: "ACTION_TAKEN", seenByStaff: true, supportArranged: true }).changed).toBe(false);
  });
  it("a closed case stays closed whatever happens", () => {
    expect(at({ current: "CLOSED", seenByStaff: true, supportArranged: true, followUpScheduled: true })).toEqual({ from: "CLOSED", to: "CLOSED", changed: false });
  });
});

describe("support arranged (D9, option A)", () => {
  it("support a person approved counts, whatever its type", () => {
    for (const type of SUPPORT_TYPES) expect(countsAsSupportArranged({ type, status: "APPROVED" })).toBe(true);
  });
  it("auto-triggered emergency support counts (Critical)", () => {
    expect(countsAsSupportArranged({ type: "EMERGENCY_SUPPORT", status: "AUTO_TRIGGERED" })).toBe(true);
  });
  it("the automatic Low-band information does not count", () => {
    expect(countsAsSupportArranged({ type: "INFORMATION", status: "AUTO_TRIGGERED" })).toBe(false);
  });
  it("proposed, rejected and superseded support never counts", () => {
    for (const type of SUPPORT_TYPES)
      for (const status of ["PROPOSED", "REJECTED", "SUPERSEDED"]) expect(countsAsSupportArranged({ type, status })).toBe(false);
  });
  it("the database filter says the same as the rule, for every type and status", () => {
    const matches = (r: { type: string; status: string }) =>
      SUPPORT_ARRANGED_FILTER.$or.some((c) => Object.entries(c).every(([k, v]) => r[k as "type" | "status"] === v));
    for (const type of SUPPORT_TYPES) for (const status of RECOMMENDATION_STATUSES) expect(matches({ type, status })).toBe(countsAsSupportArranged({ type, status }));
  });
  it("uses the real names from the enum lists", () => {
    expect(SUPPORT_ARRANGED_FILTER).toEqual({ $or: [{ status: "APPROVED" }, { status: "AUTO_TRIGGERED", type: "EMERGENCY_SUPPORT" }] });
  });
});

describe("stageAuditEntry", () => {
  const triggers: StageTrigger[] = ["CASE_OPENED", "ALERT_ACKNOWLEDGED", "CALL_TAKEN", "SUPPORT_DECIDED", "FOLLOW_UP_SCHEDULED", "SCORING"];

  it("records who, which case, and the from/to stages under case.stage.auto", () => {
    const e = stageAuditEntry("6aff27710542c5ad231f3e07", { from: "NEW", to: "UNDER_REVIEW", changed: true }, "CASE_OPENED", { type: "USER", id: "u1" });
    expect(e).toEqual({
      actorType: "USER",
      actorId: "u1",
      action: "case.stage.auto",
      entityType: "case",
      entityId: "6aff27710542c5ad231f3e07",
      metadata: { fromStatus: "NEW", toStatus: "UNDER_REVIEW", trigger: "CASE_OPENED" },
    });
  });
  it("holds only stage names and the trigger, never case text (rule 9)", () => {
    for (const trigger of triggers) {
      const e = stageAuditEntry("c1", { from: "UNDER_REVIEW", to: "ACTION_TAKEN", changed: true }, trigger, { type: "SYSTEM", id: "pipeline" });
      expect(Object.keys(e.metadata ?? {}).sort()).toEqual(["fromStatus", "toStatus", "trigger"]);
      for (const v of Object.values(e.metadata ?? {})) expect(String(v)).toMatch(/^[A-Z_]+$/);
    }
  });
});
