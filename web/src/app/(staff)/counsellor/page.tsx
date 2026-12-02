/** Counsellor and supervisor home: the live risk-sorted queue (task 5.2). */
import { CaseQueue } from "@/components/staff/case-queue";
import { UnassignedCases } from "@/components/staff/unassigned-cases";
import { access, listScope } from "@/core/policies/rbac";
import { QUEUE_NATIONAL, SUPERVISORS, queueChannel, userChannel } from "@/lib/realtime/channels";
import { requirePage } from "@/lib/staff-session";

export default async function Page() {
  const user = await requirePage("counsellor");
  const scope = listScope(user, "case.list");
  // A.6b (AL-D15, AL-D18): a counsellor's queue holds only their own cases and listens on their own channel;
  // supervisors see the whole pool on the queue channels.
  const own = scope?.kind === "own";
  const channels = own ? [userChannel(user.id)] : scope?.kind === "district" ? [queueChannel(scope.districtId)] : [QUEUE_NATIONAL];
  // FR-CASE-02: supervisors also see every case with no counsellor, above the queue, and can assign it.
  const canAssign = access(user, "case.assign") !== null;
  return (
    <div className="flex flex-col gap-8">
      {canAssign && <UnassignedCases channels={[...channels, SUPERVISORS]} caseHref="/counsellor/case" />}
      <CaseQueue channels={channels} caseHref="/counsellor/case" showMine={!own} />
    </div>
  );
}
