"use client";

/**
 * Supervisor dashboard (supervisor portal part 4). Reloads every 30 s and whenever something happens on the
 * supervisors' channel (a case waiting, a shift ending, an alert). Docket, band and names only.
 */
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRealtime } from "@/components/realtime/realtime-provider";
import type { CaseRow, GapRange, SupervisorDashboard } from "@/core/supervisor/dashboard";
import { indiaMidnight } from "@/core/shifts/times";
import { SUPERVISORS } from "@/lib/realtime/channels";
import { EmptyState, TableSkeleton } from "./page-header";

const POLL_MS = 30_000;

/** Pure: how long something has waited, as the largest whole unit. */
export function waitedFor(since: string, now: Date): { unit: "minutes" | "hours" | "days"; n: number } {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 60_000));
  if (min < 60) return { unit: "minutes", n: min };
  if (min < 48 * 60) return { unit: "hours", n: Math.floor(min / 60) };
  return { unit: "days", n: Math.floor(min / 1440) };
}

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function SupervisorDashboardView({ caseHref, rotaHref }: { caseHref: string | null; rotaHref: string }) {
  const t = useTranslations("staff.dashboard");
  const st = useTranslations("staff");
  const lang = useTranslations("languageNames");
  const locale = useLocale();
  const [data, setData] = useState<SupervisorDashboard | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/staff/supervisor/dashboard", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setFailed(true);
    setFailed(false);
    setData((await res.json()) as SupervisorDashboard);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      if (pending.current) clearTimeout(pending.current);
    };
  }, [load]);

  // Several events often arrive together: reload once, a moment later.
  useRealtime([SUPERVISORS], () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void load(), 1_000);
  });

  if (!data) return failed ? <p role="status">{t("failed")}</p> : <TableSkeleton rows={6} cols={4} />;

  const now = new Date(data.at);
  const clock = (iso: string) => new Date(iso).toLocaleTimeString(`${locale}-IN`, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const day = (date: string) => indiaMidnight(date).toLocaleDateString(`${locale}-IN`, { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const age = (since: string) => {
    const w = waitedFor(since, now);
    return t(w.unit, { n: w.n });
  };
  const band = (b: string | null) => st(`bands.${b ?? "none"}`);
  const gapText = (r: GapRange) =>
    r.gaps
      .map((g) => (g.kind === "FEW_COUNSELLORS" ? st("rota.gapFew", { have: g.have, need: g.need }) : g.kind === "LANGUAGE" ? st("rota.gapLanguage", { language: lang(g.language) }) : st("rota.gapSupervisor")))
      .join(" · ");

  const caseTable = (items: CaseRow[], showAssignee: boolean, testid: string) => (
    <div className="card overflow-x-auto">
      <table className="data-table w-full text-sm" data-testid={testid}>
        <thead>
          <tr>
            <th scope="col">{t("docket")}</th>
            <th scope="col">{t("band")}</th>
            <th scope="col">{t("waiting")}</th>
            {showAssignee && <th scope="col">{t("assignee")}</th>}
            {caseHref && (
              <th scope="col">
                <span className="sr-only">{t("openCase")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr key={c.id}>
              <td className="num font-semibold">{c.docketNumber}</td>
              <td>
                {band(c.band)}
                {c.flagged && <span className="tag tag-warn ml-2">{st("queueFilters.flagged")}</span>}
              </td>
              <td>{age(c.waitingSince)}</td>
              {showAssignee && <td>{c.assignee ?? <span className="text-danger">{t("unassigned")}</span>}</td>}
              {caseHref && (
                <td className="text-right">
                  <Link href={`${caseHref}/${c.id}`} className="link text-sm">
                    {t("openCase")}
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="flex flex-col gap-8" data-testid="supervisor-dashboard">
      {failed && <p role="status" className="text-sm text-ink-3">{t("failed")}</p>}

      {/* Headline numbers: each is a word as well as a number (colour is never the only signal). */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card card-pad">
          <p className="text-xs text-ink-3">{t("onDuty")}</p>
          <p className="num text-2xl font-semibold">{data.onDuty.length}</p>
        </div>
        <div className={`card card-pad ${data.pool.count ? "border-l-[6px] border-l-danger" : ""}`}>
          <p className="text-xs text-ink-3">{t("pool")}</p>
          <p className="num text-2xl font-semibold" data-testid="dash-pool-count">{data.pool.count}</p>
          {data.pool.oldest && <p className="text-xs text-ink-2">{t("oldest", { docket: data.pool.oldest.docketNumber, age: age(data.pool.oldest.waitingSince) })}</p>}
        </div>
        <div className="card card-pad">
          <p className="text-xs text-ink-3">{t("highRisk")}</p>
          <p className="num text-2xl font-semibold">{data.highRisk.count}</p>
        </div>
        <div className={`card card-pad ${data.alerts.critical ? "border-l-[6px] border-l-danger" : ""}`}>
          <p className="text-xs text-ink-3">{t("alerts")}</p>
          <p className="text-sm font-semibold">{t("alertsLine", { critical: data.alerts.critical, high: data.alerts.high })}</p>
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">{t("onDuty")}</h2>
        {data.onDuty.length === 0 ? (
          <EmptyState>{t("onDutyEmpty")}</EmptyState>
        ) : (
          <ul className="card divide-y divide-line text-sm" data-testid="dash-on-duty">
            {data.onDuty.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                <span className="font-medium">{p.name}</span>
                <span className="text-ink-3">{st(`roles.${p.role}`)}</span>
                {p.shiftEnded ? (
                  <span className="tag border-danger text-danger">{t("shiftEnded")}</span>
                ) : (
                  <span className="text-ink-2">{p.shiftEnd ? t("shiftUntil", { time: clock(p.shiftEnd) }) : t("noRota")}</span>
                )}
                {p.role === "COUNSELLOR" && <span className="ml-auto text-ink-2">{t("openCases", { count: p.openCases })}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">
          {t("pool")} ({data.pool.count})
        </h2>
        {data.pool.count === 0 ? (
          <EmptyState>{t("poolEmpty")}</EmptyState>
        ) : (
          <>
            <p className="text-sm text-ink-2">
              {(["CRITICAL", "HIGH", "MODERATE", "LOW", "none"] as const)
                .filter((b) => data.pool.byBand[b])
                .map((b) => `${st(`bands.${b}`)}: ${data.pool.byBand[b]}`)
                .join(" · ")}
            </p>
            {caseTable(data.pool.items, false, "dash-pool")}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">
          {t("highRisk")} ({data.highRisk.count})
        </h2>
        {data.highRisk.items.length === 0 ? <EmptyState>{t("highRiskEmpty")}</EmptyState> : caseTable(data.highRisk.items, true, "dash-high-risk")}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="section-title">{t("workload")}</h2>
        <p className="text-xs text-ink-3">{t("workloadHint", { max: data.workload.maxOpenCases })}</p>
        {data.workload.items.length === 0 ? (
          <EmptyState>{t("workloadEmpty")}</EmptyState>
        ) : (
          <div className="card overflow-x-auto">
            <table className="data-table w-full text-sm" data-testid="dash-workload">
              <thead>
                <tr>
                  <th scope="col">{t("counsellor")}</th>
                  <th scope="col">{t("status")}</th>
                  <th scope="col" className="num">{t("open")}</th>
                  <th scope="col" className="num">{t("highOrCritical")}</th>
                  <th scope="col" className="num">{t("today")}</th>
                </tr>
              </thead>
              <tbody>
                {data.workload.items.map((w) => (
                  <tr key={w.id}>
                    <td>{w.name}</td>
                    <td>{w.isOnDuty ? t("onDutyShort") : t("offDutyShort")}</td>
                    <td className={`num ${w.openCases >= data.workload.maxOpenCases ? "font-semibold text-danger" : ""}`}>
                      {w.openCases} / {data.workload.maxOpenCases}
                    </td>
                    <td className="num">{w.openHighOrCritical}</td>
                    <td className="num">{w.assignedToday}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="section-title">{t("gaps")}</h2>
          <Link href={rotaHref} className="link text-sm">
            {t("rota")}
          </Link>
        </div>
        <div className="grid gap-3 md:grid-cols-2" data-testid="dash-gaps">
          {data.gaps.map((g, i) => (
            <div key={g.date} className="card card-pad text-sm">
              <p className="mb-2 font-semibold">
                {i === 0 ? t("gapsToday") : t("gapsTomorrow")} · {day(g.date)}
              </p>
              {g.ranges.length === 0 ? (
                <p className="text-ink-3">{t("noGaps")}</p>
              ) : (
                <ul className="space-y-1">
                  {g.ranges.map((r) => (
                    <li key={r.from}>
                      <span className="num font-medium">
                        {hh(r.from)}–{hh(r.to + 1 === 24 ? 0 : r.to + 1)}
                      </span>{" "}
                      <span className="text-danger">{gapText(r)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
