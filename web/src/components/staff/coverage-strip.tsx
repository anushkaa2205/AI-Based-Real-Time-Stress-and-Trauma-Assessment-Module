"use client";

/**
 * Coverage strip (task A.4, FR-CASE-02; hasini_allocation.md §2.4). For a chosen India date, one column per
 * hour: how many counsellors, operators and supervisors are scheduled, how many counsellors speak each
 * language, and the gaps. A gap is red AND written out in the Gaps row, so colour is never the only signal.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { VICTIM_LANGS } from "@/contracts/interaction";
import { indiaDate } from "@/core/shifts/times";
import type { CoverageGap, CoverageHour } from "@/core/shifts/times";
import { EmptyState, TableSkeleton } from "./page-header";

/** Sent by the rota editor after every save, so the strip refreshes. */
export const ROTA_CHANGED = "nivara:rota-changed";

export function CoverageStrip() {
  const t = useTranslations("staff.rota");
  const lang = useTranslations("languageNames");
  const [date, setDate] = useState(() => indiaDate(new Date()));
  const [hours, setHours] = useState<CoverageHour[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/staff/shifts/coverage?date=${date}`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) {
      setHours(((await res.json()) as { hours: CoverageHour[] }).hours);
      setFailed(false);
    } else setFailed(true);
  }, [date]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const onChange = () => void load();
    window.addEventListener(ROTA_CHANGED, onChange);
    return () => {
      clearTimeout(first);
      window.removeEventListener(ROTA_CHANGED, onChange);
    };
  }, [load]);

  const gapText = (g: CoverageGap) =>
    g.kind === "FEW_COUNSELLORS" ? t("gapFew", { have: g.have, need: g.need }) : g.kind === "LANGUAGE" ? t("gapLanguage", { language: lang(g.language) }) : t("gapSupervisor");
  const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

  return (
    <section className="flex flex-col gap-3" data-testid="coverage-strip">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="section-title">{t("coverageTitle")}</h2>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          {t("date")}
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="field min-h-9 w-auto" data-testid="coverage-date" />
        </label>
      </div>
      <p className="text-xs text-ink-3">{t("legend")}</p>
      {failed ? (
        <EmptyState>{t("failed")}</EmptyState>
      ) : hours === null ? (
        <TableSkeleton rows={4} cols={8} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table text-xs" data-testid="coverage-table">
            <caption className="sr-only">{t("coverageCaption", { date })}</caption>
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 bg-surface-2">
                  {t("hour")}
                </th>
                {hours.map((h) => (
                  <th key={h.hour} scope="col" className={`num text-center ${h.gaps.length ? "bg-danger-soft text-danger" : ""}`}>
                    {hh(h.hour)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["counsellors", t("counsellors")],
                  ["operators", t("operators")],
                  ["supervisors", t("supervisors")],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <th scope="row" className="sticky left-0 bg-white text-left font-medium">
                    {label}
                  </th>
                  {hours.map((h) => (
                    <td key={h.hour} className={`num text-center ${h.gaps.length ? "bg-danger-soft" : ""}`}>
                      {h[key]}
                    </td>
                  ))}
                </tr>
              ))}
              {VICTIM_LANGS.map((l) => (
                <tr key={l}>
                  <th scope="row" className="sticky left-0 bg-white text-left font-normal text-ink-2">
                    {t("languageRow", { language: lang(l) })}
                  </th>
                  {hours.map((h) => (
                    <td key={h.hour} className={`num text-center ${h.languages[l] === 0 ? "font-semibold text-danger" : ""} ${h.gaps.length ? "bg-danger-soft" : ""}`}>
                      {h.languages[l] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <th scope="row" className="sticky left-0 bg-white text-left font-medium">
                  {t("gaps")}
                </th>
                {hours.map((h) => (
                  <td key={h.hour} className={`min-w-28 align-top ${h.gaps.length ? "bg-danger-soft text-danger" : "text-ink-3"}`} data-testid={h.gaps.length ? "coverage-gap" : undefined}>
                    {h.gaps.length ? (
                      <ul className="flex flex-col gap-0.5">
                        {h.gaps.map((g, i) => (
                          <li key={i}>{gapText(g)}</li>
                        ))}
                      </ul>
                    ) : (
                      t("noGap")
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
