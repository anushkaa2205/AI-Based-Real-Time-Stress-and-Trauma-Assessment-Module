"use client";

/**
 * The journey's frame (plan §6.3; six steps since the complaint redesign of 4 Dec 2026). The
 * AssessmentHeader sits above it (in the `/start` layout). Here: AssessmentProgress, the six steps
 * (Before you begin · Your account · Organise · Details · Review · Registered) with done, current and
 * upcoming states, then the step in one centred column. On phones it reads "Step 2 of 6 · Your account"
 * over a thin six-part bar. Privacy and Exit live in the header only.
 */
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { STEPS, type StepKey } from "./journey-model";

export function PortalShell({ step, wide, children }: { step: StepKey; wide?: boolean; children: React.ReactNode }) {
  return (
    <main className={`mx-auto flex w-full ${wide ? "max-w-6xl" : "max-w-3xl"} flex-1 flex-col gap-6 px-4 pb-8 pt-5 md:px-8 md:pt-7`} data-testid={`portal-${step}`}>
      <AssessmentProgress step={step} />
      {children}
    </main>
  );
}

export function AssessmentProgress({ step }: { step: StepKey }) {
  const t = useTranslations("portal");
  const current = STEPS.indexOf(step);
  return (
    <nav aria-label={t("stepsLabel")}>
      <ol className="hidden items-center lg:flex" data-testid="portal-steps">
        {STEPS.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s} className={`flex items-center ${i < STEPS.length - 1 ? "flex-1" : ""}`} aria-current={active ? "step" : undefined}>
              <span className="flex shrink-0 items-center gap-2">
                <span
                  className={`grid size-6 place-items-center rounded-full text-[0.6875rem] font-semibold ${done ? "bg-brand text-white" : active ? "bg-brand-soft text-brand ring-2 ring-brand" : "bg-surface text-ink-3 ring-1 ring-line"}`}
                  aria-hidden
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className={`whitespace-nowrap text-sm ${active ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3"}`}>
                  {t(`steps.${s}`)}
                  {done && <span className="sr-only"> ({t("stepDone")})</span>}
                </span>
              </span>
              {i < STEPS.length - 1 && <span className={`mx-2.5 h-px min-w-4 flex-1 ${done ? "bg-brand/40" : "bg-line"}`} aria-hidden />}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-2 lg:hidden" data-testid="portal-steps-mobile">
        <p className="text-sm text-ink-2">
          <span className="font-semibold text-ink">{t("stepOf", { n: current + 1, total: STEPS.length })}</span> · {t(`steps.${step}`)}
        </p>
        <div className="grid grid-cols-6 gap-1" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s} className={`h-1 rounded-full ${i < current ? "bg-brand" : i === current ? "bg-brand/60" : "bg-line"}`} />
          ))}
        </div>
      </div>
    </nav>
  );
}

export function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger" data-testid="portal-error">
      {text}
    </p>
  );
}

/** The heading every step opens with: an editorial title and one calm line. */
export function StepHeader({ title, lead }: { title: string; lead: string }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="display text-[2.25rem] leading-[1.06] text-ink md:text-[2.75rem]">{title}</h1>
      <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-ink-2">{lead}</p>
    </header>
  );
}
