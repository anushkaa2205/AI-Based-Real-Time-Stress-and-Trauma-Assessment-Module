/**
 * Allocation limits stored with the scoring config (AL-D4, FR-CASE-02, FR-SVI-06): validated like the rest of the
 * config, filled with the built-in defaults for configs saved before the block existed, and passed to the rules.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_ALLOCATION_POLICY } from "@/core/allocation/choose";
import { OPEN_WITHIN_SEC, openCheckAt } from "@/core/allocation/timeouts";
import { DEFAULT_ALLOCATION_POLICY_CONFIG } from "@/core/scoring/allocationDefaults";
import { validateConfig } from "@/core/scoring/config";
import { DEFAULT_CONFIG } from "@/core/scoring/defaultConfig";

const base = () => structuredClone(DEFAULT_CONFIG) as unknown as Record<string, unknown>;
const withPolicy = (patch: Record<string, unknown>) => {
  const c = base();
  c.allocationPolicy = { ...structuredClone(DEFAULT_ALLOCATION_POLICY_CONFIG), ...patch };
  return c;
};

describe("allocationPolicy in the scoring config (AL-D4)", () => {
  it("the built-in config carries today's limits and is valid", () => {
    const r = validateConfig(base());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.config.allocationPolicy).toEqual({ maxOpenCases: 5, windDownMin: 30, minCounsellorsPerHour: 2, earlyGraceMin: 15, fallbackLanguages: ["hi", "en"], openWithinSec: { CRITICAL: 120, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 } });
  });

  it("a config saved before the block existed still validates and gets the defaults", () => {
    const old = base();
    delete old.allocationPolicy;
    const r = validateConfig(old);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.config.allocationPolicy).toEqual(DEFAULT_ALLOCATION_POLICY_CONFIG);
    expect(r.config.allocationPolicy).not.toBe(DEFAULT_ALLOCATION_POLICY_CONFIG); // a copy, never the shared object
  });

  it("keeps the values of a stored policy", () => {
    const r = validateConfig(withPolicy({ maxOpenCases: 8, fallbackLanguages: ["en"] }));
    expect(r.ok && r.config.allocationPolicy.maxOpenCases).toBe(8);
    expect(r.ok && r.config.allocationPolicy.fallbackLanguages).toEqual(["en"]);
  });

  it.each([
    ["no open cases allowed", { maxOpenCases: 0 }, "allocationPolicy.maxOpenCases"],
    ["a wind-down over two hours", { windDownMin: 121 }, "allocationPolicy.windDownMin"],
    ["no counsellors wanted per hour", { minCounsellorsPerHour: 0 }, "allocationPolicy.minCounsellorsPerHour"],
    ["an unknown fallback language", { fallbackLanguages: ["xx"] }, "allocationPolicy.fallbackLanguages"],
    ["no fallback language", { fallbackLanguages: [] }, "allocationPolicy.fallbackLanguages"],
    ["a repeated fallback language", { fallbackLanguages: ["hi", "hi"] }, "allocationPolicy.fallbackLanguages"],
    ["an open limit under 30 s", { openWithinSec: { CRITICAL: 10, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 } }, "allocationPolicy.openWithinSec"],
    ["Critical given longer than High", { openWithinSec: { CRITICAL: 900, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 } }, "allocationPolicy.openWithinSec"],
  ])("refuses %s", (_name, patch, path) => {
    const r = validateConfig(withPolicy(patch));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.startsWith(path))).toBe(true);
  });

  it("the rules' built-in values are the config defaults", () => {
    expect(DEFAULT_ALLOCATION_POLICY.maxOpenCases).toBe(DEFAULT_ALLOCATION_POLICY_CONFIG.maxOpenCases);
    expect(DEFAULT_ALLOCATION_POLICY.windDownMin).toBe(DEFAULT_ALLOCATION_POLICY_CONFIG.windDownMin);
    expect(DEFAULT_ALLOCATION_POLICY.fallbackLanguages).toEqual(DEFAULT_ALLOCATION_POLICY_CONFIG.fallbackLanguages);
    expect(OPEN_WITHIN_SEC).toEqual(DEFAULT_ALLOCATION_POLICY_CONFIG.openWithinSec);
  });

  it("the open check uses the stored limits when given", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    expect(openCheckAt("HIGH", at).toISOString()).toBe("2026-12-01T10:10:00.000Z");
    expect(openCheckAt("HIGH", at, { CRITICAL: 60, HIGH: 300, MODERATE: 900, LOW: 1800, NONE: 1800 }).toISOString()).toBe("2026-12-01T10:05:00.000Z");
    expect(openCheckAt(null, at, { CRITICAL: 60, HIGH: 300, MODERATE: 900, LOW: 1800, NONE: 1800 }).toISOString()).toBe("2026-12-01T10:30:00.000Z");
  });
});
