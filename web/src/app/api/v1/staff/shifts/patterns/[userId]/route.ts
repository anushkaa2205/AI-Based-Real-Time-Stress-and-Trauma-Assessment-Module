/** PUT /api/v1/staff/shifts/patterns/{userId} (task A.2, §5.1): replace one person's weekly pattern. Supervisor only. Audited. */
import { ObjectIdStr } from "@/contracts/common";
import { PutPatternsRequest } from "@/contracts/shifts";
import { putPatterns } from "@/core/shifts/service";
import { ApiError } from "@/lib/problem";
import { route } from "@/lib/route";

export const PUT = route({ auth: "staff", action: "shift.manage", body: PutPatternsRequest }, async ({ user, params, body }) => {
  const userId = ObjectIdStr.safeParse(String(params.userId));
  if (!userId.success) throw new ApiError("NOT_FOUND");
  return putPatterns(user.id, userId.data, body.patterns);
});
