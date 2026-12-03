/**
 * POST /api/v1/staff/shifts/swap (supervisor portal 3.3): swap two people's shifts for one date. Saved as single-day
 * changes (one transaction), so the duty check, allocation and coverage follow it. Supervisors only. Audited.
 */
import { SwapRequest } from "@/contracts/shifts";
import { swapShifts } from "@/core/shifts/service";
import { route } from "@/lib/route";

export const POST = route({ auth: "staff", action: "shift.manage", body: SwapRequest }, async ({ user, body }) => Response.json(await swapShifts(user.id, body), { status: 201 }));
