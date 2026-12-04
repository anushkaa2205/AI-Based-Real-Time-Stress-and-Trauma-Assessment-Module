/** Rota editor helpers and the Rota page entry (task A.4, FR-CASE-02; docs/hasini_allocation.md §2.2, §6). */
import { describe, expect, it } from "vitest";
import { WEEK, applyBulk, extraWindow, gridFromPatterns, patternsFromGrid } from "@/components/staff/rota-editor";
import { indiaMidnight } from "@/core/shifts/times";
import { STAFF_PAGES, canOpen, navFor } from "@/lib/staff-nav";
import { ROLES } from "@/models/enums";

const TODAY = "2026-11-30";
const row = (shift: "MORNING" | "EVENING" | "NIGHT", weekdays: number[], validFrom = "2026-11-01", validTo: string | null = null) => ({ userId: "u1", shift, weekdays, validFrom, validTo });

describe("weekly grid", () => {
  it("Monday first, all seven days", () => {
    expect([...WEEK]).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });
  it("reads the patterns in force into one shift per day", () => {
    const g = gridFromPatterns([row("MORNING", [1, 2, 3, 4, 5]), row("NIGHT", [6])], TODAY);
    expect(g).toEqual({ 0: "", 1: "MORNING", 2: "MORNING", 3: "MORNING", 4: "MORNING", 5: "MORNING", 6: "NIGHT" });
  });
  it("ignores patterns that have ended; a later pattern wins a day", () => {
    const g = gridFromPatterns([row("MORNING", [1], "2026-01-01", "2026-06-30"), row("EVENING", [2], "2026-01-01"), row("NIGHT", [2], "2026-11-15")], TODAY);
    expect(g[1]).toBe("");
    expect(g[2]).toBe("NIGHT");
  });
  it("writes the grid back as one pattern per shift, starting today; an empty grid is no schedule", () => {
    const g = { 0: "", 1: "MORNING", 2: "MORNING", 3: "EVENING", 4: "", 5: "", 6: "NIGHT" } as const;
    expect(patternsFromGrid(g, TODAY)).toEqual([
      { shift: "MORNING", weekdays: [1, 2], validFrom: TODAY },
      { shift: "EVENING", weekdays: [3], validFrom: TODAY },
      { shift: "NIGHT", weekdays: [6], validFrom: TODAY },
    ]);
    expect(patternsFromGrid({ 0: "", 1: "", 2: "", 3: "", 4: "", 5: "", 6: "" }, TODAY)).toEqual([]);
  });
  it("Sunday comes out as weekday 0 and sorts first", () => {
    expect(patternsFromGrid({ 0: "MORNING", 1: "MORNING", 2: "", 3: "", 4: "", 5: "", 6: "" }, TODAY)).toEqual([{ shift: "MORNING", weekdays: [0, 1], validFrom: TODAY }]);
  });
});

describe("extra shift times (India time)", () => {
  const at = (date: string, min: number) => new Date(indiaMidnight(date).getTime() + min * 60_000).toISOString();
  it("same day", () => {
    expect(extraWindow(TODAY, "18:00", "20:30")).toEqual({ start: at(TODAY, 18 * 60), end: at(TODAY, 20 * 60 + 30) });
  });
  it("an end at or before the start is the next morning (22:00–02:00)", () => {
    expect(extraWindow(TODAY, "22:00", "02:00")).toEqual({ start: at(TODAY, 22 * 60), end: at(TODAY, 26 * 60) });
  });
});

describe("Rota page", () => {
  it("is in the supervisor's menu and nobody else's", () => {
    expect(STAFF_PAGES.rota.href).toBe("/supervisor/rota"); // role addresses (4 Dec 2026)
    for (const role of ROLES) {
      expect(canOpen(role, "rota")).toBe(role === "NHAA_SUPERVISOR");
      expect(navFor(role).some((p) => p.href === "/supervisor/rota")).toBe(role === "NHAA_SUPERVISOR");
    }
  });
});

describe("bulk assign (supervisor portal 3.3)", () => {
  const grid = { 0: "", 1: "MORNING", 2: "MORNING", 3: "", 4: "", 5: "", 6: "NIGHT" } as const;
  it("sets the shift on the chosen days and keeps the others", () => {
    expect(applyBulk({ ...grid }, "EVENING", [3, 4])).toEqual({ ...grid, 3: "EVENING", 4: "EVENING" });
  });
  it("Off clears the chosen days; an added shift type works too", () => {
    expect(applyBulk({ ...grid }, "", [6])).toEqual({ ...grid, 6: "" });
    expect(patternsFromGrid(applyBulk({ ...grid }, "LATE", [5]), TODAY)).toEqual([
      { shift: "MORNING", weekdays: [1, 2], validFrom: TODAY },
      { shift: "NIGHT", weekdays: [6], validFrom: TODAY },
      { shift: "LATE", weekdays: [5], validFrom: TODAY },
    ]);
  });
});
