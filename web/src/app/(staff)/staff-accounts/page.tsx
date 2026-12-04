/** Old address for staff accounts: forwards a supervisor to /supervisor/staff (the system admin role was removed, 4 Dec 2026). */
import { StaffAccountsView } from "../_views/staff-accounts";

export default function Page() {
  return <StaffAccountsView here="/staff-accounts" />;
}
