/**
 * The "Unassigned cases" safety net (FR-CASE-02, hasini_allocation.md §3.6): rules, order, threshold, who may see
 * the list, the badge and the menu text.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { badgeText } from "@/components/staff/unassigned-badge";
import { counsellorLabel } from "@/components/staff/unassigned-cases";
import { UnassignedListDto, UnassignedQuery } from "@/contracts/shifts";
import { UNASSIGNED_ALERT_MIN, UNASSIGNED_FILTER, compareUnassigned, isOverdue, pooledSince, waitingMinutes } from "@/core/allocation/unassigned";
import { can, type PolicyUser } from "@/core/policies/rbac";
import { ROLES, type RiskBand, type Role } from "@/models/enums";
import bn from "../../messages/bn.json";
import en from "../../messages/en.json";
import hi from "../../messages/hi.json";
import mr from "../../messages/mr.json";
import ta from "../../messages/ta.json";

const T0 = new Date("2026-12-01T10:00:00Z");
const min = (m: number) => new Date(T0.getTime() + m * 60_000);
const row = (id: string, band: RiskBand | null, since: Date) => ({ id, band, since });

describe("waiting time and the 15-minute threshold", () => {
  it("one constant, 15 minutes", () => {
    expect(UNASSIGNED_ALERT_MIN).toBe(15);
  });
  it("waits from creation, or from when the case went back to the pool", () => {
    expect(pooledSince(T0, null)).toEqual(T0);
    expect(pooledSince(T0, min(30))).toEqual(min(30));
    expect(pooledSince(min(30), T0)).toEqual(min(30)); // an older assignment end does not count
  });
  it("whole minutes, never negative; highlighted only after more than 15", () => {
    expect(waitingMinutes(T0, min(15.9))).toBe(15);
    expect(waitingMinutes(min(5), T0)).toBe(0);
    expect(isOverdue(15)).toBe(false);
    expect(isOverdue(16)).toBe(true);
  });
});

describe("order: highest risk first, then the longest waiting", () => {
  it("sorts by band, then oldest, then id", () => {
    const rows = [row("a", "LOW", min(0)), row("b", "CRITICAL", min(10)), row("c", null, min(-60)), row("d", "CRITICAL", min(2)), row("e", "HIGH", min(5))];
    expect([...rows].sort(compareUnassigned).map((r) => r.id)).toEqual(["d", "b", "e", "a", "c"]);
  });
});

describe("what counts as unassigned", () => {
  it("every open case with no counsellor, including cases held for a supervisor", () => {
    expect(UNASSIGNED_FILTER).toEqual({ assignedCounsellorId: null, status: { $ne: "CLOSED" } });
    expect(JSON.stringify(UNASSIGNED_FILTER)).not.toContain("autoAssign");
  });
});

describe("who may see the list and assign (FR-CASE-02, A.6b)", () => {
  const u = (role: Role): PolicyUser => ({ id: "0123456789abcdef01234567", role, districtId: null, stateId: null });
  it("only a supervisor; a counsellor gets 403 (no claiming)", () => {
    for (const role of ROLES) expect(can(u(role), "case.assign")).toBe(role === "NHAA_SUPERVISOR");
  });
  it("the list route is guarded by the supervisor-only action", () => {
    const src = readFileSync(resolve(__dirname, "../../src/app/api/v1/staff/cases/unassigned/route.ts"), "utf8");
    expect(src).toMatch(/action:\s*"case\.assign"/);
  });
  it("the list holds docket, times, band and reason only: no case content", () => {
    expect(Object.keys(UnassignedListDto.shape.items.element.shape).sort()).toEqual(["band", "createdAt", "docketNumber", "held", "id", "overdue", "reason", "waitingMin", "waitingSince"]);
    expect(UnassignedQuery.parse({}).limit).toBe(100);
    expect(UnassignedQuery.safeParse({ limit: "101" }).success).toBe(false);
  });
});

describe("badge and menu text", () => {
  it("shows nothing at zero and caps at 99+", () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(7)).toBe("7");
    expect(badgeText(607)).toBe("99+");
  });
  it("labels counsellors with duty, open cases and languages", () => {
    const t = (k: string, v?: Record<string, string | number>) => `${k}|${JSON.stringify(v)}`;
    expect(counsellorLabel({ id: "x", name: "A", isOnDuty: true, languages: ["en", "hi"], openCases: 3 }, t)).toBe('unassigned.optionOnDuty|{"name":"A","open":3,"languages":"EN, HI"}');
    expect(counsellorLabel({ id: "x", name: "B", isOnDuty: false, languages: [], openCases: 0 }, t)).toContain("optionOffDuty");
  });
  it("every new string exists in all five languages", () => {
    const keys = Object.keys(en.staff.unassigned);
    for (const m of [hi, mr, ta, bn]) expect(Object.keys(m.staff.unassigned).sort()).toEqual([...keys].sort());
  });
  it("no sound in the new parts", () => {
    for (const f of ["unassigned-cases.tsx", "unassigned-badge.tsx"]) {
      const src = readFileSync(resolve(__dirname, `../../src/components/staff/${f}`), "utf8");
      expect(src).not.toMatch(/AudioContext|beep|new Audio\(/);
    }
  });
});

describe("waiting time display", () => {
  it("minutes, then hours, then days", async () => {
    const { waitParts } = await import("@/components/staff/unassigned-cases");
    expect(waitParts(7)).toEqual({ key: "minutes", values: { min: 7 } });
    expect(waitParts(125)).toEqual({ key: "waitHours", values: { h: 2, m: 5 } });
    expect(waitParts(24024)).toEqual({ key: "waitDays", values: { d: 16, h: 16 } });
  });
});
