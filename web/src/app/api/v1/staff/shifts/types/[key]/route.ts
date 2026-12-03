/** PATCH /api/v1/staff/shifts/types/{key} (supervisor portal 3.3): rename, retime or archive a shift type. Supervisors only. Audited. */
import { ShiftTypePatch } from "@/contracts/shifts";
import { updateShiftType } from "@/core/shifts/shift-types";
import { ApiError } from "@/lib/problem";
import { route } from "@/lib/route";
import { SHIFT_KEY_PATTERN } from "@/models/enums";

export const PATCH = route({ auth: "staff", action: "shift.manage", body: ShiftTypePatch }, async ({ user, params, body }) => {
  const key = String(params.key);
  if (!SHIFT_KEY_PATTERN.test(key)) throw new ApiError("NOT_FOUND");
  return updateShiftType(user.id, key, body);
});
