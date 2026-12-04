/** Rota (task A.4, FR-CASE-02; hasini_allocation.md §2.4, §6): the supervisor plans shifts and sees the gaps. */
import { getTranslations } from "next-intl/server";
import { CoverageStrip } from "@/components/staff/coverage-strip";
import { PageHeader } from "@/components/staff/page-header";
import { RotaEditor } from "@/components/staff/rota-editor";
import { ShiftTypesEditor } from "@/components/staff/shift-types-editor";
import { requirePage } from "@/lib/staff-session";

export async function RotaView({ here }: { here: string }) {
  await requirePage("rota", here);
  const t = await getTranslations("staff.rota");
  return (
    <section className="flex flex-col gap-8">
      <PageHeader title={t("title")} lead={t("lead")} />
      <CoverageStrip />
      <RotaEditor />
      <ShiftTypesEditor />
    </section>
  );
}
