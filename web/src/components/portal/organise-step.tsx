"use client";

/**
 * Step 3, "Organise your information" (4 Dec 2026, plan §6.3). The person's account, organised into
 * fields, shown as an AI-assisted draft that is not verified: each field shows the person's own words
 * from their account (never words the AI wrote, rules 2 and 12) and a status: provided, partly provided,
 * needs clarification, not provided. "Correct this" opens the same control as Clarify; a corrected field
 * is marked as the person's. The original account is always one tap away and is never changed here.
 * If nothing could be organised (no consent to analyse text, or the service was unavailable), the page
 * says so and the person fills the details in on the next step.
 */
import { ArrowLeft, ArrowRight, CheckCircle2, CircleDashed, CircleHelp, CircleDot, PencilLine, Sparkles, UserPen } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { COMPLAINT_FIELDS, type ComplaintField } from "@/contracts/complaint";
import { EmergencyPanel } from "./emergency-panel";
import { FieldEditor } from "./field-editor";
import { CLARIFY_FIELDS, displayStatus } from "./journey-model";
import { usePortal } from "./portal-provider";
import { ErrorLine, StepHeader } from "./portal-shell";

const STATUS_STYLE = {
  PROVIDED: { icon: CheckCircle2, cls: "bg-ok-soft text-ok" },
  PARTIAL: { icon: CircleDot, cls: "bg-warn-soft text-ink-2" },
  UNCLEAR: { icon: CircleHelp, cls: "bg-warn-soft text-ink-2" },
  MISSING: { icon: CircleDashed, cls: "bg-surface-2 text-ink-3" },
  YOURS: { icon: UserPen, cls: "bg-brand-soft text-brand" },
} as const;

export function StatusChip({ status }: { status: keyof typeof STATUS_STYLE }) {
  const t = useTranslations("portal.status");
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`} data-testid="field-status" data-status={status}>
      <s.icon className="size-3.5" aria-hidden /> {t(status)}
    </span>
  );
}

export function OriginalAccount({ open }: { open?: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal");
  return (
    <details className="group rounded-2xl border border-line bg-surface" open={open} data-testid="original-account">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 font-medium text-ink [&::-webkit-details-marker]:hidden">
        {t("organise.originalTitle")}
        <span className="text-sm font-normal text-brand group-open:hidden">{t("organise.show")}</span>
        <span className="hidden text-sm font-normal text-brand group-open:inline">{t("organise.hide")}</span>
      </summary>
      <div className="border-t border-line px-5 pb-5 pt-4">
        <p className="whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink">{p.sentAccount ?? p.account}</p>
        <button type="button" onClick={() => p.goTo("tell")} className="btn btn-quiet btn-sm mt-3 px-0" data-testid="edit-account">
          <PencilLine className="size-4" aria-hidden /> {t("organise.editAccount")}
        </button>
      </div>
    </details>
  );
}

export function OrganiseStep() {
  const p = usePortal();
  const t = useTranslations("portal");
  const [editing, setEditing] = useState<ComplaintField | null>(null);

  if (p.organising || !p.draft) {
    return (
      <div className="flex flex-col gap-6" data-testid="organising" aria-busy="true">
        <StepHeader title={t("organise.workingTitle")} lead={t("organise.workingLead")} />
        <div role="status" aria-live="polite" className="flex flex-col gap-3 rounded-3xl border border-line bg-surface p-6">
          <span className="sr-only">{t("organise.workingTitle")}</span>
          {COMPLAINT_FIELDS.map((k) => (
            <div key={k} className="flex items-center gap-4">
              <span className="w-32 shrink-0 text-sm text-ink-3">{t(`fields.${k}`)}</span>
              <span className="skeleton h-5 flex-1" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const organised = p.draft.organised;
  return (
    <div className="flex flex-col gap-6" data-testid="organise">
      <StepHeader title={t("organise.title")} lead={organised ? t("organise.lead") : t("organise.leadManual")} />

      {p.emergency && <EmergencyPanel panel={p.emergency} />}

      {organised ? (
        <p className="flex items-start gap-3 rounded-2xl border border-brand/20 bg-brand-soft/40 px-5 py-4 text-sm leading-relaxed text-ink-2" data-testid="ai-draft-note">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          <span>
            <span className="font-semibold text-ink">{t("organise.draftLabel")}</span> {t("organise.draftNote")}
          </span>
        </p>
      ) : (
        <p className="rounded-2xl bg-sand-soft px-5 py-4 text-sm leading-relaxed text-ink-2" data-testid="not-organised">
          {t("organise.notOrganised")}
        </p>
      )}

      <OriginalAccount />

      <section className="flex flex-col divide-y divide-line rounded-3xl border border-line bg-surface" aria-label={t("organise.fieldsLabel")} data-testid="organised-fields">
        {COMPLAINT_FIELDS.map((k) => {
          const status = displayStatus(p.draft, p.form, k);
          const quotes = p.draft!.fields[k].quotes;
          const mine = status === "YOURS";
          return (
            <div key={k} className="flex flex-col gap-3 px-5 py-5 md:px-6" data-testid={`field-${k}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-ink">{t(`fields.${k}`)}</h2>
                <StatusChip status={status} />
              </div>
              {mine ? (
                <FieldValue field={k} />
              ) : quotes.length ? (
                <ul className="flex flex-col gap-1.5">
                  {k === "nature"
                    ? p.draft!.fields.nature.categories.map((c) => (
                        <li key={c.category} className="flex flex-col gap-0.5 rounded-xl bg-sage-soft px-3.5 py-2">
                          <span className="text-sm font-medium text-ink">{t(`nature.${c.category}`)}</span>
                          <span className="text-xs text-ink-2">
                            {t("organise.youWrote")} “{c.quote}”
                          </span>
                        </li>
                      ))
                    : quotes.map((q) => (
                        <li key={q} className="rounded-xl bg-sage-soft px-3.5 py-2 text-[0.9375rem] leading-relaxed text-ink">
                          “{q}”
                        </li>
                      ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-3">{organised ? t("organise.notInAccount") : (CLARIFY_FIELDS as readonly string[]).includes(k) ? t("organise.addLater") : t("review.notGiven")}</p>
              )}
              {editing === k ? (
                <div className="rounded-2xl border border-line bg-paper/60 p-4">
                  <FieldEditor field={k} />
                  <button type="button" onClick={() => setEditing(null)} className="btn btn-secondary btn-sm mt-3" data-testid="field-done">
                    {t("organise.done")}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setEditing(k)} className="btn btn-quiet btn-sm w-fit px-0 text-brand" data-testid={`correct-${k}`}>
                  <PencilLine className="size-4" aria-hidden /> {quotes.length || mine ? t("organise.correct") : t("organise.add")}
                </button>
              )}
            </div>
          );
        })}
      </section>

      {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => p.goTo("tell")} disabled={p.busy} className="btn btn-quiet" data-testid="back">
          <ArrowLeft className="size-4" aria-hidden /> {t("nav.back")}
        </button>
        <button type="button" onClick={() => p.goTo("clarify")} disabled={p.busy} className="btn btn-primary btn-lg rounded-xl" data-testid="continue">
          {t("organise.continue")} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** A field's value as it now stands (the person's words or choices), for Organise and Review. */
export function FieldValue({ field }: { field: ComplaintField }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const format = useFormatter();
  const f = p.form;
  let text = "";
  if (field === "when") {
    const w = f.when;
    const exact = w.date ? format.dateTime(new Date(`${w.date}T12:00:00Z`), { dateStyle: "long" }) : "";
    text = w.choice === "EXACT" ? exact : w.choice === "APPROXIMATE" ? w.text : w.choice ? t(`clarify.whenChoice.${w.choice}`) : "";
  } else if (field === "nature") text = f.nature.categories.map((c) => t(`nature.${c}`)).join(", ");
  else if (field === "where" && f.where.declined) text = t("clarify.whereDecline");
  else text = f[field].text;
  return text ? (
    <p className="whitespace-pre-wrap break-words rounded-xl bg-brand-soft/30 px-3.5 py-2 text-[0.9375rem] leading-relaxed text-ink" data-testid={`value-${field}`}>
      {text}
    </p>
  ) : (
    <p className="text-sm text-ink-3" data-testid={`value-${field}`}>
      {t("review.notGiven")}
    </p>
  );
}
