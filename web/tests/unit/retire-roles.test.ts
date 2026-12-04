/**
 * db:retire-roles (four roles, 4 Dec 2026): the pure rules for old accounts, records and the scoring config.
 * Synthetic data only.
 */
import { describe, expect, it } from "vitest";
import { configNeedsRetire, isRemovedRole, retargetRole, retireConfig, userAction } from "@/core/maintenance/retire-roles";
import { validateConfig } from "@/core/scoring/config";
import { DEFAULT_CONFIG } from "@/core/scoring/defaultConfig";

/** A stored v3-style config: the four support rules for district and welfare officers, three-step escalation. */
function oldConfig(): Record<string, unknown> {
  const c = JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as Record<string, unknown> & { recommendationRules: { id: string; responsibleRole: string }[]; alertPolicy: { escalationChain: string[] } };
  const old: Record<string, string> = { "REC-WITNESS-PROTECTION": "DISTRICT_OFFICER", "REC-MEDICAL": "WELFARE_OFFICER", "REC-LEGAL-AID": "WELFARE_OFFICER", "REC-REHAB-ISOLATION": "WELFARE_OFFICER" };
  for (const r of c.recommendationRules) if (old[r.id]) r.responsibleRole = old[r.id]!;
  c.alertPolicy.escalationChain = ["COUNSELLOR", "NHAA_SUPERVISOR", "DISTRICT_OFFICER"];
  return { ...c, _id: "a".repeat(24), version: 7, isActive: true, notes: "Allocation settings changed: maxOpen", createdAt: "2026-12-03T10:00:00.000Z", allocationPolicy: { ...(c.allocationPolicy as object), maxOpenPerCounsellor: 9 } };
}

describe("retire-roles: accounts", () => {
  it("system admins and auditors become supervisors; the other removed roles are deleted; the four stay", () => {
    expect(userAction("SYS_ADMIN")).toBe("TO_SUPERVISOR");
    expect(userAction("AUDITOR")).toBe("TO_SUPERVISOR");
    for (const r of ["DISTRICT_OFFICER", "WELFARE_OFFICER", "STATE_ADMIN", "MINISTRY_ADMIN"]) expect(userAction(r), r).toBe("DELETE");
    for (const r of ["OPERATOR", "COUNSELLOR", "NHAA_SUPERVISOR", "POLICE_LIAISON"]) expect(userAction(r), r).toBe("KEEP");
  });
  it("records that named a removed role name the counsellor; police stays police", () => {
    expect(retargetRole("WELFARE_OFFICER")).toBe("COUNSELLOR");
    expect(retargetRole("DISTRICT_OFFICER")).toBe("COUNSELLOR");
    expect(retargetRole("POLICE_LIAISON")).toBe("POLICE_LIAISON");
    expect(isRemovedRole("COUNSELLOR")).toBe(false);
  });
});

describe("retire-roles: scoring config", () => {
  it("an old stored config needs a new version; the new default does not", () => {
    expect(configNeedsRetire(oldConfig())).toBe(true);
    expect(configNeedsRetire(DEFAULT_CONFIG as unknown as Record<string, unknown>)).toBe(false);
  });

  it("the new version changes only the roles and the chain, keeps the supervisor's allocation settings, and is valid", () => {
    const before = oldConfig();
    const next = retireConfig(before, 8, null);
    expect(next.version).toBe(8);
    expect(next.isActive).toBe(false); // activated by the script inside its transaction
    expect(next).not.toHaveProperty("_id");
    expect(configNeedsRetire(next)).toBe(false);
    expect((next.alertPolicy as { escalationChain: string[] }).escalationChain).toEqual(["COUNSELLOR", "NHAA_SUPERVISOR"]);
    const rules = next.recommendationRules as { id: string; responsibleRole: string }[];
    expect(rules.find((r) => r.id === "REC-MEDICAL")?.responsibleRole).toBe("COUNSELLOR");
    expect(rules.find((r) => r.id === "REC-POLICE-INTIMIDATION")?.responsibleRole).toBe("POLICE_LIAISON");
    expect((next.allocationPolicy as { maxOpenPerCounsellor: number }).maxOpenPerCounsellor).toBe(9);
    for (const key of ["dimensionWeights", "sourceWeights", "voiceOnlyCap", "bandThresholds", "safetyOverrides"]) expect(next[key], key).toEqual(before[key]);
    expect(rules.map((r) => ({ ...r, responsibleRole: undefined }))).toEqual((before.recommendationRules as object[]).map((r) => ({ ...r, responsibleRole: undefined })));
    expect(validateConfig(next).ok).toBe(true);
  });
});
