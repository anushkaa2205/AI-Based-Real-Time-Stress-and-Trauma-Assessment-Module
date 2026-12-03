"use client";

/**
 * "Unassigned cases" on the supervisor's case page (FR-CASE-02, hasini_allocation.md §3.6): every open case with no
 * counsellor, highest risk then longest waiting, so none can be lost. Cases waiting longer than the threshold
 * (`UNASSIGNED_ALERT_MIN`) are highlighted with words, not colour alone. "Assign" gives the case to a counsellor
 * through the same endpoint as the case page (`POST /cases/{id}/assign`). Updates live; never makes a sound.
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useRealtime } from "@/components/realtime/realtime-provider";
import type { UnassignedListDto } from "@/contracts/shifts";
import type { RiskBand } from "@/models/enums";
import { BandBadge } from "./band-badge";

const REFRESH_MS = 30_000;
const KNOWN_REASONS = ["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT", "NO_LANGUAGE_MATCH", "OFF_DUTY", "NOT_OPENED", "MANUAL", "HELD"];

/** Pure: a wait as days, hours or minutes ("16 d 16 h", "2 h 5 min", "7 min"). */
export function waitParts(min: number): { key: "waitDays" | "waitHours" | "minutes"; values: Record<string, number> } {
  if (min >= 1440) return { key: "waitDays", values: { d: Math.floor(min / 1440), h: Math.floor((min % 1440) / 60) } };
  if (min >= 60) return { key: "waitHours", values: { h: Math.floor(min / 60), m: min % 60 } };
  return { key: "minutes", values: { min } };
}

/** Pure: the counsellor menu label, on-duty first in the list (the server sorts). */
export function counsellorLabel(c: UnassignedListDto["counsellors"][number], t: (k: string, v?: Record<string, string | number>) => string): string {
  const langs = c.languages.map((l) => l.toUpperCase()).join(", ");
  return t(c.isOnDuty ? "unassigned.optionOnDuty" : "unassigned.optionOffDuty", { name: c.name, open: c.openCases, languages: langs });
}

export function UnassignedCases({ channels, caseHref }: { channels: string[]; caseHref: string }) {
  const t = useTranslations("staff");
  const [data, setData] = useState<UnassignedListDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<Record<string, string>>({});
  // Supervisor portal part 6: a reason per row (required for a manual assignment).
  const [why, setWhy] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/staff/cases/unassigned", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      setData((await res.json()) as UnassignedListDto);
      setFailed(false);
    } catch {
      setFailed(true);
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

  useRealtime(channels, (env) => {
    if (env.event === "case.created" || env.event === "case.updated" || env.event === "allocation.unassigned") void load();
  });

  async function assign(caseId: string, docket: string) {
    const counsellorId = choice[caseId];
    if (!counsellorId) return setMessage({ ok: false, text: t("unassigned.pick") });
    const reason = (why[caseId] ?? "").trim();
    if (reason.length < 5) return setMessage({ ok: false, text: t("assign.reasonNeeded") });
    setBusy(caseId);
    setMessage(null);
    const res = await fetch(`/api/v1/staff/cases/${caseId}/assign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ counsellorId, reason }) });
    setBusy(null);
    if (!res.ok) return setMessage({ ok: false, text: t("unassigned.failed") });
    const name = data?.counsellors.find((c) => c.id === counsellorId)?.name ?? "";
    setMessage({ ok: true, text: t("unassigned.done", { docket, name }) });
    void load();
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="unassigned-title" data-testid="unassigned-cases">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="unassigned-title" className="section-title">
          {t("unassigned.title")} {data && <span className="num text-ink-2">({data.total})</span>}
        </h2>
        {data && data.overdue > 0 && (
          <p className="text-sm font-semibold text-danger" data-testid="unassigned-overdue">
            {t("unassigned.overdueCount", { count: data.overdue, min: data.alertMin })}
          </p>
        )}
      </div>
      <p className="text-sm text-ink-2">{t("unassigned.lead")}</p>
      {failed && <p className="text-sm text-danger">{t("unassigned.loadFailed")}</p>}
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-ink-2" : "text-danger"}`} data-testid="unassigned-message">
          {message.text}
        </p>
      )}
      {data && data.total === 0 && <p className="text-sm text-ink-2" data-testid="unassigned-empty">{t("unassigned.empty")}</p>}
      {data && data.total > 0 && (
        <div className="card overflow-x-auto">
          <table className="data-table" data-testid="unassigned-table">
            <thead>
              <tr>
                <th scope="col">{t("unassigned.case")}</th>
                <th scope="col">{t("unassigned.risk")}</th>
                <th scope="col">{t("unassigned.created")}</th>
                <th scope="col">{t("unassigned.waiting")}</th>
                <th scope="col">{t("unassigned.reason")}</th>
                <th scope="col">{t("unassigned.assign")}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} data-testid="unassigned-row" data-overdue={c.overdue ? "true" : "false"} className={c.overdue ? "bg-danger-soft" : undefined}>
                  <td className="whitespace-nowrap">
                    <Link href={`${caseHref}/${c.id}`} className="num font-semibold">
                      {c.docketNumber}
                    </Link>
                  </td>
                  <td>
                    <BandBadge band={c.band as RiskBand | null} />
                  </td>
                  <td className="num whitespace-nowrap">{new Date(c.createdAt).toLocaleString()}</td>
                  <td className="num whitespace-nowrap">
                    {t(`unassigned.${waitParts(c.waitingMin).key}`, waitParts(c.waitingMin).values)}
                    {c.overdue && <span className="ml-2 text-xs font-semibold text-danger">{t("unassigned.overdue", { min: data.alertMin })}</span>}
                  </td>
                  <td className="min-w-40 text-sm text-ink-2">{c.held ? t("assign.reasons.HELD") : c.reason && KNOWN_REASONS.includes(c.reason) ? t(`assign.reasons.${c.reason}`) : t("unassigned.noReason")}</td>
                  <td>
                    <div className="flex flex-nowrap items-center gap-2">
                      <select
                        aria-label={t("unassigned.assignLabel", { docket: c.docketNumber })}
                        className="field min-h-9"
                        value={choice[c.id] ?? ""}
                        onChange={(e) => setChoice((m) => ({ ...m, [c.id]: e.target.value }))}
                        data-testid="unassigned-select"
                      >
                        <option value="">{t("assign.choose")}</option>
                        {data.counsellors.map((o) => (
                          <option key={o.id} value={o.id}>
                            {counsellorLabel(o, t)}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={t("assign.reasonFor", { docket: c.docketNumber })}
                        placeholder={t("assign.reason")}
                        maxLength={500}
                        className="field min-h-9 w-48"
                        value={why[c.id] ?? ""}
                        onChange={(e) => setWhy((m) => ({ ...m, [c.id]: e.target.value }))}
                        data-testid="unassigned-reason"
                      />
                      <button type="button" className="btn btn-primary btn-sm min-h-9" disabled={busy === c.id} onClick={() => void assign(c.id, c.docketNumber)} data-testid="unassigned-assign">
                        {t("unassigned.assign")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.total > data.items.length && <p className="px-3 py-2 text-xs text-ink-3">{t("unassigned.showing", { shown: data.items.length, total: data.total })}</p>}
        </div>
      )}
    </section>
  );
}
