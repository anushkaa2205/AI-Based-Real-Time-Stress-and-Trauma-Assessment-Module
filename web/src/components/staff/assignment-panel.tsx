"use client";

/**
 * Assignment on the case page (task A.8, FR-CASE-02; hasini_allocation.md §3.5, §6.4–6.5). Everyone who can see
 * the case sees who holds it and which rule decided ("decided by"); only a supervisor gets the "Assign to" menu.
 * Staff screens only; never on a public page.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRealtime, type Envelope } from "@/components/realtime/realtime-provider";
import type { AssignmentViewDto } from "@/contracts/shifts";

/** Pure: the text key and values for the "decided by" line. */
export function decidedByLine(v: AssignmentViewDto): { key: string; values: Record<string, string | number> } | null {
  if (!v.assignedTo) return v.waitingReason ? { key: "waiting", values: { reason: v.waitingReason } } : { key: "unassignedPool", values: {} };
  if (v.manual) return { key: "byManual", values: { name: v.byName ?? "" } };
  if (!v.rule) return null; // assigned before automatic allocation existed
  return { key: `rules.${v.rule}`, values: { n: v.tiedBefore ?? 1 } };
}

/** Pure: whether a live event is about this case's assignment (so the panel reloads). */
export function concernsAssignment(env: Pick<Envelope, "event" | "data">, caseId: string): boolean {
  if (env.event !== "case.updated" && env.event !== "allocation.unassigned") return false;
  return (env.data as { caseId?: string } | null)?.caseId === caseId;
}

const KNOWN_WAITING = ["NO_ONE_ON_DUTY", "ALL_WINDING_DOWN", "ALL_AT_LIMIT", "NO_LANGUAGE_MATCH", "OFF_DUTY", "NOT_OPENED", "MANUAL", "HELD"];

/** `liveChannels`: where this person gets this case's updates (their own channel, or the supervisors' and queue channels). */
export function AssignmentPanel({ caseId, onChanged, liveChannels = [] }: { caseId: string; onChanged: () => void; liveChannels?: string[] }) {
  const t = useTranslations("staff.assign");
  const [view, setView] = useState<AssignmentViewDto | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Supervisor portal part 6: every manual (re)assignment needs a reason (an encrypted case note).
  const [why, setWhy] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/v1/staff/cases/${caseId}/assignment`, { cache: "no-store" }).catch(() => null);
    if (res?.ok) setView((await res.json()) as AssignmentViewDto);
  }, [caseId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    return () => clearTimeout(first);
  }, [load]);

  // The line changes without a reload when the case is assigned, released or left waiting for another reason.
  useRealtime(liveChannels, (env) => {
    if (concernsAssignment(env, caseId)) void load();
  });

  async function assign(counsellorId: string | null) {
    if (why.trim().length < 5) return setMsg(t("reasonNeeded"));
    setBusy(true);
    const res = await fetch(`/api/v1/staff/cases/${caseId}/assign`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ counsellorId, reason: why.trim() }),
    }).catch(() => null);
    if (res?.ok) {
      const next = (await res.json()) as AssignmentViewDto;
      setView(next);
      setWhy("");
      setMsg(next.assignedTo ? t("assigned", { name: next.assignedTo.name }) : t("backInPool"));
      onChanged();
    } else setMsg(t("failed"));
    setBusy(false);
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = String(new FormData(e.currentTarget).get("counsellorId") ?? "");
    if (id) void assign(id);
  }

  if (!view) return null;
  const line = decidedByLine(view);
  const reason = view.waitingReason && KNOWN_WAITING.includes(view.waitingReason) ? t(`reasons.${view.waitingReason}`) : view.waitingReason;
  const onDuty = view.options.filter((o) => o.isOnDuty);
  const offDuty = view.options.filter((o) => !o.isOnDuty);
  const label = (o: AssignmentViewDto["options"][number]) => t("option", { name: o.name, open: o.openCases, languages: o.languages.join(", ").toUpperCase() || "–" });

  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm" data-testid="assignment-panel">
      {line && (
        <p className="text-ink-2" data-testid="decided-by">
          {line.key === "waiting" ? t("waiting", { reason: reason ?? "" }) : t(line.key, line.values)}
          {view.languageMatch === "FALLBACK" && <span className="ml-1 text-xs text-ink-3">· {t("fallback")}</span>}
        </p>
      )}
      {view.canAssign && (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2" aria-label={t("assignTo")} data-testid="assign-form">
          <label className="flex items-center gap-2">
            <span className="text-ink-2">{t("assignTo")}</span>
            <select name="counsellorId" defaultValue="" className="field min-h-9 w-auto" data-testid="assign-select">
              <option value="" disabled>
                {t("choose")}
              </option>
              {onDuty.length > 0 && (
                <optgroup label={t("onDuty")}>
                  {onDuty.map((o) => (
                    <option key={o.id} value={o.id} disabled={o.id === view.assignedTo?.id}>
                      {label(o)}
                    </option>
                  ))}
                </optgroup>
              )}
              {offDuty.length > 0 && (
                <optgroup label={t("offDuty")}>
                  {offDuty.map((o) => (
                    <option key={o.id} value={o.id} disabled={o.id === view.assignedTo?.id}>
                      {label(o)}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-ink-2">{t("reason")}</span>
            <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={500} placeholder={t("reasonHint")} className="field min-h-9 w-64" data-testid="assign-reason" />
          </label>
          <button type="submit" disabled={busy} className="btn btn-sm btn-primary" data-testid="assign-submit">
            {t("assign")}
          </button>
          {view.assignedTo && (
            <button type="button" disabled={busy} onClick={() => void assign(null)} className="btn btn-sm btn-secondary" data-testid="assign-unassign">
              {t("unassign")}
            </button>
          )}
        </form>
      )}
      {msg && (
        <p role="status" className="w-full text-xs text-ink-2" data-testid="assign-message">
          {msg}
        </p>
      )}
    </section>
  );
}
