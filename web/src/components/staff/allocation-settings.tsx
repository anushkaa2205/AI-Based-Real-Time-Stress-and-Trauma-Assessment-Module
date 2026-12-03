"use client";

/**
 * Allocation settings (supervisor portal part 7). A supervisor changes how cases are shared out; saving makes a new
 * config version (the scoring stays the same). Staff screens only.
 */
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import type { AllocationSettingsView } from "@/core/supervisor/allocation-settings";

const LANGS = ["en", "hi", "mr", "ta", "bn"] as const;
const BANDS = ["CRITICAL", "HIGH", "MODERATE", "LOW", "NONE"] as const;
type Policy = AllocationSettingsView["policy"];

/** Pure: the form's values as a policy, or the names of the fields that are not whole numbers in range. */
export function readPolicy(f: FormData): { ok: true; policy: Policy } | { ok: false; bad: string[] } {
  const bad: string[] = [];
  const num = (name: string, min: number, max: number, scale = 1) => {
    const raw = String(f.get(name) ?? "").trim();
    const v = Number(raw);
    if (!raw || !Number.isInteger(v) || v * scale < min || v * scale > max) bad.push(name);
    return v * scale;
  };
  const openWithinSec = Object.fromEntries(BANDS.map((b) => [b, num(`open_${b}`, 30, 86_400, 60)])) as Policy["openWithinSec"];
  const policy: Policy = {
    maxOpenCases: num("maxOpenCases", 1, 50),
    windDownMin: num("windDownMin", 0, 120),
    minCounsellorsPerHour: num("minCounsellorsPerHour", 1, 50),
    earlyGraceMin: num("earlyGraceMin", 0, 60),
    fallbackLanguages: LANGS.filter((l) => f.get(`lang_${l}`) === "on"),
    openWithinSec,
  };
  if (!policy.fallbackLanguages.length) bad.push("fallbackLanguages");
  return bad.length ? { ok: false, bad } : { ok: true, policy };
}

export function AllocationSettingsForm() {
  const t = useTranslations("staff.allocationSettings");
  const tb = useTranslations("staff.bands");
  const [view, setView] = useState<AllocationSettingsView | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void fetch("/api/v1/staff/supervisor/allocation-settings", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AllocationSettingsView>) : null))
      .then((v) => {
        if (!live) return;
        if (v) setView(v);
        else setMsg({ ok: false, text: t("loadFailed") });
      })
      .catch(() => live && setMsg({ ok: false, text: t("loadFailed") }));
    return () => {
      live = false;
    };
  }, [t]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const read = readPolicy(new FormData(e.currentTarget));
    if (!read.ok) return setMsg({ ok: false, text: t("invalid", { fields: read.bad.map((b) => t(`fields.${b.startsWith("open_") ? "openWithin" : b}`)).join(", ") }) });
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/v1/staff/supervisor/allocation-settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(read.policy) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      const v = (await res.json()) as AllocationSettingsView;
      setMsg({ ok: true, text: v.version === view?.version ? t("unchanged") : t("saved", { version: v.version }) });
      setView(v);
    } else {
      const p = res ? ((await res.json().catch(() => null)) as { code?: string } | null) : null;
      setMsg({ ok: false, text: p?.code === "INVALID_CONFIG" ? t("bandOrder") : t("failed") });
    }
  }

  const field = (name: keyof Omit<Policy, "fallbackLanguages" | "openWithinSec">, max: number, min = 0) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium text-ink">{t(`fields.${name}`)}</span>
      <input name={name} type="number" min={min} max={max} step={1} defaultValue={view?.policy[name]} required className="field w-32" data-testid={`setting-${name}`} />
      <span className="text-xs text-ink-3">{t(`hints.${name}`)}</span>
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      {msg && (
        <p role="status" className={`rounded-lg border border-line bg-surface px-3 py-2 text-sm ${msg.ok ? "text-ink-2" : "text-danger"}`} data-testid="settings-message">
          {msg.text}
        </p>
      )}
      {view && (
        <form key={view.version} onSubmit={save} className="card flex flex-col gap-6 p-4" data-testid="allocation-settings">
          <p className="text-xs text-ink-3">{t("version", { version: view.version })}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            {field("maxOpenCases", 50, 1)}
            {field("minCounsellorsPerHour", 50, 1)}
            {field("windDownMin", 120)}
            {field("earlyGraceMin", 60)}
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-ink">{t("fields.openWithin")}</legend>
            <p className="text-xs text-ink-3">{t("hints.openWithin")}</p>
            <div className="flex flex-wrap gap-4">
              {BANDS.map((b) => (
                <label key={b} className="flex flex-col gap-1 text-sm">
                  <span>{b === "NONE" ? t("notScored") : tb(b)}</span>
                  <input name={`open_${b}`} type="number" min={1} max={1440} step={1} defaultValue={Math.round(view.policy.openWithinSec[b] / 60)} required className="field w-24" data-testid={`setting-open-${b}`} />
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-ink">{t("fields.fallbackLanguages")}</legend>
            <p className="text-xs text-ink-3">{t("hints.fallbackLanguages")}</p>
            <div className="flex flex-wrap gap-4">
              {LANGS.map((l) => (
                <label key={l} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name={`lang_${l}`} defaultChecked={view.policy.fallbackLanguages.includes(l)} className="size-4 accent-brand" />
                  {l.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-sm text-ink-2">{t("noOneOnDuty")}</p>
          <div>
            <button type="submit" disabled={busy} className="btn btn-primary" data-testid="settings-save">
              {t("save")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
