/**
 * Supervisor dashboard (supervisor portal part 4, 3 Dec 2026): one screen with who is on duty and until when,
 * the pool of cases waiting with no counsellor, high-risk open cases, each counsellor's workload, open alerts
 * and the rota gaps today and tomorrow. Case dockets, bands and staff names only: no case text, no SVI.
 */
import { loadCandidates } from "@/core/allocation/service";
import { activeConfig } from "@/core/scoring/activeConfig";
import { coverage, rotaFor } from "@/core/shifts/service";
import { addDays, coverageEnd, currentWindow, indiaDate, type CoverageGap, type CoverageHour } from "@/core/shifts/times";
import { Alert, Case, OPEN_CASE_STATUSES, SHIFT_ROLES, User, type RiskBand, type Role } from "@/models";

export interface OnDutyRow {
  id: string;
  name: string;
  role: Role;
  /** End of continuous cover (handovers count as one), or null when not inside a shift */
  shiftEnd: string | null;
  /** On duty with a rota, but the shift is over: no new cases (part 2) */
  shiftEnded: boolean;
  openCases: number;
}

export interface CaseRow {
  id: string;
  docketNumber: string;
  band: RiskBand | null;
  waitingSince: string;
  assignee: string | null;
  /** Supervisor portal part 6: flagged high-risk by a supervisor */
  flagged?: boolean;
}

export interface WorkloadRow {
  id: string;
  name: string;
  isOnDuty: boolean;
  openCases: number;
  openHighOrCritical: number;
  assignedToday: number;
}

export interface GapRange {
  /** first and last hour (0–23) with the same gaps */
  from: number;
  to: number;
  gaps: CoverageGap[];
}

export interface SupervisorDashboard {
  at: string;
  onDuty: OnDutyRow[];
  pool: { count: number; byBand: Record<string, number>; oldest: CaseRow | null; items: CaseRow[] };
  highRisk: { count: number; items: CaseRow[] };
  workload: { maxOpenCases: number; items: WorkloadRow[] };
  alerts: { critical: number; high: number };
  gaps: { date: string; ranges: GapRange[] }[];
}

const LISTED = 8;
const BAND_KEYS = ["CRITICAL", "HIGH", "MODERATE", "LOW", "none"] as const;

/** Pure: hours with gaps, joined into ranges of consecutive hours that have the same gaps. */
export function gapRanges(hours: readonly CoverageHour[]): GapRange[] {
  const out: GapRange[] = [];
  for (const h of [...hours].sort((a, b) => a.hour - b.hour)) {
    if (!h.gaps.length) continue;
    const last = out[out.length - 1];
    if (last && last.to === h.hour - 1 && JSON.stringify(last.gaps) === JSON.stringify(h.gaps)) last.to = h.hour;
    else out.push({ from: h.hour, to: h.hour, gaps: h.gaps });
  }
  return out;
}

/** Pure: waiting cases counted by band ("none" = not assessed yet). */
export function countByBand(bands: readonly (string | null | undefined)[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(BAND_KEYS.map((k) => [k, 0]));
  for (const b of bands) out[b && b in out ? b : "none"]! += 1;
  return out;
}

type LeanCase = { _id: unknown; docketNumber: string; currentBand?: string | null; waitingSince?: Date | null; createdAt?: Date; assignedCounsellorId?: unknown; flaggedAt?: Date | null };

export async function supervisorDashboard(now = new Date()): Promise<SupervisorDashboard> {
  const today = indiaDate(now);
  const openFilter = { status: { $in: OPEN_CASE_STATUSES } };
  const caseFields = "docketNumber currentBand waitingSince createdAt assignedCounsellorId flaggedAt";
  // Supervisor portal part 6: the high-risk list also holds cases a supervisor flagged, whatever their band.
  const highFilter = { ...openFilter, $or: [{ currentBand: { $in: ["CRITICAL", "HIGH"] as RiskBand[] } }, { flaggedAt: { $exists: true } }] };
  const [onDutyUsers, poolCases, poolCount, highCases, highCount, candidates, alertCounts, config, covToday, covTomorrow] = await Promise.all([
    User.find({ role: { $in: SHIFT_ROLES }, isActive: true, isOnDuty: true }).select("name role").sort({ role: 1, name: 1 }).lean(),
    Case.find({ ...openFilter, assignedCounsellorId: null }).select(caseFields).sort({ bandRank: -1, waitingSince: 1 }).limit(200).lean(),
    Case.countDocuments({ ...openFilter, assignedCounsellorId: null }),
    Case.find(highFilter).select(caseFields).sort({ bandRank: -1, waitingSince: 1 }).limit(LISTED).lean(),
    Case.countDocuments(highFilter),
    loadCandidates(now),
    Alert.aggregate<{ _id: string; n: number }>([{ $match: { status: "OPEN" } }, { $group: { _id: "$level", n: { $sum: 1 } } }]),
    activeConfig(),
    coverage(today),
    coverage(addDays(today, 1)),
  ]);

  const rota = await rotaFor(onDutyUsers.map((u) => u._id), now, 1);
  const names = new Map<string, string>();
  const counsellorIds = new Set(candidates.map((c) => c.id));
  const wanted = [...counsellorIds, ...highCases.map((c) => (c.assignedCounsellorId ? String(c.assignedCounsellorId) : "")).filter(Boolean)];
  for (const u of await User.find({ _id: { $in: [...new Set(wanted)] } }).select("name").lean()) names.set(String(u._id), u.name);
  for (const u of onDutyUsers) names.set(String(u._id), u.name);
  const openBy = new Map(candidates.map((c) => [c.id, c.openCases]));

  const row = (c: LeanCase): CaseRow => ({
    id: String(c._id),
    docketNumber: c.docketNumber,
    band: (c.currentBand ?? null) as RiskBand | null,
    waitingSince: (c.waitingSince ?? c.createdAt ?? now).toISOString(),
    assignee: c.assignedCounsellorId ? (names.get(String(c.assignedCounsellorId)) ?? null) : null,
    ...(c.flaggedAt ? { flagged: true } : {}),
  });
  const pool = (poolCases as LeanCase[]).map(row);
  const oldest = pool.reduce<CaseRow | null>((o, c) => (!o || c.waitingSince < o.waitingSince ? c : o), null);

  return {
    at: now.toISOString(),
    onDuty: onDutyUsers.map((u) => {
      const r = rota.get(String(u._id))!;
      const end = currentWindow(r.windows, now) ? coverageEnd(r.windows, now) : null;
      return {
        id: String(u._id),
        name: u.name,
        role: u.role as Role,
        shiftEnd: end ? end.toISOString() : null,
        shiftEnded: r.hasPattern && !end,
        openCases: openBy.get(String(u._id)) ?? 0,
      };
    }),
    pool: { count: poolCount, byBand: countByBand(poolCases.map((c) => c.currentBand)), oldest, items: pool.slice(0, LISTED) },
    highRisk: { count: highCount, items: (highCases as LeanCase[]).map(row) },
    workload: {
      maxOpenCases: config.allocationPolicy.maxOpenCases,
      items: candidates
        .map((c) => ({ id: c.id, name: names.get(c.id) ?? "", isOnDuty: c.isOnDuty, openCases: c.openCases, openHighOrCritical: c.openHighOrCritical, assignedToday: c.assignedToday }))
        .sort((a, b) => Number(b.isOnDuty) - Number(a.isOnDuty) || b.openCases - a.openCases || a.name.localeCompare(b.name)),
    },
    alerts: { critical: alertCounts.find((a) => a._id === "CRITICAL")?.n ?? 0, high: alertCounts.find((a) => a._id === "HIGH")?.n ?? 0 },
    gaps: [
      { date: covToday.date, ranges: gapRanges(covToday.hours) },
      { date: covTomorrow.date, ranges: gapRanges(covTomorrow.hours) },
    ],
  };
}
