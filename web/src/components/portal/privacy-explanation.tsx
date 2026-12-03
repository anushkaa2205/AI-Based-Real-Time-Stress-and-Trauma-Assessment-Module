"use client";

/**
 * PrivacyExplanation (plan §6.3, 2 Dec 2026; complaint registration 4 Dec 2026): plain answers on what is
 * collected, how it is processed, how AI helps organise it, who can see it, files, how long it is kept,
 * what happens after submitting, changing your mind and what happens if you may be in danger. Every answer restates what the system already does (CLAUDE.md rules 1, 8, 9;
 * DATABASE.md §8.3 retention); nothing is promised beyond it. Links to the home page's privacy section.
 */
import { ChevronDown, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

const ITEMS = ["collect", "process", "ai", "speech", "access", "files", "keep", "after", "change", "safety"] as const;

export function PrivacyExplanation({ open }: { open?: boolean }) {
  const t = useTranslations("portal.privacy");
  return (
    <div className="flex flex-col" data-testid="privacy-explanation">
      <div className="divide-y divide-line border-y border-line">
        {ITEMS.map((k, i) => (
          <details key={k} className="group" open={open && i === 0}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 text-[0.9375rem] font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {t(`${k}Q`)}
              <ChevronDown className="size-4 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="pb-4 text-sm leading-relaxed text-ink-2">{t(`${k}A`)}</p>
          </details>
        ))}
      </div>
      <a href="/#privacy" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
        {t("more")} <ExternalLink className="size-3.5" aria-hidden />
      </a>
    </div>
  );
}
