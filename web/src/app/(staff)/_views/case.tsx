/** Case detail page (task 5.3). The API checks access to this specific case; the page guard checks the role. */
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CaseDetailView } from "@/components/staff/case-detail";
import { access } from "@/core/policies/rbac";
import { QUEUE_NATIONAL, SUPERVISORS, userChannel } from "@/lib/realtime/channels";
import { caseHrefFor, pageHref } from "@/lib/staff-nav";
import { requirePage } from "@/lib/staff-session";

/** `base`: the address this page was opened under (role addresses: a supervisor's is /supervisor/cases). */
export async function CaseView({ base, params }: { base: string | null; params: Promise<{ id: string }> }) {
  const user = await requirePage("counsellor");
  const { id } = await params;
  // Live updates for the "decided by" line: supervisors on their channels, everyone else on their own (A.6b).
  const assignmentChannels = access(user, "case.assign") ? [SUPERVISORS, QUEUE_NATIONAL] : [userChannel(user.id)];
  const own = caseHrefFor(user.role)!;
  if (base !== own) redirect(`${own}/${encodeURIComponent(id)}`);
  const t = await getTranslations("staff.pages");
  return (
    <div className="flex flex-col gap-4">
      <Link href={pageHref("counsellor", user.role)} className="link text-sm">
        {t("backToQueue")}
      </Link>
      <CaseDetailView caseId={id} assignmentChannels={assignmentChannels} />
    </div>
  );
}
