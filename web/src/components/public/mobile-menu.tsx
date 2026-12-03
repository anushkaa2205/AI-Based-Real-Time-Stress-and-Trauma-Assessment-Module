"use client";

/**
 * Small-screen menu for the floating public navbar (plan §6.1): the links, Register a complaint, Staff
 * login and (on phones) the language switcher fold in here. Quick exit, 112 and 14566 stay in the top bar.
 */
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { LanguageSwitcher } from "@/components/ui/language-switcher";

export function MobileMenu({
  links,
  staff,
  register,
}: {
  links: { href: string; label: string; active?: boolean }[];
  staff: { href: string; label: string; testId: string };
  /** Label of Register a complaint; absent while the portal is off. */
  register?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("public.nav");
  const item = "rounded-lg px-3 py-2.5 text-base font-medium text-ink no-underline hover:bg-surface-2";
  return (
    <div className="xl:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? t("menuClose") : t("menuOpen")}
        onClick={() => setOpen((o) => !o)}
        className="btn btn-sm btn-secondary px-2"
        data-testid="menu-toggle"
      >
        {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
      </button>
      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-full mt-2 rounded-2xl border border-line bg-surface p-3 shadow-raise">
          <nav aria-label={t("site")} className="flex flex-col">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} aria-current={l.active ? "page" : undefined} className={`${item} ${l.active ? "bg-brand-soft text-brand-deep" : ""}`}>
                {l.label}
              </Link>
            ))}
            {register && (
              <Link href="/start" onClick={() => setOpen(false)} className={item} data-testid="nav-register-menu">
                {register}
              </Link>
            )}
            <Link href={staff.href} onClick={() => setOpen(false)} className={item} data-testid={`${staff.testId}-menu`}>
              {staff.label}
            </Link>
          </nav>
          <LanguageSwitcher align="start" className="mt-2 inline-flex md:hidden" />
        </div>
      )}
    </div>
  );
}
