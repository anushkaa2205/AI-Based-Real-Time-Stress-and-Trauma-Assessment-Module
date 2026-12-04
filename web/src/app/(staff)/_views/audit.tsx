/** Audit log for the auditor and supervisors (task 8.6, FR-AUD-03). */
import { getTranslations } from "next-intl/server";
import { AuditViewer } from "@/components/staff/audit-viewer";
import { requirePage } from "@/lib/staff-session";

export async function AuditView({ here }: { here: string }) {
  await requirePage("audit", here);
  const t = await getTranslations("staff.pages");
  return (
    <section className="flex flex-col gap-4">
      <h1 className="page-title">{t("auditTitle")}</h1>
      <p className="text-sm text-ink-3">{t("auditLead")}</p>
      <AuditViewer />
    </section>
  );
}
