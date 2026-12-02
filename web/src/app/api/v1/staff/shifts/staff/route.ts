/** GET /api/v1/staff/shifts/staff (task A.2, §5.1): counsellors, operators and supervisors with their current shift. Supervisor only. */
import { shiftStaff } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.manage" }, async () => shiftStaff());
