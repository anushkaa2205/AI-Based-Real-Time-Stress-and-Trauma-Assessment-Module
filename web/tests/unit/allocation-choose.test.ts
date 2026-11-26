/** Which on-duty counsellor gets a case (task A.5, FR-CASE-02; docs/hasini_allocation.md §3.1). */
import { describe, expect, it } from "vitest";
import { DEFAULT_ALLOCATION_POLICY, chooseCounsellor, type Candidate, type CaseFacts } from "@/core/allocation/choose";
import { indiaMidnight, windowsFor, type ShiftPatternInput } from "@/core/shifts/times";

const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(indiaMidnight(date).getTime() + (h! * 60 + m!) * 60_000);
};
const MON = "2026-11-30";
const TUE = "2026-12-01";
const NOW = at(MON, "10:00");
const all = [0, 1, 2, 3, 4, 5, 6];
const shifts = (...s: ShiftPatternInput["shift"][]) => windowsFor(s.map((shift) => ({ shift, weekdays: all, validFrom: "2026-01-01" })), [], NOW);

/** An eligible counsellor at Mon 10:00 (morning shift, speaks en and hi, nothing open). Override what a test needs. */
const cand = (id: string, over: Partial<Candidate> = {}): Candidate => ({
  id,
  role: "COUNSELLOR",
  isActive: true,
  isOnDuty: true,
  languages: ["en", "hi"],
  districtId: "d1",
  hasPattern: true,
  shiftWindows: shifts("MORNING"),
  openCases: 0,
  openHighOrCritical: 0,
  assignedToday: 0,
  lastAssignedAt: null,
  ...over,
});
const facts = (over: Partial<CaseFacts> = {}): CaseFacts => ({ caseId: "case1", language: "hi", band: "MODERATE", districtId: "d1", previousCounsellorId: null, excludeCounsellorIds: [], ...over });
const neverRandom = () => {
  throw new Error("random should not be needed");
};
const choose = (f: CaseFacts, c: Candidate[], now = NOW, random: (n: number) => number = neverRandom) => chooseCounsellor(f, c, now, random);

describe("step 1: filters", () => {
  it("only an active, on-duty counsellor who is not excluded", () => {
    const c = [
      cand("operator", { role: "OPERATOR" }),
      cand("supervisor", { role: "NHAA_SUPERVISOR" }),
      cand("inactive", { isActive: false }),
      cand("offduty", { isOnDuty: false }),
      cand("excluded"),
      cand("ok"),
    ];
    expect(choose(facts({ excludeCounsellorIds: ["excluded"] }), c)).toMatchObject({ counsellorId: "ok", decidedBy: { rule: "ONLY_ELIGIBLE" } });
  });
  it("inside their shift: an evening counsellor is not eligible at 10:00", () => {
    expect(choose(facts(), [cand("evening", { shiftWindows: shifts("EVENING") }), cand("morning")])).toMatchObject({ counsellorId: "morning" });
  });
  it("not in the last 30 minutes of the shift (wind-down)", () => {
    const now = at(MON, "14:10");
    const c = [cand("winding", { shiftWindows: shifts("MORNING") }), cand("evening", { shiftWindows: shifts("EVENING") })];
    expect(choose(facts(), c, now)).toMatchObject({ counsellorId: "evening" });
  });
  it("a morning + evening counsellor at the 14:10 handover is not winding down", () => {
    expect(choose(facts(), [cand("double", { shiftWindows: shifts("MORNING", "EVENING") })], at(MON, "14:10"))).toMatchObject({ counsellorId: "double" });
  });
  it("night shift across midnight: at Tue 03:00 Monday's night counsellor is eligible", () => {
    const night = windowsFor([{ shift: "NIGHT", weekdays: [1], validFrom: "2026-01-01" }], [], at(TUE, "03:00"));
    expect(choose(facts(), [cand("morning"), cand("night", { shiftWindows: night })], at(TUE, "03:00"))).toMatchObject({ counsellorId: "night" });
  });
  it("no schedule at all: counts as inside a shift while on duty (AL-D21)", () => {
    expect(choose(facts(), [cand("noRota", { hasPattern: false, shiftWindows: [] })], at(MON, "23:00"))).toMatchObject({ counsellorId: "noRota" });
  });
  it("below the open-case limit (5)", () => {
    expect(choose(facts(), [cand("full", { openCases: 5 }), cand("free", { openCases: 4 })])).toMatchObject({ counsellorId: "free" });
  });
  it("speaks the case's language", () => {
    expect(choose(facts({ language: "ta" }), [cand("hi"), cand("ta", { languages: ["ta"] })])).toMatchObject({ counsellorId: "ta", decidedBy: { languageMatch: "EXACT" } });
  });
  it("nobody speaks it: falls back to Hindi or English speakers, marked FALLBACK", () => {
    const r = choose(facts({ language: "bn" }), [cand("mr", { languages: ["mr"] }), cand("en", { languages: ["en"] })]);
    expect(r).toEqual({ counsellorId: "en", decidedBy: { rule: "ONLY_ELIGIBLE", tiedBefore: 1, languageMatch: "FALLBACK" } });
  });
  it("a case with no language yet skips the language filter", () => {
    expect(choose(facts({ language: null }), [cand("ta", { languages: ["ta"] })])).toMatchObject({ counsellorId: "ta", decidedBy: { languageMatch: "EXACT" } });
  });
});

describe("nobody eligible: the most specific reason", () => {
  it("nobody on duty", () => {
    expect(choose(facts(), [cand("a", { isOnDuty: false })])).toEqual({ counsellorId: null, reason: "NO_ONE_ON_DUTY" });
    expect(choose(facts(), [])).toEqual({ counsellorId: null, reason: "NO_ONE_ON_DUTY" });
  });
  it("on duty but outside their shift or winding down", () => {
    expect(choose(facts(), [cand("a", { shiftWindows: shifts("EVENING") })])).toEqual({ counsellorId: null, reason: "ALL_WINDING_DOWN" });
    expect(choose(facts(), [cand("a")], at(MON, "14:20"))).toEqual({ counsellorId: null, reason: "ALL_WINDING_DOWN" });
  });
  it("everyone at the limit", () => {
    expect(choose(facts(), [cand("a", { openCases: 5 }), cand("b", { openCases: 7 })])).toEqual({ counsellorId: null, reason: "ALL_AT_LIMIT" });
  });
  it("nobody speaks the language or a fallback language", () => {
    expect(choose(facts({ language: "bn" }), [cand("mr", { languages: ["mr"] }), cand("ta", { languages: ["ta"] })])).toEqual({ counsellorId: null, reason: "NO_LANGUAGE_MATCH" });
  });
});

describe("step 2: each tie-breaker decides on its own", () => {
  it("1. continuity: the counsellor who last held this case", () => {
    expect(choose(facts({ previousCounsellorId: "b" }), [cand("a"), cand("b", { openCases: 3 })])).toEqual({
      counsellorId: "b",
      decidedBy: { rule: "CONTINUITY", tiedBefore: 2, languageMatch: "EXACT" },
    });
  });
  it("continuity is skipped when that counsellor is not eligible (e.g. off duty)", () => {
    const r = choose(facts({ previousCounsellorId: "gone" }), [cand("a", { openCases: 1 }), cand("b"), cand("gone", { isOnDuty: false })]);
    expect(r).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_OPEN" } });
  });
  it("3. fewest open cases", () => {
    expect(choose(facts(), [cand("a", { openCases: 2 }), cand("b", { openCases: 1 }), cand("c", { openCases: 3 })])).toEqual({
      counsellorId: "b",
      decidedBy: { rule: "FEWEST_OPEN", tiedBefore: 3, languageMatch: "EXACT" },
    });
  });
  it("4. High or Critical cases: fewest open High/Critical cases", () => {
    const c = [cand("a", { openCases: 2, openHighOrCritical: 2 }), cand("b", { openCases: 2, openHighOrCritical: 0 })];
    expect(choose(facts({ band: "CRITICAL" }), c)).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_HEAVY" } });
    expect(choose(facts({ band: "HIGH" }), c)).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_HEAVY" } });
  });
  it("4 is not used for Low, Moderate or unscored cases", () => {
    const c = [cand("a", { openHighOrCritical: 0, assignedToday: 3 }), cand("b", { openHighOrCritical: 2, assignedToday: 1 })];
    for (const band of ["LOW", "MODERATE", null] as const) expect(choose(facts({ band }), c)).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_TODAY" } });
  });
  it("5. fewest cases assigned today", () => {
    expect(choose(facts(), [cand("a", { assignedToday: 4 }), cand("b", { assignedToday: 2 })])).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_TODAY" } });
  });
  it("6. longest since their last assignment (never assigned counts as longest)", () => {
    expect(choose(facts(), [cand("a", { lastAssignedAt: at(MON, "09:50") }), cand("b", { lastAssignedAt: at(MON, "08:00") })])).toMatchObject({
      counsellorId: "b",
      decidedBy: { rule: "LONGEST_IDLE" },
    });
    expect(choose(facts(), [cand("a", { lastAssignedAt: at(MON, "08:00") }), cand("never")])).toMatchObject({ counsellorId: "never", decidedBy: { rule: "LONGEST_IDLE" } });
  });
  it("7. most time left on their shift (a double shift beats a morning shift)", () => {
    expect(choose(facts(), [cand("morning"), cand("double", { shiftWindows: shifts("MORNING", "EVENING") })])).toMatchObject({
      counsellorId: "double",
      decidedBy: { rule: "MOST_SHIFT_LEFT" },
    });
  });
  it("7. someone with no schedule counts as having the most time left", () => {
    expect(choose(facts(), [cand("double", { shiftWindows: shifts("MORNING", "EVENING") }), cand("noRota", { hasPattern: false, shiftWindows: [] })])).toMatchObject({
      counsellorId: "noRota",
      decidedBy: { rule: "MOST_SHIFT_LEFT" },
    });
  });
  it("8. same district as the case", () => {
    expect(choose(facts({ districtId: "d2" }), [cand("a"), cand("b", { districtId: "d2" })])).toMatchObject({ counsellorId: "b", decidedBy: { rule: "SAME_DISTRICT" } });
  });
  it("8 is skipped when nobody is in the case's district, or the case has none", () => {
    expect(choose(facts({ districtId: "d9" }), [cand("a"), cand("b")], NOW, () => 1)).toMatchObject({ counsellorId: "b", decidedBy: { rule: "RANDOM" } });
    expect(choose(facts({ districtId: null }), [cand("a"), cand("b")], NOW, () => 0)).toMatchObject({ counsellorId: "a", decidedBy: { rule: "RANDOM" } });
  });
  it("9. random among those still tied, using the random function passed in", () => {
    const c = [cand("a"), cand("b"), cand("c")];
    const seen: number[] = [];
    const r = choose(facts(), c, NOW, (n) => {
      seen.push(n);
      return 2;
    });
    expect(seen).toEqual([3]);
    expect(r).toEqual({ counsellorId: "c", decidedBy: { rule: "RANDOM", tiedBefore: 3, languageMatch: "EXACT" } });
  });
  it("a random function returning nonsense falls back to the first, never crashes", () => {
    expect(choose(facts(), [cand("a"), cand("b")], NOW, () => 7)).toMatchObject({ counsellorId: "a" });
    expect(choose(facts(), [cand("a"), cand("b")], NOW, () => 0.5)).toMatchObject({ counsellorId: "a" });
  });
  it("earlier rules win: continuity beats fewer open cases", () => {
    expect(choose(facts({ previousCounsellorId: "busy" }), [cand("busy", { openCases: 4 }), cand("idle")])).toMatchObject({ counsellorId: "busy", decidedBy: { rule: "CONTINUITY" } });
  });
  it("rules narrow step by step: fewest open, then fewest today decides among the remaining", () => {
    const c = [cand("a", { openCases: 3 }), cand("b", { openCases: 1, assignedToday: 5 }), cand("c", { openCases: 1, assignedToday: 2 })];
    expect(choose(facts(), c)).toEqual({ counsellorId: "c", decidedBy: { rule: "FEWEST_TODAY", tiedBefore: 2, languageMatch: "EXACT" } });
  });
  it("a case with no language goes past the language rule to the next one", () => {
    expect(choose(facts({ language: null }), [cand("a", { openCases: 2 }), cand("b", { languages: ["ta"] })])).toMatchObject({ counsellorId: "b", decidedBy: { rule: "FEWEST_OPEN" } });
  });
  it("the language fallback is carried into the decision", () => {
    const r = choose(facts({ language: "bn" }), [cand("x", { languages: ["hi"], openCases: 2 }), cand("y", { languages: ["en"] })]);
    expect(r).toEqual({ counsellorId: "y", decidedBy: { rule: "FEWEST_OPEN", tiedBefore: 2, languageMatch: "FALLBACK" } });
  });
});

describe("pure", () => {
  it("same inputs, same answer, and the inputs are not changed", () => {
    const c = [cand("a", { openCases: 1 }), cand("b")];
    const before = JSON.stringify(c);
    expect(choose(facts(), c)).toEqual(choose(facts(), c));
    expect(JSON.stringify(c)).toBe(before);
  });
  it("uses the policy passed in (a limit of 2)", () => {
    const r = chooseCounsellor(facts(), [cand("a", { openCases: 2 }), cand("b", { openCases: 1 })], NOW, neverRandom, { ...DEFAULT_ALLOCATION_POLICY, maxOpenCases: 2 });
    expect(r).toMatchObject({ counsellorId: "b", decidedBy: { rule: "ONLY_ELIGIBLE" } });
  });
});
