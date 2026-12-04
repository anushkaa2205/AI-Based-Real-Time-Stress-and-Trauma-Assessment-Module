/** Audit log for auditors (supervisors use /supervisor/audit). */
import { AuditView } from "../../_views/audit";

export default function Page() {
  return <AuditView here="/admin/audit" />;
}
