/** Not opened in time, and end of shift (task A.7, FR-CASE-02; docs/hasini_allocation.md §2.3, §3.3). */
import { describe, expect, it } from "vitest";
import { OPEN_WITHIN_SEC, openCheckAt, shiftEndedAt, shouldReassignUnopened } from "@/core/allocation/timeouts";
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

describe("end of shift: nobody is switched off (supervisor portal 3.5)", () => {
  const person = { isOnDuty: true, hasPattern: true, windows: morning };
  const END = at(MON, "14:30");

  it("inside the shift: not ended", () => {
    expect(shiftEndedAt(person, at(MON, "14:20"))).toBeNull();
  });
  it("after the shift: 'shift ended' from the end of the shift, however long ago (they stay on duty)", () => {
    expect(shiftEndedAt(person, at(MON, "14:30"))).toEqual(END);
    expect(shiftEndedAt(person, at(MON, "18:00"))).toEqual(END);
  });
  it("an extension moves the end", () => {
    const ext = windowsFor([{ shift: "MORNING", weekdays: [1], validFrom: "2026-01-01" }], [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 60 }], at(MON, "15:00"));
    expect(shiftEndedAt({ ...person, windows: ext }, at(MON, "15:15"))).toBeNull();
    expect(shiftEndedAt({ ...person, windows: ext }, at(MON, "15:30"))).toEqual(at(MON, "15:30"));
  });
  it("never applies to people off duty or with no schedule (AL-D21)", () => {
    expect(shiftEndedAt({ ...person, isOnDuty: false }, at(MON, "20:00"))).toBeNull();
    expect(shiftEndedAt({ ...person, hasPattern: false, windows: [] }, at(MON, "20:00"))).toBeNull();
  });
});
