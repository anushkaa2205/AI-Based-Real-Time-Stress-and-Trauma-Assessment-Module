"use client";

/**
 * Case oversight on the case page (supervisor portal part 6). Supervisors only: flag or unflag the case as high-risk
 * (attention only; the band never changes) and "Escalate to police", which sends only the minimal referral police
 * already see. Every action needs a reason, saved as an encrypted case note. Staff screens only.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { OversightView } from "@/core/cases/oversight";
import { isOpenReferral } from "@/core/referrals/rules";

const URGENCIES = ["IMMEDIATE", "WITHIN_24_H", "WITHIN_72_H"] as const;

export function OversightPanel({ caseId, onChanged }: { caseId: string; onChanged: () => void }) {
  const t = useTranslations("staff.oversight");
  const [view, setView] = useState<OversightView | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [escalating, setEscalating] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/staff/cases/${caseId}/oversight`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) setView((await res.json()) as OversightView);
  }, [caseId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  async function post(path: string, body: Record<string, unknown>, done: string): Promise<boolean> {
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/v1/staff/cases/${caseId}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setView((await res.json()) as OversightView);
      setMsg({ ok: true, text: done });
      onChanged();
      return true;
    }
    const problem = res ? ((await res.json().catch(() => null)) as { detail?: string; code?: string } | null) : null;
    setMsg({ ok: false, text: problem?.code === "REFERRAL_TOO_DETAILED" ? t("tooDetailed") : (problem?.detail ?? t("failed")) });
    return false;
  }

  async function flag(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const reason = String(new FormData(form).get("reason") ?? "").trim();
    if (reason.length < 5) return setMsg({ ok: false, text: t("reasonNeeded") });
    const next = !view?.flagged;
    if (await post("oversight", { flagged: next, reason }, next ? t("flaggedDone") : t("unflaggedDone"))) form.reset();
  }

  async function escalate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const reason = String(f.get("reason") ?? "").trim();
    const actionRequested = String(f.get("actionRequested") ?? "").trim();
    if (reason.length < 5 || actionRequested.length < 5) return setMsg({ ok: false, text: t("reasonNeeded") });
    const locationHint = String(f.get("locationHint") ?? "").trim();
    const ok = await post("escalate-police", { actionRequested, urgency: f.get("urgency"), reason, ...(locationHint ? { locationHint } : {}) }, t("escalated"));
    if (ok) setEscalating(false);
  }

  if (!view) return null; // not a supervisor (403) or still loading
  const policeOpen = !!view.police && isOpenReferral(view.police.status);

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-3 py-3 text-sm" aria-labelledby="oversight-title" data-testid="oversight-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="oversight-title" className="font-semibold text-ink">
          {t("title")}
        </h2>
        {view.flagged && (
          <span className="tag tag-warn" data-testid="oversight-flagged">
            {t("flaggedBy", { name: view.flaggedBy ?? "", at: view.flaggedAt ? new Date(view.flaggedAt).toLocaleString() : "" })}
          </span>
        )}
        {view.police && (
          <span className="tag" data-testid="oversight-police">
            {t("policeStatus", { status: t(`status.${view.police.status}`), at: new Date(view.police.createdAt).toLocaleString() })}
          </span>
        )}
      </div>

      <form onSubmit={flag} className="flex flex-wrap items-center gap-2" data-testid="flag-form">
        <input name="reason" maxLength={500} placeholder={t("reason")} aria-label={t("reason")} className="field min-h-9 w-72" data-testid="flag-reason" />
        <button type="submit" disabled={busy} className="btn btn-sm btn-secondary" data-testid="flag-toggle">
          {view.flagged ? t("unflag") : t("flag")}
        </button>
        <span className="text-xs text-ink-3">{t("flagHint")}</span>
      </form>

      {!policeOpen && !escalating && (
        <div>
          <button type="button" disabled={!view.hasDistrict} onClick={() => setEscalating(true)} className="btn btn-sm btn-secondary" data-testid="escalate-open">
            {t("escalate")}
          </button>
          {!view.hasDistrict && <span className="ml-2 text-xs text-ink-3">{t("noDistrict")}</span>}
        </div>
      )}
      {escalating && (
        <form onSubmit={escalate} className="flex flex-col gap-2 rounded-lg bg-surface-2 p-3" data-testid="escalate-form">
          <p className="text-xs text-ink-2">{t("escalateHint")}</p>
          <label className="flex flex-col gap-1">
            <span>{t("actionRequested")}</span>
            <input name="actionRequested" required maxLength={300} className="field" data-testid="escalate-action" />
          </label>
          <label className="flex flex-col gap-1">
            <span>{t("locationHint")}</span>
            <input name="locationHint" maxLength={300} className="field" data-testid="escalate-location" />
          </label>
          <label className="flex flex-col gap-1">
            <span>{t("urgency")}</span>
            <select name="urgency" defaultValue="WITHIN_24_H" className="field w-auto" data-testid="escalate-urgency">
              {URGENCIES.map((u) => (
                <option key={u} value={u}>
                  {t(`urgencies.${u}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span>{t("escalateReason")}</span>
            <input name="reason" required maxLength={500} className="field" data-testid="escalate-reason" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn btn-sm btn-primary" data-testid="escalate-submit">
              {t("send")}
            </button>
            <button type="button" onClick={() => setEscalating(false)} className="btn btn-sm btn-secondary">
              {t("cancel")}
            </button>
          </div>
        </form>
      )}

      {msg && (
        <p role="status" className={`text-xs ${msg.ok ? "text-ink-2" : "text-danger"}`} data-testid="oversight-message">
          {msg.text}
        </p>
      )}
    </section>
  );
}
