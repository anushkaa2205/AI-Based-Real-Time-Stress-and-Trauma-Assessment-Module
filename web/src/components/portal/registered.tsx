"use client";

/**
 * Step 6, Registered (plan §6.3; complaint registration since 4 Dec 2026): shown only after the module
 * stored the complaint and returned the docket number. The reference number is the largest thing on the
 * page, with Copy and Track, then the date it was registered, what happens next, follow-up if the person
 * asked for it, and the numbers to call. No promise of contact or of a response time: the system
 * guarantees neither. The optional wellbeing assessment is not offered yet (deferred, 4 Dec 2026).
 */
import Link from "next/link";
import { Check, Copy, Home, PhoneCall, Search, Siren } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

export function Registered({ docketNumber, submittedAt, followUp, onHome }: { docketNumber: string; submittedAt: Date | null; followUp: boolean; onHome: () => void }) {
  const format = useFormatter();
  const t = useTranslations("portal.registered");
  const h = useTranslations("public.header");
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(docketNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable: the number is on screen */
    }
  }
  return (
    <div className="flex flex-col gap-8" data-testid="registered">
      <header className="flex flex-col items-start gap-4">
        <span className="grid size-12 place-items-center rounded-full bg-sage-soft text-brand ring-1 ring-sage" aria-hidden>
          <Check className="size-6" />
        </span>
        <h1 className="display text-[2.25rem] leading-[1.08] text-ink md:text-[2.75rem]">{t("title")}</h1>
        <p className="max-w-xl text-[0.9375rem] leading-relaxed text-ink-2">{t("lead")}</p>
      </header>

      <section className="rounded-2xl border border-line bg-surface p-6 md:p-8" aria-labelledby="docket-label">
        <p id="docket-label" className="text-sm font-medium text-ink-3">
          {t("docketLabel")}
        </p>
        <p className="num mt-2 select-all text-2xl font-medium tracking-wider text-ink sm:text-4xl" data-testid="docket">
          {docketNumber}
        </p>
        {submittedAt && (
          <p className="mt-3 text-sm text-ink-2" data-testid="registered-on">
            {t("registeredOn", { date: format.dateTime(submittedAt, { dateStyle: "long", timeStyle: "short" }) })}
          </p>
        )}
        <p className="mt-1 text-sm text-ink-2">{t("keep")}</p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={copy} className="btn btn-secondary" data-testid="copy-docket">
            {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} {copied ? t("copied") : t("copy")}
          </button>
          <Link href={`/track/${docketNumber}`} className="btn btn-primary" data-testid="track-this">
            <Search className="size-4" aria-hidden /> {t("track")}
          </Link>
        </div>
      </section>

      <section className="rounded-2xl bg-sand-soft/80 p-6" data-testid="registered-next">
        <h2 className="font-semibold text-ink">{t("nextTitle")}</h2>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed text-ink-2">
          <li>{t("next1")}</li>
          <li>{t("next2")}</li>
          <li>{t("next3")}</li>
          {followUp && <li data-testid="registered-follow-up">{t("followUp")}</li>}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold text-ink">{t("helpTitle")}</h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <a href="tel:14566" className="btn btn-secondary">
            <PhoneCall className="size-4" aria-hidden /> {h("helpline")}
          </a>
          <a href="tel:112" className="btn btn-danger">
            <Siren className="size-4" aria-hidden /> {h("emergency")}
          </a>
        </div>
      </section>

      <Link href="/" onClick={onHome} className="btn btn-quiet self-start" data-testid="back-home">
        <Home className="size-4" aria-hidden /> {t("home")}
      </Link>
    </div>
  );
}
