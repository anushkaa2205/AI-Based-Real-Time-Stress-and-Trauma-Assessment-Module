"use client";

/**
 * Public header (NIVARA_FLOW_AND_UI_PLAN.md §6.1, reworked 2 Dec 2026 after Anushka's reference design).
 * Experiment (2 Dec 2026): the top bar (ministry logo slot, problem-statement credit, NHAA name, 14566,
 * 112 and Quick exit) is removed; the floating navbar is the whole header and sticks to the top. Home,
 * Track your case, How it works, Privacy, FAQs and Contact (they scroll to home-page sections for now; the
 * current page sits in a soft pill), the language switcher and Staff login (Open my portal when signed in).
 * On small screens the links, Register a complaint, Staff login and the language switcher fold into the menu.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { MobileMenu } from "./mobile-menu";
import { Wordmark } from "./wordmark";

/** `portalHref` (role addresses): the signed-in staff member's own home; /staff forwards there when not given. */
export function SiteNav({ signedIn, portalOn, portalHref = "/staff" }: { signedIn: boolean; portalOn: boolean; portalHref?: string }) {
  const path = usePathname();
  const t = useTranslations("public.nav");
  // Navbar items (2 Dec 2026): sections of the home page until the info pages exist.
  const links = [
    { href: "/", label: t("homeLink"), active: path === "/" },
    { href: "/#track", label: t("trackCase"), active: false },
    { href: "/#how-it-works", label: t("howItWorks"), active: false },
    { href: "/#privacy", label: t("privacy"), active: false },
    { href: "/#questions", label: t("faqs"), active: false },
    { href: "/#contact", label: t("contact"), active: false },
  ];
  const staff = signedIn ? { href: portalHref, label: t("openPortal"), testId: "nav-portal" } : { href: "/login", label: t("staffLogin"), testId: "nav-staff-login" };
  return (
    <>
      {/* Floating navbar, sticky at the top */}
      <div className="sticky top-0 z-40 mx-auto w-full max-w-7xl px-3 pt-3 sm:px-4 md:px-8">
        <header className="relative flex h-16 items-center justify-between gap-3 rounded-2xl border border-line/70 bg-surface px-3 shadow-raise md:px-4" data-testid="site-header">
          <Link href="/" className="shrink-0 no-underline xl:hidden" aria-label={t("home")}>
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
