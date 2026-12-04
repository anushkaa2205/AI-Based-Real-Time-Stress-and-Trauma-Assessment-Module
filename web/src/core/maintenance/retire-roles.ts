/**
 * Retiring the six removed staff roles (four roles only, Hasini, 4 Dec 2026; docs/four-roles-plan.md).
 * Pure: says what happens to each old account, record and scoring config. `scripts/retire-roles.ts` does the reading,
 * the backup, the one transaction and the audit entries.
 *
 * - System admin and auditor accounts become NHAA supervisors (supervisors already hold every admin feature).
 * - District officer, welfare officer, state admin and ministry admin accounts are deleted.
 * - Recommendations and referrals that named a district or welfare officer now name the counsellor: that support
 *   is handled inside the helpline. Follow-ups still scheduled for a deleted account are cancelled.
 * - The active scoring config gets a new version with the same change and escalation that stops at supervisors.
 */

export const REMOVED_ROLES = ["DISTRICT_OFFICER", "WELFARE_OFFICER", "STATE_ADMIN", "MINISTRY_ADMIN", "SYS_ADMIN", "AUDITOR"] as const;
/** Their accounts become supervisors. */
export const TO_SUPERVISOR: readonly string[] = ["SYS_ADMIN", "AUDITOR"];
/** Their accounts are deleted. */
export const TO_DELETE: readonly string[] = ["DISTRICT_OFFICER", "WELFARE_OFFICER", "STATE_ADMIN", "MINISTRY_ADMIN"];
/** Who handles support that used to go to a removed role. */
export const INTERNAL_ROLE = "COUNSELLOR";
export const SUPERVISOR_ROLE = "NHAA_SUPERVISOR";
export const ESCALATION_CHAIN = ["COUNSELLOR", "NHAA_SUPERVISOR"] as const;

export type UserAction = "TO_SUPERVISOR" | "DELETE" | "KEEP";

export function userAction(role: string): UserAction {
  if (TO_SUPERVISOR.includes(role)) return "TO_SUPERVISOR";
  if (TO_DELETE.includes(role)) return "DELETE";
  return "KEEP";
}

export function isRemovedRole(role: unknown): boolean {
  return typeof role === "string" && (REMOVED_ROLES as readonly string[]).includes(role);
}

/** The role a recommendation or referral should name now. */
export function retargetRole(role: string): string {
  return isRemovedRole(role) ? INTERNAL_ROLE : role;
}

interface StoredConfig {
  recommendationRules?: { responsibleRole?: string }[];
  alertPolicy?: { escalationChain?: string[] };
}

/** True when the stored config still names a removed role (so a new version is needed). */
export function configNeedsRetire(config: StoredConfig): boolean {
  return (
    (config.recommendationRules ?? []).some((r) => isRemovedRole(r.responsibleRole)) ||
    (config.alertPolicy?.escalationChain ?? []).some((r) => isRemovedRole(r))
  );
}

/**
 * The next scoring-config version from the active one: every rule that named a removed role names the counsellor,
 * and escalation stops at supervisors. Everything else (weights, thresholds, overrides, conditions, urgencies,
 * allocation settings) is copied unchanged, so nothing needs re-scoring. The caller validates it before saving.
 */
export function retireConfig(active: Record<string, unknown>, version: number, createdById: string | null): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(active)) as Record<string, unknown> & StoredConfig;
  for (const key of ["_id", "__v", "createdAt", "updatedAt", "isActive", "notes", "createdById", "activatedAt"]) delete copy[key];
  copy.recommendationRules = (copy.recommendationRules ?? []).map((r) => ({ ...r, ...(r.responsibleRole ? { responsibleRole: retargetRole(r.responsibleRole) } : {}) }));
  copy.alertPolicy = { ...(copy.alertPolicy ?? {}), escalationChain: [...ESCALATION_CHAIN] };
  return {
    ...copy,
    version,
    isActive: false,
    notes: "Four staff roles (retire-roles, 4 Dec 2026): removed roles' support handled by counsellors; escalation stops at supervisors",
    ...(createdById ? { createdById } : {}),
  };
}
