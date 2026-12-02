"use client";

/**
 * Supervisors only (FR-CASE-02): how many open cases have no counsellor, as a badge on the "Case queue" menu item.
 * Red when any has waited longer than the threshold. Silent: no sound (site rule for new features). Refreshes every
 * 30 s and on live case events.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRealtime } from "@/components/realtime/realtime-provider";
import type { UnassignedListDto } from "@/contracts/shifts";
import { QUEUE_NATIONAL, SUPERVISORS } from "@/lib/realtime/channels";

const REFRESH_MS = 30_000;

/** Pure: what the badge shows; nothing when no case is waiting. */
export function badgeText(total: number): string | null {
  if (total <= 0) return null;
  return total > 99 ? "99+" : String(total);
}

export function UnassignedBadge() {
  const t = useTranslations("staff");
  const [counts, setCounts] = useState<{ total: number; overdue: number } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/staff/cases/unassigned?limit=0", { cache: "no-store" });
      if (!res.ok) return;
      const d = (await res.json()) as UnassignedListDto;
      setCounts({ total: d.total, overdue: d.overdue });
    } catch {
      /* keep the last count */
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  useRealtime([SUPERVISORS, QUEUE_NATIONAL], (env) => {
    if (env.event === "case.created" || env.event === "case.updated" || env.event === "allocation.unassigned") void load();
  });

  const text = counts ? badgeText(counts.total) : null;
  if (!text || !counts) return null;
  return (
    <span
      data-testid="unassigned-badge"
      className={`ml-auto rounded-full px-2 py-0.5 text-xs font-semibold ${counts.overdue > 0 ? "bg-danger text-white" : "bg-white/15 text-white"}`}
      aria-label={t("unassigned.badge", { count: counts.total })}
      title={t("unassigned.badge", { count: counts.total })}
    >
      {text}
    </span>
  );
}
