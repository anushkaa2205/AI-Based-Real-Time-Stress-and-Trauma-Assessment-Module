/**
 * GET / POST /api/v1/staff/supervisor/users (staff accounts, 2 Dec 2026): a supervisor lists and adds counsellor
 * and operator accounts. `staff.manage` (supervisor, system admin); counsellors and operators get 403.
 */
import { StaffCreateRequest } from "@/contracts/staff";
import { createStaff, listManagedStaff } from "@/core/staff/manage";
import { route } from "@/lib/route";

const NO_STORE = { "cache-control": "no-store" };

export const GET = route({ auth: "staff", action: "staff.manage" }, async () => Response.json({ items: await listManagedStaff() }, { headers: NO_STORE }));

export const POST = route({ auth: "staff", action: "staff.manage", body: StaffCreateRequest }, async ({ user, body }) =>
  Response.json(await createStaff(user.id, body), { status: 201, headers: NO_STORE }),
);
