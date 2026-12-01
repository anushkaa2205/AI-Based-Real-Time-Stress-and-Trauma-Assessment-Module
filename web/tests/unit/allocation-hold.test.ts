/**
 * Cases held for a supervisor (hasini_allocation.md §8, the sample cases' `autoAssign` switch): a case created
 * with `autoAssign: false` is never picked up by automatic allocation, and its page says why it is waiting.
 */
import { describe, expect, it } from "vitest";
import { decidedByLine } from "@/components/staff/assignment-panel";
import type { AssignmentViewDto } from "@/contracts/shifts";
import { WAITING_FILTER, autoAssignAllowed } from "@/core/allocation/service";
import bn from "../../messages/bn.json";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import mr from "../../messages/mr.json";
import ta from "../../messages/ta.json";

describe("autoAssign switch", () => {
  it("cases are assigned automatically unless created with autoAssign false", () => {
    expect(autoAssignAllowed({})).toBe(true); // every case stored before the switch existed
    expect(autoAssignAllowed({ autoAssign: null })).toBe(true);
    expect(autoAssignAllowed({ autoAssign: true })).toBe(true);
    expect(autoAssignAllowed({ autoAssign: false })).toBe(false);
  });

  it("the waiting-case query (on duty, sweep) leaves held cases out and keeps cases with no flag", () => {
    expect(WAITING_FILTER).toEqual({ assignedCounsellorId: null, status: { $ne: "CLOSED" }, autoAssign: { $ne: false } });
  });

  it("a held case's page says it is kept for a supervisor, in every language", () => {
    const view = { assignedTo: null, rule: null, waitingReason: "HELD" } as unknown as AssignmentViewDto;
    expect(decidedByLine(view)).toEqual({ key: "waiting", values: { reason: "HELD" } });
    for (const m of [en, hi, mr, ta, bn]) expect(m.staff.assign.reasons.HELD.length).toBeGreaterThan(0);
    expect(en.staff.assign.reasons.HELD).toBe("kept for a supervisor to assign");
  });
});
