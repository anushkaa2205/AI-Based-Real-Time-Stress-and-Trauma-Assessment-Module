/** Staff accounts (2 Dec 2026): supervisors add and manage counsellor and operator accounts. */
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/staff/page-header";
import { StaffAccounts } from "@/components/staff/staff-accounts";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  await requirePage("staffAccounts");
  const t = await getTranslations("staff.accounts");
  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <StaffAccounts />
    </section>
  );
}
