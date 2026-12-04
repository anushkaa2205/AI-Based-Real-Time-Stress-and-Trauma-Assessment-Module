/** Supervisor's case queue and unassigned cases (role address). */
import { CaseQueueView } from "../../_views/case-queue";

export default function Page() {
  return <CaseQueueView here="/supervisor/cases" />;
}
