"use client";

/**
 * Staff password pages (staff accounts, 2 Dec 2026): change password (first sign-in), forgot password and reset
 * password. One simple frame like the sign-in page. Calm wording; no sound.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Wordmark } from "@/components/public/wordmark";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { passwordFormErrors } from "@/lib/password-form";

async function post(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: {} };
  return { ok: res.ok, status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

function Frame({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  const t = useTranslations("account");
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center px-6 py-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="no-underline" aria-label={t("home")}>
            <Wordmark size="md" />
          </Link>
          <LanguageSwitcher />
        </div>
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="page-lead">{lead}</p>
        </div>
        {children}
        <Link href="/login" className="inline-flex items-center gap-1.5 text-sm text-ink-2 no-underline hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> {t("backToLogin")}
        </Link>
      </div>
    </main>
  );
}

function Errors({ items }: { items: string[] }) {
  const t = useTranslations("staff.accounts.rules");
  if (!items.length) return null;
  const known = ["tooShort", "tooLong", "needLetter", "needNumber", "notEmail", "mismatch"];
  return (
    <ul role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger" data-testid="form-errors">
      {items.map((k) => (
        <li key={k}>{known.includes(k) ? t(k) : k}</li>
      ))}
    </ul>
  );
}

function NewPasswordFields() {
  const t = useTranslations("account");
  return (
    <>
      <label className="flex flex-col">
        <span className="label">{t("newPassword")}</span>
        <input name="newPassword" type="password" autoComplete="new-password" required className="field min-h-11" />
      </label>
      <label className="flex flex-col">
        <span className="label">{t("confirm")}</span>
        <input name="confirm" type="password" autoComplete="new-password" required className="field min-h-11" />
      </label>
      <p className="text-xs text-ink-3">{t("rulesHint")}</p>
    </>
  );
}

export function ChangePasswordForm({ email }: { email: string }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("newPassword") ?? "");
    const errs = passwordFormErrors(newPassword, String(f.get("confirm") ?? ""), email);
    setErrors(errs);
    if (errs.length) return;
    setBusy(true);
    const r = await post("/api/v1/staff/auth/change-password", { currentPassword: String(f.get("currentPassword") ?? ""), newPassword });
    setBusy(false);
    if (!r.ok) return setErrors([r.status >= 500 || r.status === 0 ? t("unavailable") : String(r.data.detail ?? t("failed"))]);
    router.replace("/login?notice=changed");
  }

  return (
    <Frame title={t("changeTitle")} lead={t("changeLead")}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate data-testid="change-password-form">
        <label className="flex flex-col">
          <span className="label">{t("currentPassword")}</span>
          <input name="currentPassword" type="password" autoComplete="current-password" required autoFocus className="field min-h-11" />
        </label>
        <NewPasswordFields />
        <Errors items={errors} />
        <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full">
          {busy ? t("saving") : t("changeSubmit")}
        </button>
      </form>
    </Frame>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("account");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
    if (!email) return;
    setBusy(true);
    setError(null);
    const r = await post("/api/v1/staff/auth/forgot", { email });
    setBusy(false);
    if (r.status === 429) return setError(t("tooMany"));
    if (!r.ok) return setError(r.status === 400 ? t("badEmail") : t("unavailable"));
    setSent(t("forgotSent"));
  }

  return (
    <Frame title={t("forgotTitle")} lead={t("forgotLead")}>
      {sent ? (
        <p role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2" data-testid="forgot-sent">
          {sent}
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" data-testid="forgot-form">
          <label className="flex flex-col">
            <span className="label">{t("email")}</span>
            <input name="email" type="email" autoComplete="username" required autoFocus className="field min-h-11" />
          </label>
          {error && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full">
            {busy ? t("sending") : t("forgotSubmit")}
          </button>
        </form>
      )}
    </Frame>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations("account");
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Kept in a ref: in development React runs this effect twice, and the second run no longer sees the token.
  const captured = useRef<string | null>(null);

  // Read the token once, then take it out of the address bar (and so out of the history and any shared screenshot).
  useEffect(() => {
    const url = new URL(window.location.href);
    const tk = url.searchParams.get("token");
    if (tk) {
      captured.current = tk;
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url.pathname + (url.search ? url.search : ""));
    }
    const first = setTimeout(() => setToken(captured.current ?? ""), 0);
    return () => clearTimeout(first);
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("newPassword") ?? "");
    const errs = passwordFormErrors(newPassword, String(f.get("confirm") ?? ""), "");
    setErrors(errs);
    if (errs.length || !token) return;
    setBusy(true);
    const r = await post("/api/v1/staff/auth/reset", { token, newPassword });
    setBusy(false);
    if (!r.ok) return setErrors([r.data.code === "RESET_LINK_INVALID" ? t("linkInvalid") : r.status >= 500 || r.status === 0 ? t("unavailable") : String(r.data.detail ?? t("failed"))]);
    router.replace("/login?notice=reset");
  }

  return (
    <Frame title={t("resetTitle")} lead={t("resetLead")}>
      {token === "" ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger" data-testid="reset-no-token">
          {t("linkInvalid")}{" "}
          <Link href="/forgot-password" className="link">
            {t("askAgain")}
          </Link>
        </p>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate data-testid="reset-form">
          <NewPasswordFields />
          <Errors items={errors} />
          <button type="submit" disabled={busy || token === null} className="btn btn-primary min-h-11 w-full">
            {busy ? t("saving") : t("resetSubmit")}
          </button>
        </form>
      )}
    </Frame>
  );
}
