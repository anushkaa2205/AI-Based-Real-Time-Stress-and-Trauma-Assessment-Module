/** Staff accounts for system admins (supervisors use /supervisor/staff). */
import { StaffAccountsView } from "../_views/staff-accounts";

export default function Page() {
  return <StaffAccountsView here="/staff-accounts" />;
}
