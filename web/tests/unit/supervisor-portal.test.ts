/**
 * Supervisor portal (Hasini, 3 Dec 2026): Admin and Auditor functions folded into Supervisor, the never-zero-
 * supervisors guard, and the test-database setting.
 */
import { describe, expect, it } from "vitest";
import { wouldLeaveNoSupervisor } from "@/core/admin/users";
import { can } from "@/core/policies/rbac";
import { navFor } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";

const u = (role: (typeof ROLES)[number]) => ({ id: "u", role, districtId: null, stateId: null });

describe("Admin folded into Supervisor", () => {
  it("supervisors manage staff, API clients and settings, and read the audit log", () => {
    for (const action of ["admin.users", "scoringConfig.read", "scoringConfig.write", "audit.read", "staff.manage", "shift.manage", "case.assign"] as const) {
      expect(can(u("NHAA_SUPERVISOR"), action), action).toBe(true);
    }
    const hrefs = navFor("NHAA_SUPERVISOR").map((p) => p.href);
    expect(hrefs).toEqual(expect.arrayContaining(["/admin", "/admin/audit", "/staff-accounts", "/rota"]));
  });
  it("counsellors, operators and police get none of it", () => {
    for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON"] as const) {
      for (const action of ["admin.users", "scoringConfig.write", "audit.read", "staff.manage", "shift.manage", "case.assign"] as const) {
        expect(can(u(role), action), `${role} ${action}`).toBe(false);
      }
    }
  });
});

describe("never zero active supervisors", () => {
  it("refuses a change that would leave no other active supervisor", () => {
    expect(wouldLeaveNoSupervisor(0)).toBe(true);
    expect(wouldLeaveNoSupervisor(1)).toBe(false);
  });
});

describe("test database setting", () => {
  it("defaults to the shared names; the test helper uses the _test databases", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const env = readFileSync(resolve(__dirname, "../../src/lib/env.ts"), "utf8");
    expect(env).toMatch(/MONGODB_DB: z\.string\(\)[^\n]*\.default\("nhaa_assess"\)/);
    expect(env).toMatch(/MONGODB_PII_DB: z\.string\(\)[^\n]*\.default\("nhaa_pii"\)/);
    const helper = readFileSync(resolve(__dirname, "../../scripts/with-test-db.mjs"), "utf8");
    expect(helper).toContain('MONGODB_DB: "nhaa_assess_test"');
    expect(helper).toContain('MONGODB_PII_DB: "nhaa_pii_test"');
  });
});

// ---- Section 5 of the supervisor-portal prompt: the duty check and allocation --------------------
import { chooseCounsellor, type Candidate } from "@/core/allocation/choose";
import { checkGoOnDuty, overrideWindow } from "@/core/shifts/service";
import { indiaMidnight, windowsFor } from "@/core/shifts/times";

const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(indiaMidnight(date).getTime() + (h! * 60 + m!) * 60_000);
};
const MON = "2026-11-30";
const TUE = "2026-12-01";
const allWeek = (shift: "MORNING" | "EVENING" | "NIGHT") => [{ shift, weekdays: [0, 1, 2, 3, 4, 5, 6], validFrom: "2026-01-01" }];

describe("the on-duty check (prompt section 5)", () => {
  it("a user with no rota can go on duty at any time", () => {
    expect(checkGoOnDuty("COUNSELLOR", [], { hasPattern: false, graceMin: 15 }, at(MON, "03:00"))).toEqual({ ok: true });
  });
  it("a user with a rota is refused outside the shift and allowed inside it, including the grace period", () => {
    const w = windowsFor(allWeek("MORNING"), [], at(MON, "12:00"));
    expect(checkGoOnDuty("OPERATOR", w, { hasPattern: true, graceMin: 15 }, at(MON, "10:00")).ok).toBe(true);
    expect(checkGoOnDuty("OPERATOR", w, { hasPattern: true, graceMin: 15 }, at(MON, "20:00")).ok).toBe(false);
    const early = windowsFor(allWeek("MORNING"), [], at(TUE, "05:50"));
    expect(checkGoOnDuty("OPERATOR", early, { hasPattern: true, graceMin: 15 }, at(TUE, "05:50")).ok).toBe(true);
  });
  it("overnight: on the night shift (22:00–06:30), allowed at 02:00 the next day", () => {
    const w = windowsFor(allWeek("NIGHT"), [], at(TUE, "02:00"));
    expect(checkGoOnDuty("COUNSELLOR", w, { hasPattern: true, graceMin: 15 }, at(TUE, "02:00")).ok).toBe(true);
  });
  it("a leave day blocks a day the pattern would allow", () => {
    const w = windowsFor(allWeek("MORNING"), [{ date: MON, kind: "LEAVE" }], at(MON, "10:00"));
    expect(checkGoOnDuty("COUNSELLOR", w, { hasPattern: true, graceMin: 15 }, at(MON, "10:00")).ok).toBe(false);
  });
  it("a pattern for user A does not affect user B (each person is checked on their own rota)", () => {
    const a = windowsFor(allWeek("MORNING"), [], at(MON, "20:00"));
    expect(checkGoOnDuty("COUNSELLOR", a, { hasPattern: true, graceMin: 15 }, at(MON, "20:00")).ok).toBe(false);
    expect(checkGoOnDuty("COUNSELLOR", [], { hasPattern: false, graceMin: 15 }, at(MON, "20:00")).ok).toBe(true);
  });
  it("a supervisor's one-off override lets someone with a rota go on duty outside their shift", () => {
    const w = windowsFor(allWeek("MORNING"), [], at(MON, "20:00"));
    const o = overrideWindow({ startsAt: at(MON, "19:55"), validUntil: at(MON, "23:55") });
    expect(checkGoOnDuty("COUNSELLOR", [...w, o], { hasPattern: true, graceMin: 15 }, at(MON, "20:00")).ok).toBe(true);
    expect(checkGoOnDuty("COUNSELLOR", [...w, o], { hasPattern: true, graceMin: 15 }, at(TUE, "00:30")).ok).toBe(false);
  });
});

describe("allocation skips counsellors who are off shift (prompt section 5)", () => {
  const base = (id: string, over: Partial<Candidate>): Candidate => ({
    id, role: "COUNSELLOR", isActive: true, isOnDuty: true, languages: ["en", "hi"], districtId: null, hasPattern: true,
    shiftWindows: [], openCases: 0, openHighOrCritical: 0, assignedToday: 0, lastAssignedAt: null, ...over,
  } as Candidate);
  it("an on-duty counsellor outside their shift gets nothing; one inside it gets the case", () => {
    const now = at(MON, "20:00");
    const off = base("off", { shiftWindows: windowsFor(allWeek("MORNING"), [], now) });
    const on = base("on", { shiftWindows: windowsFor(allWeek("EVENING"), [], now) });
    const facts = { caseId: "c", language: "en", band: "LOW" as const, districtId: null, previousCounsellorId: null, excludeCounsellorIds: [] };
    expect(chooseCounsellor(facts, [off, on], now, () => 0).counsellorId).toBe("on");
    expect(chooseCounsellor(facts, [off], now, () => 0)).toMatchObject({ counsellorId: null });
  });
});
