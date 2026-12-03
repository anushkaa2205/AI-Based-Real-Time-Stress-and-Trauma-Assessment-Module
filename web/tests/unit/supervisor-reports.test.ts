/**
 * Supervisor portal part 7 (Hasini, 4 Dec 2026): allocation settings, reports per counsellor, coverage (scheduled
 * against actual on-duty time), CSV. The pure rules are tested directly; saving settings uses in-memory stand-ins
 * for the config collection and the audit. Synthetic names and ids only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ configs: [] as Record<string, unknown>[], audits: [] as Record<string, unknown>[] }));
const q = <T,>(v: T) => ({ select: () => q(v), sort: () => q(v), lean: async () => v });

vi.mock("@/core/audit/record", () => ({ record: async (e: Record<string, unknown>) => void store.audits.push(e) }));
vi.mock("mongoose", async (orig) => {
  const real = (await orig()) as typeof import("mongoose");
  const startSession = async () => ({ withTransaction: async (fn: () => Promise<void>) => fn(), endSession: async () => undefined });
  return { ...real, default: { ...real.default, startSession }, startSession };
});
vi.mock("@/models/scoring-config", () => ({ ScoringConfig: { findOne: (f?: { isActive?: boolean }) => q(f?.isActive ? (store.configs.find((c) => c.isActive) ?? null) : ([...store.configs].sort((a, b) => Number(b.version) - Number(a.version))[0] ?? null)) } }));
vi.mock("@/models", () => ({
  ScoringConfig: {
    findOne: () => q([...store.configs].sort((a, b) => Number(b.version) - Number(a.version))[0] ?? null),
    create: async (docs: Record<string, unknown>[]) => {
      const made = docs.map((d, i) => ({ ...d, _id: `cfg${store.configs.length + i}` }));
      store.configs.push(...made);
      return made;
    },
    updateMany: async (_f: unknown, u: { $set: Record<string, unknown> }) => {
      for (const c of store.configs) if (c.isActive) Object.assign(c, u.$set);
    },
    updateOne: async (f: { _id: string }, u: { $set: Record<string, unknown> }) => {
      const c = store.configs.find((x) => x._id === f._id);
      if (c) Object.assign(c, u.$set);
    },
  },
}));

const { coveredMinutes, csvCell, dutyEventOf, dutyIntervals, reportRange, reportsCsv, responseTimes, MAX_REPORT_DAYS } = await import("@/core/supervisor/reports");
const { changedSettings, saveAllocationSettings, allocationSettings } = await import("@/core/supervisor/allocation-settings");
const { clearConfigCache } = await import("@/core/scoring/activeConfig");
const { DEFAULT_CONFIG } = await import("@/core/scoring/defaultConfig");
const { AllocationSettingsRequest, ReportQuery } = await import("@/contracts/shifts");
const { readPolicy } = await import("@/components/staff/allocation-settings");
const { coveragePercent } = await import("@/components/staff/supervisor-reports");
const { can } = await import("@/core/policies/rbac");
const { navFor } = await import("@/lib/staff-nav");

const at = (iso: string) => new Date(iso);
const IST = (d: string, hm: string) => new Date(`${d}T${hm}:00+05:30`);

describe("report range (India dates)", () => {
  const now = IST("2026-12-04", "10:00");
  it("defaults to the last 7 days and ends at now", () => {
    const r = reportRange(undefined, undefined, now);
    expect(r).toMatchObject({ from: "2026-11-28", to: "2026-12-04", days: 7 });
    expect(r.start).toEqual(IST("2026-11-28", "00:00"));
    expect(r.end).toEqual(now);
  });
  it("a past range ends at midnight after the last day; refuses reversed or too long ranges", () => {
    expect(reportRange("2026-11-01", "2026-11-02", now).end).toEqual(IST("2026-11-03", "00:00"));
    expect(() => reportRange("2026-11-05", "2026-11-01", now)).toThrow(expect.objectContaining({ code: "VALIDATION_FAILED" }));
    expect(() => reportRange("2026-10-01", "2026-11-30", now)).toThrow(new RegExp(String(MAX_REPORT_DAYS)));
  });
  it("the query takes dates only", () => {
    expect(ReportQuery.safeParse({ from: "2026-11-01", to: "2026-11-07" }).success).toBe(true);
    expect(ReportQuery.safeParse({ from: "1 Nov" }).success).toBe(false);
  });
});

describe("coverage: scheduled against actual", () => {
  const from = at("2026-12-01T00:00:00Z");
  const to = at("2026-12-02T00:00:00Z");
  it("counts overlapping windows once and clips to the range", () => {
    const w = [
      { start: at("2026-11-30T22:00:00Z"), end: at("2026-12-01T02:00:00Z") }, // 2 h inside
      { start: at("2026-12-01T10:00:00Z"), end: at("2026-12-01T14:00:00Z") },
      { start: at("2026-12-01T13:00:00Z"), end: at("2026-12-01T15:00:00Z") }, // overlaps by 1 h
    ];
    expect(coveredMinutes(w, from, to)).toBe(2 * 60 + 5 * 60);
    expect(coveredMinutes([], from, to)).toBe(0);
  });
  it("builds on-duty time from on/off entries, including someone already on duty when the range starts", () => {
    const ev = [
      { at: at("2026-12-01T09:00:00Z"), on: true },
      { at: at("2026-12-01T03:00:00Z"), on: false }, // unsorted on purpose
      { at: at("2026-12-01T12:30:00Z"), on: false },
      { at: at("2026-12-01T20:00:00Z"), on: true }, // still on at the end
    ];
    const i = dutyIntervals(ev, true, from, to);
    expect(i.map((x) => [x.start.toISOString(), x.end.toISOString()])).toEqual([
      ["2026-12-01T00:00:00.000Z", "2026-12-01T03:00:00.000Z"],
      ["2026-12-01T09:00:00.000Z", "2026-12-01T12:30:00.000Z"],
      ["2026-12-01T20:00:00.000Z", "2026-12-02T00:00:00.000Z"],
    ]);
    expect(coveredMinutes(i, from, to)).toBe(180 + 210 + 240);
    // A repeated "on" does not restart the interval; an "off" while off is ignored.
    expect(dutyIntervals([{ at: at("2026-12-01T01:00:00Z"), on: false }, { at: at("2026-12-01T02:00:00Z"), on: true }, { at: at("2026-12-01T03:00:00Z"), on: true }], false, from, to)[0]!.start).toEqual(at("2026-12-01T02:00:00Z"));
  });
  it("reads switch-offs by a supervisor as going off duty", () => {
    expect(dutyEventOf({ action: "staff.duty", metadata: { isOnDuty: true } })).toBe(true);
    expect(dutyEventOf({ action: "staff.duty", metadata: { isOnDuty: false } })).toBe(false);
    expect(dutyEventOf({ action: "staff.forceLogout" })).toBe(false);
    expect(dutyEventOf({ action: "staff.deactivate" })).toBe(false);
    expect(dutyEventOf({ action: "staff.update", metadata: { fields: ["role"] } })).toBe(false);
    expect(dutyEventOf({ action: "staff.update", metadata: { fields: ["team"] } })).toBeNull();
    expect(dutyEventOf({ action: "staff.activate" })).toBeNull();
  });
  it("coverage percent needs a schedule", () => {
    expect(coveragePercent(480, 360)).toBe(75);
    expect(coveragePercent(0, 120)).toBeNull();
  });
});

describe("per counsellor", () => {
  it("response time is the first opening by the same counsellor after the assignment", () => {
    const a = [
      { caseId: "c1", counsellorId: "u1", at: at("2026-12-01T10:00:00Z") },
      { caseId: "c2", counsellorId: "u1", at: at("2026-12-01T11:00:00Z") },
      { caseId: "c1", counsellorId: "u2", at: at("2026-12-01T12:00:00Z") },
    ];
    const v = [
      { caseId: "c1", userId: "u1", at: at("2026-12-01T09:00:00Z") }, // before the assignment: not a response
      { caseId: "c1", userId: "u1", at: at("2026-12-01T10:12:00Z") },
      { caseId: "c1", userId: "u1", at: at("2026-12-01T10:05:00Z") },
      { caseId: "c2", userId: "u9", at: at("2026-12-01T11:01:00Z") }, // someone else opened it
    ];
    expect(responseTimes(a, v)).toEqual([
      { counsellorId: "u1", minutes: 5 },
      { counsellorId: "u1", minutes: null },
      { counsellorId: "u2", minutes: null },
    ]);
  });
});

describe("CSV", () => {
  it("quotes text and stops spreadsheet formulas", () => {
    expect(csvCell("Asha")).toBe("Asha");
    expect(csvCell('Ravi "R" K')).toBe('"Ravi ""R"" K"');
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("Meena, T")).toBe('"Meena, T"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12)).toBe("12");
  });
  it("writes both tables with hours to one decimal", () => {
    const csv = reportsCsv({
      from: "2026-12-01",
      to: "2026-12-07",
      counsellors: [{ id: "1", name: "Asha T", isActive: true, casesAssigned: 4, avgResponseMin: 7, notOpened: 1, openNow: 2, closed: 1, escalations: 0 }],
      coverage: [{ id: "1", name: "Asha T", role: "COUNSELLOR", hasPattern: true, scheduledMin: 510, actualMin: 450, actualInShiftMin: 420 }],
    });
    const lines = csv.trimEnd().split("\r\n");
    expect(lines[0]).toBe("report,counsellors,from,2026-12-01,to,2026-12-07");
    expect(lines[2]).toBe("Asha T,true,4,7,1,2,1,0");
    expect(lines).toContain("Asha T,COUNSELLOR,true,8.5,7.5,7.0");
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

describe("allocation settings", () => {
  const base = DEFAULT_CONFIG.allocationPolicy;
  beforeEach(() => {
    clearConfigCache();
    store.configs.length = 0;
    store.audits.length = 0;
    store.configs.push({ ...JSON.parse(JSON.stringify(DEFAULT_CONFIG)), _id: "cfg-active", version: 3, isActive: true });
  });

  it("saving makes a new active version with only the allocation settings changed; audited with field names", async () => {
    const v = await saveAllocationSettings("s".repeat(24), { ...base, maxOpenCases: base.maxOpenCases + 2, earlyGraceMin: 5 });
    expect(v).toMatchObject({ version: 4, policy: { maxOpenCases: base.maxOpenCases + 2, earlyGraceMin: 5 } });
    expect(store.configs.filter((c) => c.isActive).map((c) => c.version)).toEqual([4]);
    const saved = store.configs.find((c) => c.version === 4)!;
    // The scoring settings are copied unchanged (rule 3).
    for (const k of ["dimensionWeights", "bandThresholds", "safetyOverrides", "recommendationRules"] as const) expect(saved[k]).toEqual(JSON.parse(JSON.stringify(DEFAULT_CONFIG[k])));
    expect(store.audits).toEqual([expect.objectContaining({ action: "allocation.settings", metadata: { version: 4, fromVersion: 3, changed: ["maxOpenCases", "earlyGraceMin"] } })]);
    expect((await allocationSettings()).version).toBe(4);
  });
  it("saving the same settings changes nothing", async () => {
    const v = await saveAllocationSettings("s".repeat(24), structuredClone(base) as typeof base);
    expect(v.version).toBe(3);
    expect(store.configs).toHaveLength(1);
    expect(store.audits).toHaveLength(0);
  });
  it("refuses a higher band getting longer to open a case", async () => {
    await expect(saveAllocationSettings("s".repeat(24), { ...base, openWithinSec: { ...base.openWithinSec, CRITICAL: base.openWithinSec.LOW + 60 } })).rejects.toMatchObject({ code: "INVALID_CONFIG" });
    expect(store.configs).toHaveLength(1);
  });
  it("lists which settings differ", () => {
    expect(changedSettings(base, { ...base, fallbackLanguages: ["hi"] })).toEqual(["fallbackLanguages"]);
  });
  it("the request and the form check ranges", () => {
    expect(AllocationSettingsRequest.safeParse(base).success).toBe(true);
    expect(AllocationSettingsRequest.safeParse({ ...base, maxOpenCases: 0 }).success).toBe(false);
    expect(AllocationSettingsRequest.safeParse({ ...base, fallbackLanguages: [] }).success).toBe(false);
    const f = new FormData();
    for (const [k, v] of Object.entries({ maxOpenCases: "6", windDownMin: "30", minCounsellorsPerHour: "2", earlyGraceMin: "15", open_CRITICAL: "2", open_HIGH: "5", open_MODERATE: "10", open_LOW: "20", open_NONE: "10", lang_en: "on", lang_hi: "on" })) f.set(k, v);
    const ok = readPolicy(f);
    expect(ok).toEqual({ ok: true, policy: expect.objectContaining({ maxOpenCases: 6, fallbackLanguages: ["en", "hi"], openWithinSec: { CRITICAL: 120, HIGH: 300, MODERATE: 600, LOW: 1200, NONE: 600 } }) });
    f.set("maxOpenCases", "2.5");
    f.delete("lang_en");
    f.delete("lang_hi");
    expect(readPolicy(f)).toEqual({ ok: false, bad: ["maxOpenCases", "fallbackLanguages"] });
  });
});

describe("only supervisors", () => {
  it("reports and settings are supervisor-only, on the server and in the menu", () => {
    const u = (role: "NHAA_SUPERVISOR" | "COUNSELLOR" | "OPERATOR" | "POLICE_LIAISON") => ({ id: "u", role, districtId: null, stateId: null });
    for (const action of ["allocation.settings", "supervisor.reports"] as const) {
      expect(can(u("NHAA_SUPERVISOR"), action)).toBe(true);
      for (const role of ["COUNSELLOR", "OPERATOR", "POLICE_LIAISON"] as const) expect(can(u(role), action), `${role} ${action}`).toBe(false);
    }
    expect(navFor("NHAA_SUPERVISOR").map((p) => p.href)).toEqual(expect.arrayContaining(["/supervisor/reports", "/supervisor/settings"]));
    expect(navFor("COUNSELLOR").map((p) => p.href)).not.toContain("/supervisor/reports");
  });
});
