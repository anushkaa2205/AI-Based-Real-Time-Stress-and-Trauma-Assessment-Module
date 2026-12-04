/** Analytics for supervisors (task 8.3, FR-DSH-06). Anonymised only. The state, ministry and district views were removed on 4 Dec 2026. */
import { getTranslations } from "next-intl/server";
import { AnalyticsDashboard } from "@/components/staff/analytics-dashboard";
import { requirePage } from "@/lib/staff-session";

export async function AnalyticsView({ here }: { here: string }) {
  await requirePage("analytics", here);
  const t = await getTranslations("staff.pages");
  return (
    <section className="flex flex-col gap-4">
      <h1 className="page-title">{t("analytics")}</h1>
      <AnalyticsDashboard fixedDistrict={false} />
    </section>
  );
}
