/** Case detail for counsellors (role address). */
import { CaseView } from "../../../_views/case";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaseView base="/counsellor/cases" params={params} />;
}
