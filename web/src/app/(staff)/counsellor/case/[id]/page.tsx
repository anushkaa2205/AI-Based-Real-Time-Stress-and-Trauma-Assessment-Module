/** Old case address (/counsellor/case/{id}). Kept so old links work: sends each role to its own address. */
import { CaseView } from "../../../_views/case";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CaseView base={null} params={params} />;
}
