/**
 * Shared enum constants (split from docs/models.ts, task 1.2).
 * Use these everywhere instead of retyping string literals (CLAUDE.md).
 */

/**
 * The four staff roles (4 Dec 2026). District officer, welfare officer, state admin, ministry admin, system admin
 * and auditor were removed (future scope; system admin and auditor duties belong to the supervisor).
 */
export const ROLES = ["OPERATOR", "NHAA_SUPERVISOR", "COUNSELLOR", "POLICE_LIAISON"] as const;
export type Role = (typeof ROLES)[number];

export const CHANNELS = ["PORTAL", "CHATBOT", "VOICE_CALL", "IVRS", "MOBILE_APP", "OPERATOR_ASSISTED", "API"] as const;
export const INTERACTION_STATUSES = ["ACTIVE", "ENDED", "ABANDONED"] as const;
/** What analysis is allowed, derived from consent (FR-CON-02/03) */
export const ASSESSMENT_MODES = ["SAFETY_ONLY", "TEXT_ONLY", "VOICE_ONLY", "FULL"] as const;
export const CONSENT_ACTIONS = ["GRANTED", "UPDATED", "WITHDRAWN"] as const;
export const MESSAGE_SENDERS = ["VICTIM", "SYSTEM", "OPERATOR"] as const;
/** Integration API key scopes (API_CONTRACTS §4, §6). questions:read since Phase P (task P.3). */
export const API_SCOPES = ["interactions:write", "assessments:read", "stream:read", "indicators:read", "status:read", "questions:read"] as const;
/** IVR_KEYPRESS removed 16 Nov 2026: the module accepts text and voice only (FR-CH-01). */
export const MESSAGE_MODALITIES = ["TEXT", "VOICE_TRANSCRIPT"] as const;
/** How the input reached the calling system (task M.6, gap V2); separate from `channel` and `modality` */
export const INPUT_METHODS = ["TEXT", "TRANSCRIPT", "LIVE_AUDIO", "RECORDED_AUDIO"] as const;
export type InputMethod = (typeof INPUT_METHODS)[number];

/** The eight risk dimensions (FR-IND-01) */
export const DIMENSIONS = [
  "ACUTE_STRESS",
  "SEVERE_TRAUMA",
  "FEAR_ANXIETY",
  "DEPRESSION",
  "SUICIDAL_IDEATION",
  "INTIMIDATION",
  "SOCIAL_ISOLATION",
  "EXTREME_VULNERABILITY",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

/** SCREENER removed in scoring config v3 (task M.3). */
export const SIGNAL_SOURCES = ["TEXT_NLP", "SAFETY_LEXICON", "VOICE", "CONTEXT"] as const;
export const EVIDENCE_TYPES = ["TEXT_SPAN", "ACOUSTIC_EVENT", "CONTEXT_FIELD"] as const;
export const INDICATOR_STATUSES = ["ACTIVE", "CONFIRMED", "REJECTED", "ADJUSTED"] as const;
export const RISK_BANDS = ["LOW", "MODERATE", "HIGH", "CRITICAL"] as const;
export type RiskBand = (typeof RISK_BANDS)[number];
export const BAND_RANK: Record<RiskBand, number> = { LOW: 1, MODERATE: 2, HIGH: 3, CRITICAL: 4 };
export const ASSESSMENT_TRIGGERS = [
  "TEXT_MESSAGE",
  "VOICE_WINDOW",
  "CONTEXT_UPDATE",
  "INDICATOR_REVIEW",
  "CONFIG_RESCORE",
] as const;
export const CASE_STATUSES = ["NEW", "UNDER_REVIEW", "ACTION_TAKEN", "FOLLOW_UP_SCHEDULED", "CLOSED"] as const;
export const SUPPORT_TYPES = [
  "COUNSELLING",
  "LEGAL_AID",
  "MEDICAL_ASSISTANCE",
  "POLICE_INTERVENTION",
  "WITNESS_PROTECTION",
  "EMERGENCY_SUPPORT",
  "REHABILITATION_RELIEF",
  "INFORMATION",
] as const;
export const URGENCIES = ["IMMEDIATE", "WITHIN_15_MIN", "WITHIN_24_H", "WITHIN_72_H", "NONE"] as const;
export const RECOMMENDATION_STATUSES = ["PROPOSED", "APPROVED", "REJECTED", "AUTO_TRIGGERED", "SUPERSEDED"] as const;
export const REFERRAL_STATUSES = ["PENDING", "ACCEPTED", "IN_PROGRESS", "DONE", "DECLINED"] as const;
export const ALERT_LEVELS = ["CRITICAL", "HIGH"] as const;
export const ALERT_STATUSES = ["OPEN", "ACKNOWLEDGED", "RESOLVED"] as const;
export const FOLLOW_UP_STATUSES = ["SCHEDULED", "DONE", "MISSED", "CANCELLED"] as const;
/** VICTIM_SESSION is no longer written (no victim sessions); kept so older hash-chained audit entries stay valid. */
export const ACTOR_TYPES = ["USER", "VICTIM_SESSION", "API_CLIENT", "SYSTEM"] as const;
export const JOB_TYPES = ["alert.escalate", "followup.remind", "retention.purge", "rescore", "stats.rollup", "case.openCheck", "shift.sweep"] as const; // last two: task A.7

export type Channel = (typeof CHANNELS)[number];
export type AssessmentMode = (typeof ASSESSMENT_MODES)[number];
export type SignalSource = (typeof SIGNAL_SOURCES)[number];
export type SupportType = (typeof SUPPORT_TYPES)[number];
export type Urgency = (typeof URGENCIES)[number];
export type CaseStatus = (typeof CASE_STATUSES)[number];
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];
export type ActorType = (typeof ACTOR_TYPES)[number];
export type JobType = (typeof JOB_TYPES)[number];
export type IndicatorStatus = (typeof INDICATOR_STATUSES)[number];


// Staff shifts (hasini_allocation.md §2, task A.1, FR-CASE-02). India time; the night shift belongs to the date it starts.
/** The built-in shift types (supervisor portal 3.3: a supervisor can retime, rename, archive and add more). */
export const SHIFTS = ["MORNING", "EVENING", "NIGHT"] as const;
export type BuiltInShift = (typeof SHIFTS)[number];
/** A shift type's key: a built-in one or one a supervisor added (upper case, e.g. "LATE_EVENING"). */
export type Shift = string;
export const SHIFT_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,23}$/;
/** One-off rota changes: LEAVE (no shift), CHANGE (another shift), EXTRA (supervisor-added window), EXTENSION (+30/+60 min, once per shift). */
export const SHIFT_EXCEPTION_KINDS = ["LEAVE", "CHANGE", "EXTRA", "EXTENSION"] as const;
export type ShiftExceptionKind = (typeof SHIFT_EXCEPTION_KINDS)[number];
/** Roles that work shifts. */
export const SHIFT_ROLES: readonly Role[] = ["COUNSELLOR", "OPERATOR", "NHAA_SUPERVISOR"];

// Automatic allocation (hasini_allocation.md §3.1, task A.5, FR-CASE-02). The rule that decided an assignment is
// saved and shown. ONLY_ELIGIBLE: the filters left one counsellor; MANUAL: a supervisor chose (A.8).
export const ALLOCATION_RULES = [
  "ONLY_ELIGIBLE",
  "CONTINUITY",
  "EXACT_LANGUAGE",
  "FEWEST_OPEN",
  "FEWEST_HEAVY",
  "FEWEST_TODAY",
  "LONGEST_IDLE",
  "MOST_SHIFT_LEFT",
  "SAME_DISTRICT",
  "RANDOM",
  "MANUAL",
] as const;
export type AllocationRule = (typeof ALLOCATION_RULES)[number];
/** Why an assignment was made (hasini_allocation.md §3.2). */
export const ASSIGNMENT_TRIGGERS = ["NEW_CASE", "RETURNING", "ON_DUTY", "NOT_OPENED", "OFF_DUTY", "SWEEP", "MANUAL"] as const;
export type AssignmentTrigger = (typeof ASSIGNMENT_TRIGGERS)[number];
/** Why an assignment ended. */
export const ASSIGNMENT_END_REASONS = ["NOT_OPENED", "OFF_DUTY", "MANUAL", "CLOSED"] as const;
export type AssignmentEndReason = (typeof ASSIGNMENT_END_REASONS)[number];
/** Stages that count towards a counsellor's open-case limit (AL-D11). */
export const OPEN_CASE_STATUSES: readonly CaseStatus[] = ["NEW", "UNDER_REVIEW", "ACTION_TAKEN"];
/** Supervisor portal part 6: a supervisor's reason saved as a case note (assignment, flag, police escalation). */
export const CASE_NOTE_KINDS = ["ASSIGNMENT", "FLAG", "UNFLAG", "POLICE"] as const;
export type CaseNoteKind = (typeof CASE_NOTE_KINDS)[number];
