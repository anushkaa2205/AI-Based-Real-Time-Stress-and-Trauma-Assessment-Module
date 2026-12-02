import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { portalEnabled } from "@/core/portal/client";
import { Wordmark } from "./wordmark";

/**
 * Public footer (reworked 2 Dec 2026): written for the person filing a complaint. What they can do,
 * where to learn more, the numbers to call right now, and Staff login. No project credits or
 * integration links: the landing page is for complainants only.
 * Text from messages/*.json in the site language.
 */
export async function SiteFooter() {
  const t = await getTranslations("public.footer");
  const nav = await getTranslations("public.nav");
  const h = await getTranslations("public.header");
  const portalOn = portalEnabled();
  const head = "text-sm font-semibold text-white";
  const link = "text-sm text-white/70 no-underline hover:text-white";
  return (
    <footer className="bg-night text-white">
      <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-14 md:grid-cols-[1.5fr_1fr_1fr_1fr] md:px-8">
        <div className="flex flex-col gap-3">
          <Wordmark tone="light" />
          <p className="max-w-xs text-sm leading-relaxed text-white/65">{t("tagline")}</p>
        </div>
        {portalOn && (
          <nav aria-label={t("colUse")} className="flex flex-col gap-2.5">
            <p className={head}>{t("colUse")}</p>
            <Link href="/start" className={link}>
              {nav("register")}
            </Link>
            <Link href="/track" className={link}>
              {nav("track")}
            </Link>
          </nav>
        )}
        <nav aria-label={t("colHelp")} className="flex flex-col gap-2.5">
          <p className={head}>{t("colHelp")}</p>
          <Link href="/#how-it-works" className={link}>
            {nav("howItWorks")}
          </Link>
          <Link href="/#privacy" className={link}>
            {t("privacy")}
          </Link>
          <Link href="/#questions" className={link}>
            {nav("questions")}
          </Link>
        </nav>
        <div className="flex flex-col gap-2.5">
          <p className={head}>{t("colNow")}</p>
          <a href="tel:14566" aria-label={h("helplineCall")} className={link}>
            {h("helpline")}
          </a>
          <a href="tel:112" aria-label={h("emergencyCall")} className={link}>
            {h("emergency")}
          </a>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex w-full max-w-7xl justify-end px-5 py-4 md:px-8">
          <Link href="/login" className="text-[0.8125rem] text-white/55 no-underline hover:text-white">
            {nav("staffLogin")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
