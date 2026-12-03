/**
 * Live updates shown in the notification bell (supervisor portal part 4; AL-D9 waiting cases, part 2 shift ends).
 * Pure helpers only. Docket, band, reason, staff name and a count: never case text.
 */

/** A case left waiting with no counsellor (`allocation.unassigned`, AL-D9). */
export interface WaitingItem {
  caseId: string;
  docketNumber: string;
  band: string | null;
  reason: string;
  at: string;
}

export type Notice =
  | ({ kind: "WAITING" } & WaitingItem)
  | { kind: "SHIFT_ENDED" | "OFF_DUTY_WITH_CASES"; userId: string; name: string; openCases: number; at: string };

/** How many waiting cases the old notice listed (kept for the AL-D9 tests). */
export const WAITING_SHOWN = 5;
/** How many updates the bell keeps. */
export const NOTICES_KEPT = 20;

/** Pure: adds a waiting case, newest first, one row per case (its latest reason), at most `max` rows. */
export function addWaiting(list: readonly WaitingItem[], item: WaitingItem, max = WAITING_SHOWN): WaitingItem[] {
  return [item, ...list.filter((w) => w.caseId !== item.caseId)].slice(0, max);
}

export function noticeKey(n: Notice): string {
  return n.kind === "WAITING" ? `WAITING:${n.caseId}` : `${n.kind}:${n.userId}`;
}

/** Pure: adds an update, newest first; a newer update about the same case or person replaces the older one. */
export function addNotice(list: readonly Notice[], n: Notice, max = NOTICES_KEPT): Notice[] {
  const key = noticeKey(n);
  return [n, ...list.filter((x) => noticeKey(x) !== key)].slice(0, max);
}

/** Pure: a real-time event as an update, or null for events the bell does not list. */
export function noticeFromEvent(event: string, data: unknown): Notice | null {
  const d = (data ?? {}) as Record<string, unknown>;
  if (event === "allocation.unassigned" && typeof d.caseId === "string") {
    return { kind: "WAITING", caseId: d.caseId, docketNumber: String(d.docketNumber ?? ""), band: (d.band as string | null) ?? null, reason: String(d.reason ?? ""), at: String(d.at ?? "") };
  }
  if ((event === "staff.shiftEnded" || event === "staff.offDutyWithCases") && typeof d.userId === "string") {
    return { kind: event === "staff.shiftEnded" ? "SHIFT_ENDED" : "OFF_DUTY_WITH_CASES", userId: d.userId, name: String(d.name ?? ""), openCases: Number(d.openCases ?? 0), at: String(d.at ?? "") };
  }
  return null;
}
