/** Supervisor dashboard (supervisor portal part 4): the supervisor's home page. */
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/staff/page-header";
import { SupervisorDashboardView } from "@/components/staff/supervisor-dashboard";
import { caseHrefFor, pageHref } from "@/lib/staff-nav";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  const user = await requirePage("dashboard", "/supervisor");
  const t = await getTranslations("staff.dashboard");
  return (
    <section className="flex flex-col gap-8">
      <PageHeader title={t("title")} lead={t("lead")} />
      <SupervisorDashboardView caseHref={caseHrefFor(user.role)} rotaHref={pageHref("rota", user.role)} />
    </section>
  );
}
