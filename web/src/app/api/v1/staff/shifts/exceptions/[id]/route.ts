/** DELETE /api/v1/staff/shifts/exceptions/{id} (task A.2, §5.1): remove a rota change. Supervisor only. Audited. */
import { deleteException } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const DELETE = route({ auth: "staff", action: "shift.manage" }, async ({ user, params }) => {
  await deleteException(user.id, String(params.id));
  return new Response(null, { status: 204 });
});
