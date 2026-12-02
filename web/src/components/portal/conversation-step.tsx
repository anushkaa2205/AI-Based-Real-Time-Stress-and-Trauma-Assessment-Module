"use client";

/**
 * Step 2, Conversation (plan §6.3, rebuilt 2 Dec 2026; trimmed 3 Dec 2026). A short introduction
 * ("Let's talk."), then one conversation workspace holding every line (the assistant's opening
 * included) with the composer at its foot. The workspace is tall from the start, and the composer
 * stays in view at the bottom of the screen while the conversation grows. Below it, only Continue to
 * review, once something has been shared. The emergency options open at once above the workspace and
 * stay open (the one risk signal a person may see, rule 1). The person answers in their own words:
 * no quick replies (PRODUCT_VISION.md).
 */
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConversationContainer } from "./conversation-container";
import { EmergencyPanel } from "./emergency-panel";
import { reviewAction } from "./journey-model";
import { usePortal } from "./portal-provider";
import { ErrorLine } from "./portal-shell";
import { ResponseComposer } from "./response-composer";

export function ConversationStep({ canTakeOver }: { canTakeOver: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const review = reviewAction(p.turns, p.closed);
  return (
    <div className="flex flex-col gap-5" data-testid="conversation">
      <header className="flex flex-col gap-1.5">
        <h1 className="display text-[2.25rem] leading-[1.05] text-ink md:text-[2.75rem]">{t("conv.title")}</h1>
        <p className="max-w-xl text-[0.9375rem] leading-relaxed text-ink-2">{t("conv.lead")}</p>
      </header>

      {p.emergency && <EmergencyPanel panel={p.emergency} />}

      <section className="flex flex-col rounded-3xl border border-line bg-surface shadow-[0_1px_2px_rgb(12_26_31/0.04),0_16px_40px_-24px_rgb(12_26_31/0.22)]" aria-label={t("steps.conversation")} data-testid="workspace">
        <div className="min-h-[max(16rem,calc(100svh-30rem))] px-4 pb-6 pt-6 md:px-8 md:pt-8">
          <ConversationContainer turns={p.turns} thinking={p.thinking} />
        </div>
        <div className="sticky bottom-0 z-10 flex flex-col gap-2 rounded-b-3xl border-t border-line bg-surface/95 px-3 pb-3 pt-3 backdrop-blur supports-[backdrop-filter]:bg-surface/90 md:px-5 md:pb-4">
          {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}
          <ResponseComposer canTakeOver={canTakeOver} />
        </div>
      </section>

      {review !== "none" && (
        <div className="flex justify-end">
          <button type="button" disabled={p.busy} onClick={() => p.goTo("review")} className={`btn ${review === "primary" ? "btn-primary" : "btn-secondary"} min-h-11 rounded-full px-5`} data-testid="finish">
            {t("conv.review")} <ArrowRight className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
