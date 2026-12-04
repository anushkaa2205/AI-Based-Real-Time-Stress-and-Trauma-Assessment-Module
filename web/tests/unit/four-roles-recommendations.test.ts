/**
 * Four staff roles only (4 Dec 2026, docs/four-roles-plan.md). Medical assistance, legal aid, witness protection
 * and rehabilitation are still proposed on the same signs, but handled inside the helpline (counsellor), and an
 * unacknowledged Critical alert escalates to supervisors and stops there.
 */
import { describe, expect, it } from "vitest";
import { FOLLOW_UP_ROLES } from "@/core/followups/service";
import { escalationChannel } from "@/core/jobs/runDue";
import { evaluateRecommendations, type RecommendationInput } from "@/core/recommendations/evaluate";
import { assess } from "@/core/scoring/assess";
import { DEFAULT_CONFIG } from "@/core/scoring/defaultConfig";
import type { CaseFact, Dimension, IndicatorInput, RiskBand } from "@/core/scoring/types";
import { SUPERVISORS } from "@/lib/realtime/channels";
import { DIMENSIONS } from "@/models/enums";

const cfg = DEFAULT_CONFIG;
const FOUR = ["OPERATOR", "COUNSELLOR", "NHAA_SUPERVISOR", "POLICE_LIAISON"];
const INTERNAL = ["REC-WITNESS-PROTECTION", "REC-MEDICAL", "REC-LEGAL-AID", "REC-REHAB-ISOLATION"];

const input = (band: RiskBand, dims: Partial<Record<Dimension, number>> = {}, overridesFired: string[] = [], facts: CaseFact[] = []): RecommendationInput => ({
  band,
  overridesFired,
  facts,
  dimensions: Object.fromEntries(DIMENSIONS.map((d) => [d, { score: dims[d] ?? 0 }])) as RecommendationInput["dimensions"],
});
const byRule = (i: RecommendationInput) => new Map(evaluateRecommendations(i, cfg).map((p) => [p.ruleId, p]));

describe("four roles: recommendations", () => {
  it("is config v4, and no rule or escalation step names a removed role", () => {
    expect(cfg.version).toBe(4);
    for (const r of cfg.recommendationRules) expect(FOUR, r.id).toContain(r.responsibleRole);
    for (const role of cfg.alertPolicy.escalationChain) expect(FOUR).toContain(role);
  });

  it("the four internal recommendations are still proposed on their usual signs, for the counsellor", () => {
    const cases: [string, RecommendationInput][] = [
      ["REC-WITNESS-PROTECTION", input("HIGH", {}, ["OV-7"])],
      ["REC-WITNESS-PROTECTION", input("MODERATE", {}, [], ["WITNESS_UNDER_THREAT"])],
      ["REC-MEDICAL", input("CRITICAL", {}, ["OV-3"])],
      ["REC-MEDICAL", input("MODERATE", {}, [], ["SEXUAL_OFFENCE"])],
      ["REC-LEGAL-AID", input("LOW", {}, [], ["COMPLAINT_NOT_REGISTERED"])],
      ["REC-LEGAL-AID", input("MODERATE", {}, [], ["RIGHTS_CONFUSION"])],
      ["REC-LEGAL-AID", input("MODERATE", {}, [], ["LONG_RUNNING_CASE"])],
      ["REC-REHAB-ISOLATION", input("MODERATE", { SOCIAL_ISOLATION: 0.7 })],
      ["REC-REHAB-ISOLATION", input("MODERATE", {}, ["OV-8"])],
    ];
    for (const [id, i] of cases) {
      const p = byRule(i).get(id);
      expect(p, id).toBeDefined();
      expect(p!.responsibleRole, id).toBe("COUNSELLOR");
      expect(p!.status, id).toBe("PROPOSED"); // a human still approves (rule 7)
    }
    for (const id of INTERNAL) expect(cfg.recommendationRules.find((r) => r.id === id)?.requiresApproval, id).toBe(true);
  });

  it("the other recommendations are unchanged", () => {
    expect(byRule(input("CRITICAL", {}, ["OV-2"])).get("REC-POLICE-INTIMIDATION")).toMatchObject({ responsibleRole: "POLICE_LIAISON", urgency: "IMMEDIATE" });
    expect(byRule(input("CRITICAL")).get("REC-EMERGENCY-CRITICAL")).toMatchObject({ responsibleRole: "COUNSELLOR", status: "AUTO_TRIGGERED" });
    expect(byRule(input("HIGH", { SUICIDAL_IDEATION: 0.8 })).get("REC-COUNSELLING-CRISIS")?.responsibleRole).toBe("COUNSELLOR");
    expect(byRule(input("LOW")).get("REC-INFO-LOW")?.status).toBe("AUTO_TRIGGERED");
  });

  it("safety overrides still raise the band exactly as before", () => {
    const ind = (dimension: Dimension, flags: IndicatorInput["flags"]): IndicatorInput => ({ id: dimension, dimension, source: "SAFETY_LEXICON", score: 0.9, confidence: 0.8, flags });
    expect(assess({ indicators: [ind("INTIMIDATION", ["ACCUSED_PRESENT"])], config: cfg }).band).toBe("CRITICAL");
  });
});

describe("four roles: alert escalation and follow-ups", () => {
  it("an unacknowledged Critical alert goes to supervisors and stops there", () => {
    expect(cfg.alertPolicy.escalationChain).toEqual(["COUNSELLOR", "NHAA_SUPERVISOR"]);
    const maxLevel = cfg.alertPolicy.escalationChain.length - 1; // same rule as runDue's escalate()
    expect(maxLevel).toBe(1);
    expect(escalationChannel(1)).toBe(SUPERVISORS);
    for (const level of [0, 2, 3]) expect(escalationChannel(level)).toBeNull();
  });

  it("follow-ups can be assigned to counsellors and supervisors only", () => {
    expect([...FOLLOW_UP_ROLES]).toEqual(["COUNSELLOR", "NHAA_SUPERVISOR"]);
  });
});
