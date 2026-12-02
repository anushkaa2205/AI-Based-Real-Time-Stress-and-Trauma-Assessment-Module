/**
 * PATCH /api/v1/staff/supervisor/users/{id} (staff accounts, 2 Dec 2026): deactivate / reactivate a counsellor or
 * operator, or give them a new temporary password (they must change it at their next sign-in). `staff.manage`;
 * never the supervisor's own account, other roles, or the seeded backup logins (403).
 */
import { StaffPatchRequest } from "@/contracts/staff";
import { resetStaffPassword, setStaffActive } from "@/core/staff/manage";
import { route } from "@/lib/route";

export const PATCH = route({ auth: "staff", action: "staff.manage", body: StaffPatchRequest }, async ({ user, params, body }) => {
  const id = String(params.id);
  if (body.newPassword !== undefined) await resetStaffPassword(user.id, id, body.newPassword);
  if (body.isActive !== undefined) await setStaffActive(user.id, id, body.isActive);
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
