/**
 * POST /api/v1/staff/shifts/exceptions/copy-week (supervisor portal 3.3): copy last week's leave, shift changes and
 * extra shifts into the week starting `weekStart`; clashes are skipped and counted. Supervisors only. Audited.
 */
import { CopyWeekRequest } from "@/contracts/shifts";
import { copyLastWeek } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "shift.manage", body: CopyWeekRequest }, async ({ user, body }) => Response.json(await copyLastWeek(user.id, body.weekStart), { status: 201 }));
