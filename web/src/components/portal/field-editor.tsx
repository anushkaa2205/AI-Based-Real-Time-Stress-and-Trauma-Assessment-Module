"use client";

/**
 * The controls for one complaint field (4 Dec 2026, plan §6.3), shared by Organise ("Correct this") and
 * Clarify. "When" offers an exact date, the person's own approximate words, "I don't remember" or
 * "I'd rather not say"; "Where" can be declined; "What kind of incident" is a set of plain choices; the
 * rest are the person's own words. Every change goes through the journey model, which records whose
 * words a field now holds.
 */
import { useTranslations } from "next-intl";
import { useId } from "react";
import { NATURE_CATEGORIES, WHEN_CHOICES, type WhenChoice } from "@/contracts/complaint";
import { setText, setWhen, setWhereDeclined, todayIso, toggleNature, type TextField } from "./journey-model";
import { usePortal } from "./portal-provider";

export type EditableField = "when" | TextField | "nature";

export function FieldEditor({ field, invalid }: { field: EditableField; invalid?: boolean }) {
  const p = usePortal();
  const t = useTranslations("portal");
  const id = useId();
  const f = p.form;

  if (field === "when") {
    return (
      <fieldset className="flex flex-col gap-2" aria-describedby={`${id}-hint`}>
        <legend className="sr-only">{t("fields.when")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {WHEN_CHOICES.map((c: WhenChoice) => (
            <label key={c} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${f.when.choice === c ? "border-brand bg-brand-soft/40 font-medium text-ink" : "border-line bg-surface text-ink-2 hover:border-brand/50"}`}>
              <input
                type="radio"
                name={`${id}-when`}
                className="size-4 accent-[var(--brand)]"
                checked={f.when.choice === c}
                onChange={() => p.setForm((x) => setWhen(x, { choice: c }, p.draft))}
                data-testid={`when-${c}`}
              />
              {t(`clarify.whenChoice.${c}`)}
            </label>
          ))}
        </div>
        {f.when.choice === "EXACT" && (
          <label className="flex flex-col gap-1 sm:max-w-xs">
            <span className="label">{t("clarify.whenDate")}</span>
            <input
              type="date"
              className="field min-h-11"
              max={todayIso()}
              value={f.when.date}
              aria-invalid={invalid || undefined}
              onChange={(e) => p.setForm((x) => setWhen(x, { date: e.target.value }, p.draft))}
              data-testid="when-date"
            />
          </label>
        )}
        {f.when.choice === "APPROXIMATE" && (
          <label className="flex flex-col gap-1">
            <span className="label">{t("clarify.whenText")}</span>
            <input
              type="text"
              className="field min-h-11"
              maxLength={300}
              value={f.when.text}
              placeholder={t("clarify.whenPlaceholder")}
              aria-invalid={invalid || undefined}
              onChange={(e) => p.setForm((x) => setWhen(x, { text: e.target.value }, p.draft))}
              data-testid="when-text"
            />
          </label>
        )}
        <p id={`${id}-hint`} className="hint">
          {t("clarify.whenWhy")}
        </p>
      </fieldset>
    );
  }

  if (field === "nature") {
    return (
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{t("fields.nature")}</legend>
        <div className="flex flex-wrap gap-2">
          {NATURE_CATEGORIES.map((c) => {
            const on = f.nature.categories.includes(c);
            return (
              <label key={c} className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm ${on ? "border-brand bg-brand-soft font-medium text-brand" : "border-line bg-surface text-ink-2 hover:border-brand/50"}`}>
                <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={on} onChange={() => p.setForm((x) => toggleNature(x, c, p.draft))} data-testid={`nature-${c}`} />
                {t(`nature.${c}`)}
              </label>
            );
          })}
        </div>
        <p className="hint">{t("clarify.natureHint")}</p>
      </fieldset>
    );
  }

  const long = field === "who" || field === "evidence" || field === "context";
  const max = field === "where" ? 300 : field === "context" ? 2000 : 1000;
  const declined = field === "where" && f.where.declined;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={`${id}-text`} className="sr-only">
        {t(`fields.${field}`)}
      </label>
      {long ? (
        <textarea
          id={`${id}-text`}
          className="field min-h-24"
          rows={3}
          maxLength={max}
          value={f[field].text}
          placeholder={t(`clarify.placeholder.${field}`)}
          onChange={(e) => p.setForm((x) => setText(x, field, e.target.value, p.draft))}
          data-testid={`text-${field}`}
        />
      ) : (
        <input
          id={`${id}-text`}
          type="text"
          className="field min-h-11"
          maxLength={max}
          value={f[field].text}
          disabled={declined}
          placeholder={t(`clarify.placeholder.${field}`)}
          onChange={(e) => p.setForm((x) => setText(x, field, e.target.value, p.draft))}
          data-testid={`text-${field}`}
        />
      )}
      {field === "where" && (
        <label className="inline-flex w-fit cursor-pointer items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" className="size-4 accent-[var(--brand)]" checked={f.where.declined} onChange={(e) => p.setForm((x) => setWhereDeclined(x, e.target.checked, p.draft))} data-testid="where-declined" />
          {t("clarify.whereDecline")}
        </label>
      )}
      <p className="hint">{t(`clarify.hint.${field}`)}</p>
    </div>
  );
}
