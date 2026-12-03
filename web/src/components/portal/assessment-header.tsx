"use client";

/**
 * AssessmentHeader (2 Dec 2026, plan §6.3): the journey's only navigation. Nivara and "A space to be
 * heard" on the left; language, Privacy and Exit on the right. No public site links and no Staff
 * login during the journey. Exit asks first once the person has written anything or the case has started
 * (what was sent has already reached the helpline; no case number without Submit; nothing is saved).
 */
import { LogOut, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Wordmark } from "@/components/public/wordmark";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { PortalDialog } from "./portal-dialog";
import { usePortal } from "./portal-provider";
import { PrivacyExplanation } from "./privacy-explanation";

export function AssessmentHeader() {
  const t = useTranslations("portal");
  const p = usePortal();
  const router = useRouter();
  const [privacy, setPrivacy] = useState(false);
  const [exit, setExit] = useState(false);
  const started = (!!p.interactionId || !!p.account.trim()) && p.stage !== "registered";

  function leave() {
    setExit(false);
    p.reset();
    router.push("/");
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75" data-testid="assessment-header">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Wordmark size="md" />
          <span className="hidden h-5 w-px bg-line sm:block" aria-hidden />
          <span className="hidden truncate font-display text-[0.9375rem] italic text-ink-2 sm:block">{t("header.tagline")}</span>
        </div>
        <nav aria-label={t("header.label")} className="flex shrink-0 items-center gap-1">
          <LanguageSwitcher />
          <button type="button" onClick={() => setPrivacy(true)} className="btn btn-quiet btn-sm min-h-10 px-2.5" data-testid="portal-privacy">
            <ShieldCheck className="size-4" aria-hidden />
            <span className="hidden sm:inline">{t("bar.privacy")}</span>
            <span className="sr-only sm:hidden">{t("bar.privacy")}</span>
          </button>
          <button type="button" onClick={() => (started ? setExit(true) : leave())} className="btn btn-quiet btn-sm min-h-10 px-2.5" data-testid="portal-exit">
            <LogOut className="size-4" aria-hidden />
            <span className="hidden sm:inline">{t("bar.exit")}</span>
            <span className="sr-only sm:hidden">{t("bar.exit")}</span>
          </button>
        </nav>
      </div>

      <PortalDialog open={privacy} onClose={() => setPrivacy(false)} title={t("privacy.title")} closeLabel={t("bar.close")} testId="privacy-dialog">
        <PrivacyExplanation />
      </PortalDialog>
      <PortalDialog open={exit} onClose={() => setExit(false)} title={t("bar.exitTitle")} closeLabel={t("bar.close")} testId="exit-dialog">
        <p className="text-[0.9375rem] leading-relaxed text-ink-2">{t("bar.exitBody")}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => setExit(false)} className="btn btn-secondary" data-testid="exit-stay">
            {t("bar.exitStay")}
          </button>
          <button type="button" onClick={leave} className="btn btn-primary" data-testid="exit-leave">
            {t("bar.exitLeave")}
          </button>
        </div>
      </PortalDialog>
    </header>
  );
}
