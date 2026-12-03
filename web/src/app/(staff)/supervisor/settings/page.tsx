/** Allocation settings (supervisor portal part 7): how cases are shared out among counsellors. */
import { getTranslations } from "next-intl/server";
import { AllocationSettingsForm } from "@/components/staff/allocation-settings";
import { PageHeader } from "@/components/staff/page-header";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  await requirePage("allocationSettings");
  const t = await getTranslations("staff.allocationSettings");
  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <AllocationSettingsForm />
    </section>
  );
}
