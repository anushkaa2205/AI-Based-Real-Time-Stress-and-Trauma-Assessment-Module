/** The demo rota gives 24-hour cover (task A.9, AL-D12, FR-CASE-02; docs/hasini_allocation.md §10 A.9). */
import { describe, expect, it } from "vitest";
import { VICTIM_LANGS } from "@/contracts/interaction";
import { ALL_WEEK, DEMO_ROTA, demoEmail, rotaForExisting } from "@/core/shifts/demo-rota";
import { coverageFor, indiaMidnight, windowsFor } from "@/core/shifts/times";
import { SHIFTS } from "@/models/enums";

/** Everyone in the demo rota, with their shift windows around the given India date. */
const peopleOn = (date: string) =>
  DEMO_ROTA.map((s) => ({
    role: s.role,
    languages: s.languages,
    windows: windowsFor([{ shift: s.shift, weekdays: ALL_WEEK, validFrom: "2026-01-01" }], [], new Date(indiaMidnight(date).getTime() + 12 * 3_600_000), 1),
  }));

describe("demo rota", () => {
  it("6 counsellors (2 per shift), 3 operators and 3 supervisors (1 per shift)", () => {
    for (const shift of SHIFTS) {
      expect(DEMO_ROTA.filter((s) => s.role === "COUNSELLOR" && s.shift === shift)).toHaveLength(2);
      expect(DEMO_ROTA.filter((s) => s.role === "OPERATOR" && s.shift === shift)).toHaveLength(1);
      expect(DEMO_ROTA.filter((s) => s.role === "NHAA_SUPERVISOR" && s.shift === shift)).toHaveLength(1);
    }
  });
  it("each shift's counsellors cover all five languages", () => {
    for (const shift of SHIFTS) {
      const langs = new Set(DEMO_ROTA.filter((s) => s.role === "COUNSELLOR" && s.shift === shift).flatMap((s) => s.languages));
      for (const l of VICTIM_LANGS) expect(langs.has(l)).toBe(true);
    }
  });
  it("gives 24-hour cover with no gaps on any day (≥2 counsellors, every language, a supervisor)", () => {
    for (const date of ["2026-11-30", "2026-12-05", "2026-12-06"]) {
      const hours = coverageFor(peopleOn(date), date, { minCounsellors: 2, languages: VICTIM_LANGS });
      expect(hours.filter((h) => h.gaps.length).map((h) => ({ hour: h.hour, gaps: h.gaps }))).toEqual([]);
    }
  });
  it("slots are numbered from 1 per role, without repeats", () => {
    for (const role of ["COUNSELLOR", "OPERATOR", "NHAA_SUPERVISOR"] as const) {
      const ns = DEMO_ROTA.filter((s) => s.role === role).map((s) => s.n);
      expect(ns).toEqual(Array.from({ length: ns.length }, (_, i) => i + 1));
    }
  });
});

describe("demo e-mails", () => {
  it("slot 1 is the main seed's own account; others are numbered, on the same domain", () => {
    expect(demoEmail("COUNSELLOR", 1, "staff.example.test")).toBe("counsellor@staff.example.test");
    expect(demoEmail("COUNSELLOR", 4, "staff.example.test")).toBe("counsellor-4@staff.example.test");
    expect(demoEmail("NHAA_SUPERVISOR", 2, "staff.example.test")).toBe("nhaa-supervisor-2@staff.example.test");
  });
});

describe("shifts for existing staff (shared database)", () => {
  it("spreads each role over Morning, Evening, Night in turn", () => {
    const out = rotaForExisting([
      { id: "c1", role: "COUNSELLOR" },
      { id: "o1", role: "OPERATOR" },
      { id: "c2", role: "COUNSELLOR" },
      { id: "c3", role: "COUNSELLOR" },
      { id: "c4", role: "COUNSELLOR" },
    ]);
    expect(out).toEqual([
      { id: "c1", shift: "MORNING" },
      { id: "o1", shift: "MORNING" },
      { id: "c2", shift: "EVENING" },
      { id: "c3", shift: "NIGHT" },
      { id: "c4", shift: "MORNING" },
    ]);
  });
});
