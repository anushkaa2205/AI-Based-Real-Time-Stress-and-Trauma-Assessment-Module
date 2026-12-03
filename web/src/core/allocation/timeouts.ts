/**
 * Time rules for allocation (task A.7, FR-CASE-02; docs/hasini_allocation.md §2.3, §3.3). Pure: `now` is passed in.
 *
 * - Not opened in time (AL-D2): the assigned counsellor must open the case within a limit set by its band;
 *   otherwise it goes to the next best counsellor. A supervisor's manual assignment is never undone by this (AL-D13).
 * - End of shift (supervisor portal 3.5): nobody is switched off automatically; see shiftEndedAt.
 */
import type { RiskBand } from "@/models/enums";
import { isWithinShift, type ShiftWindow } from "@/core/shifts/times";
import { DEFAULT_ALLOCATION_POLICY_CONFIG } from "@/core/scoring/allocationDefaults";

/** Built-in seconds to open a newly assigned case, by band (AL-D2); the running system uses `allocationPolicy.openWithinSec`. */
export const OPEN_WITHIN_SEC: Readonly<Record<RiskBand | "NONE", number>> = DEFAULT_ALLOCATION_POLICY_CONFIG.openWithinSec;

/** When to check that the assignee opened the case. */
export function openCheckAt(band: RiskBand | null | undefined, assignedAt: Date, openWithinSec: Readonly<Record<RiskBand | "NONE", number>> = OPEN_WITHIN_SEC): Date {
  return new Date(assignedAt.getTime() + openWithinSec[band ?? "NONE"] * 1000);
}

/** Whether a case assigned to `counsellorId` should now be given to someone else because it was not opened. */
export function shouldReassignUnopened(c: {
  status: string;
  holder: string | null;
  openedAt: Date | null | undefined;
  manual: boolean | null | undefined;
}, counsellorId: string): boolean {
  return c.status !== "CLOSED" && c.holder === counsellorId && !c.openedAt && c.manual !== true;
}

/**
 * Supervisor portal 3.5: at the end of a shift nobody is switched off duty automatically. Someone with a schedule who
 * is still on duty after their cover ends is "shift ended": they get no new cases (allocation already needs a shift),
 * and the supervisor is told once per ended shift. Returns when their last shift ended, or null when it has not.
 */
export function shiftEndedAt(p: { isOnDuty: boolean; hasPattern: boolean; windows: readonly ShiftWindow[] }, now: Date): Date | null {
  if (!p.isOnDuty || !p.hasPattern) return null; // no schedule: shifts do not apply (AL-D21)
  if (isWithinShift(p.windows, now)) return null;
  const lastEnd = Math.max(...p.windows.filter((w) => w.end <= now).map((w) => w.end.getTime()), Number.NEGATIVE_INFINITY);
  return Number.isFinite(lastEnd) ? new Date(lastEnd) : null;
}
