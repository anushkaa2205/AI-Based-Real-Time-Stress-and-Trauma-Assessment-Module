"use client";

/**
 * Step 1, Before you begin (plan §6.3; complaint registration since 4 Dec 2026). What registering a
 * complaint involves, in five plain steps; the district (the language is chosen in the header and is the
 * site language); the required agreement and three optional permissions as separate cards; and the
 * privacy answers beside them (what is collected, why, who sees it, files, how AI helps, what happens
 * next). "I'd rather talk to someone" shows the numbers. Continue only moves on: nothing is sent and no
 * case exists until the person speaks or continues with their account (rule 6). Once the case has
 * started, the choices are shown but locked: the module records consent once per case.
 */
import { ArrowRight, Phone, PhoneCall, Siren } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { ConsentCard } from "./consent-card";
import { DistrictSelect, OPTIONAL_CONSENTS, type DistrictOption } from "./consent-fields";
import { usePortal } from "./portal-provider";
import { ErrorLine } from "./portal-shell";
import { PrivacyExplanation } from "./privacy-explanation";

export function BeginStep({ districts }: { districts: DistrictOption[] }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const h = useTranslations("public.header");
  const [talk, setTalk] = useState(false);
  const [tried, setTried] = useState(false);
  const locked = !!p.interactionId;

  function cont(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!p.agreed || !p.district) return;
    p.begin();
  }

  return (
    <form onSubmit={cont} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-14" data-testid="begin" noValidate>
      <div className="flex flex-col gap-8">
        <header className="flex flex-col gap-3">
          <h1 className="display text-[2.5rem] leading-[1.05] text-ink md:text-5xl">{t("begin.title")}</h1>
          <p className="display text-xl text-brand md:text-2xl">{t("begin.subtitle")}</p>
          <p className="max-w-xl text-[0.9375rem] leading-relaxed text-ink-2">{t("begin.lead")}</p>
        </header>

        <section aria-labelledby="how-title" className="flex flex-col gap-3" data-testid="how-it-works">
          <h2 id="how-title" className="text-lg font-semibold text-ink">
            {t("begin.howTitle")}
          </h2>
          <ol className="grid gap-2 sm:grid-cols-2">
            {(["how1", "how2", "how3", "how4", "how5"] as const).map((k, i) => (
              <li key={k} className={`flex gap-3 rounded-2xl border border-line bg-surface px-4 py-3 ${i === 4 ? "sm:col-span-2" : ""}`}>
                <span className="num pt-0.5 text-sm font-medium text-brand" aria-hidden>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span className="text-sm leading-relaxed text-ink-2">{t(`begin.${k}`)}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="rounded-2xl bg-sand-soft/70 p-5 sm:max-w-md">
          <DistrictSelect districts={districts} value={p.district} onChange={p.setDistrict} disabled={locked} />
        </div>

        <section className="flex flex-col gap-3" aria-labelledby="core-title">
          <h2 id="core-title" className="text-lg font-semibold text-ink">
            {t("begin.coreTitle")}
          </h2>
          <ConsentCard
            title={t("consent.core.title")}
            body={t("consent.core.body")}
            more={t("consent.core.more")}
            agreeLabel={t("consent.core.agree")}
            required
            checked={p.agreed}
            onChange={p.setAgreed}
            disabled={locked}
            testId="consent-core"
          />
          {tried && !p.agreed && <p className="text-sm text-danger" role="alert" data-testid="consent-needed">{t("begin.needAgree")}</p>}
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="optional-title" data-testid="consent-fields">
          <div>
            <h2 id="optional-title" className="text-lg font-semibold text-ink">
              {t("begin.optionalTitle")}
            </h2>
            <p className="mt-1 text-sm text-ink-2">{t("begin.optionalLead")}</p>
          </div>
          {OPTIONAL_CONSENTS.map((k) => (
            <ConsentCard
              key={k}
              title={t(`consent.${k}.title`)}
              body={t(`consent.${k}.body`)}
              more={t(`consent.${k}.more`)}
              checked={p.consent[k]}
              onChange={(v) => p.setConsent({ ...p.consent, [k]: v })}
              disabled={locked}
              testId={`consent-${k}`}
            />
          ))}
        </section>

        {locked && <p className="rounded-xl bg-sage-soft px-4 py-3 text-sm text-ink-2" data-testid="consent-locked">{t("begin.locked")}</p>}
        {p.error && <ErrorLine text={t(`errors.${p.error}`)} />}

        <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <button type="submit" disabled={!p.district} className="btn btn-primary btn-lg rounded-xl" data-testid="continue">
            {locked ? t("begin.backToAccount") : t("begin.continue")} <ArrowRight className="size-4" aria-hidden />
          </button>
          <button type="button" onClick={() => setTalk((v) => !v)} aria-expanded={talk} className="btn btn-quiet" data-testid="talk">
            <Phone className="size-4" aria-hidden /> {t("begin.talk")}
          </button>
        </div>
        {talk && <TalkPanel helpline={h("helpline")} emergency={h("emergency")} />}
      </div>

      <aside className="lg:sticky lg:top-28 lg:self-start" aria-labelledby="privacy-side-title">
        <div className="rounded-2xl border border-line bg-surface p-6">
          <h2 id="privacy-side-title" className="display text-xl text-ink">
            {t("privacy.title")}
          </h2>
          <p className="mb-4 mt-1 text-sm text-ink-2">{t("privacy.lead")}</p>
          <PrivacyExplanation open />
        </div>
      </aside>
    </form>
  );
}

export function TalkPanel({ helpline, emergency }: { helpline: string; emergency: string }) {
  const t = useTranslations("portal.begin");
  return (
    <section className="rounded-2xl border border-line bg-surface p-5" data-testid="talk-panel">
      <h2 className="font-semibold text-ink">{t("talkTitle")}</h2>
      <p className="mt-1 text-sm text-ink-2">{t("talkBody")}</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <a href="tel:14566" className="btn btn-primary">
          <PhoneCall className="size-4" aria-hidden /> {helpline}
        </a>
        <a href="tel:112" className="btn btn-danger">
          <Siren className="size-4" aria-hidden /> {emergency}
        </a>
      </div>
    </section>
  );
}
