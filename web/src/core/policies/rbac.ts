/**
 * Role-based access control (task 1.7, NFR-PRI-02, API_CONTRACTS.md §4).
 * One `can(user, action, resource)` built from the authorisation matrix.
 * Pure: no database, no clock. Always applied on the server (CLAUDE.md rule 8).
 *
 * Matrix legend → here: ✅ "full" · 🔸 scope check · 🔒 "reduced" fields · — null (403)
 */
import type { Role, SupportType } from "@/models/enums";

export const ACTIONS = [
  "staff.self", // GET /me, PATCH /me/duty, GET /health
  "case.list", // queue GET /cases
  "case.read", // GET /cases/{id}
  "case.transcript.read", // transcript, indicators, evidence
  "case.assessment.read", // assessments / SVI timeline
  "case.review", // review indicator, override band, notes
  "recommendation.decide",
  "referral.list",
  "referral.update",
  "alert.read", // list and acknowledge
  "followup.manage",
  "shift.self", // own shift, extend (task A.2, AL-D1)
  "shift.manage", // rota, leave, extra shifts, coverage (task A.2, AL-D1)
  "case.assign", // assign, reassign or unassign a case (task A.8, AL-D1(b))
  "supervisor.dashboard", // on duty, pool, high-risk, workload, gaps (supervisor portal part 4)
  "case.oversee", // flag high-risk, escalate to police (supervisor portal part 6)
  "allocation.settings", // max cases, wind-down, grace, open-within (supervisor portal part 7)
  "supervisor.reports", // per counsellor, coverage, CSV (supervisor portal part 7)
  "staff.manage", // add, deactivate and reset counsellor and operator accounts (staff accounts, 2 Dec 2026)
  "analytics.read",
  "identity.read", // GET /cases/{id}/identity (PII)
  "scoringConfig.read",
  "scoringConfig.write",
  "admin.users", // users and API clients
  "audit.read", // audit logs and chain verify
  "portal.takeover", // Nivara portal pages and /api/portal (task M.11, M.14; only when PORTAL_ENABLED)
] as const;
export type Action = (typeof ACTIONS)[number];

export type Access = "full" | "reduced";

export interface PolicyUser {
  id: string;
  role: Role;
  districtId?: string | null;
  stateId?: string | null;
  isOnDuty?: boolean;
}

/** Facts about the thing being accessed. Omit for list-level checks. */
export interface PolicyResource {
  districtId?: string | null;
  stateId?: string | null;
  assignedCounsellorId?: string | null;
  /** Operators who handled an interaction of this case ("own calls") */
  operatorIds?: readonly string[];
  /** Case escalated to state level (state admins see escalated cases only) */
  escalated?: boolean;
  /** Victim's shareWithCounsellor consent */
  shareWithCounsellor?: boolean;
  referralTargetRole?: Role;
  recommendationType?: SupportType;
  alertEscalationLevel?: number;
}

type Rule = (u: PolicyUser, r: PolicyResource | undefined) => Access | null;

const full: Rule = () => "full";
const yes = (cond: boolean, access: Access = "full"): Access | null => (cond ? access : null);

/** 🔸 district scope. Without a resource (list check) only the user's own scope is required. */
const inDistrict = (u: PolicyUser, r?: PolicyResource) => !!u.districtId && (!r || r.districtId === u.districtId);
const inState = (u: PolicyUser, r?: PolicyResource) => !!u.stateId && (!r || r.stateId === u.stateId);

const ownCall = (u: PolicyUser, r?: PolicyResource) => !r || (r.operatorIds ?? []).includes(u.id);
/** A.6b (AL-D15, AL-D16): a counsellor acts only on cases assigned to them. Being on duty no longer opens other cases. */
const ownCase = (u: PolicyUser, r?: PolicyResource) => !r || r.assignedCounsellorId === u.id;
const ownReferralRole = (u: PolicyUser, r?: PolicyResource) => !r || r.referralTargetRole === u.role;
/** Four roles (4 Dec 2026): tasks handled inside the helpline (medical, legal aid, witness protection, rehabilitation). */
const internalTask = (r?: PolicyResource) => !r || r.referralTargetRole === "COUNSELLOR";

const POLICE_PROTECTION_TYPES: readonly SupportType[] = ["POLICE_INTERVENTION", "WITNESS_PROTECTION"];
/** District officers see an alert once it escalates to them (level 2, ARCHITECTURE §6.3). */
const DISTRICT_ALERT_LEVEL = 2;

const MATRIX: Record<Action, Partial<Record<Role, Rule>>> = {
  "staff.self": Object.fromEntries(
    (
      [
        "OPERATOR",
        "NHAA_SUPERVISOR",
        "COUNSELLOR",
        "DISTRICT_OFFICER",
        "POLICE_LIAISON",
        "WELFARE_OFFICER",
        "STATE_ADMIN",
        "MINISTRY_ADMIN",
        "SYS_ADMIN",
        "AUDITOR",
      ] as const
    ).map((role) => [role, full]),
  ),
  "case.list": {
    OPERATOR: full,
    NHAA_SUPERVISOR: full,
    COUNSELLOR: full,
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r), "reduced"),
    STATE_ADMIN: (u, r) => yes(inState(u, r), "reduced"),
  },
  "case.read": {
    OPERATOR: (u, r) => yes(ownCall(u, r)),
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r), "reduced"),
    STATE_ADMIN: (u, r) => yes(inState(u, r) && (!r || r.escalated === true), "reduced"),
  },
  "case.transcript.read": {
    OPERATOR: (u, r) => yes(ownCall(u, r)),
    // §4 rule 3: transcripts need shareWithCounsellor consent, except for staff who
    // handled the live interaction (decided 2026-11-15: supervisors respect consent too).
    NHAA_SUPERVISOR: (u, r) => yes(!r || r.shareWithCounsellor === true || (r.operatorIds ?? []).includes(u.id)),
    COUNSELLOR: (u, r) => yes(ownCase(u, r) && (!r || r.shareWithCounsellor === true)),
  },
  "case.assessment.read": {
    OPERATOR: full,
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r), "reduced"),
  },
  "case.review": { NHAA_SUPERVISOR: full, COUNSELLOR: (u, r) => yes(ownCase(u, r)) },
  "recommendation.decide": {
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) =>
      yes(inDistrict(u, r) && (!r || (!!r.recommendationType && POLICE_PROTECTION_TYPES.includes(r.recommendationType)))),
  },
  "referral.list": {
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r)),
    POLICE_LIAISON: (u, r) => yes(inDistrict(u, r) && ownReferralRole(u, r)),
    WELFARE_OFFICER: (u, r) => yes(inDistrict(u, r) && ownReferralRole(u, r)),
    STATE_ADMIN: (u, r) => yes(inState(u, r)),
  },
  "referral.update": {
    NHAA_SUPERVISOR: full,
    // A counsellor marks the internal tasks of their own cases; police tasks stay with the police (and supervisors).
    COUNSELLOR: (u, r) => yes(ownCase(u, r) && internalTask(r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r)),
    POLICE_LIAISON: (u, r) => yes(inDistrict(u, r) && ownReferralRole(u, r)),
    WELFARE_OFFICER: (u, r) => yes(inDistrict(u, r) && ownReferralRole(u, r)),
  },
  "alert.read": {
    OPERATOR: full,
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r) && (!r || (r.alertEscalationLevel ?? 0) >= DISTRICT_ALERT_LEVEL)),
  },
  "followup.manage": {
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(ownCase(u, r)),
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r)),
  },
  // Staff shifts (task A.2, AL-D1): the roles that work shifts see their own; the supervisor keeps the rota.
  "shift.self": { OPERATOR: full, NHAA_SUPERVISOR: full, COUNSELLOR: full },
  "shift.manage": { NHAA_SUPERVISOR: full },
  "case.assign": { NHAA_SUPERVISOR: full }, // A.8: only a supervisor assigns (AL-D0, AL-D1)
  "supervisor.dashboard": { NHAA_SUPERVISOR: full },
  "case.oversee": { NHAA_SUPERVISOR: full },
  "allocation.settings": { NHAA_SUPERVISOR: full },
  "supervisor.reports": { NHAA_SUPERVISOR: full },
  "analytics.read": {
    NHAA_SUPERVISOR: full,
    DISTRICT_OFFICER: (u, r) => yes(inDistrict(u, r)),
    STATE_ADMIN: (u, r) => yes(inState(u, r)),
    MINISTRY_ADMIN: full,
  },
  "identity.read": {
    NHAA_SUPERVISOR: full,
    COUNSELLOR: (u, r) => yes(!!r && r.assignedCounsellorId === u.id && r.shareWithCounsellor === true),
  },
  // Supervisor portal (3 Dec 2026): there is no separate Admin any more; supervisors hold what System admin
  // and Auditor do (those roles keep theirs until the team decides about them).
  "scoringConfig.read": { SYS_ADMIN: full, AUDITOR: full, NHAA_SUPERVISOR: full },
  "scoringConfig.write": { SYS_ADMIN: full, NHAA_SUPERVISOR: full },
  "admin.users": { SYS_ADMIN: full, NHAA_SUPERVISOR: full },
  // Supervisors manage counsellor and operator accounts only (the roles are checked again in core/staff/manage.ts).
  "staff.manage": { NHAA_SUPERVISOR: full, SYS_ADMIN: full },
  "audit.read": { AUDITOR: full, NHAA_SUPERVISOR: full },
  // Presenters sign in as a supervisor: the results view reads case data through the staff API.
  "portal.takeover": { NHAA_SUPERVISOR: full },
};

/** "full", "reduced" (fewer fields) or null (forbidden). */
export function access(user: PolicyUser, action: Action, resource?: PolicyResource): Access | null {
  const rule = MATRIX[action][user.role];
  return rule ? rule(user, resource) : null;
}

export function can(user: PolicyUser, action: Action, resource?: PolicyResource): boolean {
  return access(user, action, resource) !== null;
}

/** Query scope for list endpoints, so district/state roles never load out-of-scope rows. */
export type ListScope =
  | { kind: "all" }
  /** A.6b: a counsellor lists only the cases assigned to them */
  | { kind: "own"; userId: string }
  | { kind: "district"; districtId: string }
  | { kind: "state"; stateId: string };

const DISTRICT_SCOPED: readonly Role[] = ["DISTRICT_OFFICER", "POLICE_LIAISON", "WELFARE_OFFICER"];

export function listScope(user: PolicyUser, action: Action): ListScope | null {
  if (!can(user, action)) return null;
  if (user.role === "COUNSELLOR") return { kind: "own", userId: user.id }; // A.6b (AL-D15, AL-D16)
  if (DISTRICT_SCOPED.includes(user.role)) return user.districtId ? { kind: "district", districtId: user.districtId } : null;
  if (user.role === "STATE_ADMIN") return user.stateId ? { kind: "state", stateId: user.stateId } : null;
  return { kind: "all" };
}

/** Roles a page or endpoint group is open to, for navigation and page guards. */
export function rolesFor(action: Action): Role[] {
  return Object.keys(MATRIX[action]) as Role[];
}
