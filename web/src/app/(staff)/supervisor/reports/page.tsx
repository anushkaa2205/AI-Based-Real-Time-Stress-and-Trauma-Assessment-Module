/** Supervisor reports (supervisor portal part 7): work per counsellor, shift coverage, CSV. */
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/staff/page-header";
import { SupervisorReportsView } from "@/components/staff/supervisor-reports";
import { DEFAULT_REPORT_DAYS } from "@/core/supervisor/reports";
import { addDays, indiaDate } from "@/core/shifts/times";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  await requirePage("reports");
  const t = await getTranslations("staff.reports");
  const to = indiaDate(new Date());
  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <SupervisorReportsView defaultFrom={addDays(to, -(DEFAULT_REPORT_DAYS - 1))} defaultTo={to} />
    </section>
  );
}
