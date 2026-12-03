"use client";

/**
 * Step 1, Before we begin (plan §6.3, redesigned 2 Dec 2026): the consent an NHAA system would collect
 * in its own workflow (PRODUCT_VISION.md §3) and the district the case belongs to (plan §8.4), so the
 * district, police and welfare portals receive it. Nothing is analysed before consent (rule 6).
 *
 * The core part (reading what the person shares, with the safety check that always runs) is required
 * to use this portal and is agreed to with its own checkbox, never ticked in advance. Voice analysis,
 * sharing with counsellors and follow-up are optional and start unticked: nothing optional is ever
 * switched on for the person.
 */
import { useTranslations } from "next-intl";

export interface PortalConsent {
  textAnalysis: boolean;
  voiceAnalysis: boolean;
  shareWithCounsellor: boolean;
  followUpContact: boolean;
}

/** Text analysis is the core purpose of this portal (agreed separately); every optional permission starts off. */
export const DEFAULT_CONSENT: PortalConsent = { textAnalysis: true, voiceAnalysis: false, shareWithCounsellor: false, followUpContact: false };

export const OPTIONAL_CONSENTS = ["voiceAnalysis", "shareWithCounsellor", "followUpContact"] as const;
export type OptionalConsent = (typeof OPTIONAL_CONSENTS)[number];

export interface DistrictOption {
  code: string;
  name: string;
  state: string;
}

export function DistrictSelect({ districts, value, onChange, disabled }: { districts: DistrictOption[]; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const t = useTranslations("portal.begin");
  return (
    <label htmlFor="district" className="flex flex-col">
      <span className="label">{t("district")}</span>
      <select id="district" className="field min-h-11" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} data-testid="district">
        {districts.map((d) => (
          <option key={d.code} value={d.code}>
            {d.name}, {d.state}
          </option>
        ))}
      </select>
      <span className="hint mt-1">{t("districtHint")}</span>
    </label>
  );
}

/** The request body part the integration API expects (ConsentRequest). Raw audio is never kept from the portal. */
export function consentRequest(c: PortalConsent, language: string) {
  return { noticeVersion: "2026-11-v1", language, ...c, audioRetention: false };
}

export const DEFAULT_DISTRICT = "MH-PUN";
