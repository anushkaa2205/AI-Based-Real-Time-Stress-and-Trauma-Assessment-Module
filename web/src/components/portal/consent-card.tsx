"use client";

/**
 * ConsentCard (plan §6.3, 2 Dec 2026): one permission per card. The whole card is the label, so a tap
 * anywhere toggles it; a checkbox underneath keeps it keyboard- and screen-reader-native. "More about
 * this" opens the details without toggling. Required cards say so; optional ones show On/Off.
 */
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

export function ConsentCard({
  title,
  body,
  more,
  checked,
  onChange,
  required,
  agreeLabel,
  disabled,
  testId,
}: {
  title: string;
  body: string;
  more?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  required?: boolean;
  /** Required cards: the words next to the box ("I understand and agree") */
  agreeLabel?: string;
  disabled?: boolean;
  testId?: string;
}) {
  const t = useTranslations("portal.consent");
  const id = useId();
  return (
    <div
      className={`rounded-2xl border bg-surface transition-colors ${checked ? (required ? "border-brand" : "border-brand bg-brand-soft/30") : "border-line"} ${disabled ? "opacity-75" : "hover:border-brand/60"}`}
      data-testid={testId}
      data-checked={checked}
    >
      <label htmlFor={id} className={`flex gap-4 p-5 ${disabled ? "cursor-default" : "cursor-pointer"}`}>
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby={`${id}-body`} />
        <span
          aria-hidden
          className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 ${checked ? "border-brand bg-brand text-white" : "border-ink-3/60 bg-surface"}`}
        >
          {checked && <Check className="size-4" strokeWidth={3} />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span className="font-semibold text-ink">{title}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${required ? "bg-sand-soft text-ink-2" : checked ? "bg-brand text-white" : "bg-surface-2 text-ink-2"}`}>
              {required ? t("required") : checked ? t("on") : t("off")}
            </span>
          </span>
          <span id={`${id}-body`} className="text-sm leading-relaxed text-ink-2">
            {body}
          </span>
          {required && agreeLabel && <span className="mt-1 text-sm font-medium text-ink">{agreeLabel}</span>}
        </span>
      </label>
      {more && (
        <details className="group border-t border-line/70 px-5 pb-1">
          <summary className="flex min-h-10 cursor-pointer list-none items-center text-sm font-medium text-brand [&::-webkit-details-marker]:hidden">{t("learnMore")}</summary>
          <p className="pb-4 pl-10 text-sm leading-relaxed text-ink-2">{more}</p>
        </details>
      )}
    </div>
  );
}
