/** GET /api/v1/staff/me/shift (task A.2, hasini_allocation.md §5.1): my current and next shift, wind-down, whether I can extend. */
import { myShift } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.self" }, async ({ user }) => myShift(user));
