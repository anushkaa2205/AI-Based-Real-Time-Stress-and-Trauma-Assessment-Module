/** GET /api/v1/staff/me/shifts (supervisor portal 3.3): my shifts and leave for the next two weeks. Own data only. */
import { myShifts } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.self" }, async ({ user }) => myShifts(user));
