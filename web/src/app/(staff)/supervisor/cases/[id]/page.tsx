/** Case detail for supervisors (role address). */
import { CaseView } from "../../../_views/case";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaseView base="/supervisor/cases" params={params} />;
}
