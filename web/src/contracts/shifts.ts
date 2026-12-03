/**
 * Staff shifts API contracts (task A.2, FR-CASE-02; docs/hasini_allocation.md §5.1, API_CONTRACTS §5.1a).
 * Times are ISO instants; dates are India dates "YYYY-MM-DD"; reasons are staff wording, never case text.
 */
import { z } from "zod";
import { SHIFT_KEY_PATTERN } from "@/models/enums";
import { ObjectIdStr, Role } from "./common";
import { VICTIM_LANGS } from "./interaction";

export const IndiaDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date YYYY-MM-DD");
/** A shift type key (supervisor portal 3.3: built-in or added by a supervisor; checked against the shift types on write). */
export const Shift = z.string().regex(SHIFT_KEY_PATTERN, "unknown shift");
const Reason = z.string().trim().min(5, "give a reason of at least 5 characters").max(200);

export const ShiftWindowDto = z.object({
  shift: z.union([Shift, z.literal("EXTRA")]),
  date: IndiaDate,
  start: z.string(),
  end: z.string(),
  extendedBy: z.number(),
});
export type ShiftWindowDto = z.infer<typeof ShiftWindowDto>;

/** GET /me/shift */
export const MyShiftDto = z.object({
  current: ShiftWindowDto.nullable(),
  /** end of continuous cover (handovers count as one), when on shift */
  coverEnd: z.string().nullable(),
  next: z.string().nullable(),
  windDown: z.boolean(),
  canExtend: z.boolean(),
  /** on duty but no longer inside a shift: "Your shift has ended" */
  ended: z.boolean(),
  hasPattern: z.boolean(),
  /** false for someone with no weekly pattern (AL-D21): their switch is not limited by shifts */
  enforced: z.boolean(),
});
export type MyShiftDto = z.infer<typeof MyShiftDto>;

/** POST /me/shift/extend */
export const ExtendRequest = z.object({ minutes: z.union([z.literal(30), z.literal(60)]), reason: Reason });

export const ShiftPatternItem = z
  .object({
    shift: Shift,
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    validFrom: IndiaDate,
    validTo: IndiaDate.nullable().optional(),
  })
  .refine((p) => !p.validTo || p.validTo >= p.validFrom, { message: "validTo must not be before validFrom" });

/** PUT /shifts/patterns/{userId}: replaces the person's weekly pattern */
export const PutPatternsRequest = z.object({ patterns: z.array(ShiftPatternItem).max(21) });
export const PatternsQuery = z.object({ userId: ObjectIdStr.optional() });

/** POST /shifts/exceptions (EXTENSION is made through /me/shift/extend only) */
export const ExceptionCreate = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("LEAVE"), userId: ObjectIdStr, date: IndiaDate, shift: Shift.optional() }),
  z.object({ kind: z.literal("CHANGE"), userId: ObjectIdStr, date: IndiaDate, shift: Shift }),
  z.object({ kind: z.literal("EXTRA"), userId: ObjectIdStr, date: IndiaDate, start: z.iso.datetime({ offset: true }), end: z.iso.datetime({ offset: true }), reason: Reason }),
]);
export type ExceptionCreate = z.infer<typeof ExceptionCreate>;
export const ExceptionsQuery = z.object({ from: IndiaDate, to: IndiaDate, userId: ObjectIdStr.optional() });

export const CoverageQuery = z.object({ date: IndiaDate });

/** GET /shifts/staff: the people the supervisor plans for */
export const ShiftStaffItem = z.object({
  id: z.string(),
  name: z.string(),
  role: Role,
  languages: z.array(z.string()),
  /** supervisor portal part 5 */
  team: z.string().nullable(),
  isOnDuty: z.boolean(),
  current: ShiftWindowDto.nullable(),
  hasPattern: z.boolean(),
  /** supervisor portal 3.3: overlapping shifts or too little rest in the next two weeks */
  warnings: z.array(z.object({ kind: z.enum(["OVERLAP", "SHORT_REST"]), date: IndiaDate })),
});
export type ShiftStaffItem = z.infer<typeof ShiftStaffItem>;

// ---- Task A.8: assignment (hasini_allocation.md §3.5, §5.2) ----

/** POST /cases/{id}/assign: a supervisor assigns (an id) or unassigns (null). */
/** Supervisor portal part 6: a manual (re)assignment needs a reason (saved as an encrypted case note). */
export const AssignRequest = z.object({ counsellorId: ObjectIdStr.nullable(), reason: z.string().trim().min(5, "give a reason of at least 5 characters").max(500) });

/** GET /cases/{id}/assignment: who holds the case and why; the options only for a supervisor. */
export const AssignmentViewDto = z.object({
  assignedTo: z.object({ id: z.string(), name: z.string() }).nullable(),
  rule: z.string().nullable(),
  tiedBefore: z.number().nullable(),
  languageMatch: z.enum(["EXACT", "FALLBACK"]).nullable(),
  manual: z.boolean(),
  byName: z.string().nullable(),
  at: z.string().nullable(),
  waitingReason: z.string().nullable(),
  canAssign: z.boolean(),
  options: z.array(z.object({ id: z.string(), name: z.string(), isOnDuty: z.boolean(), languages: z.array(z.string()), openCases: z.number() })),
});
export type AssignmentViewDto = z.infer<typeof AssignmentViewDto>;

/** GET /cases/unassigned (supervisors only, FR-CASE-02): the safety-net list of open cases with no counsellor. */
export const UnassignedQuery = z.object({
  limit: z.coerce.number().int().min(0).max(100).default(100),
});

export const UnassignedListDto = z.object({
  /** Every open case with no counsellor */
  total: z.number(),
  /** How many of them have waited longer than `alertMin` */
  overdue: z.number(),
  alertMin: z.number(),
  items: z.array(
    z.object({
      id: z.string(),
      docketNumber: z.string(),
      band: z.string().nullable(),
      createdAt: z.string(),
      waitingSince: z.string(),
      waitingMin: z.number(),
      overdue: z.boolean(),
      reason: z.string().nullable(),
      held: z.boolean(),
    }),
  ),
  counsellors: z.array(z.object({ id: z.string(), name: z.string(), isOnDuty: z.boolean(), languages: z.array(z.string()), openCases: z.number() })),
});
export type UnassignedListDto = z.infer<typeof UnassignedListDto>;

/** POST /shifts/duty-override (supervisor portal 3.5): let this person go on duty now, for this long. */
export const DutyOverrideRequest = z.object({
  userId: ObjectIdStr,
  minutes: z.number().int().min(15).max(720).default(240),
  reason: Reason,
});

/** Shift types (supervisor portal 3.3). Times are "HH:MM" India time; an end at or before the start is the next day. */
const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM (24-hour)");
export const ShiftTypeCreate = z.object({ name: z.string().trim().min(2).max(40), start: HHMM, end: HHMM });
export const ShiftTypePatch = z
  .object({ name: z.string().trim().min(2).max(40).optional(), start: HHMM.optional(), end: HHMM.optional(), isArchived: z.boolean().optional() })
  .refine((b) => Object.keys(b).length > 0, { message: "nothing to change" });

/** POST /shifts/swap (supervisor portal 3.3): two people with the same role swap their shifts for one date. */
export const SwapRequest = z.object({ userA: ObjectIdStr, userB: ObjectIdStr, date: IndiaDate, reason: Reason });

/** POST /shifts/exceptions/copy-week (supervisor portal 3.3): copy the week before `weekStart` into it. */
export const CopyWeekRequest = z.object({ weekStart: IndiaDate });

/** GET /me/shifts (supervisor portal 3.3): my shifts and leave for the next two weeks. */
export const MyShiftsDto = z.object({
  hasPattern: z.boolean(),
  items: z.array(ShiftWindowDto),
  leave: z.array(z.object({ date: IndiaDate, shift: Shift.nullable() })),
});
export type MyShiftsDto = z.infer<typeof MyShiftsDto>;

// ---- Supervisor portal part 7: allocation settings and reports ----
const openWithin = z.number().int().min(30).max(86_400);
/** The whole allocation policy (same bounds as the scoring config; the band order is checked by validateConfig). */
export const AllocationSettingsRequest = z.object({
  maxOpenCases: z.number().int().min(1).max(50),
  windDownMin: z.number().int().min(0).max(120),
  minCounsellorsPerHour: z.number().int().min(1).max(50),
  earlyGraceMin: z.number().int().min(0).max(60),
  fallbackLanguages: z.array(z.enum(VICTIM_LANGS)).min(1),
  openWithinSec: z.object({ CRITICAL: openWithin, HIGH: openWithin, MODERATE: openWithin, LOW: openWithin, NONE: openWithin }),
});
export const ReportQuery = z.object({ from: IndiaDate.optional(), to: IndiaDate.optional() });
