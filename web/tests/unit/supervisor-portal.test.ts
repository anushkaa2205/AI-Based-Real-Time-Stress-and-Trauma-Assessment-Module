/**
 * Supervisor portal (Hasini, 3 Dec 2026): Admin and Auditor functions folded into Supervisor, the never-zero-
 * supervisors guard, and the test-database setting.
 */
import { describe, expect, it } from "vitest";
import { wouldLeaveNoSupervisor } from "@/core/admin/users";
import { can } from "@/core/policies/rbac";
import fs from "node:fs";
import path from "node:path";
import { addNotice, noticeFromEvent } from "@/components/staff/notices";
import { waitedFor } from "@/components/staff/supervisor-dashboard";
import { countByBand, gapRanges } from "@/core/supervisor/dashboard";
import type { CoverageGap } from "@/core/shifts/times";
import { homeFor, navFor } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";
import { hhmm, keyFromName, mergeTypes, parseHHMM, toTimes } from "@/core/shifts/shift-types";

const u = (role: (typeof ROLES)[number]) => ({ id: "u", role, districtId: null, stateId: null });

describe("Admin folded into Supervisor", () => {
  it("supervisors manage staff, API clients and settings, and read the audit log", () => {
    for (const action of ["admin.users", "scoringConfig.read", "scoringConfig.write", "audit.read", "staff.manage", "shift.manage", "case.assign"] as const) {
      expect(can(u("NHAA_SUPERVISOR"), action), action).toBe(true);
    }
    const hrefs = navFor("NHAA_SUPERVISOR").map((p) => p.href);
    expect(hrefs).toEqual(expect.arrayContaining(["/supervisor/admin", "/supervisor/audit", "/supervisor/staff", "/supervisor/rota"])); // role addresses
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
import { checkGoOnDuty, copyWeekPlan, overrideWindow, shiftsOn, swapPlan, upcomingShifts } from "@/core/shifts/service";
import { nextMonday } from "@/components/staff/rota-editor";
import { indiaMidnight, rotaWarnings, SHIFT_TIMES, windowsFor } from "@/core/shifts/times";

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

describe("shift types (supervisor portal 3.3)", () => {
  it("reads HH:MM times; an end at or before the start is the next day; 1 to 16 hours", () => {
    expect(parseHHMM("06:00")).toBe(360);
    expect(parseHHMM("24:00")).toBeNull();
    expect(toTimes("09:00", "17:30")).toEqual({ startMin: 540, endMin: 1050 });
    expect(toTimes("22:00", "06:30")).toEqual({ startMin: 1320, endMin: 1830 });
    expect(() => toTimes("09:00", "09:30")).toThrow();
    expect(() => toTimes("06:00", "23:00")).toThrow();
    expect(hhmm(1830)).toBe("06:30");
  });
  it("makes a key from a name", () => {
    expect(keyFromName("Late evening")).toBe("LATE_EVENING");
    expect(keyFromName(" 2nd night ")).toBe("S_2ND_NIGHT");
    expect(() => keyFromName("!!")).toThrow();
  });
  it("built-in defaults apply until edited; saved edits and new types are merged; archived types sort last but keep their times", () => {
    const plain = mergeTypes([]);
    expect(plain.times).toEqual(SHIFT_TIMES);
    expect(plain.list.map((t) => t.key)).toEqual(["MORNING", "EVENING", "NIGHT"]);
    const { times, list } = mergeTypes([
      { key: "MORNING", label: "Early", startMin: 420, endMin: 930, isArchived: true },
      { key: "LATE", label: "Late", startMin: 1080, endMin: 1560 },
    ]);
    expect(times.MORNING).toEqual({ startMin: 420, endMin: 930 });
    expect(times.LATE).toEqual({ startMin: 1080, endMin: 1560 });
    expect(list.map((t) => t.key)).toEqual(["EVENING", "LATE", "NIGHT", "MORNING"]);
    expect(list.find((t) => t.key === "LATE")).toMatchObject({ name: "Late", start: "18:00", end: "02:00", crossesMidnight: true, builtIn: false });
    expect(list.find((t) => t.key === "EVENING")!.name).toBeNull();
  });
  it("the rota uses the current times, including an overnight custom shift", () => {
    const times = { ...SHIFT_TIMES, LATE: { startMin: 1080, endMin: 1560 } };
    const mon = "2026-12-07";
    const w = windowsFor([{ shift: "LATE", weekdays: [1], validFrom: mon }], [], new Date("2026-12-07T13:00:00Z"), 1, times);
    const late = w.find((x) => x.start.toISOString() === "2026-12-07T12:30:00.000Z");
    expect(late?.end.toISOString()).toBe("2026-12-07T20:30:00.000Z");
    // An unknown key (a type that no longer exists) is skipped rather than breaking the rota.
    expect(windowsFor([{ shift: "GONE", weekdays: [1], validFrom: mon }], [], new Date("2026-12-07T13:00:00Z"), 1, times)).toEqual([]);
  });
});

describe("swap two people's shifts for one date (supervisor portal 3.3)", () => {
  const mon = "2026-12-07";
  it("each takes the other's shift; someone taking over a day off gets whole-day leave", () => {
    expect(swapPlan(["MORNING"], ["NIGHT"])).toEqual({ ok: true, forA: [{ kind: "CHANGE", shift: "NIGHT" }], forB: [{ kind: "CHANGE", shift: "MORNING" }] });
    expect(swapPlan(["EVENING"], [])).toEqual({ ok: true, forA: [{ kind: "LEAVE" }], forB: [{ kind: "CHANGE", shift: "EVENING" }] });
  });
  it("refuses a swap that changes nothing", () => {
    expect(swapPlan([], []).ok).toBe(false);
    expect(swapPlan(["MORNING"], ["MORNING"]).ok).toBe(false);
  });
  it("after the swap, the rota gives each person the other's shift on that date only", () => {
    const a = [{ shift: "MORNING", weekdays: [1], validFrom: "2026-11-30" }];
    const b = [{ shift: "NIGHT", weekdays: [1], validFrom: "2026-11-30" }];
    expect(shiftsOn(a, [], mon)).toEqual(["MORNING"]);
    const plan = swapPlan(shiftsOn(a, [], mon), shiftsOn(b, [], mon));
    if (!plan.ok) throw new Error("expected a swap");
    const asExceptions = (items: typeof plan.forA) => items.map((i) => ({ date: mon, kind: i.kind, shift: i.kind === "CHANGE" ? i.shift : null }));
    expect(shiftsOn(a, asExceptions(plan.forA), mon)).toEqual(["NIGHT"]);
    expect(shiftsOn(b, asExceptions(plan.forB), mon)).toEqual(["MORNING"]);
    expect(shiftsOn(a, asExceptions(plan.forA), "2026-12-14")).toEqual(["MORNING"]);
  });
});

describe("rota warnings (supervisor portal 3.3)", () => {
  const from = new Date("2026-12-06T18:30:00Z"); // Monday 7 Dec, India midnight
  const to = new Date(from.getTime() + 7 * 86_400_000);
  const plan = (rows: { shift: string; weekdays: number[] }[]) => windowsFor(rows.map((r) => ({ ...r, validFrom: "2026-11-30" })), [], from, 7);
  it("night then morning the next day is too little rest", () => {
    const w = rotaWarnings(plan([{ shift: "NIGHT", weekdays: [1] }, { shift: "MORNING", weekdays: [2] }]), from, to);
    expect(w).toEqual([{ kind: "SHORT_REST", date: "2026-12-08" }]);
  });
  it("a normal week has no warnings; evening then morning (7.5 hours) is flagged too", () => {
    expect(rotaWarnings(plan([{ shift: "MORNING", weekdays: [1, 2, 3, 4, 5] }]), from, to)).toEqual([]);
    expect(rotaWarnings(plan([{ shift: "MORNING", weekdays: [1] }, { shift: "EVENING", weekdays: [2] }]), from, to)).toEqual([]);
    expect(rotaWarnings(plan([{ shift: "EVENING", weekdays: [1] }, { shift: "MORNING", weekdays: [2] }]), from, to)).toEqual([{ kind: "SHORT_REST", date: "2026-12-08" }]);
  });
  it("an extra shift inside a planned one is an overlap", () => {
    const planned = plan([{ shift: "MORNING", weekdays: [1] }]);
    const extra = { shift: "EXTRA" as const, date: "2026-12-07", start: new Date("2026-12-07T03:30:00Z"), end: new Date("2026-12-07T06:30:00Z"), extendedBy: 0 };
    expect(rotaWarnings([...planned, extra], from, to)).toEqual([{ kind: "OVERLAP", date: "2026-12-07" }]);
  });
});

describe("copy last week (supervisor portal 3.3)", () => {
  const week = "2026-12-14"; // Monday
  it("moves leave, changes and extra shifts forward 7 days and leaves extensions out", () => {
    const { copy, skipped } = copyWeekPlan(
      [
        { userId: "a", kind: "LEAVE", date: "2026-12-08", shift: null },
        { userId: "a", kind: "CHANGE", date: "2026-12-09", shift: "NIGHT" },
        { userId: "b", kind: "EXTRA", date: "2026-12-10", start: new Date("2026-12-10T04:30:00Z"), end: new Date("2026-12-10T08:30:00Z"), reason: "Cover a gap" },
        { userId: "b", kind: "EXTENSION", date: "2026-12-11", shift: "MORNING" },
      ],
      [],
      week,
    );
    expect(skipped).toBe(0);
    expect(copy.map((c) => [c.userId, c.kind, c.date])).toEqual([["a", "LEAVE", "2026-12-15"], ["a", "CHANGE", "2026-12-16"], ["b", "EXTRA", "2026-12-17"]]);
    expect(copy[2]!.start!.toISOString()).toBe("2026-12-17T04:30:00.000Z");
  });
  it("skips what clashes with what is already planned, and only for the same person", () => {
    const { copy, skipped } = copyWeekPlan(
      [{ userId: "a", kind: "LEAVE", date: "2026-12-08", shift: null }, { userId: "b", kind: "LEAVE", date: "2026-12-08", shift: null }],
      [{ userId: "a", kind: "LEAVE", date: "2026-12-15", shift: null }],
      week,
    );
    expect(skipped).toBe(1);
    expect(copy.map((c) => c.userId)).toEqual(["b"]);
  });
  it("the default week is the next Monday", () => {
    expect(nextMonday("2026-12-03")).toBe("2026-12-07");
    expect(nextMonday("2026-12-07")).toBe("2026-12-14");
  });
});

describe("My shifts (supervisor portal 3.3)", () => {
  it("counsellors and operators get the page; supervisors use the rota instead", () => {
    expect(navFor("COUNSELLOR").map((p) => p.href)).toContain("/counsellor/my-shifts");
    expect(navFor("OPERATOR").map((p) => p.href)).toContain("/operator/my-shifts");
    expect(navFor("POLICE_LIAISON").some((p) => p.key === "myShifts")).toBe(false);
  });
  it("lists shifts that have not ended, up to the limit, oldest first", () => {
    const now = new Date("2026-12-07T05:00:00Z"); // Monday 10:30 India time
    const w = windowsFor([{ shift: "MORNING", weekdays: [1, 3], validFrom: "2026-11-30" }], [], now, 7);
    const list = upcomingShifts(w, now, new Date(now.getTime() + 6 * 86_400_000));
    expect(list.map((x) => x.date)).toEqual(["2026-12-07", "2026-12-09"]);
  });
});

describe("supervisor dashboard (supervisor portal part 4)", () => {
  it("only supervisors open the dashboard, and it is their home page", () => {
    expect(can(u("NHAA_SUPERVISOR"), "supervisor.dashboard")).toBe(true);
    for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON", "DISTRICT_OFFICER"] as const) expect(can(u(role), "supervisor.dashboard"), role).toBe(false);
    expect(homeFor("NHAA_SUPERVISOR")).toBe("/supervisor");
  });
  it("joins rota gap hours with the same gaps into ranges", () => {
    const few = { kind: "FEW_COUNSELLORS" as const, have: 1, need: 2 };
    const hour = (h: number, gaps: CoverageGap[]) => ({ hour: h, counsellors: 0, operators: 0, supervisors: 0, languages: {}, gaps });
    expect(gapRanges([hour(0, [few]), hour(1, [few]), hour(2, []), hour(3, [{ kind: "NO_SUPERVISOR" }]), hour(4, [few])])).toEqual([
      { from: 0, to: 1, gaps: [few] },
      { from: 3, to: 3, gaps: [{ kind: "NO_SUPERVISOR" }] },
      { from: 4, to: 4, gaps: [few] },
    ]);
  });
  it("counts waiting cases by band; not assessed counts as none", () => {
    expect(countByBand(["CRITICAL", "CRITICAL", "LOW", null, undefined])).toEqual({ CRITICAL: 2, HIGH: 0, MODERATE: 0, LOW: 1, none: 2 });
  });
  it("shows how long something waited in the largest whole unit", () => {
    const now = new Date("2026-12-07T12:00:00Z");
    expect(waitedFor("2026-12-07T11:35:00Z", now)).toEqual({ unit: "minutes", n: 25 });
    expect(waitedFor("2026-12-07T02:00:00Z", now)).toEqual({ unit: "hours", n: 10 });
    expect(waitedFor("2026-12-04T12:00:00Z", now)).toEqual({ unit: "days", n: 3 });
  });
});

describe("notification bell (supervisor portal part 4)", () => {
  it("turns supervisor events into updates and ignores others", () => {
    expect(noticeFromEvent("staff.shiftEnded", { userId: "u1", name: "Asha", role: "COUNSELLOR", openCases: 2, at: "t" })).toEqual({ kind: "SHIFT_ENDED", userId: "u1", name: "Asha", openCases: 2, at: "t" });
    expect(noticeFromEvent("allocation.unassigned", { caseId: "c1", docketNumber: "D-1", band: "HIGH", reason: "ALL_AT_LIMIT", at: "t" })).toMatchObject({ kind: "WAITING", caseId: "c1" });
    expect(noticeFromEvent("case.updated", { caseId: "c1" })).toBeNull();
  });
  it("keeps one update per case or person, newest first", () => {
    const a = noticeFromEvent("staff.offDutyWithCases", { userId: "u1", name: "Asha", openCases: 3, at: "1" })!;
    const b = noticeFromEvent("allocation.unassigned", { caseId: "c1", docketNumber: "D-1", band: null, reason: "OFF_DUTY", at: "2" })!;
    const a2 = { ...a, openCases: 1, at: "3" };
    expect(addNotice(addNotice(addNotice([], a), b), a2)).toEqual([a2, b]);
  });
  it("no sound is left in the staff pages", () => {
    const dir = path.join(process.cwd(), "src");
    const files = (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx)$/.test(f) && !f.includes("audio"));
    const noisy = files.filter((f) => /AudioContext|new Audio\(|createOscillator/.test(fs.readFileSync(path.join(dir, f), "utf8")));
    expect(noisy).toEqual([]);
  });
});
