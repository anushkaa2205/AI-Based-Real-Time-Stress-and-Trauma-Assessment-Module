"use client";

/**
 * Supervisor reports (supervisor portal part 7): work per counsellor and shift coverage (scheduled against actual
 * on-duty hours) for a date range, with CSV export. Staff names and counts only. Staff screens only.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import type { SupervisorReports } from "@/core/supervisor/reports";
import { EmptyState, TableSkeleton } from "./page-header";

/** Pure: minutes as hours with one decimal ("7.5"). */
export const asHours = (min: number) => (min / 60).toFixed(1);

/** Pure: actual as a share of scheduled, or null without a schedule. */
export function coveragePercent(scheduledMin: number, actualInShiftMin: number): number | null {
  return scheduledMin > 0 ? Math.round((actualInShiftMin / scheduledMin) * 100) : null;
}

export function SupervisorReportsView({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const t = useTranslations("staff.reports");
  const ts = useTranslations("staff");
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [data, setData] = useState<SupervisorReports | null>(null);
  const [error, setError] = useState<string | null>(null);

  const qs = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const load = useCallback(async () => {
    setData(null);
    const res = await fetch(`/api/v1/staff/supervisor/reports?${qs}`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      setData((await res.json()) as SupervisorReports);
      setError(null);
    } else {
      const p = res ? ((await res.json().catch(() => null)) as { detail?: string } | null) : null;
      setError(p?.detail ?? t("loadFailed"));
    }
  }, [qs, t]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t("from")}</span>
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="field" data-testid="reports-from" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>{t("to")}</span>
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="field" data-testid="reports-to" />
        </label>
        <a href={`/api/v1/staff/supervisor/reports/export.csv?${qs}`} className="btn btn-secondary" data-testid="reports-csv" download>
          {t("csv")}
        </a>
        <span className="text-xs text-ink-3">{t("maxDays")}</span>
      </div>
      {error && (
        <p role="status" className="text-sm text-danger">
          {error}
        </p>
      )}

      <section className="flex flex-col gap-2" aria-labelledby="rep-counsellors">
        <h2 id="rep-counsellors" className="section-title">
          {t("counsellorsTitle")}
        </h2>
        <p className="text-sm text-ink-2">{t("counsellorsLead")}</p>
        {!data && !error ? (
          <TableSkeleton cols={7} />
        ) : data && data.counsellors.length === 0 ? (
          <EmptyState>{t("none")}</EmptyState>
        ) : (
          data && (
            <div className="card overflow-x-auto">
              <table className="data-table" data-testid="report-counsellors">
                <thead>
                  <tr>
                    <th scope="col">{t("name")}</th>
                    <th scope="col" className="text-right">{t("casesAssigned")}</th>
                    <th scope="col" className="text-right">{t("avgResponse")}</th>
                    <th scope="col" className="text-right">{t("notOpened")}</th>
                    <th scope="col" className="text-right">{t("openNow")}</th>
                    <th scope="col" className="text-right">{t("closed")}</th>
                    <th scope="col" className="text-right">{t("escalations")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.counsellors.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.name}
                        {!c.isActive && <span className="tag ml-2">{t("inactive")}</span>}
                      </td>
                      <td className="num text-right">{c.casesAssigned}</td>
                      <td className="num text-right">{c.avgResponseMin === null ? "–" : t("minutes", { min: c.avgResponseMin })}</td>
                      <td className="num text-right">{c.notOpened}</td>
                      <td className="num text-right">{c.openNow}</td>
                      <td className="num text-right">{c.closed}</td>
                      <td className="num text-right">{c.escalations}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="rep-coverage">
        <h2 id="rep-coverage" className="section-title">
          {t("coverageTitle")}
        </h2>
        <p className="text-sm text-ink-2">{t("coverageLead")}</p>
        {!data && !error ? (
          <TableSkeleton cols={6} />
        ) : (
          data && (
            <div className="card overflow-x-auto">
              <table className="data-table" data-testid="report-coverage">
                <thead>
                  <tr>
                    <th scope="col">{t("name")}</th>
                    <th scope="col">{t("role")}</th>
                    <th scope="col" className="text-right">{t("scheduled")}</th>
                    <th scope="col" className="text-right">{t("actual")}</th>
                    <th scope="col" className="text-right">{t("inShift")}</th>
                    <th scope="col" className="text-right">{t("covered")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.coverage.map((c) => {
                    const pct = coveragePercent(c.scheduledMin, c.actualInShiftMin);
                    return (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td>{ts(`roles.${c.role}`)}</td>
                        <td className="num text-right">{c.hasPattern ? asHours(c.scheduledMin) : <span className="text-xs text-ink-3">{t("noRota")}</span>}</td>
                        <td className="num text-right">{asHours(c.actualMin)}</td>
                        <td className="num text-right">{asHours(c.actualInShiftMin)}</td>
                        <td className="num text-right">{pct === null ? "–" : `${pct}%`}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>
    </div>
  );
}
