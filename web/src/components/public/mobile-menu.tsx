"use client";

/**
 * Small-screen menu for the public navbar (plan §6.1): the section links, Staff login and the
 * language switcher fold in here. Quick exit, 112 and 14566 stay in the help strip above.
 */
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { LanguageSwitcher } from "@/components/ui/language-switcher";

export function MobileMenu({
  links,
  dark,
  staff,
  register,
}: {
  links: { href: string; label: string }[];
  dark: boolean;
  staff: { href: string; label: string; testId: string };
  /** Label of Register a complaint, shown here on phones; absent while the portal is off. */
  register?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("public.nav");
  const item = `py-2.5 text-base font-medium no-underline ${dark ? "text-white/85" : "text-ink"}`;
  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? t("menuClose") : t("menuOpen")}
        onClick={() => setOpen((o) => !o)}
        className={`btn btn-sm ${dark ? "btn-ghost-light" : "btn-secondary"} px-2`}
        data-testid="menu-toggle"
      >
        {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
      </button>
      {open && (
        <div id="mobile-menu" className={`absolute inset-x-0 top-16 border-b px-5 py-3 shadow-raise ${dark ? "border-white/10 bg-night" : "border-line bg-paper"}`}>
          <nav aria-label={t("site")} className="flex flex-col">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className={item}>
                {l.label}
              </Link>
            ))}
            {register && (
              <Link href="/start" onClick={() => setOpen(false)} className={`${item} sm:hidden`} data-testid="nav-register-menu">
                {register}
              </Link>
            )}
            <Link href={staff.href} onClick={() => setOpen(false)} className={item} data-testid={`${staff.testId}-menu`}>
              {staff.label}
            </Link>
          </nav>
          <LanguageSwitcher tone={dark ? "light" : "dark"} align="start" className="mt-2 inline-flex md:hidden" />
        </div>
      )}
    </div>
  );
}
