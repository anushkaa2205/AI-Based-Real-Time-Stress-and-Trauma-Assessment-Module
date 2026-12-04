/** Audit log for supervisors (role address). */
import { AuditView } from "../../_views/audit";

export default function Page() {
  return <AuditView here="/supervisor/audit" />;
}
