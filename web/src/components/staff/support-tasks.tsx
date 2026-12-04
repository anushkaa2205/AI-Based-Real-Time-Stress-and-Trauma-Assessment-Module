"use client";

/**
 * Support tasks on the case page (four roles, 4 Dec 2026). Medical help, legal aid, witness protection and
 * rehabilitation are no longer sent to welfare or district officers: once approved, each becomes a task handled
 * inside the helpline. The case's counsellor and supervisors move it along here (pending → accepted →
 * in progress → done, or declined with a reason). The server checks who may update (rbac `referral.update`).
 */
import { useTranslations } from "next-intl";
import { ReferralQueue } from "./referral-queue";

export function SupportTasks({ caseId }: { caseId: string }) {
  const t = useTranslations("staff.supportTasks");
  return (
    <div className="flex flex-col gap-1 border-t border-line pt-3" data-testid="support-tasks">
      <ReferralQueue title={t("title")} channels={[]} query={`?caseId=${caseId}&internal=true`} canUpdate emptyText={t("empty")} />
      <p className="text-xs text-ink-3">{t("lead")}</p>
    </div>
  );
}
