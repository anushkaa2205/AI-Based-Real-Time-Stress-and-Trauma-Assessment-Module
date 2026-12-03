/**
 * When the notification bell opens its pop-up by itself (task H.6 memory, FR-ALR-01/03; supervisor portal part 4:
 * no sound anywhere, the pop-up opens instead). Pure decision plus a small per-tab memory, so a reload does not
 * open it again.
 *
 * - Only Critical alerts open it; High only shows on the badge (FR-ALR-04).
 * - At most once per check, however many new Critical alerts arrive.
 * - An alert opens it again only when it escalates (its escalationLevel goes up).
 */

export interface AttentionAlert {
  id: string;
  level: "CRITICAL" | "HIGH";
  escalationLevel: number;
}

/** Alert id → the highest escalation level the pop-up already opened for. */
export type HeardMap = Record<string, number>;

/** Key in sessionStorage (per tab). Holds alert ids and numbers only, never case text. */
export const HEARD_KEY = "nivara.alerts.heard";

/**
 * How many alerts the memory keeps. The open-alerts list returns only the newest 50, so an alert
 * missing from one check may still be open: it is kept, and the ones not seen for longest go first.
 */
export const HEARD_MAX = 500;

/** Whether this check should open the pop-up, and what to remember afterwards (alerts in this check are kept last, so they survive trimming). */
export function decideAttention(alerts: readonly AttentionAlert[], heard: HeardMap): { attention: boolean; heard: HeardMap } {
  let attention = false;
  const seen: HeardMap = {};
  for (const a of alerts) {
    if (a.level !== "CRITICAL") continue;
    const before = heard[a.id];
    if (before === undefined || a.escalationLevel > before) attention = true;
    seen[a.id] = Math.max(before ?? a.escalationLevel, a.escalationLevel);
  }
  const ordered = [...Object.entries(heard).filter(([id]) => !(id in seen)), ...Object.entries(seen)];
  return { attention, heard: Object.fromEntries(ordered.slice(-HEARD_MAX)) };
}

const COUNT_PREFIX = /^\(\d+\) /;

/**
 * The tab title with the number of open Critical alerts in front, e.g. "(3) Nivara" (task H.7), so staff
 * in another tab still notice. Idempotent: an existing count is replaced, and 0 removes it. Number only, no case text.
 */
export function titleWithCount(title: string, critical: number): string {
  const base = title.replace(COUNT_PREFIX, "");
  return critical > 0 ? `(${critical}) ${base}` : base;
}

/** Reads the memory; anything missing, blocked or malformed counts as empty. */
export function readHeard(storage: Pick<Storage, "getItem"> | null): HeardMap {
  try {
    const raw = storage?.getItem(HEARD_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: HeardMap = {};
    for (const [id, level] of Object.entries(parsed)) if (typeof level === "number" && Number.isFinite(level)) out[id] = level;
    return out;
  } catch {
    return {};
  }
}

/** Saves the memory; a blocked or full storage is ignored (the badge and pop-up still work). */
export function writeHeard(storage: Pick<Storage, "setItem"> | null, heard: HeardMap): void {
  try {
    storage?.setItem(HEARD_KEY, JSON.stringify(heard));
  } catch {
    /* storage blocked: fall back to the in-memory copy */
  }
}
