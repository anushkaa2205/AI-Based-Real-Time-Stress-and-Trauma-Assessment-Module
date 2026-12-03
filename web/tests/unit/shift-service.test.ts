/** Staff shifts service, pure parts (task A.2, FR-CASE-02; docs/hasini_allocation.md §2, §5.1). */
import { describe, expect, it } from "vitest";
import { ExceptionCreate, ExtendRequest, PutPatternsRequest } from "@/contracts/shifts";
import { checkGoOnDuty, checkNewException, myShiftView, windowDto, type ExistingException } from "@/core/shifts/service";
import { indiaMidnight, windowsFor, type ShiftPatternInput } from "@/core/shifts/times";
import { can, type PolicyUser } from "@/core/policies/rbac";
import { ROLES, type Role } from "@/models/enums";

const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(indiaMidnight(date).getTime() + (h! * 60 + m!) * 60_000);
};
const MON = "2026-11-30";
const TUE = "2026-12-01";
const morning: ShiftPatternInput[] = [{ shift: "MORNING", weekdays: [0, 1, 2, 3, 4, 5, 6], validFrom: "2026-01-01" }];

describe("checkNewException", () => {
  it("accepts leave, a change and a valid extra shift on an empty day", () => {
    expect(checkNewException({ kind: "LEAVE", date: MON }, [])).toEqual({ ok: true });
    expect(checkNewException({ kind: "CHANGE", date: MON, shift: "EVENING" }, [])).toEqual({ ok: true });
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(MON, "22:00"), end: at(TUE, "02:00") }, [])).toEqual({ ok: true });
  });
  it("refuses the same change twice on a date", () => {
    const existing: ExistingException[] = [{ kind: "CHANGE", date: MON, shift: "EVENING" }];
    expect(checkNewException({ kind: "CHANGE", date: MON, shift: "EVENING" }, existing)).toMatchObject({ ok: false, code: "SHIFT_CONFLICT" });
  });
  it("refuses leave when the whole date is already leave, but allows a different date", () => {
    const existing: ExistingException[] = [{ kind: "LEAVE", date: MON }];
    expect(checkNewException({ kind: "LEAVE", date: MON, shift: "MORNING" }, existing)).toMatchObject({ ok: false, code: "SHIFT_CONFLICT" });
    expect(checkNewException({ kind: "LEAVE", date: TUE }, existing)).toEqual({ ok: true });
  });
  it("refuses an extra shift that is backwards, too long, or starts on another date", () => {
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(MON, "10:00"), end: at(MON, "09:00") }, [])).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(MON, "06:00"), end: at(MON, "18:30") }, [])).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(TUE, "01:00"), end: at(TUE, "03:00") }, [])).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
    expect(checkNewException({ kind: "EXTRA", date: MON }, [])).toMatchObject({ ok: false, code: "VALIDATION_FAILED" });
  });
  it("refuses an extra shift overlapping another one, allows one right after", () => {
    const existing: ExistingException[] = [{ kind: "EXTRA", date: MON, start: at(MON, "18:00"), end: at(MON, "20:00") }];
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(MON, "19:00"), end: at(MON, "21:00") }, existing)).toMatchObject({ ok: false, code: "SHIFT_CONFLICT" });
    expect(checkNewException({ kind: "EXTRA", date: MON, start: at(MON, "20:00"), end: at(MON, "21:00") }, existing)).toEqual({ ok: true });
  });
});

describe("myShiftView", () => {
  it("inside a shift: current window, cover end, not ended", () => {
    const w = windowsFor(morning, [], at(MON, "10:00"));
    const v = myShiftView(w, true, true, at(MON, "10:00"));
    expect(v.current).toMatchObject({ shift: "MORNING", date: MON });
    expect(v.coverEnd).toBe(at(MON, "14:30").toISOString());
    expect(v).toMatchObject({ windDown: false, canExtend: false, ended: false, hasPattern: true });
  });
  it("in the last 30 minutes: wind-down and may extend", () => {
    const v = myShiftView(windowsFor(morning, [], at(MON, "14:10")), true, true, at(MON, "14:10"));
    expect(v).toMatchObject({ windDown: true, canExtend: true });
  });
  it("after the shift while still on duty: ended, with the next start", () => {
    const v = myShiftView(windowsFor(morning, [], at(MON, "15:00")), true, true, at(MON, "15:00"));
    expect(v).toMatchObject({ current: null, coverEnd: null, ended: true });
    expect(v.next).toBe(at(TUE, "06:00").toISOString());
  });
  it("off shift and off duty: not ended; no pattern: no next start", () => {
    expect(myShiftView(windowsFor(morning, [], at(MON, "15:00")), false, true, at(MON, "15:00")).ended).toBe(false);
    expect(myShiftView([], false, false, at(MON, "15:00"))).toMatchObject({ next: null, hasPattern: false, ended: false });
  });
  it("windowDto gives ISO times", () => {
    const [w] = windowsFor(morning, [], at(MON, "10:00")).filter((x) => x.date === MON);
    expect(windowDto(w!)).toEqual({ shift: "MORNING", date: MON, start: at(MON, "06:00").toISOString(), end: at(MON, "14:30").toISOString(), extendedBy: 0 });
  });
});

describe("contracts", () => {
  it("extend: 30 or 60 minutes and a reason of 5–200 characters", () => {
    expect(ExtendRequest.safeParse({ minutes: 30, reason: "finishing a call" }).success).toBe(true);
    expect(ExtendRequest.safeParse({ minutes: 45, reason: "finishing a call" }).success).toBe(false);
    expect(ExtendRequest.safeParse({ minutes: 60, reason: "ok" }).success).toBe(false);
  });
  it("patterns: weekdays 0–6, dates as YYYY-MM-DD, end not before start", () => {
    expect(PutPatternsRequest.safeParse({ patterns: [{ shift: "MORNING", weekdays: [1, 2], validFrom: MON }] }).success).toBe(true);
    expect(PutPatternsRequest.safeParse({ patterns: [{ shift: "MORNING", weekdays: [7], validFrom: MON }] }).success).toBe(false);
    expect(PutPatternsRequest.safeParse({ patterns: [{ shift: "MORNING", weekdays: [1], validFrom: TUE, validTo: MON }] }).success).toBe(false);
    // Supervisor portal 3.3: any well-formed key passes the contract; the service checks it against the shift types.
    expect(PutPatternsRequest.safeParse({ patterns: [{ shift: "LATE_EVENING", weekdays: [1], validFrom: MON }] }).success).toBe(true);
    expect(PutPatternsRequest.safeParse({ patterns: [{ shift: "lunch", weekdays: [1], validFrom: MON }] }).success).toBe(false);
  });
  it("exceptions: a supervisor cannot create an EXTENSION; an extra shift needs times and a reason", () => {
    const userId = "6aff27710542c5ad231f3e07";
    expect(ExceptionCreate.safeParse({ kind: "EXTENSION", userId, date: MON, shift: "MORNING", minutes: 30 }).success).toBe(false);
    expect(ExceptionCreate.safeParse({ kind: "EXTRA", userId, date: MON, start: at(MON, "22:00").toISOString(), end: at(TUE, "02:00").toISOString(), reason: "covering for Ravi" }).success).toBe(true);
    expect(ExceptionCreate.safeParse({ kind: "EXTRA", userId, date: MON }).success).toBe(false);
    expect(ExceptionCreate.safeParse({ kind: "CHANGE", userId, date: MON }).success).toBe(false);
  });
});

describe("who may use the shift API", () => {
  const u = (role: Role): PolicyUser => ({ id: "u1", role, districtId: "d1", stateId: "s1" });
  it("only the supervisor manages the rota, extra shifts and coverage; a counsellor gets 403 on /shifts/*", () => {
    for (const role of ROLES) expect(can(u(role), "shift.manage")).toBe(role === "NHAA_SUPERVISOR");
  });
  it("counsellors, operators and supervisors see and extend their own shift; nobody else", () => {
    for (const role of ROLES) expect(can(u(role), "shift.self")).toBe(role === "COUNSELLOR" || role === "OPERATOR" || role === "NHAA_SUPERVISOR");
  });
});

describe("checkGoOnDuty (task A.3, §2.3; AL-D21: only people with a schedule are checked)", () => {
  const scheduled = { hasPattern: true };

  it("scheduled, inside the shift: may switch on", () => {
    expect(checkGoOnDuty("COUNSELLOR", windowsFor(morning, [], at(MON, "10:00")), scheduled, at(MON, "10:00"))).toEqual({ ok: true });
  });
  it("scheduled, outside the shift: refused with the next start", () => {
    expect(checkGoOnDuty("COUNSELLOR", windowsFor(morning, [], at(MON, "20:00")), scheduled, at(MON, "20:00"))).toEqual({ ok: false, code: "OFF_SHIFT", next: at(TUE, "06:00") });
  });
  it("scheduled, but on leave with nothing else planned in view: refused, no next start", () => {
    expect(checkGoOnDuty("OPERATOR", [], scheduled, at(MON, "10:00"))).toEqual({ ok: false, code: "OFF_SHIFT", next: null });
  });
  it("counsellors and operators with a schedule are checked; supervisors may always go on duty (supervisor portal 3.5)", () => {
    for (const role of ["COUNSELLOR", "OPERATOR"] as const) expect(checkGoOnDuty(role, [], scheduled, at(MON, "10:00")).ok).toBe(false);
    expect(checkGoOnDuty("NHAA_SUPERVISOR", [], scheduled, at(MON, "10:00"))).toEqual({ ok: true });
  });
  it("early grace: may go on duty up to graceMin before the shift starts, not earlier", () => {
    const w = windowsFor(morning, [], at(MON, "05:50"));
    expect(checkGoOnDuty("COUNSELLOR", w, { hasPattern: true, graceMin: 15 }, at(MON, "05:50")).ok).toBe(true);
    expect(checkGoOnDuty("COUNSELLOR", w, { hasPattern: true, graceMin: 15 }, at(MON, "05:44")).ok).toBe(false);
    expect(checkGoOnDuty("COUNSELLOR", w, { hasPattern: true, graceMin: 0 }, at(MON, "05:59")).ok).toBe(false);
  });
  it("no schedule at all: switches on as before, at any time, for every shift role", () => {
    for (const role of ["COUNSELLOR", "OPERATOR", "NHAA_SUPERVISOR"] as const) {
      expect(checkGoOnDuty(role, [], { hasPattern: false }, at(MON, "03:00"))).toEqual({ ok: true });
      expect(checkGoOnDuty(role, [], { hasPattern: false }, at(MON, "20:00"))).toEqual({ ok: true });
    }
  });
  it("roles without shifts are never blocked", () => {
    for (const role of ROLES.filter((r) => r !== "COUNSELLOR" && r !== "OPERATOR" && r !== "NHAA_SUPERVISOR")) expect(checkGoOnDuty(role, [], scheduled, at(MON, "10:00")).ok).toBe(true);
  });
  it("an extension keeps a scheduled person inside their shift", () => {
    const w = windowsFor(morning, [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 60 }], at(MON, "15:00"));
    expect(checkGoOnDuty("COUNSELLOR", w, scheduled, at(MON, "15:00")).ok).toBe(true);
  });
  it("an extra shift (today 22:00–02:00) lets a morning person go on duty at 23:00", () => {
    const w = windowsFor(morning, [{ date: MON, kind: "EXTRA", start: at(MON, "22:00"), end: at(TUE, "02:00") }], at(MON, "23:00"));
    expect(checkGoOnDuty("COUNSELLOR", w, scheduled, at(MON, "23:00")).ok).toBe(true);
  });
});

describe("myShiftView: enforced only for people with a schedule", () => {
  it("no schedule: not enforced, never 'ended', even on duty", () => {
    expect(myShiftView([], true, false, at(MON, "15:00"))).toMatchObject({ ended: false, enforced: false, hasPattern: false });
  });
  it("with a schedule: enforced, and 'ended' when on duty after the shift", () => {
    expect(myShiftView(windowsFor(morning, [], at(MON, "15:00")), true, true, at(MON, "15:00"))).toMatchObject({ ended: true, enforced: true });
  });
});
