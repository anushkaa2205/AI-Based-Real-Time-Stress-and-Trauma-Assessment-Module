"use client";

/**
 * Public header (NIVARA_FLOW_AND_UI_PLAN.md §6.1, reworked 2 Dec 2026 for the complainant landing page).
 * Two rows:
 *  1. The help strip, sticky on every public page: NHAA helpline 14566 and Emergency 112 (tap to call),
 *     the language switcher and Quick exit. Quick exit and 112 therefore stay on screen while the
 *     person scrolls, on phones too (P-D6).
 *  2. The main navbar: the wordmark, How it works, Questions, Track your complaint, Staff login (or
 *     Open my portal) and Register a complaint. On small screens the links, the language switcher
 *     and Staff login fold into the menu. Dark over the home page's hero, light everywhere else.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, LogIn, Phone, Siren } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { MobileMenu } from "./mobile-menu";
import { QuickExit } from "./quick-exit";
import { Wordmark } from "./wordmark";

export function SiteNav({ signedIn, portalOn }: { signedIn: boolean; portalOn: boolean }) {
  const dark = usePathname() === "/";
  const t = useTranslations("public.nav");
  const h = useTranslations("public.header");
  const links = [
    { href: "/#how-it-works", label: t("howItWorks") },
    { href: "/#questions", label: t("questions") },
    ...(portalOn ? [{ href: "/track", label: t("track") }] : []),
  ];
  const quiet = dark ? "text-white/75 hover:text-white" : "text-ink-2 hover:text-ink";
  const staff = signedIn ? { href: "/staff", label: t("openPortal"), testId: "nav-portal" } : { href: "/login", label: t("staffLogin"), testId: "nav-staff-login" };
  return (
    <>
      {/* 1. Help strip: always on screen */}
      <div className="sticky top-0 z-40 bg-night-2 text-white" data-testid="help-strip">
        <div className="mx-auto flex h-11 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-4 md:px-8">
          <div className="flex items-center gap-3 sm:gap-5">
            <a href="tel:14566" aria-label={h("helplineCall")} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[0.8125rem] font-medium text-white/85 no-underline hover:text-white" data-testid="call-helpline">
              <Phone className="size-3.5 text-marigold" aria-hidden />
              <span className="hidden sm:inline">{h("helpline")}</span>
              <span className="sm:hidden">14566</span>
            </a>
            <a href="tel:112" aria-label={h("emergency")} title={h("emergencyCall")} className="inline-flex items-center gap-1.5 whitespace-nowrap text-[0.8125rem] font-semibold text-white no-underline hover:text-marigold" data-testid="call-emergency">
              <Siren className="size-3.5 text-[#ff8a7a]" aria-hidden />
              <span className="hidden sm:inline">{h("emergency")}</span>
              <span className="sm:hidden">112</span>
            </a>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher tone="light" className="hidden md:inline-flex" />
            <QuickExit tone="light" />
          </div>
        </div>
      </div>

      {/* 2. Main navbar */}
      <header className={`relative z-30 ${dark ? "bg-night text-white" : "border-b border-line bg-paper text-ink"}`} data-testid="site-header">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-3 sm:px-4 md:px-8">
          <Link href="/" className="shrink-0 no-underline" aria-label={t("home")}>
            <Wordmark tone={dark ? "light" : "dark"} />
          </Link>
          <nav aria-label={t("site")} className="hidden items-center gap-7 lg:flex">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className={`whitespace-nowrap text-sm font-medium no-underline transition-colors ${quiet}`}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link href={staff.href} className={`btn btn-sm hidden whitespace-nowrap lg:inline-flex ${dark ? "btn-ghost-light" : "btn-secondary"}`} data-testid={staff.testId}>
              {signedIn ? (
                <>
                  {staff.label} <ArrowRight className="size-4" aria-hidden />
                </>
              ) : (
                <>
                  <LogIn className="size-4" aria-hidden /> {staff.label}
                </>
              )}
            </Link>
            {portalOn && (
              <Link href="/start" className="btn btn-sm btn-accent hidden whitespace-nowrap sm:inline-flex" data-testid="nav-register">
                {t("register")}
              </Link>
            )}
            <MobileMenu links={links} dark={dark} staff={staff} register={portalOn ? t("register") : undefined} />
          </div>
        </div>
      </header>
    </>
  );
}
