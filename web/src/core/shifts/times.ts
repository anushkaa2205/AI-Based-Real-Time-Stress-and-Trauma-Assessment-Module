/**
 * Staff shift times (task A.1, FR-CASE-02; docs/hasini_allocation.md §2). Pure: no database, no clock.
 * Every function takes `now` (or a date) as an argument.
 *
 * India has no daylight saving, so India time is always UTC+05:30. A fixed offset is exact here, and
 * no timezone library is needed. Dates are India dates written "YYYY-MM-DD".
 *
 * Shifts (minutes after India midnight of the date the shift STARTS). Built-in defaults:
 *   MORNING 06:00–14:30, EVENING 14:00–22:30, NIGHT 22:00–06:30 next day (the 30-minute overlaps are the handover).
 * Supervisor portal 3.3: a supervisor can retime, rename, archive and add shift types; the functions below take the
 * current times as `times` (built-in defaults when left out). An end after midnight is stored as endMin > 1440.
 */
import type { Role, Shift, ShiftExceptionKind } from "@/models/enums";

export const INDIA_OFFSET_MIN = 330;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** Shift type key → start and end, in minutes after India midnight of the start date (end > 1440: the next day). */
export type ShiftTimes = Record<Shift, { startMin: number; endMin: number }>;

export const SHIFT_TIMES: ShiftTimes = {
  MORNING: { startMin: 6 * 60, endMin: 14 * 60 + 30 },
  EVENING: { startMin: 14 * 60, endMin: 22 * 60 + 30 },
  NIGHT: { startMin: 22 * 60, endMin: 30 * 60 + 30 }, // 06:30 the next day
};

/** The last minutes of a shift in which no new cases are given (wind-down) and an extension is allowed. */
export const WIND_DOWN_MIN = 30;
export const EXTENSION_MINUTES = [30, 60] as const;
export const MAX_EXTRA_SHIFT_MIN = 12 * 60;

export interface ShiftPatternInput {
  shift: Shift;
  /** 0 = Sunday … 6 = Saturday, of the date the shift starts */
  weekdays: readonly number[];
  validFrom: string;
  validTo?: string | null;
}

export interface ShiftExceptionInput {
  date: string;
  kind: ShiftExceptionKind;
  /** CHANGE: the shift worked instead; EXTENSION: the shift extended; LEAVE: only that shift (empty = the whole date) */
  shift?: Shift | null;
  /** EXTRA only */
  start?: Date | null;
  end?: Date | null;
  /** EXTENSION only: 30 or 60 */
  minutes?: number | null;
}

export interface ShiftWindow {
  shift: Shift | "EXTRA";
  /** India date the window starts on */
  date: string;
  start: Date;
  end: Date;
  /** minutes added by an extension */
  extendedBy: number;
}

// ---- India dates -------------------------------------------------------------------------------

/** The India date ("YYYY-MM-DD") of an instant. */
export function indiaDate(at: Date): string {
  return new Date(at.getTime() + INDIA_OFFSET_MIN * MIN).toISOString().slice(0, 10);
}

/** The instant of 00:00 India time on a date. */
export function indiaMidnight(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - INDIA_OFFSET_MIN * MIN);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

/** The start and end of one shift on a date. */
export function shiftWindow(shift: Shift, date: string, times: ShiftTimes = SHIFT_TIMES): { start: Date; end: Date } {
  const midnight = indiaMidnight(date).getTime();
  const t = times[shift] ?? SHIFT_TIMES[shift];
  if (!t) throw new Error(`unknown shift type ${shift}`);
  return { start: new Date(midnight + t.startMin * MIN), end: new Date(midnight + t.endMin * MIN) };
}

// ---- Effective windows -------------------------------------------------------------------------

/** Shift keys in start-time order (unknown keys last, so a removed type never breaks a rota). */
function ordered(keys: Iterable<Shift>, times: ShiftTimes): Shift[] {
  return [...new Set(keys)].filter((k) => times[k] ?? SHIFT_TIMES[k]).sort((a, b) => (times[a] ?? SHIFT_TIMES[a])!.startMin - (times[b] ?? SHIFT_TIMES[b])!.startMin || (a < b ? -1 : 1));
}

function plannedShifts(patterns: readonly ShiftPatternInput[], date: string, times: ShiftTimes): Shift[] {
  const day = weekdayOf(date);
  const found = new Set<Shift>();
  for (const p of patterns) {
    if (p.validFrom > date) continue;
    if (p.validTo && p.validTo < date) continue;
    if (p.weekdays.includes(day)) found.add(p.shift);
  }
  return ordered(found, times);
}

/**
 * The windows someone works on each date from `around − 1 day` to `around + days`, after leave,
 * changes, extra shifts and extensions. Sorted by start. Overlapping windows are kept separate
 * (each keeps its shift and date, which an extension needs); `coverageEnd` treats them as one.
 */
export function windowsFor(patterns: readonly ShiftPatternInput[], exceptions: readonly ShiftExceptionInput[], around: Date, days = 2, times: ShiftTimes = SHIFT_TIMES): ShiftWindow[] {
  const first = addDays(indiaDate(around), -1);
  const out: ShiftWindow[] = [];
  for (let i = 0; i <= days + 1; i++) {
    const date = addDays(first, i);
    const ex = exceptions.filter((e) => e.date === date);
    let shifts = plannedShifts(patterns, date, times);
    const changes = ex.filter((e) => e.kind === "CHANGE" && e.shift);
    if (changes.length) shifts = ordered(changes.map((c) => c.shift!), times);
    for (const leave of ex.filter((e) => e.kind === "LEAVE")) shifts = leave.shift ? shifts.filter((s) => s !== leave.shift) : [];
    for (const shift of shifts) {
      const w = shiftWindow(shift, date, times);
      const ext = ex.find((e) => e.kind === "EXTENSION" && e.shift === shift);
      const extendedBy = ext?.minutes && (EXTENSION_MINUTES as readonly number[]).includes(ext.minutes) ? ext.minutes : 0;
      out.push({ shift, date, start: w.start, end: new Date(w.end.getTime() + extendedBy * MIN), extendedBy });
    }
    for (const extra of ex.filter((e) => e.kind === "EXTRA" && e.start && e.end)) {
      const start = extra.start!;
      const end = extra.end!;
      if (end > start && end.getTime() - start.getTime() <= MAX_EXTRA_SHIFT_MIN * MIN) out.push({ shift: "EXTRA", date, start, end, extendedBy: 0 });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime() || a.end.getTime() - b.end.getTime());
}

// ---- Questions about now -----------------------------------------------------------------------

/** The window containing `now` that ends last (start inclusive, end exclusive), or null. */
export function currentWindow(windows: readonly ShiftWindow[], now: Date): ShiftWindow | null {
  let best: ShiftWindow | null = null;
  for (const w of windows) if (w.start <= now && now < w.end && (!best || w.end > best.end)) best = w;
  return best;
}

export function isWithinShift(windows: readonly ShiftWindow[], now: Date): boolean {
  return currentWindow(windows, now) !== null;
}

/** When the person's continuous cover from `now` ends (back-to-back or overlapping windows count as one), or null if not on shift. */
export function coverageEnd(windows: readonly ShiftWindow[], now: Date): Date | null {
  if (!isWithinShift(windows, now)) return null;
  let end = now;
  for (let changed = true; changed; ) {
    changed = false;
    for (const w of windows) if (w.start <= end && w.end > end) {
      end = w.end;
      changed = true;
    }
  }
  return end;
}

/** Whole minutes left of continuous cover, or null if not on shift. */
export function minutesLeftInShift(windows: readonly ShiftWindow[], now: Date): number | null {
  const end = coverageEnd(windows, now);
  return end ? Math.floor((end.getTime() - now.getTime()) / MIN) : null;
}

/** The next time a window starts after `now` while not on shift, or null if none is planned in the windows given. */
export function nextShiftStart(windows: readonly ShiftWindow[], now: Date): Date | null {
  const end = coverageEnd(windows, now) ?? now;
  const next = windows.find((w) => w.start >= end);
  return next ? next.start : null;
}

/** In the last `windDownMin` minutes of continuous cover: no new cases. */
export function inWindDown(windows: readonly ShiftWindow[], now: Date, windDownMin = WIND_DOWN_MIN): boolean {
  const left = minutesLeftInShift(windows, now);
  return left !== null && left < windDownMin;
}

/**
 * Whether the person may extend now: in the last 30 minutes of continuous cover, the window that
 * ends it is a regular shift (not an extra shift), and that shift has not been extended yet.
 */
export function canExtend(windows: readonly ShiftWindow[], now: Date, windDownMin = WIND_DOWN_MIN): { ok: true; date: string; shift: Shift } | { ok: false } {
  const end = coverageEnd(windows, now);
  if (!end || end.getTime() - now.getTime() > windDownMin * MIN) return { ok: false };
  const last = windows.find((w) => w.end.getTime() === end.getTime());
  if (!last || last.shift === "EXTRA" || last.extendedBy > 0) return { ok: false };
  return { ok: true, date: last.date, shift: last.shift };
}

// ---- Coverage (supervisor view) ----------------------------------------------------------------

export interface CoveragePerson {
  role: Role;
  languages: readonly string[];
  windows: readonly ShiftWindow[];
}

export type CoverageGap = { kind: "FEW_COUNSELLORS"; have: number; need: number } | { kind: "LANGUAGE"; language: string } | { kind: "NO_SUPERVISOR" };

export interface CoverageHour {
  hour: number;
  counsellors: number;
  operators: number;
  supervisors: number;
  languages: Record<string, number>;
  gaps: CoverageGap[];
}

/** Counted for an hour when scheduled for at least half of it (so both sides of a handover count). */
function coversHour(windows: readonly ShiftWindow[], from: number, to: number): boolean {
  let covered = 0;
  for (const w of windows) covered += Math.max(0, Math.min(w.end.getTime(), to) - Math.max(w.start.getTime(), from));
  return covered >= 30 * MIN;
}

/** The 24 India-time hours of a date, with gaps marked (§2.4). */
export function coverageFor(people: readonly CoveragePerson[], date: string, opts: { minCounsellors: number; languages: readonly string[] }): CoverageHour[] {
  const midnight = indiaMidnight(date).getTime();
  return Array.from({ length: 24 }, (_, hour) => {
    const from = midnight + hour * 60 * MIN;
    const present = people.filter((p) => coversHour(p.windows, from, from + 60 * MIN));
    const counsellors = present.filter((p) => p.role === "COUNSELLOR");
    const languages = Object.fromEntries(opts.languages.map((l) => [l, counsellors.filter((c) => c.languages.includes(l)).length]));
    const supervisors = present.filter((p) => p.role === "NHAA_SUPERVISOR").length;
    const gaps: CoverageGap[] = [];
    if (counsellors.length < opts.minCounsellors) gaps.push({ kind: "FEW_COUNSELLORS", have: counsellors.length, need: opts.minCounsellors });
    for (const l of opts.languages) if (languages[l] === 0) gaps.push({ kind: "LANGUAGE", language: l });
    if (supervisors === 0) gaps.push({ kind: "NO_SUPERVISOR" });
    return { hour, counsellors: counsellors.length, operators: present.filter((p) => p.role === "OPERATOR").length, supervisors, languages, gaps };
  });
}

// ---- Supervisor portal 3.3: rota warnings ---------------------------------------------------------

/** Shifts may overlap by the handover; more than that is two shifts at once. */
export const HANDOVER_MIN = 30;
/** Less rest than this between two shifts (e.g. night then morning, or two shifts back to back) is flagged. */
export const MIN_REST_MIN = 8 * 60;

export type RotaWarningKind = "OVERLAP" | "SHORT_REST";
export interface RotaWarning {
  kind: RotaWarningKind;
  /** India date of the later shift */
  date: string;
}

/**
 * Pure: warnings for one person's planned windows, for shifts starting in [from, to). Warnings only: the supervisor
 * may still save the rota (an agreed double shift is allowed).
 */
export function rotaWarnings(windows: readonly ShiftWindow[], from: Date, to: Date): RotaWarning[] {
  const sorted = [...windows].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: RotaWarning[] = [];
  const seen = new Set<string>();
  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i]!;
    if (next.start < from || next.start >= to) continue;
    // Compare with the latest end so far, so a long shift that covers a short one is still seen.
    const end = Math.max(...sorted.slice(0, i).map((w) => w.end.getTime()));
    const gapMin = (next.start.getTime() - end) / MIN;
    const kind: RotaWarningKind | null = gapMin < -HANDOVER_MIN ? "OVERLAP" : gapMin < MIN_REST_MIN ? "SHORT_REST" : null;
    if (!kind || seen.has(kind + next.date)) continue;
    seen.add(kind + next.date);
    out.push({ kind, date: next.date });
  }
  return out;
}
