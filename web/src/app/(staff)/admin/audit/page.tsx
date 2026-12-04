/** Old address for the audit log: forwards a supervisor to /supervisor/audit (the auditor role was removed, 4 Dec 2026). */
import { AuditView } from "../../_views/audit";

export default function Page() {
  return <AuditView here="/admin/audit" />;
}
