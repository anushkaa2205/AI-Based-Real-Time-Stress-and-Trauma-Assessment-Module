/**
 * Staff shell (task 1.11, restyled in N.10): dark sidebar with the wordmark, role and icon navigation;
 * notification bell (alerts and live updates; supervisor portal part 4, replacing the banner of task 5.6) and real time (task 5.1). Phase P (task P.8): labels in the site language and
 * the language switcher in the top bar (FR-LANG-07).
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { STAFF_CLIENT_MESSAGES, pickMessages } from "@/i18n/client-messages";
import { LanguageSwitcher } from "@/components/ui/language-switcher";
import { Wordmark } from "@/components/public/wordmark";
import { NotificationBell } from "@/components/staff/notification-bell";
import { RealtimeProvider, type RealtimeConfig } from "@/components/realtime/realtime-provider";
import { access } from "@/core/policies/rbac";
import { env } from "@/lib/env";
import { SUPERVISORS, roleChannel, userChannel } from "@/lib/realtime/channels";
import { caseHrefFor, homeFor, navFor, pageHref } from "@/lib/staff-nav";
import { currentStaff } from "@/lib/staff-session";
import { SHIFT_ROLES } from "@/models/enums";
import { DutyToggle } from "./duty-toggle";
import { SignOutButton } from "./sign-out-button";
import { StaffNavLinks } from "./staff-nav-links";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await currentStaff();
  if (!user) redirect("/login");
  const [t, messages] = await Promise.all([getTranslations("staff"), getMessages()]);
  const roleLabel = t(`roles.${user.role}`);
  // Role addresses (4 Dec 2026): each menu item links to this role's own address for the page.
  const nav = navFor(user.role).map((p) => ({ key: p.key, href: p.href, label: t(`nav.${p.key}`) }));

  const e = env();
  // Only the public key and cluster go to the browser; the secret never leaves the server.
  const realtime: RealtimeConfig =
    e.REALTIME_DRIVER === "pusher" ? { driver: "pusher", key: e.PUSHER_KEY, cluster: e.PUSHER_CLUSTER } : { driver: "sse" };
  // A.6b (AL-D17): alerts follow the assignment. Counsellors and operators get theirs on their own channel;
  // supervisors on the supervisors' channel; district officers once escalated to them.
  const alertChannels = [
    ...(user.role === "COUNSELLOR" || user.role === "OPERATOR" || user.role === "NHAA_SUPERVISOR" ? [userChannel(user.id)] : []),
    ...(user.role === "NHAA_SUPERVISOR" ? [SUPERVISORS] : []),
    ...(user.role === "DISTRICT_OFFICER" && user.districtId ? [roleChannel("DISTRICT_OFFICER", user.districtId)] : []),
  ];
  const showAlerts = access(user, "alert.read") !== null;
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <NextIntlClientProvider messages={pickMessages(messages, STAFF_CLIENT_MESSAGES)}>
      <RealtimeProvider config={realtime}>
        <div className="flex min-h-full flex-1 flex-col md:flex-row">
          <aside className="panel-night flex flex-col gap-6 px-3 py-4 md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:px-4 md:py-5">
            <div className="flex items-center justify-between gap-3 px-1">
              {/* Named "Nivara, My portal": the spoken name starts with the visible word (WCAG 2.5.3, AC-ACC-01). */}
              <Link href={homeFor(user.role)} className="no-underline">
                <Wordmark tone="light" />
                <span className="sr-only">, {t("shell.myPortal")}</span>
              </Link>
              <span className="tag border-white/15 bg-white/10 text-white/80 md:hidden">{roleLabel}</span>
            </div>
            <nav aria-label={t("shell.staffNav")} className="md:flex-1">
              <StaffNavLinks items={nav} unassignedBadgeOn={access(user, "case.assign") ? pageHref("counsellor", user.role) : undefined} />
            </nav>
            <div className="flex flex-col gap-3 border-t border-white/10 pt-4">
              {/* Task A.3, AL-D10: every shift role (counsellor, operator, supervisor) has the switch. */}
              {(SHIFT_ROLES as readonly string[]).includes(user.role) && <DutyToggle initial={user.isOnDuty} />}
              <div className="flex items-center gap-2.5 px-1">
                <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold text-white">
                  {initials}
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="truncate text-sm font-medium text-white">{user.name}</p>
                  <p className="truncate text-xs text-white/60">{roleLabel}</p>
                </div>
              </div>
              <SignOutButton />
            </div>
          </aside>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center justify-end gap-2 border-b border-line bg-surface px-4 py-2 md:px-8" data-testid="staff-topbar">
              {(showAlerts || user.role === "NHAA_SUPERVISOR") && (
                <NotificationBell
                  alertChannels={alertChannels}
                  noticeChannels={user.role === "NHAA_SUPERVISOR" ? [SUPERVISORS] : []}
                  showAlerts={showAlerts}
                  caseHref={caseHrefFor(user.role)}
                />
              )}
              <LanguageSwitcher />
            </div>
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 md:px-8 md:py-7">{children}</main>
          </div>
        </div>
      </RealtimeProvider>
    </NextIntlClientProvider>
  );
}
