/** Old address for Administration: forwards a supervisor to /supervisor/admin (the system admin role was removed, 4 Dec 2026). */
import { AdminView } from "../_views/admin";

export default function Page() {
  return <AdminView here="/admin" />;
}
