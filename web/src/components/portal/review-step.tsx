"use client";

/**
 * Step 3, Review (plan §6.3, redesigned 2 Dec 2026; P-D5): "Review your conversation." What will be
 * registered (a complaint, district, language, how it was shared, answers and skipped questions),
 * the conversation in order with skipped questions marked, the choices given on step 1, a note to
 * correct or add, and what happens next. Never a score, band, indicator or interpretation (rules 1
 * and 2): only the person's own words and facts about the case. Answers cannot be edited, because the
 * module analysed each as it arrived; the note is how a correction reaches staff. Submit asks once
 * more, then ends the interaction; it cannot run twice.
 */
import { ArrowLeft, Check, Keyboard, Mic, Minus, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { DistrictOption } from "./consent-fields";
import { answerCount, reviewRows, sharedVia, skippedCount } from "./journey-model";
import { PortalDialog } from "./portal-dialog";
import { usePortal } from "./portal-provider";
import { ErrorLine } from "./portal-shell";

export function ReviewSection({ title, children, testId, aside }: { title: string; children: React.ReactNode; testId?: string; aside?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-6 md:p-7" data-testid={testId}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-xl text-ink md:text-[1.375rem]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function ReviewStep({ districts }: { districts: DistrictOption[] }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const names = useTranslations("languageNames");
  const locale = useLocale();
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const rows = reviewRows(p.turns);
  const answers = answerCount(p.turns);
  const skipped = skippedCount(p.turns);
  const via = sharedVia(p.turns);
  const district = districts.find((d) => d.code === p.district);
  const canSubmit = answers > 0 || note.trim().length > 0;

  const facts: [string, string][] = [
    [t("review.what"), t("review.whatValue")],
    [t("review.district"), district ? `${district.name}, ${district.state}` : p.district],
    [t("review.language"), names(p.language ?? locale)],
    [t("review.sharedBy"), via ? t(`review.shared.${via}`) : "—"],
    [t("review.answers"), String(answers)],
    [t("review.skippedCount"), String(skipped)],
  ];

  return (
    <div className="flex flex-col gap-8" data-testid="review">
      <header className="flex flex-col gap-2">
        <h1 className="display text-[2.5rem] leading-[1.05] text-ink md:text-5xl">{t("review.title")}</h1>
        <p className="max-w-xl text-[0.9375rem] leading-relaxed text-ink-2">{t("review.lead")}</p>
      </header>

      <ReviewSection title={t("review.summaryTitle")} testId="review-summary">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {facts.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5 border-b border-line/70 pb-3">
              <dt className="text-xs font-medium text-ink-3">{k}</dt>
              <dd className="text-[0.9375rem] font-medium text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </ReviewSection>

      <ReviewSection
        title={t("review.conversationTitle")}
        testId="review-conversation"
        aside={
          <button type="button" onClick={() => p.goTo("conversation")} disabled={p.busy} className="btn btn-quiet btn-sm" data-testid="review-edit">
            <ArrowLeft className="size-4" aria-hidden /> {t("review.back")}
          </button>
        }
      >
        {rows.length === 0 ? (
          <p className="text-ink-2">{t("review.nothing")}</p>
        ) : (
          <ol className="flex flex-col" data-testid="review-list">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-2 border-t border-line/70 py-4 first:border-t-0 first:pt-0 last:pb-0">
                {r.question && <p className={`font-display text-[1.0625rem] leading-snug ${r.skipped && !r.answers.length ? "text-ink-3" : "text-ink-2"}`}>{r.question}</p>}
                {r.skipped && !r.answers.length && (
                  <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-ink-3" data-testid="review-skipped">
                    <Minus className="size-3" aria-hidden /> {t("review.skipped")}
                  </p>
                )}
                {r.answers.map((a) => (
                  <div key={a.key} className="rounded-xl bg-sage-soft px-4 py-3">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                      {a.via === "speak" ? <Mic className="size-3.5" aria-hidden /> : <Keyboard className="size-3.5" aria-hidden />}
                      {a.via === "speak" ? t("conv.weHeard") : t("conv.youWrote")}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[0.9375rem] leading-relaxed text-ink">{a.text || (a.via === "speak" ? t("speak.heardNothing") : "")}</p>
                  </div>
                ))}
              </li>
            ))}
          </ol>
        )}
        <p className="mt-5 text-sm leading-relaxed text-ink-3">{t("review.editHint")}</p>
      </ReviewSection>

      <ReviewSection title={t("review.consentTitle")} testId="review-consent">
        <ul className="grid gap-3 sm:grid-cols-2">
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
      </ReviewSection>

      <section className="flex flex-col gap-2">
        <label htmlFor="review-note" className="text-lg font-semibold text-ink">
          {t("review.noteLabel")}
        </label>
        <p id="review-note-hint" className="text-sm text-ink-2">
          {t("review.noteHint")}
        </p>
        <textarea id="review-note" aria-describedby="review-note-hint" value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={2000} className="field mt-1" data-testid="note" />
      </section>

      <section className="rounded-2xl bg-sand-soft/80 p-6" data-testid="review-next">
        <h2 className="font-semibold text-ink">{t("review.nextTitle")}</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-ink-2">
          <li>{p.consent.shareWithCounsellor ? t("review.nextShared") : t("review.nextNotShared")}</li>
          <li>{t("review.nextTrack")}</li>
        </ul>
      </section>

      {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}
      <div className="flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => p.goTo("conversation")} disabled={p.busy} className="btn btn-quiet" data-testid="back-to-conversation">
          <ArrowLeft className="size-4" aria-hidden /> {t("review.back")}
        </button>
        <button type="button" onClick={() => setConfirm(true)} disabled={p.busy || !canSubmit} className="btn btn-primary btn-lg rounded-xl" data-testid="submit">
          <Send className="size-4" aria-hidden /> {p.busy ? t("review.submitting") : t("review.submit")}
        </button>
      </div>

      <SubmissionConfirmation
        open={confirm}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          setConfirm(false);
          await p.submit(note);
        }}
      />
    </div>
  );
}

/** SubmissionConfirmation: one calm check before the case is registered (it cannot be undone here). */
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
