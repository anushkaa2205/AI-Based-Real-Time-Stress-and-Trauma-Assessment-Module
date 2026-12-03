"use client";

/**
 * Step 4, "A few details" (4 Dec 2026, plan §6.3). Not a chatbot: one calm page with only the questions
 * the account did not clearly answer (fixed when the person arrives, so nothing vanishes while they
 * answer), then the contact details the helpline needs to register a complaint. If the account gave a
 * partial answer, it is shown ("You wrote: …") so the person never has to repeat it. Required and
 * optional are marked; each required detail says why it is needed; "I don't remember" and "I'd rather
 * not say" are real answers. A progress line shows what is left.
 */
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { normalisePhone } from "@/contracts/complaint";
import type { DistrictOption } from "./consent-fields";
import { EmergencyPanel } from "./emergency-panel";
import { FieldEditor } from "./field-editor";
import { answered, formProblems, todayIso, type FormProblem } from "./journey-model";
import { usePortal } from "./portal-provider";
import { ErrorLine, StepHeader } from "./portal-shell";

function Badge({ required }: { required: boolean }) {
  const t = useTranslations("portal.clarify");
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${required ? "bg-sand-soft text-ink" : "bg-surface-2 text-ink-3"}`}>{required ? t("required") : t("optional")}</span>;
}

export function ClarifyStep({ districts }: { districts: DistrictOption[] }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const [tried, setTried] = useState(false);
  const problems = formProblems(p.form, todayIso());
  const show = (k: FormProblem) => tried && problems.includes(k);
  const questions = p.clarify;
  const contactDone = (p.form.fullName.trim().length >= 2 ? 1 : 0) + (normalisePhone(p.form.phone) ? 1 : 0);
  const total = questions.length + 2;
  const done = questions.filter((k) => answered(p.form, k)).length + contactDone;
  const district = districts.find((d) => d.code === p.district);

  function cont() {
    setTried(true);
    if (problems.length) {
      document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    p.goTo("review");
  }

  return (
    <div className="flex flex-col gap-6" data-testid="clarify">
      <StepHeader title={t("clarify.title")} lead={questions.length ? t("clarify.lead") : t("clarify.leadNone")} />

      {p.emergency && <EmergencyPanel panel={p.emergency} />}

      <div className="flex flex-col gap-2" data-testid="clarify-progress">
        <p className="text-sm text-ink-2">{t("clarify.progress", { done, total })}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round((done / Math.max(total, 1)) * 100)}%` }} />
        </div>
      </div>

      {questions.length > 0 && (
        <ol className="flex flex-col gap-4" data-testid="clarify-questions">
          {questions.map((k, i) => {
            const quotes = p.draft?.fields[k].quotes ?? [];
            const required = k === "when";
            return (
              <li key={k} className="rounded-3xl border border-line bg-surface p-5 md:p-6" data-testid={`clarify-${k}`}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <h2 className="flex gap-3 text-lg font-semibold leading-snug text-ink">
                    <span className="num text-brand" aria-hidden>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    {t(`clarify.q.${k}`)}
                  </h2>
                  <Badge required={required} />
                </div>
                {quotes.length > 0 && (
                  <p className="mb-3 rounded-xl bg-sage-soft px-3.5 py-2 text-sm text-ink-2" data-testid="you-wrote">
                    {t("organise.youWrote")} “{quotes.join("; ")}”
                  </p>
                )}
                <FieldEditor field={k} invalid={k === "when" && (show("whenRequired") || show("whenDate"))} />
                {k === "when" && show("whenRequired") && <p className="mt-2 text-sm text-danger" role="alert">{t("clarify.err.whenRequired")}</p>}
                {k === "when" && show("whenDate") && <p className="mt-2 text-sm text-danger" role="alert">{t("clarify.err.whenDate")}</p>}
              </li>
            );
          })}
        </ol>
      )}

      <section className="rounded-3xl border border-line bg-surface p-5 md:p-6" aria-labelledby="contact-title" data-testid="clarify-contact">
        <h2 id="contact-title" className="text-lg font-semibold text-ink">
          {t("clarify.contactTitle")}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t("clarify.contactWhy")}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="flex items-center gap-2">
              <span className="label">{t("clarify.fullName")}</span>
              <Badge required />
            </span>
            <input
              type="text"
              autoComplete="name"
              className="field min-h-11"
              maxLength={100}
              value={p.form.fullName}
              aria-invalid={show("nameRequired") || undefined}
              onChange={(e) => p.setForm((f) => ({ ...f, fullName: e.target.value }))}
              data-testid="full-name"
            />
            {show("nameRequired") && <span className="text-sm text-danger" role="alert">{t("clarify.err.nameRequired")}</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-2">
              <span className="label">{t("clarify.phone")}</span>
              <Badge required />
            </span>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className="field min-h-11"
              maxLength={20}
              value={p.form.phone}
              placeholder="98765 43210"
              aria-invalid={show("phoneRequired") || show("phoneInvalid") || undefined}
              onChange={(e) => p.setForm((f) => ({ ...f, phone: e.target.value }))}
              data-testid="phone"
            />
            {show("phoneRequired") && <span className="text-sm text-danger" role="alert">{t("clarify.err.phoneRequired")}</span>}
            {show("phoneInvalid") && <span className="text-sm text-danger" role="alert">{t("clarify.err.phoneInvalid")}</span>}
          </label>
          <label className="flex flex-col gap-1">
            <span className="flex items-center gap-2">
              <span className="label">{t("clarify.email")}</span>
              <Badge required={false} />
            </span>
            <input
              type="email"
              autoComplete="email"
              className="field min-h-11"
              maxLength={200}
              value={p.form.email}
              aria-invalid={show("emailInvalid") || undefined}
              onChange={(e) => p.setForm((f) => ({ ...f, email: e.target.value }))}
              data-testid="email"
            />
            {show("emailInvalid") && <span className="text-sm text-danger" role="alert">{t("clarify.err.emailInvalid")}</span>}
          </label>
        </div>
        <dl className="mt-5 flex flex-wrap items-baseline gap-x-2 border-t border-line pt-4 text-sm">
          <dt className="text-ink-3">{t("begin.district")}:</dt>
          <dd className="font-medium text-ink" data-testid="clarify-district">
            {district ? `${district.name}, ${district.state}` : p.district}
          </dd>
        </dl>
        <p className="mt-3 text-xs leading-relaxed text-ink-3">{t("clarify.contactPrivacy")}</p>
      </section>

      {tried && problems.length > 0 && <ErrorLine text={t("clarify.fixAbove")} />}
      {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => p.goTo("organise")} className="btn btn-quiet" data-testid="back">
          <ArrowLeft className="size-4" aria-hidden /> {t("nav.back")}
        </button>
        <button type="button" onClick={cont} className="btn btn-primary btn-lg rounded-xl" data-testid="continue">
          {t("clarify.continue")} <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
