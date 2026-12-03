/**
 * Staff shifts service (task A.2, FR-CASE-02; docs/hasini_allocation.md §2, §5.1). The supervisor keeps the
 * rota; staff see and extend their own shift. Times come from the pure helpers in `times.ts`.
 * Audit entries carry ids, kinds and numbers only: never a reason text, never case text (rule 9).
 */
import mongoose, { Types } from "mongoose";
import type { MyShiftDto, MyShiftsDto, ShiftStaffItem, ShiftWindowDto, ExceptionCreate } from "@/contracts/shifts";
import { VICTIM_LANGS } from "@/contracts/interaction";
import { record } from "@/core/audit/record";
import { DutyOverride } from "@/models/duty-override";
import { assertUsableShift, shiftTimes } from "./shift-types";
import { activeConfig } from "@/core/scoring/activeConfig";
import { ApiError } from "@/lib/problem";
import { SHIFT_ROLES, ShiftException, ShiftPattern, User, type Role, type Shift, type ShiftExceptionKind } from "@/models";
import {
  MAX_EXTRA_SHIFT_MIN,
  SHIFT_TIMES,
  addDays,
  canExtend,
  coverageEnd,
  coverageFor,
  currentWindow,
  inWindDown,
  indiaDate,
  indiaMidnight,
  nextShiftStart,
  rotaWarnings,
  windowsFor,
  type ShiftExceptionInput,
  type ShiftPatternInput,
  type ShiftTimes,
  type ShiftWindow,
} from "./times";

/** Built-in value; the rota uses the active scoring config's `allocationPolicy.minCounsellorsPerHour` (AL-D4). */
export const DEFAULT_MIN_COUNSELLORS = 2;
/** How many days ahead the windows are worked out (covers "next shift" after a week end). */
const LOOKAHEAD_DAYS = 7;

// ---- Pure checks --------------------------------------------------------------------------------

/** The fields of an existing exception that a new one could clash with. */
export interface ExistingException {
  kind: ShiftExceptionKind;
  date: string;
  shift?: Shift | null;
  start?: Date | null;
  end?: Date | null;
}

/**
 * Pure: whether a supervisor's new exception may be added. LEAVE, CHANGE and EXTRA only (an EXTENSION is
 * made by the staff member). Refuses a duplicate, an EXTRA that is backwards, longer than 12 hours, does not
 * start on its date, or overlaps another EXTRA.
 */
export function checkNewException(
  input: { kind: "LEAVE" | "CHANGE" | "EXTRA"; date: string; shift?: Shift | null; start?: Date | null; end?: Date | null },
  existing: readonly ExistingException[],
): { ok: true } | { ok: false; code: "SHIFT_CONFLICT" | "VALIDATION_FAILED"; detail: string } {
  const sameDay = existing.filter((e) => e.date === input.date);
  if (input.kind === "EXTRA") {
    const { start, end } = input;
    if (!start || !end || end <= start) return { ok: false, code: "VALIDATION_FAILED", detail: "The extra shift must end after it starts" };
    if (end.getTime() - start.getTime() > MAX_EXTRA_SHIFT_MIN * 60_000) return { ok: false, code: "VALIDATION_FAILED", detail: "An extra shift can be at most 12 hours" };
    if (indiaDate(start) !== input.date) return { ok: false, code: "VALIDATION_FAILED", detail: "The extra shift must start on the date given" };
    const overlap = existing.some((e) => e.kind === "EXTRA" && e.start && e.end && e.start < end && start < e.end);
    if (overlap) return { ok: false, code: "SHIFT_CONFLICT", detail: "It overlaps another extra shift" };
    return { ok: true };
  }
  const duplicate = sameDay.some((e) => e.kind === input.kind && (e.shift ?? null) === (input.shift ?? null));
  if (duplicate) return { ok: false, code: "SHIFT_CONFLICT", detail: "The same change already exists for that date" };
  if (input.kind === "LEAVE" && sameDay.some((e) => e.kind === "LEAVE" && !e.shift)) return { ok: false, code: "SHIFT_CONFLICT", detail: "The whole date is already leave" };
  return { ok: true };
}

/** Pure: the DTO for one window. */
export function windowDto(w: ShiftWindow): ShiftWindowDto {
  return { shift: w.shift, date: w.date, start: w.start.toISOString(), end: w.end.toISOString(), extendedBy: w.extendedBy };
}

/**
 * Pure: what `GET /me/shift` returns, from the person's windows. The shift rules apply only to someone who
 * has been given a schedule (a weekly pattern, AL-D21): `enforced` = `hasPattern`.
 */
export function myShiftView(windows: readonly ShiftWindow[], isOnDuty: boolean, hasPattern: boolean, now: Date): MyShiftDto {
  const current = currentWindow(windows, now);
  const end = coverageEnd(windows, now);
  const next = nextShiftStart(windows, now);
  return {
    current: current ? windowDto(current) : null,
    coverEnd: end ? end.toISOString() : null,
    next: next ? next.toISOString() : null,
    windDown: inWindDown(windows, now),
    canExtend: canExtend(windows, now).ok,
    ended: hasPattern && isOnDuty && !current,
    hasPattern,
    enforced: hasPattern,
  };
}

/**
 * Pure: may this person switch ON duty now (task A.3, §2.3)? Only shift roles with a schedule are checked
 * (AL-D21, Hasini's decision): someone with no weekly pattern at all switches on and off as before. Someone
 * with a schedule may switch on only inside one of their windows (pattern, extra shift or extension);
 * otherwise refused with the next start.
 */
export function checkGoOnDuty(
  role: Role,
  windows: readonly ShiftWindow[],
  opts: { hasPattern: boolean; graceMin?: number },
  now: Date,
): { ok: true } | { ok: false; code: "OFF_SHIFT"; next: Date | null } {
  // Supervisor portal 3.5: supervisors may always go on duty; people with no rota as before.
  if (role === "NHAA_SUPERVISOR") return { ok: true };
  if (!(SHIFT_ROLES as readonly string[]).includes(role) || !opts.hasPattern) return { ok: true };
  if (currentWindow(windows, now)) return { ok: true };
  if (startsWithin(windows, now, opts.graceMin ?? 0)) return { ok: true };
  return { ok: false, code: "OFF_SHIFT", next: nextShiftStart(windows, now) };
}

/** Pure: whether a shift starts within the next `graceMin` minutes (the early grace, supervisor portal 3.5). */
export function startsWithin(windows: readonly ShiftWindow[], now: Date, graceMin: number): boolean {
  if (graceMin <= 0) return false;
  const t = now.getTime();
  return windows.some((w) => w.start.getTime() > t && w.start.getTime() - t <= graceMin * 60_000);
}

export const OFF_SHIFT_MESSAGE = "You're not scheduled for a shift right now. Contact your supervisor.";

/** For `PATCH /me/duty { isOnDuty: true }`: refuses outside a shift (server-side, not only in the UI). */
export async function assertMayGoOnDuty(user: { id: string; role: Role }, now = new Date()): Promise<void> {
  if (!(SHIFT_ROLES as readonly string[]).includes(user.role)) return;
  const rota = (await rotaFor([new Types.ObjectId(user.id)], now)).get(user.id)!;
  const graceMin = (await activeConfig()).allocationPolicy.earlyGraceMin;
  const check = checkGoOnDuty(user.role, rota.windows, { hasPattern: rota.hasPattern, graceMin }, now);
  if (!check.ok) throw new ApiError("OFF_SHIFT", OFF_SHIFT_MESSAGE);
}

/** Pure: a supervisor's one-off override as an extra window (it counts like a shift everywhere). */
export function overrideWindow(o: { startsAt: Date; validUntil: Date }): ShiftWindow {
  return { shift: "EXTRA", date: indiaDate(o.startsAt), start: new Date(o.startsAt), end: new Date(o.validUntil), extendedBy: 0 };
}

/** A supervisor lets someone go on duty now, for `minutes` (supervisor portal 3.5). Audited; the person is not switched on. */
export async function grantDutyOverride(supervisorId: string, userId: string, body: { minutes: number; reason: string }, now = new Date()): Promise<{ validUntil: string }> {
  if (!/^[a-f0-9]{24}$/.test(userId)) throw new ApiError("NOT_FOUND");
  const u = await User.findById(userId).select("role isActive").lean();
  if (!u || u.isActive === false) throw new ApiError("NOT_FOUND");
  if (!(SHIFT_ROLES as readonly string[]).includes(u.role)) throw new ApiError("VALIDATION_FAILED", "Only counsellors, operators and supervisors go on duty");
  const validUntil = new Date(now.getTime() + body.minutes * 60_000);
  const o = await DutyOverride.create({ userId: new Types.ObjectId(userId), grantedById: new Types.ObjectId(supervisorId), startsAt: now, validUntil, reason: body.reason });
  await record({ actorType: "USER", actorId: supervisorId, action: "staff.dutyOverride", entityType: "user", entityId: userId, metadata: { overrideId: String(o._id), minutes: body.minutes } });
  return { validUntil: validUntil.toISOString() };
}

// ---- Loading the rota ---------------------------------------------------------------------------

type Lean<T> = T & { _id: Types.ObjectId };

function toPatternInputs(rows: readonly { shift: string; weekdays: number[]; validFrom: string; validTo?: string | null }[]): ShiftPatternInput[] {
  return rows.map((r) => ({ shift: r.shift as Shift, weekdays: r.weekdays, validFrom: r.validFrom, validTo: r.validTo ?? null }));
}
function toExceptionInputs(rows: readonly { date: string; kind: string; shift?: string | null; start?: Date | null; end?: Date | null; minutes?: number | null }[]): ShiftExceptionInput[] {
  return rows.map((r) => ({ date: r.date, kind: r.kind as ShiftExceptionKind, shift: (r.shift ?? null) as Shift | null, start: r.start ?? null, end: r.end ?? null, minutes: r.minutes ?? null }));
}

/** Each person's windows from the day before `around` to `days` days after, plus whether they have a pattern. */
export async function rotaFor(
  userIds: readonly Types.ObjectId[],
  around: Date,
  days = LOOKAHEAD_DAYS,
): Promise<Map<string, { windows: ShiftWindow[]; hasPattern: boolean; planned: ShiftWindow[] }>> {
  const from = addDays(indiaDate(around), -1);
  const to = addDays(indiaDate(around), days + 1);
  // Supervisor portal 3.3: the current shift types (edited by supervisors), the same for every caller.
  const times = await shiftTimes();
  const [patterns, exceptions, overrides] = await Promise.all([
    ShiftPattern.find({ userId: { $in: userIds } }).lean(),
    ShiftException.find({ userId: { $in: userIds }, date: { $gte: from, $lte: to } }).lean(),
    // Supervisor portal 3.5: one-off overrides still running or starting soon count as extra windows.
    DutyOverride.find({ userId: { $in: userIds }, validUntil: { $gt: new Date(around.getTime() - 86_400_000) } }).lean(),
  ]);
  const out = new Map<string, { windows: ShiftWindow[]; hasPattern: boolean; planned: ShiftWindow[] }>();
  for (const id of userIds) {
    const key = String(id);
    const p = patterns.filter((x) => String(x.userId) === key);
    const e = exceptions.filter((x) => String(x.userId) === key);
    const o = overrides.filter((x) => String(x.userId) === key).map(overrideWindow);
    const planned = windowsFor(toPatternInputs(p), toExceptionInputs(e), around, days, times);
    const windows = [...planned, ...o].sort((a, b) => a.start.getTime() - b.start.getTime());
    // `planned` leaves out one-off duty overrides (supervisor portal 3.3 warnings look at the rota only).
    out.set(key, { windows, hasPattern: p.length > 0, planned });
  }
  return out;
}

// ---- Staff: own shift ---------------------------------------------------------------------------

export async function myShift(user: { id: string; isOnDuty?: boolean }, now = new Date()): Promise<MyShiftDto> {
  const id = new Types.ObjectId(user.id);
  const rota = (await rotaFor([id], now)).get(user.id)!;
  return myShiftView(rota.windows, user.isOnDuty === true, rota.hasPattern, now);
}

/** Extend once, in the last 30 minutes, by 30 or 60 minutes (§2.2). */
/** Pure (supervisor portal 3.3): my shifts that have not ended, up to `until`, oldest first. */
export function upcomingShifts(windows: readonly ShiftWindow[], now: Date, until: Date): ShiftWindowDto[] {
  return windows.filter((w) => w.end > now && w.start < until).sort((a, b) => a.start.getTime() - b.start.getTime()).map(windowDto);
}

const MY_SHIFTS_DAYS = 14;

/** GET /me/shifts (supervisor portal 3.3): my shifts and leave for the next two weeks. */
export async function myShifts(user: { id: string }, now = new Date()): Promise<MyShiftsDto> {
  const id = new Types.ObjectId(user.id);
  const r = (await rotaFor([id], now, MY_SHIFTS_DAYS)).get(user.id)!;
  const today = indiaDate(now);
  const leave = await ShiftException.find({ userId: id, kind: "LEAVE", date: { $gte: today, $lte: addDays(today, MY_SHIFTS_DAYS) } }).sort({ date: 1 }).lean();
  return {
    hasPattern: r.hasPattern,
    items: upcomingShifts(r.windows, now, new Date(now.getTime() + MY_SHIFTS_DAYS * 86_400_000)),
    leave: leave.map((l) => ({ date: l.date, shift: l.shift ?? null })),
  };
}

export async function extendMyShift(user: { id: string; isOnDuty?: boolean }, body: { minutes: 30 | 60; reason: string }, now = new Date()): Promise<MyShiftDto> {
  const id = new Types.ObjectId(user.id);
  const rota = (await rotaFor([id], now)).get(user.id)!;
  const allowed = canExtend(rota.windows, now);
  if (!allowed.ok) throw new ApiError("EXTEND_NOT_ALLOWED", "You can extend once, in the last 30 minutes of your shift");
  try {
    await ShiftException.create({ userId: id, date: allowed.date, kind: "EXTENSION", shift: allowed.shift, minutes: body.minutes, reason: body.reason, createdById: id });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw new ApiError("EXTEND_NOT_ALLOWED", "This shift has already been extended");
    throw err;
  }
  await record({ actorType: "USER", actorId: user.id, action: "shift.extend", entityType: "user", entityId: user.id, metadata: { date: allowed.date, shift: allowed.shift, minutes: body.minutes } });
  return myShift(user, now);
}

// ---- Supervisor: rota ---------------------------------------------------------------------------

async function shiftWorker(userId: string) {
  const u = await User.findById(userId).select("role isActive").lean();
  if (!u || !u.isActive || !(SHIFT_ROLES as readonly string[]).includes(u.role)) {
    throw new ApiError("VALIDATION_FAILED", "Shifts are only for active counsellors, operators and supervisors");
  }
  return u;
}

export async function listPatterns(userId?: string) {
  const rows = await ShiftPattern.find(userId ? { userId } : {}).sort({ userId: 1, validFrom: 1 }).lean();
  return { items: rows.map((r) => ({ id: String(r._id), userId: String(r.userId), shift: r.shift, weekdays: r.weekdays, validFrom: r.validFrom, validTo: r.validTo ?? null })) };
}

/** Replaces the person's weekly pattern (§5.1). */
export async function putPatterns(supervisorId: string, userId: string, patterns: readonly { shift: Shift; weekdays: number[]; validFrom: string; validTo?: string | null }[]) {
  await shiftWorker(userId);
  const uid = new Types.ObjectId(userId);
  // An archived shift type cannot be given to anyone new; someone who already has it may keep it.
  const had = new Set((await ShiftPattern.find({ userId: uid }).select("shift").lean()).map((p) => p.shift));
  for (const p of patterns) if (!had.has(p.shift)) await assertUsableShift(p.shift);
  await ShiftPattern.deleteMany({ userId: uid });
  if (patterns.length) {
    await ShiftPattern.insertMany(
      patterns.map((p) => ({ userId: uid, shift: p.shift, weekdays: [...new Set(p.weekdays)].sort(), validFrom: p.validFrom, validTo: p.validTo ?? undefined, createdById: supervisorId })),
    );
  }
  await record({ actorType: "USER", actorId: supervisorId, action: "shift.pattern.set", entityType: "user", entityId: userId, metadata: { patterns: patterns.length } });
  return listPatterns(userId);
}

// ---- Supervisor portal 3.3: copy last week ----------------------------------------------------------

interface CopyRow extends ExistingException {
  userId: string;
  kind: "LEAVE" | "CHANGE" | "EXTRA";
  reason?: string | null;
}

/**
 * Pure: the week before `weekStart` moved forward 7 days. Extensions are left out (staff add those themselves);
 * anything that would clash with what is already planned for that person, or with another copied row, is skipped.
 */
export function copyWeekPlan(
  source: readonly (ExistingException & { userId: string; reason?: string | null })[],
  existing: readonly (ExistingException & { userId: string })[],
  weekStart: string,
): { copy: CopyRow[]; skipped: number } {
  const from = addDays(weekStart, -7);
  const week = source.filter((r) => r.date >= from && r.date < weekStart && r.kind !== "EXTENSION");
  const copy: CopyRow[] = [];
  let skipped = 0;
  for (const r of week) {
    const moved: CopyRow = {
      userId: r.userId,
      kind: r.kind as CopyRow["kind"],
      date: addDays(r.date, 7),
      shift: r.shift ?? null,
      start: r.start ? new Date(r.start.getTime() + 7 * 86_400_000) : null,
      end: r.end ? new Date(r.end.getTime() + 7 * 86_400_000) : null,
      reason: r.reason ?? null,
    };
    const theirs = [...existing.filter((e) => e.userId === r.userId), ...copy.filter((c) => c.userId === r.userId)];
    if (checkNewException(moved, theirs).ok) copy.push(moved);
    else skipped++;
  }
  return { copy, skipped };
}

export async function copyLastWeek(supervisorId: string, weekStart: string): Promise<{ copied: number; skipped: number }> {
  const rows = await ShiftException.find({ date: { $gte: addDays(weekStart, -8), $lte: addDays(weekStart, 7) } }).lean();
  const plain = rows.map((r) => ({ userId: String(r.userId), kind: r.kind as ShiftExceptionKind, date: r.date, shift: r.shift ?? null, start: r.start ?? null, end: r.end ?? null, reason: r.reason ?? null }));
  // Only people who still work shifts.
  const workers = new Set((await User.find({ _id: { $in: [...new Set(plain.map((p) => p.userId))] }, role: { $in: SHIFT_ROLES }, isActive: true }).select("_id").lean()).map((u) => String(u._id)));
  const { copy, skipped } = copyWeekPlan(
    plain.filter((p) => p.date < weekStart && workers.has(p.userId)),
    plain.filter((p) => p.date >= addDays(weekStart, -1)),
    weekStart,
  );
  if (copy.length) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await ShiftException.insertMany(
          copy.map((c) => ({ userId: c.userId, date: c.date, kind: c.kind, shift: c.shift ?? undefined, start: c.start ?? undefined, end: c.end ?? undefined, reason: c.reason ?? undefined, createdById: supervisorId })),
          { session },
        );
      });
    } finally {
      await session.endSession();
    }
  }
  await record({ actorType: "USER", actorId: supervisorId, action: "shift.copyWeek", entityType: "rota", entityId: weekStart, metadata: { copied: copy.length, skipped } });
  return { copied: copy.length, skipped };
}

export async function listExceptions(q: { from: string; to: string; userId?: string }) {
  const rows = await ShiftException.find({ date: { $gte: q.from, $lte: q.to }, ...(q.userId ? { userId: q.userId } : {}) }).sort({ date: 1 }).lean();
  return {
    items: rows.map((r) => ({
      id: String(r._id),
      userId: String(r.userId),
      date: r.date,
      kind: r.kind,
      shift: r.shift ?? null,
      start: r.start ? r.start.toISOString() : null,
      end: r.end ? r.end.toISOString() : null,
      minutes: r.minutes ?? null,
      reason: r.reason ?? null,
    })),
  };
}

export async function createException(supervisorId: string, body: ExceptionCreate) {
  await shiftWorker(body.userId);
  if ("shift" in body && body.shift) await assertUsableShift(body.shift);
  const start = body.kind === "EXTRA" ? new Date(body.start) : null;
  const end = body.kind === "EXTRA" ? new Date(body.end) : null;
  const existing = (await ShiftException.find({ userId: body.userId, date: { $gte: addDays(body.date, -1), $lte: addDays(body.date, 1) } }).lean()) as Lean<ExistingException>[];
  const check = checkNewException({ kind: body.kind, date: body.date, shift: "shift" in body ? (body.shift ?? null) : null, start, end }, existing);
  if (!check.ok) throw new ApiError(check.code, check.detail);
  const doc = await ShiftException.create({
    userId: body.userId,
    date: body.date,
    kind: body.kind,
    shift: "shift" in body ? body.shift : undefined,
    start: start ?? undefined,
    end: end ?? undefined,
    reason: body.kind === "EXTRA" ? body.reason : undefined,
    createdById: supervisorId,
  });
  // An extra shift is audited as its own action (task: "This writes an audit entry").
  await record({
    actorType: "USER",
    actorId: supervisorId,
    action: body.kind === "EXTRA" ? "shift.extra" : "shift.exception",
    entityType: "user",
    entityId: body.userId,
    metadata: { exceptionId: String(doc._id), kind: body.kind, date: body.date },
  });
  return (await listExceptions({ from: body.date, to: body.date, userId: body.userId })).items.find((i) => i.id === String(doc._id))!;
}

export async function deleteException(supervisorId: string, id: string): Promise<void> {
  if (!Types.ObjectId.isValid(id)) throw new ApiError("NOT_FOUND");
  const doc = await ShiftException.findByIdAndDelete(id).lean();
  if (!doc) throw new ApiError("NOT_FOUND");
  await record({ actorType: "USER", actorId: supervisorId, action: "shift.exception.delete", entityType: "user", entityId: String(doc.userId), metadata: { exceptionId: id, kind: doc.kind, date: doc.date } });
}

// ---- Supervisor portal 3.3: swap two people's shifts for one date ---------------------------------

export type SwapItem = { kind: "CHANGE"; shift: Shift } | { kind: "LEAVE" };

/** Pure: the shifts someone works on a date, from their patterns and changes (extra shifts left out). */
export function shiftsOn(patterns: readonly ShiftPatternInput[], exceptions: readonly ShiftExceptionInput[], date: string, times: ShiftTimes = SHIFT_TIMES): Shift[] {
  const noon = new Date(indiaMidnight(date).getTime() + 12 * 3_600_000);
  return [...new Set(windowsFor(patterns, exceptions, noon, 0, times).filter((w) => w.date === date && w.shift !== "EXTRA").map((w) => w.shift as Shift))];
}

/**
 * Pure: each person takes the other's shifts that day. Someone who takes over a day off gets whole-day leave.
 * Stored as ordinary single-day changes, so duty, allocation and coverage need no new rule.
 */
export function swapPlan(a: readonly Shift[], b: readonly Shift[]): { ok: true; forA: SwapItem[]; forB: SwapItem[] } | { ok: false; detail: string } {
  if (!a.length && !b.length) return { ok: false, detail: "Neither person has a shift that day" };
  if (a.length === b.length && a.every((s) => b.includes(s))) return { ok: false, detail: "They already work the same shifts that day" };
  const take = (other: readonly Shift[]): SwapItem[] => (other.length ? other.map((shift) => ({ kind: "CHANGE" as const, shift })) : [{ kind: "LEAVE" as const }]);
  return { ok: true, forA: take(b), forB: take(a) };
}

export async function swapShifts(supervisorId: string, body: { userA: string; userB: string; date: string; reason: string }): Promise<{ forA: SwapItem[]; forB: SwapItem[] }> {
  if (body.userA === body.userB) throw new ApiError("VALIDATION_FAILED", "Choose two different people");
  const [a, b] = await Promise.all([shiftWorker(body.userA), shiftWorker(body.userB)]);
  if (a.role !== b.role) throw new ApiError("VALIDATION_FAILED", "Shifts can only be swapped between people with the same role");
  const ids = [new Types.ObjectId(body.userA), new Types.ObjectId(body.userB)] as const;
  const times = await shiftTimes();
  const [patterns, exceptions] = await Promise.all([
    ShiftPattern.find({ userId: { $in: ids } }).lean(),
    ShiftException.find({ userId: { $in: ids }, date: { $gte: addDays(body.date, -1), $lte: body.date } }).lean(),
  ]);
  if (exceptions.some((e) => e.date === body.date && (e.kind === "CHANGE" || e.kind === "LEAVE"))) {
    throw new ApiError("SHIFT_CONFLICT", "Remove the leave or change already on that date first");
  }
  const of = (id: Types.ObjectId) =>
    shiftsOn(toPatternInputs(patterns.filter((p) => String(p.userId) === String(id))), toExceptionInputs(exceptions.filter((e) => String(e.userId) === String(id))), body.date, times);
  const plan = swapPlan(of(ids[0]), of(ids[1]));
  if (!plan.ok) throw new ApiError("VALIDATION_FAILED", plan.detail);
  const row = (userId: Types.ObjectId) => (i: SwapItem) => ({ userId, date: body.date, kind: i.kind, shift: i.kind === "CHANGE" ? i.shift : undefined, reason: body.reason, createdById: supervisorId });
  const docs = [...plan.forA.map(row(ids[0])), ...plan.forB.map(row(ids[1]))];
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await ShiftException.insertMany(docs, { session });
    });
  } finally {
    await session.endSession();
  }
  await record({ actorType: "USER", actorId: supervisorId, action: "shift.swap", entityType: "user", entityId: body.userA, metadata: { otherUserId: body.userB, date: body.date } });
  return { forA: plan.forA, forB: plan.forB };
}

// ---- Supervisor: who is planned, and the coverage strip -----------------------------------------

async function shiftPeople() {
  return User.find({ role: { $in: SHIFT_ROLES }, isActive: true }).select("name role languages team isOnDuty").sort({ role: 1, name: 1 }).lean();
}

export async function shiftStaff(now = new Date()): Promise<{ items: ShiftStaffItem[] }> {
  const people = await shiftPeople();
  // Supervisor portal 3.3: warnings over the next two weeks.
  const rota = await rotaFor(people.map((p) => p._id), now, WARNING_DAYS);
  const until = new Date(now.getTime() + WARNING_DAYS * 86_400_000);
  return {
    items: people.map((p) => {
      const r = rota.get(String(p._id))!;
      const cur = currentWindow(r.windows, now);
      return { id: String(p._id), name: p.name, role: p.role as Role, languages: p.languages ?? [], team: p.team ?? null, isOnDuty: p.isOnDuty === true, current: cur ? windowDto(cur) : null, hasPattern: r.hasPattern, warnings: rotaWarnings(r.planned, now, until) };
    }),
  };
}

const WARNING_DAYS = 14;

/** The 24 India-time hours of a date (§2.4). */
export async function coverage(date: string) {
  const people = await shiftPeople();
  const around = new Date(indiaMidnight(date).getTime() + 12 * 3_600_000);
  const rota = await rotaFor(people.map((p) => p._id), around, 1);
  const hours = coverageFor(
    people.map((p) => ({ role: p.role as Role, languages: p.languages ?? [], windows: rota.get(String(p._id))!.windows })),
    date,
    { minCounsellors: (await activeConfig()).allocationPolicy.minCounsellorsPerHour, languages: VICTIM_LANGS },
  );
  return { date, hours };
}
