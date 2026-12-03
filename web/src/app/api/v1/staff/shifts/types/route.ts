/**
 * GET / POST /api/v1/staff/shifts/types (supervisor portal 3.3): the shift types. Everyone who works shifts may read
 * them (`shift.self`); only supervisors add them (`shift.manage`). Audited.
 */
import { ShiftTypeCreate } from "@/contracts/shifts";
import { createShiftType, listShiftTypes } from "@/core/shifts/shift-types";
import { route } from "@/lib/route";

export const GET = route({ auth: "staff", action: "shift.self" }, async () => ({ items: await listShiftTypes() }));

export const POST = route({ auth: "staff", action: "shift.manage", body: ShiftTypeCreate }, async ({ user, body }) =>
  Response.json(await createShiftType(user.id, body), { status: 201 }),
);
