/**
 * Home page (reworked 2 Dec 2026; was Phase P task P.6, NIVARA_FLOW_AND_UI_PLAN.md §6.2). The landing
 * page of the Nivara portal, written only for the person who wants to register or follow a complaint.
 * Hero with Register a complaint and a docket card (track field and the statuses a complaint moves
 * through), how it works, privacy and safety, questions, and an urgent-help band.
 * Never a score, band, indicator or staff screenshot (rule 1), and no invented numbers, testimonials
 * or logos. With the portal off, Register and the track card are hidden and the module is unaffected
 * (FR-API-05). All text comes from messages/*.json in the site language (P-D7).
 */
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, LogOut, Phone, ShieldCheck, Siren, SlidersHorizontal, UserRoundCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { TrackForm } from "@/components/public/track-form";
import { portalEnabled } from "@/core/portal/client";
import { CASE_STATUSES } from "@/models/enums";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: { absolute: (await getTranslations("public.home"))("metaTitle") } };
}

export default async function HomePage() {
  const portalOn = portalEnabled();
  const t = await getTranslations("public.home");
  const status = await getTranslations("track.status");
  const facts = [t("factFree"), t("factLanguages"), t("factWays"), t("factSkip")];
  const steps = [1, 2, 3].map((n) => ({ n, title: t(`step${n}Title`), body: t(`step${n}Body`) }));
  const privacy = [
    { icon: UserRoundCheck, title: t("priv1Title"), body: t("priv1Body") },
    { icon: ShieldCheck, title: t("priv2Title"), body: t("priv2Body") },
    { icon: SlidersHorizontal, title: t("priv3Title"), body: t("priv3Body") },
    { icon: LogOut, title: t("priv4Title"), body: t("priv4Body") },
  ];
  const faqs = [1, 2, 3, 4, 5, 6].map((n) => ({ q: t(`faq${n}Q`), a: t(`faq${n}A`) }));

  return (
    <>
      {/* Hero */}
      <section className="panel-night relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -right-48 -top-56 size-[40rem] rounded-full bg-brand/45 blur-3xl" />
          <div className="absolute -bottom-56 left-[-10rem] size-[30rem] rounded-full bg-marigold/12 blur-3xl" />
        </div>
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-20 pt-14 md:px-8 md:pb-24 md:pt-20 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
          <div className="flex flex-col gap-6">
            <h1 className="display rise max-w-2xl text-[2.5rem] leading-[1.08] text-white md:text-[3.5rem]">{t("headline")}</h1>
            <p className="rise rise-2 max-w-xl text-lg leading-relaxed text-white/75">{t("lead")}</p>
            {portalOn ? (
              <div className="rise rise-3 flex flex-col gap-5" data-testid="hero-actions">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  <Link href="/start" className="btn btn-accent btn-lg" data-testid="start">
                    {t("register")} <ArrowRight className="size-5" aria-hidden />
                  </Link>
                  <a href="tel:14566" className="text-sm font-medium text-white/80 underline underline-offset-4 decoration-white/30 hover:text-white">
                    {t("preferTalk")}
                  </a>
                </div>
                <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/70" data-testid="hero-facts">
                  {facts.map((f) => (
                    <li key={f} className="inline-flex items-center gap-1.5">
                      <Check className="size-4 text-marigold" aria-hidden /> {f}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="rise rise-3 max-w-xl rounded-xl border border-white/15 px-4 py-3 text-white/80" data-testid="portal-off">
                {t("portalOff")}
              </p>
            )}
          </div>

          {portalOn && (
            <div className="rise rise-3 rounded-2xl border-t-4 border-marigold bg-paper p-6 text-ink shadow-raise md:p-7" data-testid="track-card">
              <h2 className="text-lg font-semibold">{t("trackCardTitle")}</h2>
              <p className="hint mt-1 mb-4">{t("trackCardLead")}</p>
              <TrackForm />
              <div className="mt-6 border-t border-line pt-5">
                <p className="text-sm font-semibold text-ink-2">{t("journeyTitle")}</p>
                <ol className="mt-3 flex flex-col" data-testid="status-journey">
                  {CASE_STATUSES.map((s, i) => (
                    <li key={s} className="relative flex items-center gap-3 py-1.5 text-[0.9375rem] text-ink">
                      {i < CASE_STATUSES.length - 1 && <span aria-hidden className="absolute left-[4.5px] top-1/2 h-full w-px bg-brand/30" />}
                      <span aria-hidden className="relative size-2.5 shrink-0 rounded-full border-2 border-brand bg-paper" />
                      {status(s)}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-14">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 md:grid-cols-[0.8fr_1.2fr] md:gap-16 md:px-8 md:py-24">
          <h2 className="display text-3xl md:text-[2.5rem] md:leading-[1.1]">{t("howTitle")}</h2>
          <ol className="flex flex-col">
            {steps.map((s) => (
              <li key={s.n} className="grid grid-cols-[3rem_1fr] gap-4 border-t border-line py-6 first:border-t-0 first:pt-0 last:pb-0">
                <span className="display text-4xl leading-none text-brand" aria-hidden>
                  {s.n}
                </span>
                <div>
                  <h3 className="text-lg font-semibold leading-snug text-ink">{s.title}</h3>
                  <p className="mt-1.5 max-w-prose text-[0.9375rem] leading-relaxed text-ink-2">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Privacy and safety */}
      <section id="privacy" className="scroll-mt-14 border-y border-line bg-surface">
        <div className="mx-auto w-full max-w-6xl px-5 py-20 md:px-8 md:py-24">
          <h2 className="display max-w-2xl text-3xl md:text-[2.5rem] md:leading-[1.1]">{t("privacyTitle")}</h2>
          <p className="mt-4 max-w-2xl text-[0.9375rem] leading-relaxed text-ink-2">{t("privacyLead")}</p>
          <ul className="mt-12 grid gap-x-12 gap-y-9 sm:grid-cols-2" data-testid="privacy-points">
            {privacy.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
                  <p.icon className="size-5" />
                </span>
                <div>
                  <h3 className="font-semibold text-ink">{p.title}</h3>
                  <p className="mt-1 text-[0.9375rem] leading-relaxed text-ink-2">{p.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className="scroll-mt-14">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-5 py-20 md:grid-cols-[0.8fr_1.2fr] md:gap-16 md:px-8 md:py-24">
          <h2 className="display text-3xl md:text-[2.5rem] md:leading-[1.1]">{t("faqTitle")}</h2>
          <div className="divide-y divide-line border-y border-line" data-testid="faq">
            {faqs.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <ChevronDown className="size-5 shrink-0 text-ink-3 transition-transform group-open:rotate-180" aria-hidden />
                </summary>
                <p className="max-w-prose pb-5 text-[0.9375rem] leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Urgent help */}
      <section className="bg-marigold text-night" data-testid="urgent-help">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-12 md:flex-row md:items-center md:justify-between md:px-8">
          <div>
            <h2 className="display text-2xl md:text-3xl">{t("urgentTitle")}</h2>
            <p className="mt-2 text-[0.9375rem] text-night/80">{t("urgentBody")}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="tel:112" className="btn btn-lg bg-night text-white hover:bg-night-2">
              <Siren className="size-5" aria-hidden /> {t("call112")}
            </a>
            <a href="tel:14566" className="btn btn-lg border border-night/35 text-night hover:bg-night/5">
              <Phone className="size-5" aria-hidden /> {t("call14566")}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
