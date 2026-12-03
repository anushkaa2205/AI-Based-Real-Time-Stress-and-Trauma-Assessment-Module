/**
 * Built-in automatic allocation limits (AL-D4, FR-CASE-02; docs/hasini_allocation.md §2.3, §3.1). Used by the
 * built-in scoring config and for any stored config saved before `allocationPolicy` existed. Changing them for a
 * running system is done by activating a new scoring config, like `alertPolicy`.
 */
import type { AllocationPolicyConfig } from "./types";

export const DEFAULT_ALLOCATION_POLICY_CONFIG: AllocationPolicyConfig = {
  maxOpenCases: 5,
  windDownMin: 30,
  minCounsellorsPerHour: 2,
  earlyGraceMin: 15,
  fallbackLanguages: ["hi", "en"],
  // AL-D2: Critical matches the alert escalation time.
  openWithinSec: { CRITICAL: 120, HIGH: 600, MODERATE: 1800, LOW: 3600, NONE: 3600 },
};
