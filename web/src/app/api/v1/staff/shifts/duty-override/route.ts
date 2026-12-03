/**
 * POST /api/v1/staff/shifts/duty-override (supervisor portal 3.5): a supervisor lets someone go on duty now, for a
 * set time, even if their rota would refuse it. Supervisors only (`shift.manage`). Audited.
 */
import { DutyOverrideRequest } from "@/contracts/shifts";
import { grantDutyOverride } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "shift.manage", body: DutyOverrideRequest }, async ({ user, body }) =>
  Response.json(await grantDutyOverride(user.id, body.userId, { minutes: body.minutes, reason: body.reason }), { status: 201 }),
);
