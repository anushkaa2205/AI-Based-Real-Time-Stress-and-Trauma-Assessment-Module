/** Not opened in time, and end of shift (task A.7, FR-CASE-02; docs/hasini_allocation.md §2.3, §3.3). */
import { describe, expect, it } from "vitest";
import { HARD_STOP_MIN, OPEN_WITHIN_SEC, openCheckAt, shiftEndDecision, shouldReassignUnopened } from "@/core/allocation/timeouts";
import { indiaMidnight, windowsFor } from "@/core/shifts/times";

const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(indiaMidnight(date).getTime() + (h! * 60 + m!) * 60_000);
};
const MON = "2026-11-30";
const morning = windowsFor([{ shift: "MORNING", weekdays: [0, 1, 2, 3, 4, 5, 6], validFrom: "2026-01-01" }], [], at(MON, "12:00"));

describe("not opened in time (AL-D2)", () => {
  it("limits by band: Critical 2 min, High 10, Moderate 30, Low and unscored 60", () => {
    const t = at(MON, "10:00");
    expect(OPEN_WITHIN_SEC).toEqual({ CRITICAL: 120, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 });
    expect(openCheckAt("CRITICAL", t)).toEqual(at(MON, "10:02"));
    expect(openCheckAt("HIGH", t)).toEqual(at(MON, "10:10"));
    expect(openCheckAt("MODERATE", t)).toEqual(at(MON, "10:30"));
    expect(openCheckAt("LOW", t)).toEqual(at(MON, "11:00"));
    expect(openCheckAt(null, t)).toEqual(at(MON, "11:00"));
  });
  it("reassigns only an open case still held by that counsellor, not opened, not assigned by hand", () => {
    const base = { status: "NEW", holder: "c1", openedAt: null, manual: false };
    expect(shouldReassignUnopened(base, "c1")).toBe(true);
    expect(shouldReassignUnopened({ ...base, openedAt: at(MON, "10:01") }, "c1")).toBe(false);
    expect(shouldReassignUnopened({ ...base, holder: "c2" }, "c1")).toBe(false);
    expect(shouldReassignUnopened({ ...base, holder: null }, "c1")).toBe(false);
    expect(shouldReassignUnopened({ ...base, status: "CLOSED" }, "c1")).toBe(false);
    expect(shouldReassignUnopened({ ...base, manual: true }, "c1")).toBe(false);
    expect(shouldReassignUnopened({ ...base, status: "UNDER_REVIEW", manual: undefined, openedAt: undefined }, "c1")).toBe(true);
  });
});

describe("end of shift (AL-D8)", () => {
  const person = { role: "COUNSELLOR" as const, isOnDuty: true, hasPattern: true, windows: morning, busy: false };

  it("inside the shift: keep", () => {
    expect(shiftEndDecision(person, at(MON, "14:20"))).toBe("KEEP");
  });
  it("after the shift with nothing in hand: switch off", () => {
    expect(shiftEndDecision(person, at(MON, "14:30"))).toBe("OFF");
    expect(shiftEndDecision(person, at(MON, "15:00"))).toBe("OFF");
  });
  it("after the shift but mid-case or mid-call: keep until done, at most two hours", () => {
    const busy = { ...person, busy: true };
    expect(shiftEndDecision(busy, at(MON, "15:00"))).toBe("KEEP");
    expect(shiftEndDecision(busy, at(MON, "16:29"))).toBe("KEEP");
    expect(HARD_STOP_MIN).toBe(120);
    expect(shiftEndDecision(busy, at(MON, "16:30"))).toBe("OFF");
  });
  it("busy, but no shift ended in view: switch off (nothing to measure the grace from)", () => {
    expect(shiftEndDecision({ ...person, busy: true, windows: [] }, at(MON, "15:00"))).toBe("OFF");
  });
  it("an extension keeps them on until its end", () => {
    const ext = windowsFor([{ shift: "MORNING", weekdays: [1], validFrom: "2026-01-01" }], [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 60 }], at(MON, "15:00"));
    expect(shiftEndDecision({ ...person, windows: ext }, at(MON, "15:15"))).toBe("KEEP");
    expect(shiftEndDecision({ ...person, windows: ext }, at(MON, "15:30"))).toBe("OFF");
  });
  it("never touches people off duty or with no schedule (AL-D21)", () => {
    expect(shiftEndDecision({ ...person, isOnDuty: false }, at(MON, "20:00"))).toBe("KEEP");
    expect(shiftEndDecision({ ...person, hasPattern: false, windows: [] }, at(MON, "20:00"))).toBe("KEEP");
  });
});
