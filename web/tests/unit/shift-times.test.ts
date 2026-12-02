/** Staff shift times (task A.1, FR-CASE-02; docs/hasini_allocation.md §2). */
import { describe, expect, it } from "vitest";
import {
  addDays,
  canExtend,
  coverageEnd,
  coverageFor,
  currentWindow,
  inWindDown,
  indiaDate,
  indiaMidnight,
  isWithinShift,
  minutesLeftInShift,
  nextShiftStart,
  shiftWindow,
  weekdayOf,
  windowsFor,
  type ShiftExceptionInput,
  type ShiftPatternInput,
} from "@/core/shifts/times";

/** An instant given as India date and time, e.g. at("2026-11-30", "22:15"). */
const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(indiaMidnight(date).getTime() + (h! * 60 + m!) * 60_000);
};
const MON = "2026-11-30";
const TUE = "2026-12-01";
const SUN = "2026-11-29";
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
const pattern = (shift: ShiftPatternInput["shift"], weekdays: number[] = ALL_WEEK, validFrom = "2026-01-01"): ShiftPatternInput => ({ shift, weekdays, validFrom });

describe("India dates", () => {
  it("India midnight is 18:30 UTC the day before", () => {
    expect(indiaMidnight(MON).toISOString()).toBe("2026-11-29T18:30:00.000Z");
  });
  it("the India date changes at India midnight, not UTC midnight", () => {
    expect(indiaDate(at(MON, "23:59"))).toBe(MON);
    expect(indiaDate(at(TUE, "00:01"))).toBe(TUE);
    expect(indiaDate(new Date("2026-11-30T18:29:00Z"))).toBe(MON);
    expect(indiaDate(new Date("2026-11-30T18:31:00Z"))).toBe(TUE);
  });
  it("adds days across a month end and knows the weekday", () => {
    expect(addDays(MON, 1)).toBe(TUE);
    expect(addDays(TUE, -1)).toBe(MON);
    expect(weekdayOf(MON)).toBe(1);
    expect(weekdayOf(SUN)).toBe(0);
  });
});

describe("the three shifts", () => {
  it("morning 06:00–14:30, evening 14:00–22:30", () => {
    expect(shiftWindow("MORNING", MON)).toEqual({ start: at(MON, "06:00"), end: at(MON, "14:30") });
    expect(shiftWindow("EVENING", MON)).toEqual({ start: at(MON, "14:00"), end: at(MON, "22:30") });
  });
  it("night crosses midnight: Monday night is Mon 22:00 → Tue 06:30", () => {
    expect(shiftWindow("NIGHT", MON)).toEqual({ start: at(MON, "22:00"), end: at(TUE, "06:30") });
  });
  it("at Tue 03:00 the person is on Monday's night shift", () => {
    const w = windowsFor([pattern("NIGHT", [1])], [], at(TUE, "03:00"));
    expect(currentWindow(w, at(TUE, "03:00"))).toMatchObject({ shift: "NIGHT", date: MON });
  });
  it("start is inside the shift, end is not", () => {
    const w = windowsFor([pattern("MORNING")], [], at(MON, "10:00"));
    expect(isWithinShift(w, at(MON, "06:00"))).toBe(true);
    expect(isWithinShift(w, at(MON, "14:29"))).toBe(true);
    expect(isWithinShift(w, at(MON, "14:30"))).toBe(false);
    expect(isWithinShift(w, at(MON, "05:59"))).toBe(false);
  });
});

describe("weekly pattern", () => {
  it("only on its weekdays and inside its valid dates", () => {
    const p: ShiftPatternInput = { shift: "MORNING", weekdays: [1, 2, 3, 4, 5], validFrom: "2026-11-30", validTo: "2026-12-04" };
    expect(isWithinShift(windowsFor([p], [], at(MON, "09:00")), at(MON, "09:00"))).toBe(true);
    expect(isWithinShift(windowsFor([p], [], at(SUN, "09:00")), at(SUN, "09:00"))).toBe(false); // Sunday, and before validFrom
    expect(isWithinShift(windowsFor([p], [], at("2026-12-07", "09:00")), at("2026-12-07", "09:00"))).toBe(false); // after validTo
  });
});

describe("one-off exceptions", () => {
  const morningWeekdays = [pattern("MORNING", [1, 2, 3, 4, 5])];

  it("leave removes the whole date", () => {
    const ex: ShiftExceptionInput[] = [{ date: MON, kind: "LEAVE" }];
    expect(isWithinShift(windowsFor(morningWeekdays, ex, at(MON, "09:00")), at(MON, "09:00"))).toBe(false);
    expect(isWithinShift(windowsFor(morningWeekdays, ex, at(TUE, "09:00")), at(TUE, "09:00"))).toBe(true);
  });
  it("leave for one shift keeps the others that date", () => {
    const both = [pattern("MORNING"), pattern("EVENING")];
    const w = windowsFor(both, [{ date: MON, kind: "LEAVE", shift: "MORNING" }], at(MON, "12:00"));
    expect(isWithinShift(w, at(MON, "09:00"))).toBe(false);
    expect(isWithinShift(w, at(MON, "18:00"))).toBe(true);
  });
  it("a change replaces the planned shift that date", () => {
    const w = windowsFor(morningWeekdays, [{ date: MON, kind: "CHANGE", shift: "EVENING" }], at(MON, "12:00"));
    expect(isWithinShift(w, at(MON, "09:00"))).toBe(false);
    expect(isWithinShift(w, at(MON, "18:00"))).toBe(true);
  });
  it("a swap is two changes: each person works the other's shift", () => {
    const priya = windowsFor(morningWeekdays, [{ date: MON, kind: "CHANGE", shift: "NIGHT" }], at(MON, "23:00"));
    const ravi = windowsFor([pattern("NIGHT")], [{ date: MON, kind: "CHANGE", shift: "MORNING" }], at(MON, "09:00"));
    expect(isWithinShift(priya, at(MON, "23:00"))).toBe(true);
    expect(isWithinShift(priya, at(MON, "09:00"))).toBe(false);
    expect(isWithinShift(ravi, at(MON, "09:00"))).toBe(true);
    expect(isWithinShift(ravi, at(MON, "23:00"))).toBe(false);
  });
  it("an extra shift adds a window, even across midnight (today 22:00–02:00)", () => {
    const ex: ShiftExceptionInput[] = [{ date: MON, kind: "EXTRA", start: at(MON, "22:00"), end: at(TUE, "02:00") }];
    const w = windowsFor([], ex, at(TUE, "01:00"));
    expect(currentWindow(w, at(TUE, "01:00"))).toMatchObject({ shift: "EXTRA", date: MON });
    expect(isWithinShift(w, at(TUE, "02:00"))).toBe(false);
  });
  it("windows that start together are ordered by end, and cover runs to the later one", () => {
    const ex: ShiftExceptionInput[] = [{ date: MON, kind: "EXTRA", start: at(MON, "06:00"), end: at(MON, "08:00") }];
    const w = windowsFor([pattern("MORNING")], ex, at(MON, "07:00"));
    expect(w.filter((x) => x.date === MON).map((x) => x.shift)).toEqual(["EXTRA", "MORNING"]);
    expect(coverageEnd(w, at(MON, "07:00"))).toEqual(at(MON, "14:30"));
  });
  it("an extra shift longer than 12 hours, or ending before it starts, is ignored", () => {
    const long: ShiftExceptionInput[] = [{ date: MON, kind: "EXTRA", start: at(MON, "06:00"), end: at(MON, "19:00") }];
    const backwards: ShiftExceptionInput[] = [{ date: MON, kind: "EXTRA", start: at(MON, "10:00"), end: at(MON, "09:00") }];
    expect(windowsFor([], long, at(MON, "10:00"))).toEqual([]);
    expect(windowsFor([], backwards, at(MON, "10:00"))).toEqual([]);
  });
  it("an extension adds 30 or 60 minutes to the end of that shift; other amounts are ignored", () => {
    const w60 = windowsFor(morningWeekdays, [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 60 }], at(MON, "14:00"));
    expect(currentWindow(w60, at(MON, "15:00"))).toMatchObject({ end: at(MON, "15:30"), extendedBy: 60 });
    const w45 = windowsFor(morningWeekdays, [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 45 }], at(MON, "14:00"));
    expect(currentWindow(w45, at(MON, "14:00"))).toMatchObject({ end: at(MON, "14:30"), extendedBy: 0 });
  });
});

describe("continuous cover, wind-down and next start", () => {
  it("back-to-back shifts count as one cover (morning + evening ends 22:30)", () => {
    const w = windowsFor([pattern("MORNING"), pattern("EVENING")], [], at(MON, "13:00"));
    expect(coverageEnd(w, at(MON, "13:00"))).toEqual(at(MON, "22:30"));
    expect(inWindDown(w, at(MON, "14:15"))).toBe(false); // the handover is not the end
  });
  it("wind-down is the last 30 minutes", () => {
    const w = windowsFor([pattern("MORNING")], [], at(MON, "12:00"));
    expect(minutesLeftInShift(w, at(MON, "14:00"))).toBe(30);
    expect(inWindDown(w, at(MON, "14:00"))).toBe(false);
    expect(inWindDown(w, at(MON, "14:01"))).toBe(true);
    expect(inWindDown(w, at(MON, "13:59"))).toBe(false);
  });
  it("wind-down in the night shift happens the next morning", () => {
    const w = windowsFor([pattern("NIGHT", [1])], [], at(TUE, "06:10"));
    expect(inWindDown(w, at(TUE, "06:10"))).toBe(true);
    expect(inWindDown(w, at(MON, "23:00"))).toBe(false);
  });
  it("not on shift: no minutes left, not in wind-down", () => {
    const w = windowsFor([pattern("MORNING")], [], at(MON, "20:00"));
    expect(minutesLeftInShift(w, at(MON, "20:00"))).toBeNull();
    expect(inWindDown(w, at(MON, "20:00"))).toBe(false);
  });
  it("next start: later today, tomorrow, after leave, and none when nothing is planned", () => {
    const morning = [pattern("MORNING", [1, 2, 3, 4, 5])];
    expect(nextShiftStart(windowsFor(morning, [], at(MON, "05:00")), at(MON, "05:00"))).toEqual(at(MON, "06:00"));
    expect(nextShiftStart(windowsFor(morning, [], at(MON, "20:00")), at(MON, "20:00"))).toEqual(at(TUE, "06:00"));
    expect(nextShiftStart(windowsFor(morning, [{ date: TUE, kind: "LEAVE" }], at(MON, "20:00"), 3), at(MON, "20:00"))).toEqual(at("2026-12-02", "06:00"));
    expect(nextShiftStart(windowsFor([], [], at(MON, "20:00")), at(MON, "20:00"))).toBeNull();
  });
  it("next start after a week end: Friday evening → Monday morning when the window reaches it", () => {
    const fri = "2026-11-27";
    const w = windowsFor([pattern("MORNING", [1, 2, 3, 4, 5])], [], at(fri, "20:00"), 4);
    expect(nextShiftStart(w, at(fri, "20:00"))).toEqual(at(MON, "06:00"));
  });
  it("while on shift, next start is after the current cover", () => {
    const w = windowsFor([pattern("MORNING")], [], at(MON, "10:00"));
    expect(nextShiftStart(w, at(MON, "10:00"))).toEqual(at(TUE, "06:00"));
  });
});

describe("extend", () => {
  const morning = [pattern("MORNING")];
  it("allowed only in the last 30 minutes", () => {
    const w = windowsFor(morning, [], at(MON, "12:00"));
    expect(canExtend(w, at(MON, "13:59")).ok).toBe(false);
    expect(canExtend(w, at(MON, "14:00"))).toEqual({ ok: true, date: MON, shift: "MORNING" });
    expect(canExtend(w, at(MON, "14:29"))).toEqual({ ok: true, date: MON, shift: "MORNING" });
    expect(canExtend(w, at(MON, "14:30")).ok).toBe(false); // over
  });
  it("only once per shift", () => {
    const w = windowsFor(morning, [{ date: MON, kind: "EXTENSION", shift: "MORNING", minutes: 30 }], at(MON, "14:45"));
    expect(canExtend(w, at(MON, "14:45")).ok).toBe(false);
  });
  it("not an extra shift, and not at a handover into another shift", () => {
    const extra = windowsFor([], [{ date: MON, kind: "EXTRA", start: at(MON, "18:00"), end: at(MON, "20:00") }], at(MON, "19:45"));
    expect(canExtend(extra, at(MON, "19:45")).ok).toBe(false);
    const both = windowsFor([pattern("MORNING"), pattern("EVENING")], [], at(MON, "14:15"));
    expect(canExtend(both, at(MON, "14:15")).ok).toBe(false); // cover continues to 22:30
    expect(canExtend(both, at(MON, "22:10"))).toEqual({ ok: true, date: MON, shift: "EVENING" });
  });
  it("the night shift is extended on the date it started", () => {
    const w = windowsFor([pattern("NIGHT", [1])], [], at(TUE, "06:10"));
    expect(canExtend(w, at(TUE, "06:10"))).toEqual({ ok: true, date: MON, shift: "NIGHT" });
  });
});

describe("coverage strip", () => {
  const person = (role: "COUNSELLOR" | "OPERATOR" | "NHAA_SUPERVISOR", languages: string[], shift: "MORNING" | "EVENING" | "NIGHT") => ({
    role,
    languages,
    windows: windowsFor([pattern(shift)], [], at(MON, "12:00"), 2),
  });
  const LANGS = ["en", "hi", "mr", "ta", "bn"];

  it("counts each role per hour and marks gaps", () => {
    const people = [
      person("COUNSELLOR", ["en", "hi", "mr"], "MORNING"),
      person("COUNSELLOR", ["en", "ta", "bn"], "MORNING"),
      person("NHAA_SUPERVISOR", ["en"], "MORNING"),
      person("OPERATOR", ["hi"], "MORNING"),
      person("COUNSELLOR", ["hi"], "EVENING"),
    ];
    const hours = coverageFor(people, MON, { minCounsellors: 2, languages: LANGS });
    expect(hours).toHaveLength(24);
    expect(hours[9]).toMatchObject({ counsellors: 2, operators: 1, supervisors: 1, languages: { en: 2, hi: 1, mr: 1, ta: 1, bn: 1 }, gaps: [] });
    // 14:00–15:00 is the handover: the morning pair (to 14:30) and the evening counsellor all count.
    expect(hours[14]!.counsellors).toBe(3);
    // 18:00: one evening counsellor, Hindi only, no supervisor.
    expect(hours[18]!.gaps).toEqual([
      { kind: "FEW_COUNSELLORS", have: 1, need: 2 },
      { kind: "LANGUAGE", language: "en" },
      { kind: "LANGUAGE", language: "mr" },
      { kind: "LANGUAGE", language: "ta" },
      { kind: "LANGUAGE", language: "bn" },
      { kind: "NO_SUPERVISOR" },
    ]);
  });
  it("Monday night counts in Monday's 22:00–23:59 hours and Tuesday's early hours", () => {
    const people = [person("COUNSELLOR", ["en"], "NIGHT")];
    const mon = coverageFor(people, MON, { minCounsellors: 1, languages: ["en"] });
    const tue = coverageFor(people, TUE, { minCounsellors: 1, languages: ["en"] });
    expect(mon[21]!.counsellors).toBe(0);
    expect(mon[22]!.counsellors).toBe(1);
    expect(tue[3]!.counsellors).toBe(1);
    expect(tue[6]!.counsellors).toBe(1); // until 06:30: half the hour
    expect(tue[7]!.counsellors).toBe(0);
  });
});
