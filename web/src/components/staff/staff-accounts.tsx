"use client";

/**
 * "Staff accounts" for supervisors (staff accounts, 2 Dec 2026): list, add, deactivate / reactivate and reset the
 * password of counsellor and operator accounts. Staff sign in with their real e-mail address and the password the
 * supervisor gives them, and must choose their own at first sign-in. The seeded backup logins are listed but cannot
 * be changed here. No sound.
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { z } from "zod";
import type { ManagedStaffDto } from "@/contracts/staff";
import { passwordFormErrors } from "@/lib/password-form";

export { passwordFormErrors };

type Staff = z.infer<typeof ManagedStaffDto>;
const LANGS = ["en", "hi", "mr", "ta", "bn"] as const;

async function send(method: string, url: string, body?: unknown): Promise<{ ok: boolean; status: number; detail: string | null }> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
  if (!res) return { ok: false, status: 0, detail: null };
  const data = (await res.json().catch(() => ({}))) as { detail?: string };
  return { ok: res.ok, status: res.status, detail: data.detail ?? null };
}

export function StaffAccounts() {
  const t = useTranslations("staff.accounts");
  const tr = useTranslations("staff.roles");
  const [items, setItems] = useState<Staff[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<Staff | null>(null);
  const [resetErrors, setResetErrors] = useState<string[]>([]);
  const dialog = useRef<HTMLDialogElement>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/staff/supervisor/users", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setItems(((await res.json()) as { items: Staff[] }).items);
    else setMsg({ ok: false, text: t("loadFailed") });
  }, [t]);

  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const email = String(f.get("email") ?? "").trim();
    const password = String(f.get("password") ?? "");
    const errs = passwordFormErrors(password, String(f.get("confirm") ?? ""), email);
    setErrors(errs);
    setMsg(null);
    if (errs.length) return;
    setBusy(true);
    const r = await send("POST", "/api/v1/staff/supervisor/users", {
      name: String(f.get("name") ?? "").trim(),
      email,
      role: String(f.get("role") ?? "COUNSELLOR"),
      languages: f.getAll("languages").map(String),
      password,
    });
    setBusy(false);
    if (!r.ok) return setMsg({ ok: false, text: r.detail ?? t("failed") });
    form.reset();
    setMsg({ ok: true, text: t("added", { email }) });
    void load();
  }

  async function setActive(s: Staff, isActive: boolean) {
    setMsg(null);
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${s.id}`, { isActive });
    setMsg(r.ok ? { ok: true, text: t(isActive ? "reactivated" : "deactivated", { name: s.name }) } : { ok: false, text: r.detail ?? t("failed") });
    void load();
  }

  function openReset(s: Staff) {
    setResetFor(s);
    setResetErrors([]);
    dialog.current?.showModal();
  }

  async function submitReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!resetFor) return;
    const form = e.currentTarget;
    const f = new FormData(form);
    const password = String(f.get("newPassword") ?? "");
    const errs = passwordFormErrors(password, String(f.get("confirm") ?? ""), resetFor.email);
    setResetErrors(errs);
    if (errs.length) return;
    const r = await send("PATCH", `/api/v1/staff/supervisor/users/${resetFor.id}`, { newPassword: password });
    if (!r.ok) return setResetErrors([r.detail ?? t("failed")]);
    form.reset();
    dialog.current?.close();
    setMsg({ ok: true, text: t("passwordReset", { name: resetFor.name }) });
    void load();
  }

  const errText = (k: string) => (["tooShort", "tooLong", "needLetter", "needNumber", "notEmail", "mismatch"].includes(k) ? t(`rules.${k}`) : k);

  return (
    <div className="flex flex-col gap-8">
      {msg && (
        <p role="status" data-testid="accounts-message" className={`rounded-lg border px-3 py-2 text-sm ${msg.ok ? "border-line bg-surface text-ink-2" : "border-danger/30 bg-danger-soft text-danger"}`}>
          {msg.text}
        </p>
      )}

      <section aria-labelledby="add-title" className="card flex flex-col gap-4 p-4">
        <h2 id="add-title" className="section-title">
          {t("addTitle")}
        </h2>
        <p className="text-sm text-ink-2">{t("addLead")}</p>
        <form onSubmit={add} className="grid gap-4 md:grid-cols-2" data-testid="add-staff-form" noValidate>
          <label className="flex flex-col">
            <span className="label">{t("name")}</span>
            <input name="name" required maxLength={120} className="field min-h-11" autoComplete="off" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("email")}</span>
            <input name="email" type="email" required maxLength={200} className="field min-h-11" autoComplete="off" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("role")}</span>
            <select name="role" className="field min-h-11" defaultValue="COUNSELLOR">
              <option value="COUNSELLOR">{tr("COUNSELLOR")}</option>
              <option value="OPERATOR">{tr("OPERATOR")}</option>
            </select>
          </label>
          <fieldset className="flex flex-col">
            <legend className="label">{t("languages")}</legend>
            <div className="flex flex-wrap gap-3 pt-2">
              {LANGS.map((l) => (
                <label key={l} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="languages" value={l} defaultChecked={l === "en" || l === "hi"} /> {l.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col">
            <span className="label">{t("password")}</span>
            <input name="password" type="password" required autoComplete="new-password" className="field min-h-11" aria-describedby="pw-rules" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("confirm")}</span>
            <input name="confirm" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <p id="pw-rules" className="text-xs text-ink-3 md:col-span-2">
            {t("rulesHint")}
          </p>
          {errors.length > 0 && (
            <ul role="alert" className="text-sm text-danger md:col-span-2" data-testid="add-staff-errors">
              {errors.map((k) => (
                <li key={k}>{errText(k)}</li>
              ))}
            </ul>
          )}
          <div className="md:col-span-2">
            <button type="submit" className="btn btn-primary min-h-11" disabled={busy} data-testid="add-staff-submit">
              {t("add")}
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="list-title" className="flex flex-col gap-3">
        <h2 id="list-title" className="section-title">
          {t("listTitle")}
        </h2>
        {items === null ? (
          <p className="text-sm text-ink-2">{t("loading")}</p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="data-table" data-testid="staff-table">
              <thead>
                <tr>
                  <th scope="col">{t("name")}</th>
                  <th scope="col">{t("email")}</th>
                  <th scope="col">{t("role")}</th>
                  <th scope="col">{t("status")}</th>
                  <th scope="col">{t("onDuty")}</th>
                  <th scope="col">{t("lastLogin")}</th>
                  <th scope="col">{t("actions")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id} data-testid="staff-row" data-email={s.email}>
                    <td>
                      {s.name}
                      {s.backup && <span className="ml-2 tag">{t("backup")}</span>}
                    </td>
                    <td className="whitespace-nowrap">{s.email}</td>
                    <td>{tr(s.role)}</td>
                    <td>
                      {s.isActive ? t("active") : t("inactive")}
                      {s.mustChangePassword && <span className="ml-2 text-xs text-ink-3">{t("mustChange")}</span>}
                    </td>
                    <td>{s.isOnDuty ? t("yes") : t("no")}</td>
                    <td className="num whitespace-nowrap">{s.lastLoginAt ? new Date(s.lastLoginAt).toLocaleString() : t("never")}</td>
                    <td>
                      {s.backup ? (
                        <span className="text-xs text-ink-3">{t("backupLocked")}</span>
                      ) : (
                        <div className="flex flex-nowrap gap-2">
                          <button type="button" className="btn btn-sm" onClick={() => void setActive(s, !s.isActive)} data-testid="staff-toggle">
                            {s.isActive ? t("deactivate") : t("reactivate")}
                          </button>
                          <button type="button" className="btn btn-sm" onClick={() => openReset(s)} data-testid="staff-reset">
                            {t("resetPassword")}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <dialog ref={dialog} aria-labelledby="reset-title" className="card max-w-md p-5 backdrop:bg-black/40" data-testid="reset-dialog">
        <form onSubmit={submitReset} className="flex flex-col gap-4" noValidate>
          <h2 id="reset-title" className="section-title">
            {t("resetTitle", { name: resetFor?.name ?? "" })}
          </h2>
          <p className="text-sm text-ink-2">{t("resetLead")}</p>
          <label className="flex flex-col">
            <span className="label">{t("newPassword")}</span>
            <input name="newPassword" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <label className="flex flex-col">
            <span className="label">{t("confirm")}</span>
            <input name="confirm" type="password" required autoComplete="new-password" className="field min-h-11" />
          </label>
          <p className="text-xs text-ink-3">{t("rulesHint")}</p>
          {resetErrors.length > 0 && (
            <ul role="alert" className="text-sm text-danger">
              {resetErrors.map((k) => (
                <li key={k}>{errText(k)}</li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary">
              {t("setPassword")}
            </button>
            <button type="button" className="btn" onClick={() => dialog.current?.close()}>
              {t("cancel")}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
