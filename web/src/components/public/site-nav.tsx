"use client";

/**
 * Public header (NIVARA_FLOW_AND_UI_PLAN.md §6.1, reworked 2 Dec 2026 after Anushka's reference design).
 * Light, in the existing Nivara palette. Two rows:
 *  1. The top bar, sticky on every public page: a dashed "Ministry logo" placeholder with the problem
 *     statement credit (SIH26093, Ministry of Social Justice and Empowerment), the NHAA name, NHAA
 *     helpline 14566 and Emergency 112 (tap to call), and Quick exit. No State Emblem or official logo. Quick exit and 112 therefore stay on screen while the person
 *     scrolls, on phones too (P-D6).
 *  2. A floating, rounded navbar: Home, About Nivara, AI Assessment, Support & Resources, For Professionals
 *     and Contact (for now they scroll to home-page sections; the current page sits in a soft pill), the language switcher and Login (staff sign-in; Open my portal when signed in). On small screens
 *     the links, Register a complaint, Staff login and the language switcher fold into the menu.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Phone, Siren, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { MobileMenu } from "./mobile-menu";
import { QuickExit } from "./quick-exit";
import { Wordmark } from "./wordmark";

export function SiteNav({ signedIn, portalOn }: { signedIn: boolean; portalOn: boolean }) {
  const path = usePathname();
  const t = useTranslations("public.nav");
  const h = useTranslations("public.header");
  // Navbar items after Anushka's reference header. Until the info pages exist they scroll to sections of
  // the home page; For Professionals opens the staff sign-in.
  const links = [
    { href: "/", label: t("homeLink"), active: path === "/" },
    { href: "/#how-it-works", label: t("about"), active: false },
    { href: "/#privacy", label: t("ai"), active: false },
    { href: "/#questions", label: t("support"), active: false },
    { href: "/login", label: t("professionals"), active: false },
    { href: "/#contact", label: t("contact"), active: false },
  ];
  const staff = signedIn ? { href: "/staff", label: t("openPortal"), testId: "nav-portal" } : { href: "/login", label: t("login"), testId: "nav-staff-login" };
  return (
    <>
      {/* 1. Top bar: always on screen */}
      <div className="sticky top-0 z-40 bg-paper/95 backdrop-blur" data-testid="help-strip">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-4 md:h-16 md:px-8">
          <div className="hidden items-center gap-5 md:flex">
            {/* Placeholder where an official logo would go once the portal is adopted. Deliberately not
                the State Emblem or any real logo: Nivara must never pass as an official government site. */}
            <div className="flex items-center gap-3">
              <span
                className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-dashed border-ink-3/60 px-1.5 text-center text-[0.4375rem] font-semibold uppercase leading-tight tracking-wide text-ink-3"
                title={h("logoSlot")}
                data-testid="logo-slot"
              >
                {h("logoSlot")}
              </span>
              <p className="text-[0.8125rem] leading-snug text-ink-2">
                {h("credit1")}
                <br />
                <span className="font-semibold text-ink">{h("credit2")}</span>
              </p>
            </div>
            <span aria-hidden className="hidden h-9 w-px bg-line xl:block" />
            <p className="hidden text-[0.8125rem] leading-snug text-ink-2 xl:block">
              <span className="font-semibold text-ink">{h("nhaa1")}</span>
              <br />
              {h("nhaa2")}
            </p>
          </div>
          <div className="flex items-center gap-3 sm:gap-5">
            <a href="tel:14566" aria-label={h("helplineCall")} className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-ink no-underline hover:text-brand md:text-base" data-testid="call-helpline">
              <Phone className="size-4 text-ink md:size-5" aria-hidden />
              <span className="hidden sm:inline">{h("helpline")}</span>
              <span className="sm:hidden">14566</span>
            </a>
            <span aria-hidden className="hidden h-6 w-px bg-line sm:block" />
            <a href="tel:112" aria-label={h("emergency")} title={h("emergencyCall")} className="inline-flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-ink no-underline hover:text-danger md:text-base" data-testid="call-emergency">
              <Siren className="size-4 text-danger md:size-5" aria-hidden />
              <span className="hidden sm:inline">{h("emergency")}</span>
              <span className="sm:hidden">112</span>
            </a>
            <QuickExit />
          </div>
        </div>
      </div>

      {/* 2. Floating navbar */}
      <div className="relative z-30 mx-auto w-full max-w-7xl px-3 pt-2 sm:px-4 md:px-8">
        <header className="relative flex h-16 items-center justify-between gap-3 rounded-2xl border border-line/70 bg-surface px-3 shadow-raise md:px-4" data-testid="site-header">
          <Link href="/" className="shrink-0 no-underline md:hidden" aria-label={t("home")}>
            <Wordmark />
          </Link>
          <nav aria-label={t("site")} className="hidden items-center gap-1 xl:flex">
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                aria-current={l.active ? "page" : undefined}
                className={`whitespace-nowrap rounded-xl px-4 py-2 text-[0.9375rem] font-medium no-underline transition-colors ${l.active ? "bg-brand-soft text-brand-deep" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2.5">
            <LanguageSwitcher className="hidden md:inline-flex" />
            <Link href={staff.href} className="btn btn-primary hidden whitespace-nowrap px-5 lg:inline-flex" data-testid={staff.testId}>
              {signedIn ? (
                <>
                  {staff.label} <ArrowRight className="size-4" aria-hidden />
                </>
              ) : (
                <>
                  <UserRound className="size-4" aria-hidden /> {staff.label}
                </>
              )}
            </Link>
            <MobileMenu links={links} staff={staff} register={portalOn ? t("register") : undefined} />
          </div>
        </header>
      </div>
    </>
  );
}
