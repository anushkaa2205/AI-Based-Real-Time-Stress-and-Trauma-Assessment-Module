"use client";

/**
 * Staff sign-in form (task 1.6, restyled in N.9): e-mail + password, then straight to the portal (the
 * authenticator step was removed on 1 Dec 2026). Split layout: a dark panel with the wordmark, the form on the right.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Wordmark } from "@/components/public/wordmark";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { homeFor } from "@/lib/staff-nav";
import { ROLES, type Role } from "@/models/enums";

async function post(path: string, body: unknown): Promise<{ ok: boolean; status: number; data: Record<string, unknown> }> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = res.status === 204 ? {} : ((await res.json().catch(() => ({}))) as Record<string, unknown>);
  return { ok: res.ok, status: res.status, data };
}

export function LoginForm({ notice = null }: { notice?: "changed" | "reset" | null }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = useTranslations("login");

  async function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const { ok, status, data } = await post("/api/v1/staff/auth/login", { email: form.get("email"), password: form.get("password") });
    setBusy(false);
    // A server fault (usually the database being unreachable) is not a wrong password: say so.
    if (!ok) return setError(status >= 500 ? t("unavailable") : t("failed"));
    // Role addresses: straight to the role's own home (a counsellor to /counsellor, a supervisor to /supervisor).
    const role = (data as { user?: { role?: string } } | null)?.user?.role;
    router.replace(role && (ROLES as readonly string[]).includes(role) ? homeFor(role as Role) : "/staff");
  }

  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <aside className="panel-night relative flex flex-col justify-between overflow-hidden px-6 py-6 md:w-[42%] md:px-12 md:py-10">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 size-96 rounded-full bg-brand/40 blur-3xl" />
        <Link href="/" className="relative no-underline" aria-label={t("home")}>
          <Wordmark tone="light" size="lg" />
        </Link>
        <div className="relative mt-10 flex flex-col gap-4 md:mt-0">
          <p className="display text-3xl text-white md:text-4xl">{t("tagline")}</p>
          <p className="max-w-sm text-white/70">{t("lead")}</p>
        </div>
        <p className="relative mt-10 text-xs text-white/50 md:mt-0">{t("staffOnly")}</p>
      </aside>

      <main className="flex flex-1 flex-col justify-center px-6 py-10 md:px-16">
        <div className="mx-auto flex w-full max-w-sm flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-ink-2 no-underline hover:text-ink">
              <ArrowLeft className="size-4" aria-hidden /> {t("back")}
            </Link>
            <LanguageSwitcher />
          </div>
          <div>
            <h1 className="page-title">{t("title")}</h1>
            <p className="page-lead">{t("leadPassword")}</p>
          </div>
          {notice && (
            <p role="status" className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink-2" data-testid="login-notice">
              {t(notice === "changed" ? "noticeChanged" : "noticeReset")}
            </p>
          )}

          <form onSubmit={onPassword} className="flex flex-col gap-4">
            <label className="flex flex-col">
              <span className="label">{t("email")}</span>
              <input name="email" type="email" autoComplete="username" required autoFocus className="field min-h-11" />
            </label>
            <label className="flex flex-col">
              <span className="label">{t("password")}</span>
              <input name="password" type="password" autoComplete="current-password" required className="field min-h-11" />
            </label>
            <button type="submit" disabled={busy} className="btn btn-primary min-h-11 w-full">
              {busy ? t("checking") : t("continue")}
            </button>
          </form>
          <Link href="/forgot-password" className="self-start text-sm" data-testid="forgot-link">
            {t("forgot")}
          </Link>

          {error && (
            <p role="alert" className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
