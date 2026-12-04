/** My shifts (supervisor portal 3.3): a counsellor or operator sees their own shifts and leave for two weeks. */
import { getTranslations } from "next-intl/server";
import { MyShifts } from "@/components/staff/my-shifts";
import { PageHeader } from "@/components/staff/page-header";
import { requirePage } from "@/lib/staff-session";

export async function MyShiftsView({ here }: { here: string }) {
  await requirePage("myShifts", here);
  const t = await getTranslations("staff.myShifts");
  return (
    <section className="flex flex-col gap-8">
      <PageHeader title={t("title")} lead={t("lead")} />
      <MyShifts />
    </section>
  );
}
