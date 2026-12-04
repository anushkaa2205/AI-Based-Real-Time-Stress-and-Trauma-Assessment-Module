/** Staff accounts (2 Dec 2026; supervisor portal part 5): supervisors add and manage supervisor, counsellor, operator and police accounts. */
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/staff/page-header";
import { StaffAccounts } from "@/components/staff/staff-accounts";
import { requirePage } from "@/lib/staff-session";
import { District } from "@/models";

export async function StaffAccountsView({ here }: { here: string }) {
  const user = await requirePage("staffAccounts", here);
  const t = await getTranslations("staff.accounts");
  // Police liaison accounts belong to one district.
  const districts = (await District.find().select("name").sort({ name: 1 }).lean()).map((d) => ({ id: String(d._id), name: d.name }));
  return (
    <section className="flex flex-col gap-6">
      <PageHeader title={t("title")} lead={t("lead")} />
      <StaffAccounts meId={user.id} districts={districts} />
    </section>
  );
}
