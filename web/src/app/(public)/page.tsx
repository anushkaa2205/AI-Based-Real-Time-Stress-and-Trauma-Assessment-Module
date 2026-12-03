/**
 * Home page (reworked 2 Dec 2026; was Phase P task P.6, NIVARA_FLOW_AND_UI_PLAN.md §6.2). The landing
 * page of the Nivara portal, written only for the person who wants to register or follow a complaint.
 * A light hero after Anushka's reference design (big Nivara title, headline, Register a complaint and
 * How it works, frameless artwork, four plain facts), then track a complaint (docket field and the statuses
 * a complaint moves through), the two Acts NHAA works under (PCR 1955, PoA 1989), how it works, privacy and safety, questions, and an urgent-help band.
 * Never a score, band, indicator or staff screenshot (rule 1), and no invented numbers, testimonials
 * or logos. With the portal off, Register and the track card are hidden and the module is unaffected
 * (FR-API-05). All text comes from messages/*.json in the site language (P-D7).
 */
import Link from "next/link";
import { ArrowRight, ChevronDown, CirclePlay, ExternalLink, FilePenLine, HeartHandshake, Languages, LogOut, MessagesSquare, Phone, Scale, SearchCheck, ShieldCheck, Siren, SlidersHorizontal, UserRoundCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { HeroArt } from "@/components/public/hero-art";
import { SiteFooter } from "@/components/public/site-footer";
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
  const nav = await getTranslations("public.nav");
  const facts = [
    { icon: HeartHandshake, title: t("factFree"), body: t("featFreeBody") },
    { icon: Languages, title: t("factLanguages"), body: t("featLanguagesBody") },
    { icon: MessagesSquare, title: t("factWays"), body: t("featWaysBody") },
    { icon: SearchCheck, title: t("featTrackTitle"), body: t("featTrackBody") },
  ];
  const laws = [
    { short: t("law1Short"), name: t("law1Name"), body: t("law1Body"), note: t("law1Note"), href: "https://www.indiacode.nic.in/bitstream/123456789/1544/1/A1955-22Eng.pdf" },
    { short: t("law2Short"), name: t("law2Name"), body: t("law2Body"), note: t("law2Note"), href: "https://www.indiacode.nic.in/bitstream/123456789/1920/1/aA1989-33.pdf" },
  ];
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
      {/* Hero: light, after the reference design, in the Nivara palette */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -right-32 top-10 size-[36rem] rounded-full bg-brand-soft/70 blur-3xl" />
          <div className="absolute -left-40 bottom-0 size-[24rem] rounded-full bg-marigold/10 blur-3xl" />
        </div>
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-8 px-5 pb-6 pt-6 md:px-8 lg:grid-cols-[minmax(0,auto)_minmax(0,1fr)] lg:gap-0 lg:pt-[clamp(1rem,3vh,2.5rem)]">
          <div className="flex flex-col gap-4 md:pl-6 lg:gap-[clamp(0.75rem,2vh,1.25rem)] lg:pl-10 xl:pl-14">
            <div className="rise">
              <p className="display text-[4.25rem] font-semibold leading-[0.9] tracking-tight text-ink sm:text-[5.5rem] lg:text-[clamp(5rem,14vh,7.75rem)]" aria-hidden>
                Nivara
              </p>
              <span aria-hidden className="mt-3 flex items-center gap-1.5">
                <span className="h-1 w-24 rounded-full bg-brand" />
                <span className="size-1.5 rounded-full bg-brand" />
              </span>
            </div>
            <h1 className="rise rise-2 max-w-xl text-[1.625rem] font-semibold leading-tight text-ink lg:text-[clamp(1.75rem,4.4vh,2.25rem)] lg:leading-[1.15]">{t("headline")}</h1>
            {portalOn ? (
              <div className="rise rise-3 flex flex-col gap-3" data-testid="hero-actions">
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  <Link href="/start" className="btn btn-primary btn-lg rounded-xl px-5 text-[0.9375rem] font-medium" data-testid="start">
                    <FilePenLine className="size-[1.125rem]" aria-hidden /> {t("register")} <ArrowRight className="size-[1.125rem]" aria-hidden />
                  </Link>
                  <Link href="/#how-it-works" className="btn btn-secondary btn-lg rounded-xl border-brand px-5 text-[0.9375rem] font-medium text-brand hover:bg-brand-soft">
                    <CirclePlay className="size-[1.125rem]" aria-hidden /> {nav("howItWorks")}
                  </Link>
                </div>
                <a href="tel:14566" className="w-fit text-sm font-medium text-ink-2 underline decoration-line underline-offset-4 hover:text-brand">
                  {t("preferTalk")}
                </a>
              </div>
            ) : (
              <p className="rise rise-3 max-w-xl rounded-xl border border-line bg-surface px-4 py-3 text-ink-2" data-testid="portal-off">
                {t("portalOff")}
              </p>
            )}
          </div>
          <div className="rise rise-3 mx-auto flex w-full max-w-md justify-center lg:-ml-16 lg:max-w-none lg:justify-start">
            <HeroArt className="h-auto w-full lg:h-[clamp(18rem,calc(100svh-15rem),34rem)] lg:w-auto" />
          </div>
        </div>

        {/* Four plain facts */}
        <div className="relative mx-auto w-full max-w-7xl px-5 pb-10 md:px-8">
          <ul className="grid gap-y-5 rounded-2xl border border-line/70 bg-surface px-5 py-4 shadow-raise sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-line lg:px-2" data-testid="hero-facts">
            {facts.map((f) => (
              <li key={f.title} className="flex items-center gap-3.5 lg:px-6">
                <f.icon className="size-6 shrink-0 text-brand" strokeWidth={1.6} aria-hidden />
                <div>
                  <p className="font-semibold text-ink">{f.title}</p>
                  <p className="text-[0.8125rem] leading-snug text-ink-2">{f.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Track a complaint */}
      {portalOn && (
        <section id="track" className="scroll-mt-24 border-t border-line bg-surface" data-testid="track-card">
          <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-16 md:grid-cols-2 md:gap-16 md:px-8 md:py-20">
            <div>
              <h2 className="display text-3xl md:text-[2.25rem] md:leading-[1.1]">{t("trackCardTitle")}</h2>
              <p className="mt-3 mb-6 max-w-md text-[0.9375rem] leading-relaxed text-ink-2">{t("trackCardLead")}</p>
              <TrackForm />
            </div>
            <div className="rounded-2xl bg-paper p-6 md:p-7">
              <p className="text-sm font-semibold text-ink-2">{t("journeyTitle")}</p>
              <ol className="mt-3 flex flex-col" data-testid="status-journey">
                {CASE_STATUSES.map((s, i) => (
                  <li key={s} className="relative flex items-center gap-3 py-2 text-[0.9375rem] text-ink">
                    {i < CASE_STATUSES.length - 1 && <span aria-hidden className="absolute left-[4.5px] top-1/2 h-full w-px bg-brand/30" />}
                    <span aria-hidden className="relative size-2.5 shrink-0 rounded-full border-2 border-brand bg-paper" />
                    {status(s)}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      )}

      {/* The two Acts NHAA works under (2 Dec 2026). Sources: India Code, PIB 12 Dec 2021. */}
      <section id="laws" className="scroll-mt-24 border-t border-line" data-testid="laws">
        <div className="mx-auto w-full max-w-7xl px-5 py-16 md:px-8 md:py-20">
          <div className="max-w-2xl">
            <h2 className="display text-3xl md:text-[2.25rem] md:leading-[1.1]">{t("lawsTitle")}</h2>
            <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink-2">{t("lawsLead")}</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {laws.map((law) => (
              <article key={law.short} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 md:p-7">
                <span className="flex items-center gap-2.5">
                  <Scale className="size-5 text-brand" strokeWidth={1.6} aria-hidden />
                  <span className="text-sm font-semibold text-brand">{law.short}</span>
                </span>
                <h3 className="display text-xl leading-snug text-ink md:text-[1.375rem]">{law.name}</h3>
                <p className="text-[0.9375rem] leading-relaxed text-ink-2">{law.body}</p>
                <p className="text-sm leading-relaxed text-ink-3">{law.note}</p>
                <a href={law.href} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex w-fit items-center gap-1.5 pt-2 text-sm font-medium text-brand underline decoration-brand/30 underline-offset-4 hover:decoration-brand">
                  {t("lawsRead")} <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </article>
            ))}
          </div>
          <p className="mt-6 text-sm text-ink-3">{t("lawsDisclaimer")}</p>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="scroll-mt-24">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-20 md:grid-cols-[0.8fr_1.2fr] md:gap-16 md:px-8 md:py-24">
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
      <section id="privacy" className="scroll-mt-24 border-y border-line bg-surface">
        <div className="mx-auto w-full max-w-7xl px-5 py-20 md:px-8 md:py-24">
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
      <section id="questions" className="scroll-mt-24">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 py-20 md:grid-cols-[0.8fr_1.2fr] md:gap-16 md:px-8 md:py-24">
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
      <section id="contact" className="scroll-mt-24 bg-marigold text-night" data-testid="urgent-help">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-12 md:flex-row md:items-center md:justify-between md:px-8">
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
      <SiteFooter />
    </>
  );
}
