/**
 * Time rules for allocation (task A.7, FR-CASE-02; docs/hasini_allocation.md §2.3, §3.3). Pure: `now` is passed in.
 *
 * - Not opened in time (AL-D2): the assigned counsellor must open the case within a limit set by its band;
 *   otherwise it goes to the next best counsellor. A supervisor's manual assignment is never undone by this (AL-D13).
 * - End of shift (AL-D8): someone with a schedule who is still on duty after their cover ends is switched off,
 *   unless they have work in hand; then they finish, with a hard stop two hours after the end.
 */
import type { RiskBand, Role } from "@/models/enums";
import { isWithinShift, type ShiftWindow } from "@/core/shifts/times";
import { DEFAULT_ALLOCATION_POLICY_CONFIG } from "@/core/scoring/allocationDefaults";

/** Built-in seconds to open a newly assigned case, by band (AL-D2); the running system uses `allocationPolicy.openWithinSec`. */
export const OPEN_WITHIN_SEC: Readonly<Record<RiskBand | "NONE", number>> = DEFAULT_ALLOCATION_POLICY_CONFIG.openWithinSec;
/** A counsellor's case opened this recently, with the conversation still live, counts as work in hand (AL-D8). */
export const IN_HAND_WINDOW_MIN = 15;
/** After the end of their shift, nobody stays on duty longer than this, work in hand or not (AL-D8). */
export const HARD_STOP_MIN = 120;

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

/** Whether to switch this person off duty now because their shift has ended. */
export function shiftEndDecision(p: { role: Role; isOnDuty: boolean; hasPattern: boolean; windows: readonly ShiftWindow[]; busy: boolean }, now: Date): "KEEP" | "OFF" {
  if (!p.isOnDuty || !p.hasPattern) return "KEEP"; // no schedule: shifts do not apply (AL-D21)
  if (isWithinShift(p.windows, now)) return "KEEP";
  if (!p.busy) return "OFF";
  // Work in hand: let them finish, but not for ever.
  const lastEnd = Math.max(...p.windows.filter((w) => w.end <= now).map((w) => w.end.getTime()), Number.NEGATIVE_INFINITY);
  return Number.isFinite(lastEnd) && now.getTime() - lastEnd < HARD_STOP_MIN * 60_000 ? "KEEP" : "OFF";
}
