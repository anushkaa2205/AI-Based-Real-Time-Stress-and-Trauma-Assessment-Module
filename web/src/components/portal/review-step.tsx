"use client";

/**
 * Step 5, "Review your complaint." (4 Dec 2026, plan §6.3). A document-style view of everything that
 * will be registered, in the person's own words: their details, what happened (their account, exactly
 * as they wrote it), date and place, people involved, other details, and attachments (preview only, not
 * submitted). Every section can be edited, and the original account is always shown. Never a score,
 * band, indicator or interpretation (rules 1 and 2).
 *
 * Nothing is registered until the person ticks "this is my account" and confirms once more. While the
 * complaint is being sent the page says so; Registered appears only after the module confirmed it; a
 * failure says so and Submit can be pressed again (it never registers twice).
 */
import { ArrowLeft, Check, Minus, PencilLine, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { ComplaintField } from "@/contracts/complaint";
import { AttachmentTray } from "./attachment-tray";
import type { DistrictOption } from "./consent-fields";
import { EmergencyPanel } from "./emergency-panel";
import { formProblems, todayIso } from "./journey-model";
import { FieldValue } from "./organise-step";
import { PortalDialog } from "./portal-dialog";
import { usePortal } from "./portal-provider";
import { ErrorLine, StepHeader } from "./portal-shell";

export function ReviewSection({ n, title, onEdit, children, testId }: { n: number; title: string; onEdit?: () => void; children: React.ReactNode; testId?: string }) {
  const t = useTranslations("portal.review");
  const p = usePortal();
  return (
    <section className="border-t border-line px-6 py-6 first:border-t-0 md:px-8" data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-baseline gap-3 font-display text-xl text-ink">
          <span className="num text-sm text-brand" aria-hidden>
            {n}.
          </span>
          {title}
        </h2>
        {onEdit && (
          <button type="button" onClick={onEdit} disabled={p.busy} className="btn btn-quiet btn-sm px-2 text-brand" data-testid={`${testId}-edit`}>
            <PencilLine className="size-4" aria-hidden /> {t("edit")}
            <span className="sr-only">: {title}</span>
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-sm text-ink-3">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

export function ReviewStep({ districts }: { districts: DistrictOption[] }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const names = useTranslations("languageNames");
  const locale = useLocale();
  const [mine, setMine] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [tried, setTried] = useState(false);
  const problems = formProblems(p.form, todayIso());
  const district = districts.find((d) => d.code === p.district);
  const field = (k: ComplaintField) => <FieldValue field={k} />;

  function trySubmit() {
    setTried(true);
    if (problems.length || !mine) return;
    setConfirm(true);
  }

  return (
    <div className="flex flex-col gap-6" data-testid="review">
      <StepHeader title={t("review.title")} lead={t("review.lead")} />

      {p.emergency && <EmergencyPanel panel={p.emergency} />}

      <article className="rounded-3xl border border-line bg-surface shadow-[0_1px_2px_rgb(12_26_31/0.04),0_16px_40px_-24px_rgb(12_26_31/0.18)]" aria-label={t("review.documentLabel")} data-testid="review-document">
        <header className="flex flex-col gap-1 border-b border-line px-6 py-5 md:px-8">
          <p className="eyebrow">{t("review.documentEyebrow")}</p>
          <p className="text-sm text-ink-2">{t("review.documentNote")}</p>
        </header>

        <ReviewSection n={1} title={t("review.s1")} onEdit={() => p.goTo("clarify")} testId="review-you">
          <dl>
            <Row label={t("clarify.fullName")}>
              <p className="font-medium text-ink" data-testid="review-name">{p.form.fullName || "—"}</p>
            </Row>
            <Row label={t("clarify.phone")}>
              <p className="num text-ink">{p.form.phone || "—"}</p>
            </Row>
            <Row label={t("clarify.email")}>
              <p className="text-ink">{p.form.email || t("review.notGiven")}</p>
            </Row>
            <Row label={t("begin.district")}>
              <p className="text-ink">{district ? `${district.name}, ${district.state}` : p.district}</p>
            </Row>
            <Row label={t("review.language")}>
              <p className="text-ink">{names(p.language ?? locale)}</p>
            </Row>
          </dl>
        </ReviewSection>

        <ReviewSection n={2} title={t("review.s2")} onEdit={() => p.goTo("tell")} testId="review-account">
          <p className="mb-2 text-xs font-medium text-ink-3">{t("review.ownWords")}</p>
          <p className="whitespace-pre-wrap break-words rounded-2xl bg-paper px-4 py-3.5 text-[0.9375rem] leading-relaxed text-ink" data-testid="review-account-text">
            {p.sentAccount ?? p.account}
          </p>
        </ReviewSection>

        <ReviewSection n={3} title={t("review.s3")} onEdit={() => p.goTo("organise")} testId="review-when-where">
          <dl>
            <Row label={t("fields.when")}>{field("when")}</Row>
            <Row label={t("fields.where")}>{field("where")}</Row>
          </dl>
          {tried && (problems.includes("whenRequired") || problems.includes("whenDate")) && <p className="mt-2 text-sm text-danger" role="alert">{t("clarify.err.whenRequired")}</p>}
        </ReviewSection>

        <ReviewSection n={4} title={t("review.s4")} onEdit={() => p.goTo("organise")} testId="review-who">
          {field("who")}
        </ReviewSection>

        <ReviewSection n={5} title={t("review.s5")} onEdit={() => p.goTo("organise")} testId="review-more">
          <dl>
            <Row label={t("fields.nature")}>{field("nature")}</Row>
            <Row label={t("fields.evidence")}>{field("evidence")}</Row>
            <Row label={t("fields.context")}>{field("context")}</Row>
          </dl>
          {p.draft?.organised && <p className="mt-3 text-xs leading-relaxed text-ink-3">{t("review.draftNote")}</p>}
        </ReviewSection>

        <ReviewSection n={6} title={t("review.s6")} onEdit={() => p.goTo("tell")} testId="review-files">
          {p.files.length ? <AttachmentTray compact /> : <p className="text-sm text-ink-3">{t("review.noFiles")}</p>}
        </ReviewSection>
      </article>

      <section className="rounded-3xl border border-line bg-surface p-6" data-testid="review-consent">
        <h2 className="font-semibold text-ink">{t("review.consentTitle")}</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {(
            [
              ["core", true],
              ["voiceAnalysis", p.consent.voiceAnalysis],
              ["shareWithCounsellor", p.consent.shareWithCounsellor],
              ["followUpContact", p.consent.followUpContact],
            ] as const
          ).map(([k, on]) => (
            <li key={k} className="flex items-center gap-3 rounded-xl border border-line/70 px-4 py-3" data-testid={`review-consent-${k}`} data-on={on}>
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${on ? "bg-brand text-white" : "bg-surface-2 text-ink-3"}`} aria-hidden>
                {on ? <Check className="size-3.5" strokeWidth={3} /> : <Minus className="size-3.5" />}
              </span>
              <span className="flex flex-col">
                <span className="text-sm font-medium text-ink">{t(`consent.${k}.title`)}</span>
                <span className="text-xs text-ink-3">{k === "core" ? t("consent.required") : on ? t("consent.on") : t("consent.off")}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm leading-relaxed text-ink-3">{t("review.consentNote")}</p>
      </section>

      <section className="rounded-2xl bg-sand-soft/80 p-6" data-testid="review-next">
        <h2 className="font-semibold text-ink">{t("review.nextTitle")}</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-ink-2">
          <li>{p.consent.shareWithCounsellor ? t("review.nextShared") : t("review.nextNotShared")}</li>
          <li>{t("review.nextTrack")}</li>
        </ul>
      </section>

      <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-5 ${mine ? "border-brand bg-brand-soft/30" : tried ? "border-danger/50" : "border-line bg-surface"}`} data-testid="confirm-mine">
        <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[var(--brand)]" checked={mine} onChange={(e) => setMine(e.target.checked)} data-testid="mine" />
        <span className="flex flex-col gap-1">
          <span className="font-medium text-ink">{t("review.mine")}</span>
          <span className="text-sm text-ink-2">{t("review.mineHint")}</span>
        </span>
      </label>
      {tried && !mine && <p className="-mt-3 text-sm text-danger" role="alert">{t("review.mineNeeded")}</p>}
      {tried && problems.length > 0 && <ErrorLine text={t("review.fixFirst")} />}

      {p.busy && (
        <p role="status" className="rounded-xl bg-sage-soft px-4 py-3 text-sm text-ink-2" data-testid="submitting">
          {t("review.submitting")}
        </p>
      )}
      {p.error && !p.busy && <ErrorLine text={`${t("review.failed")} ${t(`errors.${p.error}`)}`} />}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => p.goTo("clarify")} disabled={p.busy} className="btn btn-quiet" data-testid="back">
          <ArrowLeft className="size-4" aria-hidden /> {t("nav.back")}
        </button>
        <button type="button" onClick={trySubmit} disabled={p.busy} className="btn btn-primary btn-lg rounded-xl" data-testid="submit">
          <Send className="size-4" aria-hidden /> {p.busy ? t("review.submittingShort") : p.error ? t("review.retry") : t("review.submit")}
        </button>
      </div>

      <SubmissionConfirmation
        open={confirm}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          setConfirm(false);
          await p.submit();
        }}
      />
    </div>
  );
}

/** One calm check before the complaint is registered (it cannot be undone here). */
export function SubmissionConfirmation({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => Promise<void> }) {
  const t = useTranslations("portal");
  const p = usePortal();
  return (
    <PortalDialog open={open} onClose={onCancel} title={t("review.confirmTitle")} closeLabel={t("bar.close")} testId="confirm-dialog">
      <p className="text-[0.9375rem] leading-relaxed text-ink-2">{t("review.confirmBody")}</p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className="btn btn-secondary" data-testid="confirm-no">
          {t("review.confirmNo")}
        </button>
        <button type="button" onClick={() => void onConfirm()} disabled={p.busy} className="btn btn-primary" data-testid="confirm-yes">
          <Send className="size-4" aria-hidden /> {t("review.confirmYes")}
        </button>
      </div>
    </PortalDialog>
  );
}
