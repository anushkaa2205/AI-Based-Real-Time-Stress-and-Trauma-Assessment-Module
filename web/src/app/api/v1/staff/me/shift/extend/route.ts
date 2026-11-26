/** POST /api/v1/staff/me/shift/extend (task A.2, §2.2): once per shift, in its last 30 minutes, +30 or +60 minutes, with a reason. Audited. */
import { ExtendRequest } from "@/contracts/shifts";
import { extendMyShift } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "shift.self", body: ExtendRequest }, async ({ user, body }) => extendMyShift(user, body));
