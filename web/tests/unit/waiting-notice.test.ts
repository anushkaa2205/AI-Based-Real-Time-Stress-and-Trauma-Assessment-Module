/**
 * AL-D9 (hasini_allocation.md §3.6): supervisors are told when a case is left waiting with no counsellor.
 */
import { describe, expect, it } from "vitest";
import { WAITING_SHOWN, addWaiting, type WaitingItem } from "@/components/staff/waiting-notice";
import { shouldTellSupervisors } from "@/core/allocation/service";
import { SUPERVISORS, parseChannel } from "@/lib/realtime/channels";
import bn from "../../messages/bn.json";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import mr from "../../messages/mr.json";
import ta from "../../messages/ta.json";

const item = (caseId: string, reason = "NO_ONE_ON_DUTY"): WaitingItem => ({ caseId, docketNumber: `NHAA-2026-XX-00000${caseId}`, band: "HIGH", reason, at: "2026-12-01T10:00:00.000Z" });

describe("who is told (AL-D9)", () => {
  it.each(["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT", "NO_LANGUAGE_MATCH", "OFF_DUTY", "NOT_OPENED"])("a staffing gap (%s) is told", (r) => {
    expect(shouldTellSupervisors(r)).toBe(true);
  });
  it.each(["MANUAL", "HELD"])("a deliberate wait (%s) is not", (r) => {
    expect(shouldTellSupervisors(r)).toBe(false);
  });
  it("goes on the supervisors' channel only", () => {
    expect(parseChannel(SUPERVISORS)).toEqual({ kind: "supervisors" });
  });
});

describe("the notice list", () => {
  it("newest first, one row per case with its latest reason", () => {
    let list = addWaiting([], item("1"));
    list = addWaiting(list, item("2"));
    list = addWaiting(list, item("1", "ALL_AT_LIMIT"));
    expect(list.map((w) => [w.caseId, w.reason])).toEqual([["1", "ALL_AT_LIMIT"], ["2", "NO_ONE_ON_DUTY"]]);
  });
  it(`keeps at most ${WAITING_SHOWN}`, () => {
    let list: WaitingItem[] = [];
    for (let i = 0; i < 8; i++) list = addWaiting(list, item(String(i)));
    expect(list).toHaveLength(WAITING_SHOWN);
    expect(list[0]!.caseId).toBe("7");
  });
  it("has its text in every language", () => {
    for (const m of [en, hi, mr, ta, bn]) {
      expect(m.staff.waitingNotice.title).toContain("{count");
      expect(m.staff.waitingNotice.open.length).toBeGreaterThan(0);
      expect(m.staff.waitingNotice.dismiss.length).toBeGreaterThan(0);
    }
  });
});
