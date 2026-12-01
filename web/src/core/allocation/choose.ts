/**
 * Which on-duty counsellor gets a case (task A.5, FR-CASE-02; docs/hasini_allocation.md §3.1).
 * Pure, like `core/cases/lifecycle.ts`: no database, no clock, no randomness inside. Everything, including
 * `now` and `random`, is passed in, so every decision can be replayed in a test.
 *
 * Step 1, filters (all must pass): counsellor, active, on duty, not excluded, inside their shift and not in
 * its last 30 minutes (someone with no schedule counts as inside a shift while on duty, AL-D21), below the
 * open-case limit, and speaks the case's language. If nobody speaks it, the filters run again with the
 * fallback languages (Hindi, English), so the case is not left waiting.
 * Step 2, tie-breakers in order; the first that leaves exactly one counsellor decides. A rule that would
 * keep nobody (for example: no previous counsellor) is skipped.
 *
 * Never uses caste, community or any identity field (rule 10): language is the person's chosen language.
 */
import { coverageEnd, inWindDown, isWithinShift, type ShiftWindow } from "@/core/shifts/times";
import type { AllocationRule, RiskBand, Role } from "@/models/enums";
import { DEFAULT_ALLOCATION_POLICY_CONFIG } from "@/core/scoring/allocationDefaults";
import type { AllocationPolicyConfig } from "@/core/scoring/types";

/** The parts of `scoring_configs.allocationPolicy` (AL-D4) that choosing a counsellor uses. */
export type AllocationPolicy = Pick<AllocationPolicyConfig, "maxOpenCases" | "windDownMin" | "fallbackLanguages">;

/** The built-in limits; the running system reads the active scoring config's `allocationPolicy`. */
export const DEFAULT_ALLOCATION_POLICY: AllocationPolicy = DEFAULT_ALLOCATION_POLICY_CONFIG;

export interface CaseFacts {
  caseId: string;
  language: string | null;
  band: RiskBand | null;
  districtId: string | null;
  /** The counsellor who last held this case (continuity, same docket only, AL-D6) */
  previousCounsellorId: string | null;
  /** For example the counsellor who did not open it in time */
  excludeCounsellorIds: readonly string[];
}

export interface Candidate {
  id: string;
  role: Role;
  isActive: boolean;
  isOnDuty: boolean;
  languages: readonly string[];
  districtId: string | null;
  /** Has a weekly pattern; without one, shifts do not limit them (AL-D21) */
  hasPattern: boolean;
  shiftWindows: readonly ShiftWindow[];
  /** Open = NEW, UNDER_REVIEW, ACTION_TAKEN (AL-D11) */
  openCases: number;
  openHighOrCritical: number;
  /** Assigned on today's India date */
  assignedToday: number;
  lastAssignedAt: Date | null;
}

export type LanguageMatch = "EXACT" | "FALLBACK";
export type NoOneReason = "NO_ONE_ON_DUTY" | "ALL_WINDING_DOWN" | "ALL_AT_LIMIT" | "NO_LANGUAGE_MATCH";

export interface DecidedBy {
  rule: AllocationRule;
  /** How many counsellors were still tied when this rule decided */
  tiedBefore: number;
  languageMatch: LanguageMatch;
}

export type Decision = { counsellorId: string; decidedBy: DecidedBy } | { counsellorId: null; reason: NoOneReason };

const speaks = (c: Candidate, langs: readonly string[]) => c.languages.some((l) => langs.includes(l));

/** Inside a shift and not winding down; no schedule = not limited (AL-D21). */
function canTakeNow(c: Candidate, now: Date, policy: AllocationPolicy): boolean {
  if (!c.hasPattern) return true;
  return isWithinShift(c.shiftWindows, now) && !inWindDown(c.shiftWindows, now, policy.windDownMin);
}

/** Minutes of continuous cover left; no schedule counts as unlimited. */
function minutesLeft(c: Candidate, now: Date): number {
  if (!c.hasPattern) return Number.POSITIVE_INFINITY;
  // Only called after the filters, which keep scheduled counsellors only while inside a shift, so cover has an end.
  return coverageEnd(c.shiftWindows, now)!.getTime() - now.getTime();
}

/** Keeps the candidates with the lowest value. */
function lowest(pool: readonly Candidate[], value: (c: Candidate) => number): Candidate[] {
  const best = Math.min(...pool.map(value));
  return pool.filter((c) => value(c) === best);
}

export function chooseCounsellor(
  facts: CaseFacts,
  candidates: readonly Candidate[],
  now: Date,
  random: (n: number) => number,
  policy: AllocationPolicy = DEFAULT_ALLOCATION_POLICY,
): Decision {
  // Step 1: filters, in an order that gives the most useful reason when nobody is left.
  const onDuty = candidates.filter((c) => c.role === "COUNSELLOR" && c.isActive && c.isOnDuty && !facts.excludeCounsellorIds.includes(c.id));
  if (!onDuty.length) return { counsellorId: null, reason: "NO_ONE_ON_DUTY" };
  const inShift = onDuty.filter((c) => canTakeNow(c, now, policy));
  if (!inShift.length) return { counsellorId: null, reason: "ALL_WINDING_DOWN" };
  const underLimit = inShift.filter((c) => c.openCases < policy.maxOpenCases);
  if (!underLimit.length) return { counsellorId: null, reason: "ALL_AT_LIMIT" };

  let pool: Candidate[];
  let languageMatch: LanguageMatch = "EXACT";
  if (!facts.language) pool = underLimit;
  else {
    pool = underLimit.filter((c) => speaks(c, [facts.language!]));
    if (!pool.length) {
      pool = underLimit.filter((c) => speaks(c, policy.fallbackLanguages));
      languageMatch = "FALLBACK";
    }
  }
  if (!pool.length) return { counsellorId: null, reason: "NO_LANGUAGE_MATCH" };
  if (pool.length === 1) return { counsellorId: pool[0]!.id, decidedBy: { rule: "ONLY_ELIGIBLE", tiedBefore: 1, languageMatch } };

  // Step 2: tie-breakers. Each narrows the pool; the first that leaves one decides.
  const heavy = facts.band === "HIGH" || facts.band === "CRITICAL";
  const rules: [AllocationRule, (p: Candidate[]) => Candidate[]][] = [
    ["CONTINUITY", (p) => p.filter((c) => c.id === facts.previousCounsellorId)],
    // Within one pass every candidate is an exact match, or every one a fallback match, so this rule only
    // narrows when a future caller mixes them; it is kept so the order stays the one in the plan.
    ["EXACT_LANGUAGE", (p) => (facts.language ? p.filter((c) => speaks(c, [facts.language!])) : p)],
    ["FEWEST_OPEN", (p) => lowest(p, (c) => c.openCases)],
    ["FEWEST_HEAVY", (p) => (heavy ? lowest(p, (c) => c.openHighOrCritical) : p)],
    ["FEWEST_TODAY", (p) => lowest(p, (c) => c.assignedToday)],
    ["LONGEST_IDLE", (p) => lowest(p, (c) => (c.lastAssignedAt ? c.lastAssignedAt.getTime() : Number.NEGATIVE_INFINITY))],
    ["MOST_SHIFT_LEFT", (p) => lowest(p, (c) => -minutesLeft(c, now))],
    ["SAME_DISTRICT", (p) => (facts.districtId ? p.filter((c) => c.districtId === facts.districtId) : p)],
  ];
  for (const [rule, narrow] of rules) {
    const next = narrow(pool);
    if (next.length === 0) continue; // the rule keeps nobody: skip it
    if (next.length === 1) return { counsellorId: next[0]!.id, decidedBy: { rule, tiedBefore: pool.length, languageMatch } };
    pool = next;
  }
  const pick = random(pool.length);
  const index = Number.isInteger(pick) && pick >= 0 && pick < pool.length ? pick : 0;
  return { counsellorId: pool[index]!.id, decidedBy: { rule: "RANDOM", tiedBefore: pool.length, languageMatch } };
}
